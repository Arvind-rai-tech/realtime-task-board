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
    `).get(boardId, userId) as { role: string; workspace_id: string } | undefined;
  }

  router.post('/:boardId/cards', authenticateToken, (req: AuthRequest, res: Response) => {
    const boardId = String(req.params.boardId);
    const { listId, title, description = '', assigneeId = null, labels = [], dueDate = null, checklist = [], position } = req.body;

    const access = getBoardMemberRole(boardId, req.user!.userId);
    if (!access || access.role === 'Viewer') return res.status(403).json({ error: 'Viewers cannot create cards' });
    if (!title || typeof title !== 'string' || !title.trim()) return res.status(400).json({ error: 'Card title is required' });

    const validList = db.prepare('SELECT id FROM lists WHERE id = ? AND board_id = ?').get(listId, boardId);
    if (!validList) return res.status(400).json({ error: 'Invalid listId: list does not belong to this board' });

    if (assigneeId) {
      const validAssignee = db.prepare('SELECT user_id FROM workspace_members WHERE workspace_id = ? AND user_id = ?').get(access.workspace_id, assigneeId);
      if (!validAssignee) return res.status(400).json({ error: 'Assignee must belong to this workspace' });
    }

    const id = crypto.randomUUID();
    const now = Date.now();
    const cardPos = typeof position === 'number' ? position : now;

    db.prepare(`
      INSERT INTO cards (id, list_id, board_id, title, description, assignee_id, labels, due_date, checklist, position, is_archived, version, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)
    `).run(id, listId, boardId, title.trim(), description, assigneeId, JSON.stringify(labels), dueDate, JSON.stringify(checklist), cardPos, now);

    db.prepare('INSERT INTO activity_logs (id, board_id, card_id, user_id, action, details, previous_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(crypto.randomUUID(), boardId, id, req.user!.userId, 'created_card', `Created card "${title.trim()}"`, null, now);

    if (assigneeId && assigneeId !== req.user!.userId) {
      const notifId = crypto.randomUUID();
      db.prepare('INSERT INTO notifications (id, user_id, board_id, card_id, message, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(notifId, assigneeId, boardId, id, `You were assigned to "${title.trim()}"`, now);
      io.to(`user:${assigneeId}`).emit('notification', { id: notifId, boardId, cardId: id, message: `You were assigned to "${title.trim()}"`, createdAt: now });
    }

    const created = db.prepare('SELECT * FROM cards WHERE id = ?').get(id);
    io.to(`board:${boardId}`).emit('board-synced', { boardId });
    res.status(201).json(created);
  });

  router.patch('/cards/:cardId', authenticateToken, (req: AuthRequest, res: Response) => {
    const cardId = String(req.params.cardId);
    const card = db.prepare('SELECT * FROM cards WHERE id = ?').get(cardId) as any;
    if (!card) return res.status(404).json({ error: 'Card not found' });

    const access = getBoardMemberRole(card.board_id, req.user!.userId);
    if (!access || access.role === 'Viewer') return res.status(403).json({ error: 'Viewers cannot edit cards' });

    const { title, description, assignee_id, labels, due_date, checklist, list_id, position, is_archived, expectedVersion, forceOverwrite } = req.body;

    if (title !== undefined && (typeof title !== 'string' || !title.trim())) {
      return res.status(400).json({ error: 'Card title cannot be empty' });
    }

    if (list_id !== undefined) {
      const validList = db.prepare('SELECT id FROM lists WHERE id = ? AND board_id = ?').get(list_id, card.board_id);
      if (!validList) return res.status(400).json({ error: 'Target list does not belong to this board' });
    }

    if (assignee_id) {
      const validAssignee = db.prepare('SELECT user_id FROM workspace_members WHERE workspace_id = ? AND user_id = ?').get(access.workspace_id, assignee_id);
      if (!validAssignee) return res.status(400).json({ error: 'Assignee must belong to this workspace' });
    }

    // Strict Optimistic Concurrency Control: prevent silent overwrites
        if (expectedVersion === undefined || isNaN(Number(expectedVersion))) {
      return res.status(400).json({ error: 'expectedVersion is required for card updates' });
    }
    if (!forceOverwrite && Number(expectedVersion) !== card.version) {
      return res.status(409).json({
        error: 'Conflict detected: card was modified by another user',
        serverCard: card
      });
    }


    const nextTitle = title !== undefined ? title.trim() : card.title;
    const nextDesc = description !== undefined ? description : card.description;
    const nextAssignee = assignee_id !== undefined ? assignee_id : card.assignee_id;
    const nextLabels = labels !== undefined ? (typeof labels === 'string' ? labels : JSON.stringify(labels)) : card.labels;
    const nextDue = due_date !== undefined ? due_date : card.due_date;
    const nextChecklist = checklist !== undefined ? (typeof checklist === 'string' ? checklist : JSON.stringify(checklist)) : card.checklist;
    const nextListId = list_id !== undefined ? list_id : card.list_id;
    const nextPos = position !== undefined ? position : card.position;
    const nextArchived = is_archived !== undefined ? is_archived : card.is_archived;
    const nextVersion = card.version + 1;
    const now = Date.now();

    const updateTx = db.transaction(() => {
      db.prepare(`
        UPDATE cards
        SET title = ?, description = ?, assignee_id = ?, labels = ?, due_date = ?, checklist = ?, list_id = ?, position = ?, is_archived = ?, version = ?, updated_at = ?
        WHERE id = ?
      `).run(nextTitle, nextDesc, nextAssignee, nextLabels, nextDue, nextChecklist, nextListId, nextPos, nextArchived, nextVersion, now, cardId);

      const actionType = list_id !== undefined && list_id !== card.list_id ? 'moved_card' : 'updated_card';
      db.prepare('INSERT INTO activity_logs (id, board_id, card_id, user_id, action, details, previous_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(crypto.randomUUID(), card.board_id, cardId, req.user!.userId, actionType, `Updated "${nextTitle}"`, JSON.stringify(card), now);

      // Notify new assignee when reassigned on an existing card
      if (nextAssignee && nextAssignee !== card.assignee_id && nextAssignee !== req.user!.userId) {
        const notifId = crypto.randomUUID();
        db.prepare('INSERT INTO notifications (id, user_id, board_id, card_id, message, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(notifId, nextAssignee, card.board_id, cardId, `You were assigned to "${nextTitle}"`, now);
        io.to(`user:${nextAssignee}`).emit('notification', { id: notifId, boardId: card.board_id, cardId, message: `You were assigned to "${nextTitle}"`, createdAt: now });
      }
    });

    updateTx();
    const updated = db.prepare('SELECT * FROM cards WHERE id = ?').get(cardId);
    io.to(`board:${card.board_id}`).emit('board-synced', { boardId: card.board_id });
    res.json(updated);
  });

  router.delete('/cards/:cardId', authenticateToken, (req: AuthRequest, res: Response) => {
    const cardId = String(req.params.cardId);
    const card = db.prepare('SELECT * FROM cards WHERE id = ?').get(cardId) as any;
    if (!card) return res.status(404).json({ error: 'Card not found' });

    const access = getBoardMemberRole(card.board_id, req.user!.userId);
    if (!access || access.role === 'Viewer') return res.status(403).json({ error: 'Viewers cannot delete cards' });

    db.prepare('DELETE FROM cards WHERE id = ?').run(cardId);
    db.prepare('INSERT INTO activity_logs (id, board_id, card_id, user_id, action, details, previous_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(crypto.randomUUID(), card.board_id, cardId, req.user!.userId, 'deleted_card', `Deleted "${card.title}"`, JSON.stringify(card), Date.now());

    io.to(`board:${card.board_id}`).emit('board-synced', { boardId: card.board_id });
    res.json({ deleted: true });
  });

  return router;
}
