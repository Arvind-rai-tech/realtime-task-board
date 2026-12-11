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

export async function revokeUserWorkspaceSockets(io: Server, userId: string, boardIds: string[]) {
  const sockets = await io.in(`user:${userId}`).fetchSockets();
  for (const s of sockets) {
    for (const bId of boardIds) {
      s.leave(`board:${bId}`);
      const roomUsers = boardPresence.get(bId);
      if (roomUsers) {
        roomUsers.delete(s.id);
        const uniqueByUser = new Map<string, ActiveUser>();
        roomUsers.forEach((u) => uniqueByUser.set(u.userId, u));
        io.to(`board:${bId}`).emit('presence-update', Array.from(uniqueByUser.values()));
      }
    }
  }
}

export function setupSocketHandlers(io: Server) {
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication error'));
    try {
      const decoded = jwt.verify(token, JWT_SECRET!) as { userId: string; email: string };
      (socket as any).user = decoded;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = (socket as any).user as { userId: string; email: string };
    const dbUser = db.prepare('SELECT name FROM users WHERE id = ?').get(user.userId) as { name: string } | undefined;
    const userName = dbUser?.name || user.email;

    socket.join(`user:${user.userId}`);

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
      `).get(boardId, user.userId);
      if (!member) return;
            for (const room of socket.rooms) {
        if (room.startsWith('board:') && room !== `board:${boardId}`) {
          const oldBoardId = room.replace('board:', '');
          socket.leave(room);
          if (boardPresence.get(oldBoardId)?.delete(socket.id)) {
            broadcastPresence(oldBoardId);
          }
        }
      }


      socket.join(`board:${boardId}`);
      if (!boardPresence.has(boardId)) boardPresence.set(boardId, new Map());
      boardPresence.get(boardId)!.set(socket.id, { socketId: socket.id, userId: user.userId, name: userName, editingCardId: null });
      broadcastPresence(boardId);
    });

    socket.on('editing-card', ({ boardId, cardId }: { boardId: string; cardId: string | null }) => {
      const member = db.prepare(`
        SELECT wm.role FROM boards b
        JOIN workspace_members wm ON b.workspace_id = wm.workspace_id
        WHERE b.id = ? AND wm.user_id = ?
      `).get(boardId, user.userId) as { role: string } | undefined;

      if (!member || member.role === 'Viewer') return;

      const usersMap = boardPresence.get(boardId);
      if (usersMap && usersMap.has(socket.id)) {
        const current = usersMap.get(socket.id)!;
        usersMap.set(socket.id, { ...current, editingCardId: cardId });
        broadcastPresence(boardId);
      }
    });

    socket.on('disconnect', () => {
      boardPresence.forEach((usersMap, boardId) => {
        if (usersMap.delete(socket.id)) broadcastPresence(boardId);
      });
    });
  });
}
