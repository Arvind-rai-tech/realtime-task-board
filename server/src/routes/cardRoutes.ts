import { Router, Response } from 'express';
import crypto from 'crypto';
import db from '../db';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { Server } from 'socket.io';

export function createCardRouter(io: Server) {
  const router = Router();

  function getBoardMemberRole(boardId: string, userId: string) {
    return db.prepare(`
      SELECT wm.role, b.workspace_id
      FROM boards b
      JOIN workspace_members wm ON b.workspace_id = wm.workspace_id
      WHERE b.id = ? AND wm.user_id = ?
    `).get(boardId, userId) as { role: 'Owner' | 'Admin' | 'Member' | 'Viewer'; workspace_id: string } | undefined;
  }

  function logActivity(boardId: string, userId: string, action: string, details: string, cardId: string, prev: any, next: any) {
    db.prepare(`
      INSERT INTO activity_logs (id, board_id, card_id, user_id, action, details, previous_state, new_state, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), boardId, cardId, userId, action, details, prev ? JSON.stringify(prev) : null, next ? JSON.stringify(next) : null, Date.now());
  }

  router.post('/:boardId/cards', authenticateToken, (req: AuthRequest, res: Response) => {
    const boardId = String(req.params.boardId);
    const { listId, title, description = '', assigneeId = null, labels = [], dueDate = null, position } = req.body;
    const access = getBoardMemberRole(boardId, req.user!.userId);
    if (!access || access.role === 'Viewer') return res.status(403).json({ error: 'Viewers cannot create cards' });

    const id = crypto.randomUUID();
    const pos = position ?? Date.now();
    const now = Date.now();
    const newCard = { id, list_id: listId, board_id: boardId, title, description, assignee_id: assigneeId, labels: JSON.stringify(labels), due_date: dueDate, checklist: '[]', position: pos, is_archived: 0, version: 1, updated_at: now };

    db.prepare('INSERT INTO cards (id, list_id, board_id, title, description, assignee_id, labels, due_date, checklist, position, is_archived, version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)').run(id, listId, boardId, title, description, assigneeId, newCard.labels, dueDate, '[]', pos, now);
    logActivity(boardId, req.user!.userId, 'created_card', `Created card "${title}"`, id, null, newCard);

    if (assigneeId && assigneeId !== req.user!.userId) {
      const notifId = crypto.randomUUID();
      db.prepare('INSERT INTO notifications (id, user_id, board_id, card_id, message, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(notifId, assigneeId, boardId, id, `You were assigned to "${title}"`, now);
      io.to(`user:${assigneeId}`).emit('notification', { id: notifId, boardId, cardId: id, message: `You were assigned to "${title}"`, createdAt: now });
    }

    io.to(`board:${boardId}`).emit('board-synced', { boardId });
    res.status(201).json(newCard);
  });

  router.patch('/cards/:cardId', authenticateToken, (req: AuthRequest, res: Response) => {
    const cardId = String(req.params.cardId);
    const existing = db.prepare('SELECT * FROM cards WHERE id = ?').get(cardId) as any;
    if (!existing) return res.status(404).json({ error: 'Card not found' });

    const access = getBoardMemberRole(existing.board_id, req.user!.userId);
    if (!access || access.role === 'Viewer') return res.status(403).json({ error: 'Viewers cannot edit cards' });

    if (req.body.expectedVersion !== undefined && !req.body.forceOverwrite && existing.version !== req.body.expectedVersion) {
      return res.status(409).json({ error: 'Conflict detected', serverCard: existing });
    }

    const updated = {
      ...existing,
      list_id: req.body.list_id ?? existing.list_id,
      title: req.body.title ?? existing.title,
      description: req.body.description ?? existing.description,
      assignee_id: req.body.assignee_id !== undefined ? req.body.assignee_id : existing.assignee_id,
      labels: req.body.labels !== undefined ? JSON.stringify(req.body.labels) : existing.labels,
      due_date: req.body.due_date !== undefined ? req.body.due_date : existing.due_date,
      checklist: req.body.checklist !== undefined ? JSON.stringify(req.body.checklist) : existing.checklist,
      position: req.body.position ?? existing.position,
      is_archived: req.body.is_archived !== undefined ? (req.body.is_archived ? 1 : 0) : existing.is_archived,
      version: existing.version + 1,
      updated_at: Date.now()
    };

    db.prepare('UPDATE cards SET list_id = ?, title = ?, description = ?, assignee_id = ?, labels = ?, due_date = ?, checklist = ?, position = ?, is_archived = ?, version = ?, updated_at = ? WHERE id = ?').run(updated.list_id, updated.title, updated.description, updated.assignee_id, updated.labels, updated.due_date, updated.checklist, updated.position, updated.is_archived, updated.version, updated.updated_at, cardId);
    logActivity(existing.board_id, req.user!.userId, existing.list_id !== updated.list_id ? 'moved_card' : 'updated_card', `Updated "${updated.title}"`, cardId, existing, updated);

    io.to(`board:${existing.board_id}`).emit('board-synced', { boardId: existing.board_id });
    res.json(updated);
  });

  router.delete('/cards/:cardId', authenticateToken, (req: AuthRequest, res: Response) => {
    const cardId = String(req.params.cardId);
    const existing = db.prepare('SELECT * FROM cards WHERE id = ?').get(cardId) as any;
    if (!existing) return res.status(404).json({ error: 'Card not found' });

    const access = getBoardMemberRole(existing.board_id, req.user!.userId);
    if (!access || access.role === 'Viewer') return res.status(403).json({ error: 'Permission denied' });

    db.prepare('DELETE FROM cards WHERE id = ?').run(cardId);
    logActivity(existing.board_id, req.user!.userId, 'deleted_card', `Deleted "${existing.title}"`, cardId, existing, null);
    io.to(`board:${existing.board_id}`).emit('board-synced', { boardId: existing.board_id });
    res.json({ deleted: true });
  });

  return router;
}
