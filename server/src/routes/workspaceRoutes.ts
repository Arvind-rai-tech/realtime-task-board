import { Router, Response } from 'express';
import crypto from 'crypto';
import db from '../db';
import { authenticateToken, requireRole, AuthRequest } from '../middleware/auth';
import { Server } from 'socket.io';

export function createWorkspaceRouter(io: Server) {
  const router = Router();

  router.post('/', authenticateToken, (req: AuthRequest, res: Response) => {
    const { name } = req.body;
    const userId = req.user!.userId;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Workspace name is required' });
    }

    const workspaceId = crypto.randomUUID();
    const boardId = crypto.randomUUID();
    const now = Date.now();

    const createTx = db.transaction(() => {
      db.prepare('INSERT INTO workspaces (id, name, owner_id, created_at) VALUES (?, ?, ?, ?)')
        .run(workspaceId, name.trim(), userId, now);

      db.prepare('INSERT INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)')
        .run(workspaceId, userId, 'Owner', now);

      db.prepare('INSERT INTO boards (id, workspace_id, title, created_at) VALUES (?, ?, ?, ?)')
        .run(boardId, workspaceId, 'Main Project Board', now);

      const defaultLists = ['To Do', 'In Progress', 'Done'];
      defaultLists.forEach((title, idx) => {
        db.prepare('INSERT INTO lists (id, board_id, title, position) VALUES (?, ?, ?, ?)')
          .run(crypto.randomUUID(), boardId, title, (idx + 1) * 1000);
      });
    });

    createTx();
    res.status(201).json({ id: workspaceId, name: name.trim(), role: 'Owner', defaultBoardId: boardId });
  });

  router.get('/', authenticateToken, (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const workspaces = db.prepare(`
      SELECT w.id, w.name, w.owner_id, wm.role
      FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = ?
    `).all(userId);

    res.json(workspaces);
  });

  router.get('/:workspaceId/members', authenticateToken, requireRole(['Owner', 'Admin', 'Member', 'Viewer']), (req: AuthRequest, res: Response) => {
    const { workspaceId } = req.params;
    const members = db.prepare(`
      SELECT u.id, u.name, u.email, wm.role, wm.joined_at
      FROM workspace_members wm
      JOIN users u ON wm.user_id = u.id
      WHERE wm.workspace_id = ?
    `).all(workspaceId);

    res.json(members);
  });

  router.post('/:workspaceId/invites', authenticateToken, requireRole(['Owner', 'Admin']), (req: AuthRequest, res: Response) => {
    const { workspaceId } = req.params;
    const { role = 'Member', expiresInHours = 24 } = req.body;

    if (!['Admin', 'Member', 'Viewer'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const token = crypto.randomBytes(16).toString('hex');
    const expiresAt = Date.now() + Number(expiresInHours) * 60 * 60 * 1000;

    db.prepare('INSERT INTO workspace_invites (token, workspace_id, role, expires_at, created_by) VALUES (?, ?, ?, ?, ?)')
      .run(token, workspaceId, role, expiresAt, req.user!.userId);

    res.status(201).json({ token, role, expiresAt });
  });

  router.post('/invites/:token/accept', authenticateToken, (req: AuthRequest, res: Response) => {
    const { token } = req.params;
    const userId = req.user!.userId;

    const invite = db.prepare('SELECT * FROM workspace_invites WHERE token = ?').get(token) as any;
    if (!invite) {
      return res.status(404).json({ error: 'Invalid invite link' });
    }

    if (Date.now() > invite.expires_at) {
      return res.status(410).json({ error: 'Invite link has expired' });
    }

    const existing = db.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?')
      .get(invite.workspace_id, userId);

    if (!existing) {
      db.prepare('INSERT INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)')
        .run(invite.workspace_id, userId, invite.role, Date.now());
    }

    res.json({ workspaceId: invite.workspace_id, role: invite.role });
  });

  router.patch('/:workspaceId/members/:targetUserId', authenticateToken, requireRole(['Owner', 'Admin']), (req: AuthRequest, res: Response) => {
    const { workspaceId, targetUserId } = req.params;
    const { role } = req.body;

    if (!['Admin', 'Member', 'Viewer'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const target = db.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?')
      .get(workspaceId, targetUserId) as any;

    if (!target || target.role === 'Owner') {
      return res.status(403).json({ error: 'Cannot change Owner role' });
    }

    db.prepare('UPDATE workspace_members SET role = ? WHERE workspace_id = ? AND user_id = ?')
      .run(role, workspaceId, targetUserId);

    io.to(`user:${targetUserId}`).emit('role-updated', { workspaceId, role });
    res.json({ userId: targetUserId, role });
  });

  router.delete('/:workspaceId/members/:targetUserId', authenticateToken, requireRole(['Owner', 'Admin']), (req: AuthRequest, res: Response) => {
    const { workspaceId, targetUserId } = req.params;

    const target = db.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?')
      .get(workspaceId, targetUserId) as any;

    if (!target || target.role === 'Owner') {
      return res.status(403).json({ error: 'Cannot remove workspace Owner' });
    }

    db.prepare('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?')
      .run(workspaceId, targetUserId);

    io.to(`user:${targetUserId}`).emit('removed-from-workspace', { workspaceId });
    res.json({ removed: true, userId: targetUserId });
  });

  return router;
}
