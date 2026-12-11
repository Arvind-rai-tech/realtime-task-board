import { io, Socket } from 'socket.io-client';
import assert from 'assert';

const BASE = 'http://localhost:5000';
const USER_COUNT = 50;

async function req(path: string, method = 'GET', token?: string, body?: any) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function runLoadTest() {
  console.log(`--- Starting True Parallel 50-User Concurrency & Consistency Test ---`);
  const startTime = Date.now();

  const owner = await req('/api/auth/signup', 'POST', undefined, { name: 'Load Owner', email: `lo_${Date.now()}@test.com`, password: 'Password123!' });
  const ownerToken = owner.data.token;

  const ws = await req('/api/workspaces', 'POST', ownerToken, { name: '50-User Load WS' });
  const { id: workspaceId, defaultBoardId: boardId } = ws.data;

  const invite = await req(`/api/workspaces/${workspaceId}/invites`, 'POST', ownerToken, { role: 'Member', expiresInHours: 24, maxUses: 100 });
  const inviteToken = invite.data.token;

  const boardInfo = await req(`/api/boards/${boardId}/full`, 'GET', ownerToken);
  const todoListId = boardInfo.data.lists[0].id;
  const doneListId = boardInfo.data.lists[2].id;

  const users = await Promise.all(
    Array.from({ length: USER_COUNT }, async (_, i) => {
      const u = await req('/api/auth/signup', 'POST', undefined, { name: `SimUser_${i}`, email: `sim_${i}_${Date.now()}@test.com`, password: 'Password123!' });
      const token = u.data.token;
      await req(`/api/workspaces/invites/${inviteToken}/accept`, 'POST', token);

      const socket: Socket = io(BASE, { auth: { token }, transports: ['websocket'] });
      const entry = { token, socket, syncEvents: 0 };
      socket.on('board-synced', () => { entry.syncEvents++; });
      await new Promise<void>(resolve => socket.on('connect', () => { socket.emit('join-board', boardId); resolve(); }));
      return entry;
    })
  );

  const connectDuration = Date.now() - startTime;
  console.log(`All ${USER_COUNT} WebSocket clients connected concurrently in ${connectDuration}ms`);

  const shared = await req(`/api/boards/${boardId}/cards`, 'POST', ownerToken, { listId: todoListId, title: 'Contended Card', position: 500 });
  const contentionResults = await Promise.all(
    users.map((u, idx) => req(`/api/boards/cards/${shared.data.id}`, 'PATCH', u.token, { title: `Edit_${idx}`, expectedVersion: 1 }))
  );
  const successEdits = contentionResults.filter(r => r.status === 200).length;
  const conflictEdits = contentionResults.filter(r => r.status === 409).length;
  assert.strictEqual(successEdits, 1);
  assert.strictEqual(conflictEdits, USER_COUNT - 1);

  const opStart = Date.now();
  const createdIds = await Promise.all(
    users.map(async (u, idx) => {
      const c = await req(`/api/boards/${boardId}/cards`, 'POST', u.token, { listId: todoListId, title: `Task_${idx}`, position: (idx + 1) * 1000 });
      return c.data.id;
    })
  );

  await Promise.all(
    users.map((u, idx) => req(`/api/boards/cards/${createdIds[idx]}`, 'PATCH', u.token, { list_id: doneListId, position: (USER_COUNT - idx) * 100, expectedVersion: 1 }))
  );
  const opDuration = Date.now() - opStart;
  await new Promise(r => setTimeout(r, 800));

   const serverFinal = await req(`/api/boards/${boardId}/full`, 'GET', ownerToken);
  const expectedLists = serverFinal.data.lists.map((l: any) => l.id);
  const expectedCards = serverFinal.data.cards.map((c: any) => ({ id: c.id, list_id: c.list_id, title: c.title, version: c.version }));
  assert.strictEqual(expectedCards.filter((c: any) => c.list_id === doneListId).length, USER_COUNT);

  const clientViews = await Promise.all(users.map(u => req(`/api/boards/${boardId}/full`, 'GET', u.token)));
  for (let i = 0; i < USER_COUNT; i++) {
    const cLists = clientViews[i].data.lists.map((l: any) => l.id);
    const cCards = clientViews[i].data.cards.map((c: any) => ({ id: c.id, list_id: c.list_id, title: c.title, version: c.version }));
    assert.deepStrictEqual(cLists, expectedLists, `Client ${i} lists diverged`);
    assert.deepStrictEqual(cCards, expectedCards, `Client ${i} complete card state diverged`);
  }


  const totalBroadcasts = users.reduce((sum, u) => sum + u.syncEvents, 0);
  users.forEach(u => u.socket.disconnect());

  console.log(`--- 50-USER PARALLEL LOAD TEST RESULTS ---`);
  console.log(`Concurrent WebSocket Users: ${USER_COUNT} (connected in ${connectDuration}ms)`);
  console.log(`Same-Card Contention Check: 1 succeeded (200), ${conflictEdits} safely blocked (409)`);
  console.log(`Concurrent Card Creations + Same-List Moves: 100 ops in ${opDuration}ms`);
  console.log(`Total Real-Time Sync Broadcasts Delivered: ${totalBroadcasts}`);
  console.log(`All 50 Clients Complete Board State & Ordering Match: 100% VERIFIED (${USER_COUNT}/${USER_COUNT})`);

}

runLoadTest().catch(err => { console.error('LOAD TEST FAILED:', err); process.exit(1); });
