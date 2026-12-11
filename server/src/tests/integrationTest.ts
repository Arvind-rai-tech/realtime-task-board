import assert from 'assert';
import jwt from 'jsonwebtoken';
import { io } from 'socket.io-client';
import 'dotenv/config';

const BASE = 'http://localhost:5000';

async function req(path: string, method = 'GET', token?: string, body?: any) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function runTests() {
  console.log('--- Running Complete Security, Concurrency & Offline Suite ---');

  const owner = await req('/api/auth/signup', 'POST', undefined, { name: 'Owner', email: `own_${Date.now()}@test.com`, password: 'Password123!' });
  const admin = await req('/api/auth/signup', 'POST', undefined, { name: 'Admin', email: `adm_${Date.now()}@test.com`, password: 'Password123!' });
  const member = await req('/api/auth/signup', 'POST', undefined, { name: 'Member', email: `mem_${Date.now()}@test.com`, password: 'Password123!' });
  const viewer = await req('/api/auth/signup', 'POST', undefined, { name: 'Viewer', email: `vie_${Date.now()}@test.com`, password: 'Password123!' });

  const ownerToken = owner.data.token;
  const adminToken = admin.data.token;
  const memberToken = member.data.token;
  const viewerToken = viewer.data.token;

  const ws = await req('/api/workspaces', 'POST', ownerToken, { name: 'Concurrency WS' });
  const { id: workspaceId, defaultBoardId: boardId } = ws.data;

  for (const [role, tok] of [['Admin', adminToken], ['Member', memberToken], ['Viewer', viewerToken]] as const) {
    const inv = await req(`/api/workspaces/${workspaceId}/invites`, 'POST', ownerToken, { role, expiresInHours: 24 });
    const acc = await req(`/api/workspaces/invites/${inv.data.token}/accept`, 'POST', tok);
    assert.strictEqual(acc.status, 200);
    const reuse = await req(`/api/workspaces/invites/${inv.data.token}/accept`, 'POST', tok);
    assert.strictEqual(reuse.status, 410);
  }
  console.log('[1/8 PASS] 4-Role RBAC & Single-Use Invite Links Verified');

  const boardInfo = await req(`/api/boards/${boardId}/full`, 'GET', ownerToken);
  const todoId = boardInfo.data.lists[0].id;
  const doingId = boardInfo.data.lists[1].id;

  const viewerBlock = await req(`/api/boards/${boardId}/cards`, 'POST', viewerToken, { listId: todoId, title: 'Blocked' });
  assert.strictEqual(viewerBlock.status, 403);
  console.log('[2/8 PASS] Role-Based Permission Enforcement (Viewer 403) Verified');

  const sharedCard = await req(`/api/boards/${boardId}/cards`, 'POST', ownerToken, { listId: todoId, title: 'Shared Card' });
  const cardId = sharedCard.data.id;

  const [editA, editB] = await Promise.all([
    req(`/api/boards/cards/${cardId}`, 'PATCH', ownerToken, { title: 'Edit by Owner', expectedVersion: 1 }),
    req(`/api/boards/cards/${cardId}`, 'PATCH', memberToken, { title: 'Edit by Member', expectedVersion: 1 })
  ]);
  assert.deepStrictEqual([editA.status, editB.status].sort(), [200, 409]);
  console.log('[3/8 PASS] Two-User Concurrent Editing Conflict Protection Verified (200 vs 409)');

  const c1 = await req(`/api/boards/${boardId}/cards`, 'POST', ownerToken, { listId: todoId, title: 'Card 1', position: 1000 });
  const c2 = await req(`/api/boards/${boardId}/cards`, 'POST', memberToken, { listId: todoId, title: 'Card 2', position: 2000 });

  await Promise.all([
    req(`/api/boards/cards/${c1.data.id}`, 'PATCH', ownerToken, { list_id: doingId, position: 1500, expectedVersion: 1 }),
    req(`/api/boards/cards/${c2.data.id}`, 'PATCH', memberToken, { list_id: doingId, position: 1200, expectedVersion: 1 })
  ]);

  const [ownerView, memberView] = await Promise.all([
    req(`/api/boards/${boardId}/full`, 'GET', ownerToken),
    req(`/api/boards/${boardId}/full`, 'GET', memberToken)
  ]);
  const ownerOrder = ownerView.data.cards.filter((c: any) => c.list_id === doingId).map((c: any) => c.id);
  const memberOrder = memberView.data.cards.filter((c: any) => c.list_id === doingId).map((c: any) => c.id);
  assert.deepStrictEqual(ownerOrder, memberOrder);
  console.log('[4/8 PASS] Two-User Concurrent Card Movement & Identical Ordering Verified');

  const offlineQueue = [
    { url: `/api/boards/${boardId}/cards`, method: 'POST', body: { listId: todoId, title: 'Offline Queued Card', position: 5000 } },
    { url: `/api/boards/cards/${cardId}`, method: 'PATCH', body: { title: 'Stale Offline Edit', expectedVersion: 1 } }
  ];
  let syncedCount = 0;
  let conflictDetected = false;
  for (const op of offlineQueue) {
    const res = await req(op.url, op.method, memberToken, op.body);
    if (res.status === 201 || res.status === 200) syncedCount++;
    if (res.status === 409) conflictDetected = true;
  }
  assert.strictEqual(syncedCount, 1);
  assert.strictEqual(conflictDetected, true);
  console.log('[5/8 PASS] Offline Synchronization & Conflict Detection Verified');

  const memberSocket = io(BASE, { auth: { token: memberToken }, transports: ['websocket'] });
  let removedEventReceived = false;
  let receivedPostRemovalBroadcast = false;

  await new Promise<void>(r => memberSocket.on('connect', () => { memberSocket.emit('join-board', boardId); r(); }));
  memberSocket.on('removed-from-workspace', () => { removedEventReceived = true; });

  await req(`/api/workspaces/${workspaceId}/members/${member.data.user.id}`, 'DELETE', ownerToken);
  await new Promise(r => setTimeout(r, 150));

  memberSocket.on('board-synced', () => { receivedPostRemovalBroadcast = true; });
  await req(`/api/boards/${boardId}/cards`, 'POST', ownerToken, { listId: todoId, title: 'Secret Post-Removal Card' });
  await new Promise(r => setTimeout(r, 200));

  assert.strictEqual(removedEventReceived, true);
  assert.strictEqual(receivedPostRemovalBroadcast, false);
  memberSocket.disconnect();
  console.log('[6/8 PASS] Immediate Socket Access Removal Verified');

  const expiredJwt = jwt.sign({ userId: 'x', email: 'x@test.com' }, process.env.JWT_SECRET!, { expiresIn: '-5s' });
  const expRes = await req('/api/workspaces', 'GET', expiredJwt);
  assert.strictEqual(expRes.status, 403);
  console.log('[7/8 PASS] Expired JWT Rejected (403)');

  const undoRes = await req(`/api/boards/${boardId}/undo`, 'POST', ownerToken);
  assert.strictEqual(undoRes.status, 200);
  console.log('[8/8 PASS] Undo Action Verified');

  console.log('--- ALL 8 SECURITY, CONCURRENCY & OFFLINE TESTS PASSED! ---');
}

runTests().catch(err => { console.error('TEST FAILED:', err); process.exit(1); });
