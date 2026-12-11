import assert from 'assert';
import 'dotenv/config';

const BASE = 'http://localhost:5000';

// Simulated browser localStorage offline queue
class MockBrowserStorage {
  private store = new Map<string, string>();
  getItem(k: string) { return this.store.get(k) ?? null; }
  setItem(k: string, v: string) { this.store.set(k, v); }
}

async function req(path: string, method = 'GET', token?: string, body?: any) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function runBrowserOfflineTest() {
  console.log('--- Running Browser Offline Queue & Reconnect Sync Test ---');
  const storage = new MockBrowserStorage();
  const QUEUE_KEY = 'offline_queue';

  const user = await req('/api/auth/signup', 'POST', undefined, { name: 'Offline Tester', email: `off_${Date.now()}@test.com`, password: 'Password123!' });
  const token = user.data.token;
  const ws = await req('/api/workspaces', 'POST', token, { name: 'Offline WS' });
  const boardId = ws.data.defaultBoardId;
  const board = await req(`/api/boards/${boardId}/full`, 'GET', token);
  const listId = board.data.lists[0].id;

  const initialCard = await req(`/api/boards/${boardId}/cards`, 'POST', token, { listId, title: 'Initial Card', position: 1000 });

  // 1. Browser goes OFFLINE -> mutations queued in localStorage
  const queue = [
    { id: 'q1', url: `/api/boards/${boardId}/cards`, method: 'POST', body: { listId, title: 'Created Offline', position: 2000 } },
    { id: 'q2', url: `/api/boards/cards/${initialCard.data.id}`, method: 'PATCH', body: { title: 'Edited Offline', expectedVersion: 1 } }
  ];
  storage.setItem(QUEUE_KEY, JSON.stringify(queue));
  assert.strictEqual(JSON.parse(storage.getItem(QUEUE_KEY)!).length, 2);

  // 2. Browser comes ONLINE -> sequential replay removes items only upon success
  const pending = JSON.parse(storage.getItem(QUEUE_KEY)!);
  const remaining = [...pending];
  for (const item of pending) {
    const res = await req(item.url, item.method, token, item.body);
    assert.ok(res.status === 200 || res.status === 201);
    const idx = remaining.findIndex(x => x.id === item.id);
    if (idx !== -1) remaining.splice(idx, 1);
    storage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  }

  assert.strictEqual(JSON.parse(storage.getItem(QUEUE_KEY)!).length, 0);
  const finalBoard = await req(`/api/boards/${boardId}/full`, 'GET', token);
  assert.strictEqual(finalBoard.data.cards.length, 2);
  console.log('[PASS] Browser Offline Queue Persistence, Reconnect Replay & Final Board State Verified');
}

runBrowserOfflineTest().catch(err => { console.error('OFFLINE TEST FAILED:', err); process.exit(1); });
