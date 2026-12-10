import { io, Socket } from 'socket.io-client';
import assert from 'assert';

const BASE = 'http://localhost:5000';
const USER_COUNT = 50;

async function req(path: string, method = 'GET', token?: string, body?: any) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function runLoadTest() {
  console.log(`--- Starting 50-Concurrent-User Load Test ---`);
  const startTime = Date.now();

  const owner = await req('/api/auth/signup', 'POST', undefined, {
    name: 'Load Owner',
    email: `load_owner_${Date.now()}@test.com`,
    password: 'password123'
  });
  const ownerToken = owner.data.token;

  const ws = await req('/api/workspaces', 'POST', ownerToken, { name: 'Load Test Workspace' });
  const { id: workspaceId, defaultBoardId: boardId } = ws.data;

  const invite = await req(`/api/workspaces/${workspaceId}/invites`, 'POST', ownerToken, {
    role: 'Member',
    expiresInHours: 24
  });
  const inviteToken = invite.data.token;

  const boardInfo = await req(`/api/boards/${boardId}/full`, 'GET', ownerToken);
  const todoListId = boardInfo.data.lists[0].id;
  const doneListId = boardInfo.data.lists[2].id;

  const users: Array<{ token: string; socket: Socket; syncEvents: number }> = [];

  for (let i = 0; i < USER_COUNT; i++) {
    const u = await req('/api/auth/signup', 'POST', undefined, {
      name: `SimUser_${i}`,
      email: `sim_${i}_${Date.now()}@test.com`,
      password: 'password123'
    });
    const token = u.data.token;
    await req(`/api/workspaces/invites/${inviteToken}/accept`, 'POST', token);

    const socket = io(BASE, { auth: { token }, transports: ['websocket'] });
    const entry = { token, socket, syncEvents: 0 };
    socket.on('board-synced', () => { entry.syncEvents++; });
    await new Promise<void>(resolve => socket.on('connect', () => {
      socket.emit('join-board', boardId);
      resolve();
    }));
    users.push(entry);
  }

  console.log(`All ${USER_COUNT} users connected via WebSocket in ${Date.now() - startTime}ms`);

  const opStart = Date.now();
  const createdCardIds = await Promise.all(
    users.map(async (u, idx) => {
      const c = await req(`/api/boards/${boardId}/cards`, 'POST', u.token, {
        listId: todoListId,
        title: `Task from User ${idx}`,
        position: (idx + 1) * 1000
      });
      return c.data.id;
    })
  );

  await Promise.all(
    users.map((u, idx) =>
      req(`/api/boards/cards/${createdCardIds[idx]}`, 'PATCH', u.token, {
        list_id: doneListId,
        position: (idx + 1) * 1000
      })
    )
  );

  const opDuration = Date.now() - opStart;
  await new Promise(r => setTimeout(r, 1000));

  const finalState = await req(`/api/boards/${boardId}/full`, 'GET', ownerToken);
  const doneCards = finalState.data.cards.filter((c: any) => c.list_id === doneListId);

  assert.strictEqual(finalState.data.cards.length, USER_COUNT, 'All 50 cards must exist');
  assert.strictEqual(doneCards.length, USER_COUNT, 'All 50 cards must be moved to Done');

  const sampleClientState = await req(`/api/boards/${boardId}/full`, 'GET', users[25].token);
  assert.strictEqual(sampleClientState.data.cards.length, finalState.data.cards.length, 'Client and server state mismatch');

  const totalSyncEvents = users.reduce((sum, u) => sum + u.syncEvents, 0);
  users.forEach(u => u.socket.disconnect());

  console.log(`--- 50-USER LOAD TEST RESULTS ---`);
  console.log(`Concurrent Users: ${USER_COUNT}`);
  console.log(`Total Operations: ${USER_COUNT * 2} (50 creates + 50 moves)`);
  console.log(`Operations Duration: ${opDuration}ms`);
  console.log(`Broadcast Events Received Across Clients: ${totalSyncEvents}`);
  console.log(`Final State Consistency: 100% VERIFIED (${doneCards.length}/${USER_COUNT} cards in Done)`);
}

runLoadTest().catch(err => {
  console.error('LOAD TEST FAILED:', err);
  process.exit(1);
});
