import { Router, Response } from 'express';
import crypto from 'crypto';
import db from '../db';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { Server } from 'socket.io';

export function createCardExtrasRouter(io: Server) {
  const router = Router();

  function getBoardMemberRole(boardId: string, userId: string) {
    return db.prepare(`
      SELECT wm.role, b.workspace_id
      FROM boards b
      JOIN workspace_members wm ON b.workspace_id = wm.workspace_id
      WHERE b.id = ? AND wm.user_id = ?
    `).get(boardId, userId) as { role: string; workspace_id: string } | undefined;
  }

  router.get('/cards/:cardId/comments', authenticateToken, (req: AuthRequest, res: Response) => {
    const cardId = String(req.params.cardId);
    const card = db.prepare('SELECT board_id FROM cards WHERE id = ?').get(cardId) as any;
    if (!card) return res.status(404).json({ error: 'Card not found' });

    const access = getBoardMemberRole(card.board_id, req.user!.userId);
    if (!access) return res.status(403).json({ error: 'Unauthorized: Not a member of this workspace' });

    const comments = db.prepare('SELECT c.*, u.name as user_name FROM comments c JOIN users u ON c.user_id = u.id WHERE c.card_id = ? ORDER BY c.created_at ASC').all(cardId);
    res.json(comments);
  });

  router.post('/cards/:cardId/comments', authenticateToken, (req: AuthRequest, res: Response) => {
    const cardId = String(req.params.cardId);
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!content) return res.status(400).json({ error: 'Comment content cannot be empty' });

    const card = db.prepare('SELECT * FROM cards WHERE id = ?').get(cardId) as any;
    if (!card) return res.status(404).json({ error: 'Card not found' });

    const access = getBoardMemberRole(card.board_id, req.user!.userId);
    if (!access || access.role === 'Viewer') return res.status(403).json({ error: 'Viewers cannot comment' });

    const id = crypto.randomUUID();
    const createdAt = Date.now();
    db.prepare('INSERT INTO comments (id, card_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)').run(id, cardId, req.user!.userId, content, createdAt);

    // const mentions = content.match(/@(\w+)/g);
    // if (mentions) {
    //   const members = db.prepare('SELECT u.id, u.name FROM workspace_members wm JOIN users u ON wm.user_id = u.id WHERE wm.workspace_id = ?').all(access.workspace_id) as Array<{ id: string; name: string }>;
    //   mentions.forEach((m: string) => {
    //     const mentioned = members.find(mem => mem.name.toLowerCase().startsWith(m.slice(1).toLowerCase()));
    //     if (mentioned && mentioned.id !== req.user!.userId) {
    //       const notifId = crypto.randomUUID();
    //       db.prepare('INSERT INTO notifications (id, user_id, board_id, card_id, message, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(notifId, mentioned.id, card.board_id, cardId, `Mentioned in "${card.title}"`, createdAt);
    //       io.to(`user:${mentioned.id}`).emit('notification', { id: notifId, boardId: card.board_id, cardId, message: `Mentioned in "${card.title}"`, createdAt });
    //     }
    //   });
    // }
        const mentions = content.match(/@(\w+)/g);
    const notifiedUsers = new Set<string>();
    const members = db.prepare('SELECT u.id, u.name FROM workspace_members wm JOIN users u ON wm.user_id = u.id WHERE wm.workspace_id = ?').all(access.workspace_id) as Array<{ id: string; name: string }>;

    if (mentions) {
      mentions.forEach((m: string) => {
        const tag = m.slice(1).toLowerCase();
        const mentioned = members.find(mem => mem.name.toLowerCase().includes(tag));
        if (mentioned && mentioned.id !== req.user!.userId) {
          notifiedUsers.add(mentioned.id);
        }
      });
    }

    if (card.assignee_id && card.assignee_id !== req.user!.userId) {
      notifiedUsers.add(card.assignee_id);
    }

    notifiedUsers.forEach((targetId) => {
      const notifId = crypto.randomUUID();
      const msg = `New comment on "${card.title}"`;
      db.prepare('INSERT INTO notifications (id, user_id, board_id, card_id, message, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(notifId, targetId, card.board_id, cardId, msg, createdAt);
      io.to(`user:${targetId}`).emit('notification', { id: notifId, boardId: card.board_id, cardId, message: msg, createdAt });
    });


    io.to(`board:${card.board_id}`).emit('board-synced', { boardId: card.board_id });
    res.status(201).json({ id, card_id: cardId, user_id: req.user!.userId, content, created_at: createdAt });
  });

  router.post('/:boardId/undo', authenticateToken, (req: AuthRequest, res: Response) => {
    const boardId = String(req.params.boardId);
    const userId = req.user!.userId;
    const access = getBoardMemberRole(boardId, userId);
    if (!access || access.role === 'Viewer') return res.status(403).json({ error: 'Permission denied' });

    const lastAction = db.prepare('SELECT * FROM activity_logs WHERE board_id = ? AND user_id = ? AND is_undone = 0 AND previous_state IS NOT NULL ORDER BY created_at DESC LIMIT 1').get(boardId, userId) as any;
    if (!lastAction) return res.status(400).json({ error: 'Nothing to undo' });

    if (lastAction.card_id) {
      const newer = db.prepare('SELECT id FROM activity_logs WHERE card_id = ? AND created_at > ? AND is_undone = 0').get(lastAction.card_id, lastAction.created_at);
      if (newer) return res.status(409).json({ error: 'Cannot undo: card was changed afterward' });
    }

    const prev = JSON.parse(lastAction.previous_state);
    if (lastAction.action === 'updated_card' || lastAction.action === 'moved_card') {
      db.prepare('UPDATE cards SET list_id = ?, title = ?, description = ?, assignee_id = ?, labels = ?, due_date = ?, checklist = ?, position = ?, is_archived = ?, version = version + 1, updated_at = ? WHERE id = ?').run(prev.list_id, prev.title, prev.description, prev.assignee_id, prev.labels, prev.due_date, prev.checklist, prev.position, prev.is_archived, Date.now(), prev.id);
    } else if (lastAction.action === 'deleted_card') {
      db.prepare('INSERT INTO cards (id, list_id, board_id, title, description, assignee_id, labels, due_date, checklist, position, is_archived, version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(prev.id, prev.list_id, prev.board_id, prev.title, prev.description, prev.assignee_id, prev.labels, prev.due_date, prev.checklist, prev.position, prev.is_archived, prev.version + 1, Date.now());
    }

    db.prepare('UPDATE activity_logs SET is_undone = 1 WHERE id = ?').run(lastAction.id);
    io.to(`board:${boardId}`).emit('board-synced', { boardId });
    res.json({ undone: true });
  });

  router.get('/notifications/me', authenticateToken, (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const dueCards = db.prepare('SELECT id, board_id, title FROM cards WHERE assignee_id = ? AND is_archived = 0 AND due_date IS NOT NULL AND due_date <= ? AND due_date >= ?').all(userId, Date.now() + 86400000, Date.now() - 3600000) as any[];

    dueCards.forEach(card => {
      const exists = db.prepare('SELECT id FROM notifications WHERE user_id = ? AND card_id = ? AND message LIKE ?').get(userId, card.id, 'Due within 24h%');
      if (!exists) {
        db.prepare('INSERT INTO notifications (id, user_id, board_id, card_id, message, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(crypto.randomUUID(), userId, card.board_id, card.id, `Due within 24h: "${card.title}"`, Date.now());
      }
    });

    res.json(db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(userId));
  });

  router.patch('/notifications/:notifId/read', authenticateToken, (req: AuthRequest, res: Response) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(String(req.params.notifId), req.user!.userId);
    res.json({ ok: true });
  });

  return router;
}
