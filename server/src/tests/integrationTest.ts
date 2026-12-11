import assert from 'assert';
import jwt from 'jsonwebtoken';
import { io } from 'socket.io-client';
import 'dotenv/config';

const BASE = 'http://localhost:5000';

async function req(path: string, method = 'GET', token?: string, body?: any) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function runTests() {
  console.log('--- Running Full 10-Point Security & Feature Suite ---');

  const ownerEmail = `owner_${Date.now()}@test.com`;
  const ownerRes = await req('/api/auth/signup', 'POST', undefined, { name: 'Owner', email: ownerEmail, password: 'Password123!' });
  assert.strictEqual(ownerRes.status, 201);
  const ownerToken = ownerRes.data.token;
  console.log('[1/10 PASS] User Signup & JWT Issuance');

  const badLogin = await req('/api/auth/login', 'POST', undefined, { email: ownerEmail, password: 'WrongPassword!' });
  assert.strictEqual(badLogin.status, 401);
  console.log('[2/10 PASS] Wrong Password Rejected (401)');

  const expiredJwt = jwt.sign({ userId: 'fake', email: ownerEmail }, process.env.JWT_SECRET!, { expiresIn: '-10s' });
  const expJwtRes = await req('/api/workspaces', 'GET', expiredJwt);
  assert.strictEqual(expJwtRes.status, 403);
  console.log('[3/10 PASS] Expired JWT Rejected (403)');

  const forgotRes = await req('/api/auth/forgot-password', 'POST', undefined, { email: ownerEmail });
  assert.strictEqual(forgotRes.status, 200);
  const resetRes = await req('/api/auth/reset-password', 'POST', undefined, { token: forgotRes.data.resetToken, newPassword: 'NewPassword123!' });
  assert.strictEqual(resetRes.status, 200);
  const reuseToken = await req('/api/auth/reset-password', 'POST', undefined, { token: forgotRes.data.resetToken, newPassword: 'AnotherPassword123!' });
  assert.strictEqual(reuseToken.status, 400);
  console.log('[4/10 PASS] One-Time Password Reset Token Verified & Reuse Blocked');

  const outsider = await req('/api/auth/signup', 'POST', undefined, { name: 'Outsider', email: `out_${Date.now()}@test.com`, password: 'Password123!' });
  const ws = await req('/api/workspaces', 'POST', ownerToken, { name: 'Secure Workspace' });
  const { id: workspaceId, defaultBoardId: boardId } = ws.data;

  const unauthBoard = await req(`/api/boards/${boardId}/full`, 'GET', outsider.data.token);
  assert.strictEqual(unauthBoard.status, 403);
  console.log('[5/10 PASS] Unauthorized Workspace/Board Access Blocked (403)');

  const invite = await req(`/api/workspaces/${workspaceId}/invites`, 'POST', ownerToken, { role: 'Viewer', expiresInHours: 24 });
  await req(`/api/workspaces/invites/${invite.data.token}/accept`, 'POST', outsider.data.token);
  const boardInfo = await req(`/api/boards/${boardId}/full`, 'GET', ownerToken);
  const listId = boardInfo.data.lists[0].id;

  const viewerWrite = await req(`/api/boards/${boardId}/cards`, 'POST', outsider.data.token, { listId, title: 'Blocked' });
  assert.strictEqual(viewerWrite.status, 403);
  console.log('[6/10 PASS] Viewer Role Write Blocked on Server (403)');

  const badListCard = await req(`/api/boards/${boardId}/cards`, 'POST', ownerToken, { listId: 'non-existent-list', title: 'Bad List' });
  assert.strictEqual(badListCard.status, 400);
  console.log('[7/10 PASS] Cross-Board / Invalid List Relationship Rejected (400)');

  const socket = io(BASE, { auth: { token: ownerToken }, transports: ['websocket'] });
  let syncedReceived = false;
  socket.on('board-synced', () => { syncedReceived = true; });
  await new Promise<void>(r => socket.on('connect', () => { socket.emit('join-board', boardId); r(); }));

  const card = await req(`/api/boards/${boardId}/cards`, 'POST', ownerToken, { listId, title: 'Valid Card' });
  assert.strictEqual(card.status, 201);
  await new Promise(r => setTimeout(r, 200));
  assert.strictEqual(syncedReceived, true);
  socket.disconnect();
  console.log('[8/10 PASS] Real-Time Socket.IO Connection & Broadcast Verified');

  await req(`/api/boards/cards/${card.data.id}`, 'PATCH', ownerToken, { title: 'Updated Card', expectedVersion: 1 });
  const conflict = await req(`/api/boards/cards/${card.data.id}`, 'PATCH', ownerToken, { title: 'Stale Edit', expectedVersion: 1 });
  assert.strictEqual(conflict.status, 409);
  console.log('[9/10 PASS] Concurrent Edit Conflict Detected (409)');

  const undo = await req(`/api/boards/${boardId}/undo`, 'POST', ownerToken);
  assert.strictEqual(undo.status, 200);
  console.log('[10/10 PASS] Undo Action Verified');

  console.log('--- ALL 10 SECURITY & FEATURE TESTS PASSED! ---');
}

runTests().catch(err => { console.error('TEST FAILED:', err); process.exit(1); });
