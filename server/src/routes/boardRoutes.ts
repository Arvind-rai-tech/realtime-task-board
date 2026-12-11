import { Router, Response } from 'express';
import crypto from 'crypto';
import db from '../db';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { Server } from 'socket.io';

export function createBoardRouter(io: Server) {
  const router = Router();

  function getBoardMemberRole(boardId: string, userId: string) {
    return db.prepare(`
      SELECT wm.role, b.workspace_id
      FROM boards b
      JOIN workspace_members wm ON b.workspace_id = wm.workspace_id
      WHERE b.id = ? AND wm.user_id = ?
    `).get(boardId, userId) as { role: 'Owner' | 'Admin' | 'Member' | 'Viewer'; workspace_id: string } | undefined;
  }

  router.get('/workspace/:workspaceId', authenticateToken, (req: AuthRequest, res: Response) => {
    const workspaceId = String(req.params.workspaceId);
    const member = db.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?').get(workspaceId, req.user!.userId);
    if (!member) return res.status(403).json({ error: 'Access denied' });
    res.json(db.prepare('SELECT * FROM boards WHERE workspace_id = ? ORDER BY created_at ASC').all(workspaceId));
  });

  router.post('/workspace/:workspaceId', authenticateToken, (req: AuthRequest, res: Response) => {
    const workspaceId = String(req.params.workspaceId);
    const { title } = req.body;
    const member = db.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?').get(workspaceId, req.user!.userId) as any;
    if (!member || member.role === 'Viewer') return res.status(403).json({ error: 'Viewers cannot create boards' });

    const boardId = crypto.randomUUID();
    db.prepare('INSERT INTO boards (id, workspace_id, title, created_at) VALUES (?, ?, ?, ?)').run(boardId, workspaceId, title || 'Untitled Board', Date.now());
    ['To Do', 'In Progress', 'Done'].forEach((t, i) => {
      db.prepare('INSERT INTO lists (id, board_id, title, position) VALUES (?, ?, ?, ?)').run(crypto.randomUUID(), boardId, t, (i + 1) * 1000);
    });
    res.status(201).json({ id: boardId, workspace_id: workspaceId, title: title || 'Untitled Board', is_archived: 0 });
  });

  router.get('/:boardId/full', authenticateToken, (req: AuthRequest, res: Response) => {
    const boardId = String(req.params.boardId);
    const access = getBoardMemberRole(boardId, req.user!.userId);
    if (!access) return res.status(403).json({ error: 'Access denied' });

    const board = db.prepare('SELECT * FROM boards WHERE id = ?').get(boardId);
    const lists = db.prepare('SELECT * FROM lists WHERE board_id = ? ORDER BY position ASC, id ASC').all(boardId);
    const cards = db.prepare('SELECT * FROM cards WHERE board_id = ? ORDER BY position ASC, updated_at ASC, id ASC').all(boardId);
    const activities = db.prepare('SELECT a.*, u.name as user_name FROM activity_logs a JOIN users u ON a.user_id = u.id WHERE a.board_id = ? ORDER BY a.created_at DESC LIMIT 50').all(boardId);
    res.json({ board, lists, cards, activities, role: access.role });
  });

  router.patch('/:boardId', authenticateToken, (req: AuthRequest, res: Response) => {
    const boardId = String(req.params.boardId);
    const access = getBoardMemberRole(boardId, req.user!.userId);
    if (!access || access.role === 'Viewer') return res.status(403).json({ error: 'Permission denied' });

    const board = db.prepare('SELECT * FROM boards WHERE id = ?').get(boardId) as any;
    if (!board) return res.status(404).json({ error: 'Board not found' });

    const nextTitle = req.body.title !== undefined ? req.body.title : board.title;
    const nextArchived = req.body.is_archived !== undefined ? (req.body.is_archived ? 1 : 0) : board.is_archived;
    db.prepare('UPDATE boards SET title = ?, is_archived = ? WHERE id = ?').run(nextTitle, nextArchived, boardId);
    io.to(`board:${boardId}`).emit('board-synced', { boardId });
    res.json({ ...board, title: nextTitle, is_archived: nextArchived });
  });

  router.post('/:boardId/lists', authenticateToken, (req: AuthRequest, res: Response) => {
    const boardId = String(req.params.boardId);
    const { title, position } = req.body;
    const access = getBoardMemberRole(boardId, req.user!.userId);
    if (!access || access.role === 'Viewer') return res.status(403).json({ error: 'Permission denied' });

    const id = crypto.randomUUID();
    const pos = position ?? Date.now();
    db.prepare('INSERT INTO lists (id, board_id, title, position) VALUES (?, ?, ?, ?)').run(id, boardId, title, pos);
    db.prepare('INSERT INTO activity_logs (id, board_id, user_id, action, details, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(crypto.randomUUID(), boardId, req.user!.userId, 'created_list', `Created list "${title}"`, Date.now());
    io.to(`board:${boardId}`).emit('board-synced', { boardId });
    res.status(201).json({ id, board_id: boardId, title, position: pos, is_archived: 0, version: 1 });
  });

  router.patch('/lists/:listId', authenticateToken, (req: AuthRequest, res: Response) => {
    const listId = String(req.params.listId);
    const list = db.prepare('SELECT * FROM lists WHERE id = ?').get(listId) as any;
    if (!list) return res.status(404).json({ error: 'List not found' });

    const access = getBoardMemberRole(list.board_id, req.user!.userId);
    if (!access || access.role === 'Viewer') return res.status(403).json({ error: 'Permission denied' });

    const nextTitle = req.body.title !== undefined ? req.body.title : list.title;
    const nextPos = req.body.position !== undefined ? req.body.position : list.position;
    const nextArchived = req.body.is_archived !== undefined ? (req.body.is_archived ? 1 : 0) : list.is_archived;
    db.prepare('UPDATE lists SET title = ?, position = ?, is_archived = ?, version = version + 1 WHERE id = ?').run(nextTitle, nextPos, nextArchived, listId);
    io.to(`board:${list.board_id}`).emit('board-synced', { boardId: list.board_id });
    res.json({ ...list, title: nextTitle, position: nextPos, is_archived: nextArchived });
  });

  return router;
}
