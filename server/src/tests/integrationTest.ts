import assert from 'assert';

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
  console.log('--- Running Automated Feature & Security Tests ---');

  const ownerRes = await req('/api/auth/signup', 'POST', undefined, {
    name: 'Owner Test',
    email: `owner_${Date.now()}@test.com`,
    password: 'password123'
  });
  assert.strictEqual(ownerRes.status, 201, 'Owner signup failed');
  const ownerToken = ownerRes.data.token;

  const viewerRes = await req('/api/auth/signup', 'POST', undefined, {
    name: 'Viewer Test',
    email: `viewer_${Date.now()}@test.com`,
    password: 'password123'
  });
  const viewerToken = viewerRes.data.token;

  const wsRes = await req('/api/workspaces', 'POST', ownerToken, { name: 'QA Workspace' });
  assert.strictEqual(wsRes.status, 201, 'Workspace creation failed');
  const { id: workspaceId, defaultBoardId: boardId } = wsRes.data;

  const expiredInvite = await req(`/api/workspaces/${workspaceId}/invites`, 'POST', ownerToken, {
    role: 'Viewer',
    expiresInHours: -1
  });
  const expiredAccept = await req(`/api/workspaces/invites/${expiredInvite.data.token}/accept`, 'POST', viewerToken);
  assert.strictEqual(expiredAccept.status, 410, 'Expired invite should return 410');
  console.log('[PASS] Expired invite link blocked (410)');

  const validInvite = await req(`/api/workspaces/${workspaceId}/invites`, 'POST', ownerToken, {
    role: 'Viewer',
    expiresInHours: 24
  });
  const joinRes = await req(`/api/workspaces/invites/${validInvite.data.token}/accept`, 'POST', viewerToken);
  assert.strictEqual(joinRes.status, 200, 'Viewer join failed');

  const fullBoard = await req(`/api/boards/${boardId}/full`, 'GET', ownerToken);
  const firstListId = fullBoard.data.lists[0].id;

  const viewerCreateCard = await req(`/api/boards/${boardId}/cards`, 'POST', viewerToken, {
    listId: firstListId,
    title: 'Unauthorized Card'
  });
  assert.strictEqual(viewerCreateCard.status, 403, 'Viewer must be blocked with 403');
  console.log('[PASS] Viewer write attempt blocked on server (403)');

  const cardRes = await req(`/api/boards/${boardId}/cards`, 'POST', ownerToken, {
    listId: firstListId,
    title: 'Initial Card'
  });
  assert.strictEqual(cardRes.status, 201);
  const cardId = cardRes.data.id;

  const edit1 = await req(`/api/boards/cards/${cardId}`, 'PATCH', ownerToken, {
    title: 'Updated Once',
    expectedVersion: 1
  });
  assert.strictEqual(edit1.status, 200);

  const staleEdit = await req(`/api/boards/cards/${cardId}`, 'PATCH', ownerToken, {
    title: 'Conflicting Edit',
    expectedVersion: 1
  });
  assert.strictEqual(staleEdit.status, 409, 'Stale version must trigger 409 Conflict');
  console.log('[PASS] Concurrent edit conflict detected (409)');

  const undoRes = await req(`/api/boards/${boardId}/undo`, 'POST', ownerToken);
  assert.strictEqual(undoRes.status, 200, 'Undo failed');
  const afterUndo = await req(`/api/boards/${boardId}/full`, 'GET', ownerToken);
  const undoneCard = afterUndo.data.cards.find((c: any) => c.id === cardId);
  assert.strictEqual(undoneCard.title, 'Initial Card', 'Card title should revert after undo');
  console.log('[PASS] Undo reverted card state accurately');

  console.log('--- ALL AUTOMATED TESTS PASSED! ---');
}

runTests().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
