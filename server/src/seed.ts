import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import db from './db';

export async function seedDemoAccounts() {
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get('owner@syncboard.dev');
  if (existing) return;

  const passwordHash = await bcrypt.hash('Password123!', 10);
  const now = Date.now();

  const users = [
    { id: crypto.randomUUID(), name: 'Arvind (Owner)', email: 'owner@syncboard.dev', role: 'Owner' },
    { id: crypto.randomUUID(), name: 'Priya (Admin)', email: 'admin@syncboard.dev', role: 'Admin' },
    { id: crypto.randomUUID(), name: 'Rahul (Member)', email: 'member@syncboard.dev', role: 'Member' },
    { id: crypto.randomUUID(), name: 'Neha (Viewer)', email: 'viewer@syncboard.dev', role: 'Viewer' },
  ];

  const workspaceId = crypto.randomUUID();
  const boardId = crypto.randomUUID();
  const todoId = crypto.randomUUID();
  const doingId = crypto.randomUUID();
  const doneId = crypto.randomUUID();

  for (const u of users) {
    db.prepare('INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(u.id, u.name, u.email, passwordHash, now);
  }

  db.prepare('INSERT INTO workspaces (id, name, owner_id, created_at) VALUES (?, ?, ?, ?)')
    .run(workspaceId, 'Product Engineering', users[0].id, now);

  for (const u of users) {
    db.prepare('INSERT INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)')
      .run(workspaceId, u.id, u.role, now);
  }

  db.prepare('INSERT INTO boards (id, workspace_id, title, created_at) VALUES (?, ?, ?, ?)')
    .run(boardId, workspaceId, 'Q4 Release Roadmap', now);

  db.prepare('INSERT INTO lists (id, board_id, title, position) VALUES (?, ?, ?, ?)').run(todoId, boardId, 'To Do', 1000);
  db.prepare('INSERT INTO lists (id, board_id, title, position) VALUES (?, ?, ?, ?)').run(doingId, boardId, 'In Progress', 2000);
  db.prepare('INSERT INTO lists (id, board_id, title, position) VALUES (?, ?, ?, ?)').run(doneId, boardId, 'Done', 3000);

  db.prepare(`
    INSERT INTO cards (id, list_id, board_id, title, description, assignee_id, labels, due_date, checklist, position, is_archived, version, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)
  `).run(
    crypto.randomUUID(), todoId, boardId,
    'Implement RBAC Security Audit',
    'Verify server-side 403 enforcement for Viewer role.',
    users[2].id, JSON.stringify(['Security', 'Urgent']), now + 12 * 3600 * 1000,
    JSON.stringify([{ id: '1', text: 'Check 403 on Viewer write', done: true }, { id: '2', text: 'Verify invite expiry', done: false }]),
    1000, now
  );

  db.prepare(`
    INSERT INTO cards (id, list_id, board_id, title, description, assignee_id, labels, due_date, checklist, position, is_archived, version, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)
  `).run(
    crypto.randomUUID(), doingId, boardId,
    'Real-Time Socket Synchronization',
    'Sub-second board sync and presence indicators.',
    users[1].id, JSON.stringify(['Backend', 'Realtime']), null,
    JSON.stringify([{ id: '1', text: 'Socket rooms setup', done: true }]),
    1000, now
  );
}
