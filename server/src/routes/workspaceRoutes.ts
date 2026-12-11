import { Router, Response } from 'express';
import crypto from 'crypto';
import db from '../db';
import { authenticateToken, requireRole, AuthRequest } from '../middleware/auth';
import { Server } from 'socket.io';
import { revokeUserWorkspaceSockets } from '../socket/socketHandler';

export function createWorkspaceRouter(io: Server) {
  const router = Router();

  router.post('/', authenticateToken, (req: AuthRequest, res: Response) => {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (!name) return res.status(400).json({ error: 'Workspace name is required' });

    const workspaceId = crypto.randomUUID();
    const userId = req.user!.userId;
    const now = Date.now();

    const createTx = db.transaction(() => {
      db.prepare('INSERT INTO workspaces (id, name, owner_id, created_at) VALUES (?, ?, ?, ?)').run(workspaceId, name, userId, now);
      db.prepare('INSERT INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)').run(workspaceId, userId, 'Owner', now);

      const boardId = crypto.randomUUID();
      db.prepare('INSERT INTO boards (id, workspace_id, title, created_at) VALUES (?, ?, ?, ?)').run(boardId, workspaceId, 'Main Project Board', now);

      const defaultLists = ['To Do', 'In Progress', 'Done'];
      defaultLists.forEach((title, idx) => {
        db.prepare('INSERT INTO lists (id, board_id, title, position) VALUES (?, ?, ?, ?)').run(crypto.randomUUID(), boardId, title, (idx + 1) * 1000);
      });

      return boardId;
    });

    const defaultBoardId = createTx();
    res.status(201).json({ id: workspaceId, name, role: 'Owner', defaultBoardId });
  });

  router.get('/', authenticateToken, (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const workspaces = db.prepare(`
      SELECT w.*, wm.role
      FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = ?
      ORDER BY w.created_at DESC
    `).all(userId);
    res.json(workspaces);
  });

  router.get('/:workspaceId/members', authenticateToken, requireRole(['Owner', 'Admin', 'Member', 'Viewer']), (req: AuthRequest, res: Response) => {
    const workspaceId = String(req.params.workspaceId);
    const members = db.prepare(`
      SELECT u.id, u.name, u.email, wm.role, wm.joined_at
      FROM workspace_members wm
      JOIN users u ON wm.user_id = u.id
      WHERE wm.workspace_id = ?
    `).all(workspaceId);
    res.json(members);
  });

  router.post('/:workspaceId/invites', authenticateToken, requireRole(['Owner', 'Admin']), (req: AuthRequest, res: Response) => {
    const workspaceId = String(req.params.workspaceId);
    const { role = 'Member', expiresInHours = 24, maxUses = 1 } = req.body;

    if (!['Admin', 'Member', 'Viewer'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = Date.now() + Number(expiresInHours) * 60 * 60 * 1000;

    db.prepare('INSERT INTO workspace_invites (token, workspace_id, role, expires_at, created_by, max_uses, used_count) VALUES (?, ?, ?, ?, ?, ?, 0)')
      .run(token, workspaceId, role, expiresAt, req.user!.userId, Number(maxUses) || 1);

    res.status(201).json({ token, role, expiresAt, maxUses: Number(maxUses) || 1 });
  });

  router.post('/invites/:token/accept', authenticateToken, (req: AuthRequest, res: Response) => {
    const token = String(req.params.token);
    const userId = req.user!.userId;

    const invite = db.prepare('SELECT * FROM workspace_invites WHERE token = ?').get(token) as any;
    if (!invite) return res.status(404).json({ error: 'Invite link not found' });
    if (Date.now() > invite.expires_at) return res.status(410).json({ error: 'Invite link has expired' });
    if ((invite.used_count || 0) >= (invite.max_uses || 1)) return res.status(410).json({ error: 'Invite link has already been used' });

    const existing = db.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?').get(invite.workspace_id, userId);
    if (existing) {
      return res.json({ message: 'Already a member', workspaceId: invite.workspace_id });
    }

    db.prepare('INSERT INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)')
      .run(invite.workspace_id, userId, invite.role, Date.now());
    db.prepare('UPDATE workspace_invites SET used_count = COALESCE(used_count, 0) + 1 WHERE token = ?').run(token);

    res.json({ message: 'Joined workspace successfully', workspaceId: invite.workspace_id, role: invite.role });
  });

  router.patch('/:workspaceId/members/:userId', authenticateToken, requireRole(['Owner', 'Admin']), (req: AuthRequest, res: Response) => {
    const workspaceId = String(req.params.workspaceId);
    const targetUserId = String(req.params.userId);
    const { role } = req.body;

    if (!['Admin', 'Member', 'Viewer'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const requester = db.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?').get(workspaceId, req.user!.userId) as any;
    const target = db.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?').get(workspaceId, targetUserId) as any;
    if (!target) return res.status(404).json({ error: 'Member not found' });
    if (target.role === 'Owner') return res.status(403).json({ error: 'Cannot change Owner role' });
    if (requester?.role === 'Admin' && target.role === 'Admin') {
      return res.status(403).json({ error: 'Admins cannot modify other Admins' });
    }

    db.prepare('UPDATE workspace_members SET role = ? WHERE workspace_id = ? AND user_id = ?')
      .run(role, workspaceId, targetUserId);

    io.to(`user:${targetUserId}`).emit('role-updated', { workspaceId, role });
    res.json({ userId: targetUserId, role });
  });

  router.delete('/:workspaceId/members/:userId', authenticateToken, requireRole(['Owner', 'Admin']), async (req: AuthRequest, res: Response) => {
    const workspaceId = String(req.params.workspaceId);
    const targetUserId = String(req.params.userId);

    const requester = db.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?').get(workspaceId, req.user!.userId) as any;
    const target = db.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?').get(workspaceId, targetUserId) as any;
    if (!target) return res.status(404).json({ error: 'Member not found' });
    if (target.role === 'Owner') return res.status(403).json({ error: 'Cannot remove Workspace Owner' });
    if (requester?.role === 'Admin' && target.role === 'Admin') {
      return res.status(403).json({ error: 'Admins cannot remove other Admins' });
    }

    db.prepare('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?')
      .run(workspaceId, targetUserId);

    const boards = db.prepare('SELECT id FROM boards WHERE workspace_id = ?').all(workspaceId) as Array<{ id: string }>;
    await revokeUserWorkspaceSockets(io, targetUserId, boards.map(b => b.id));
    io.to(`user:${targetUserId}`).emit('removed-from-workspace', { workspaceId });

    res.json({ removed: true, userId: targetUserId });
  });

  return router;
}
