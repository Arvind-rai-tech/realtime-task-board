import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import db from '../db';

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is required');
}


interface ActiveUser {
  socketId: string;
  userId: string;
  name: string;
  editingCardId: string | null;
}

const boardPresence = new Map<string, Map<string, ActiveUser>>();

export function setupSocketHandlers(io: Server) {
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));
    try {
      const decoded = jwt.verify(token, JWT_SECRET!);
      if (
        typeof decoded === 'string' ||
        typeof decoded.userId !== 'string' ||
        typeof decoded.email !== 'string'
      ) {
        return next(new Error('Invalid token'));
      }
      (socket as any).user = decoded;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const userId = (socket as any).user.userId;
    const userRecord = db.prepare('SELECT id, name FROM users WHERE id = ?').get(userId) as { id: string; name: string } | undefined;
    const userName = userRecord?.name || 'User';

    socket.join(`user:${userId}`);
    let currentBoardId: string | null = null;

     function broadcastPresence(boardId: string) {
      const usersMap = boardPresence.get(boardId);
      const uniqueByUser = new Map<string, ActiveUser>();
      usersMap?.forEach((u) => uniqueByUser.set(u.userId, u));
      io.to(`board:${boardId}`).emit('presence-update', Array.from(uniqueByUser.values()));
    }

    socket.on('join-board', (boardId: string) => {
      const member = db.prepare(`
        SELECT wm.role FROM boards b
        JOIN workspace_members wm ON b.workspace_id = wm.workspace_id
        WHERE b.id = ? AND wm.user_id = ?
      `).get(boardId, userId);

      if (!member) return;

      if (currentBoardId && boardPresence.has(currentBoardId)) {
        boardPresence.get(currentBoardId)!.delete(socket.id);
        socket.leave(`board:${currentBoardId}`);
        broadcastPresence(currentBoardId);
      }

      currentBoardId = boardId;
      socket.join(`board:${boardId}`);

      if (!boardPresence.has(boardId)) {
        boardPresence.set(boardId, new Map());
      }
      boardPresence.get(boardId)!.set(socket.id, {
        socketId: socket.id,
        userId,
        name: userName,
        editingCardId: null
      });

      broadcastPresence(boardId);
    });

    socket.on('editing-card', ({ boardId, cardId }: { boardId: string; cardId: string | null }) => {
      const usersMap = boardPresence.get(boardId);
      if (usersMap && usersMap.has(socket.id)) {
        const entry = usersMap.get(socket.id)!;
        entry.editingCardId = cardId;
        broadcastPresence(boardId);
      }
    });

    socket.on('disconnect', () => {
      if (currentBoardId && boardPresence.has(currentBoardId)) {
        boardPresence.get(currentBoardId)!.delete(socket.id);
        broadcastPresence(currentBoardId);
      }
    });
  });
}
