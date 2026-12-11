import { useState, useEffect, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { API_URL, apiFetch, getToken, getOfflineQueue, enqueueOfflineAction, removeOfflineAction } from './api';
import type { User, Workspace, WorkspaceMember, Board, BoardList, Card, ActivityLog, NotificationItem, PresenceUser } from './types';

export interface ConflictItem {
  cardId: string;
  localUpdates: any;
  serverCard: Card;
}

export function useBoardSync(user: User | null) {
  const [connectionStatus, setConnectionStatus] = useState<'online' | 'offline' | 'reconnecting' | 'syncing'>('online');
  const [pendingOfflineCount, setPendingOfflineCount] = useState(() => getOfflineQueue().length);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [currentWorkspace, setCurrentWorkspace] = useState<Workspace | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [boards, setBoards] = useState<Board[]>([]);
  const [currentBoardId, setCurrentBoardId] = useState<string | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [lists, setLists] = useState<BoardList[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [role, setRole] = useState<string>('Member');
  const [presence, setPresence] = useState<PresenceUser[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const currentBoardIdRef = useRef<string | null>(null);
  const isSyncingRef = useRef(false);
  currentBoardIdRef.current = currentBoardId;

  const conflictInfo = conflicts[0] || null;
  const dismissFirstConflict = useCallback(() => setConflicts(prev => prev.slice(1)), []);

  const loadBoardData = useCallback(async (boardId: string) => {
    try {
      const data = await apiFetch(`/api/boards/${boardId}/full`);
      setBoard(data.board); setLists(data.lists); setCards(data.cards); setActivities(data.activities); setRole(data.role);
    } catch {}
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    if (isSyncingRef.current) return;
    const queue = getOfflineQueue();
    if (queue.length === 0) return;

    isSyncingRef.current = true;
    setConnectionStatus('syncing');
    try {
      for (const item of queue) {
        try {
          await apiFetch(item.url, { method: item.method, body: item.body ? JSON.stringify(item.body) : undefined });
          removeOfflineAction(item.id);
        } catch (err: any) {
          if (err.status === 409 && err.data?.serverCard) {
            removeOfflineAction(item.id);
            setConflicts(prev => [...prev, { cardId: err.data.serverCard.id, localUpdates: item.body, serverCard: err.data.serverCard }]);
          } else if (!err.status) {
            setConnectionStatus('offline');
            setPendingOfflineCount(getOfflineQueue().length);
            return;
          } else {
            removeOfflineAction(item.id);
          }
        }
      }
      setPendingOfflineCount(getOfflineQueue().length);
      setConnectionStatus('online');
      if (currentBoardIdRef.current) loadBoardData(currentBoardIdRef.current);
    } finally {
      isSyncingRef.current = false;
    }
  }, [loadBoardData]);

  useEffect(() => {
    const onOnline = () => {
      setConnectionStatus('online');
      syncOfflineQueue();
      if (currentBoardIdRef.current) {
        socketRef.current?.emit('join-board', currentBoardIdRef.current);
        loadBoardData(currentBoardIdRef.current);
      }
    };
    const onOffline = () => setConnectionStatus('offline');
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    if (!navigator.onLine) setConnectionStatus('offline');
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, [syncOfflineQueue, loadBoardData]);

  useEffect(() => {
    if (!user) return;
    const socket = io(API_URL, { auth: { token: getToken() }, reconnection: true });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnectionStatus('online');
      syncOfflineQueue();
      if (currentBoardIdRef.current) {
        socket.emit('join-board', currentBoardIdRef.current);
        loadBoardData(currentBoardIdRef.current);
      }
    });
    socket.on('disconnect', () => setConnectionStatus(navigator.onLine ? 'reconnecting' : 'offline'));
    socket.on('board-synced', ({ boardId }: { boardId: string }) => loadBoardData(boardId));
    socket.on('presence-update', setPresence);
    socket.on('notification', (n: NotificationItem) => setNotifications(prev => [n, ...prev]));
    socket.on('removed-from-workspace', ({ workspaceId }: { workspaceId: string }) => {
      alert('Your access was removed by an Admin.');
      setWorkspaces(prev => prev.filter(w => w.id !== workspaceId));
      setCurrentWorkspace(prev => (prev?.id === workspaceId ? null : prev));
      setCurrentBoardId(null);
      setBoard(null);
    });
    socket.on('role-updated', ({ role: r }: { role: string }) => setRole(r));

    return () => { socket.disconnect(); };
  }, [user?.id, syncOfflineQueue, loadBoardData]);

  useEffect(() => {
    if (!user) {
      setWorkspaces([]); setCurrentWorkspace(null); setBoards([]); setCurrentBoardId(null); setBoard(null); setMembers([]);
      return;
    }
    setCurrentWorkspace(null);
    setCurrentBoardId(null);
    apiFetch('/api/workspaces').then((ws: Workspace[]) => {
      setWorkspaces(ws);
      if (ws.length > 0) setCurrentWorkspace(ws[0]);
    }).catch(() => {});
    apiFetch('/api/boards/notifications/me').then(setNotifications).catch(() => {});
  }, [user?.id]);

  useEffect(() => {
    if (!currentWorkspace) return;
    apiFetch(`/api/workspaces/${currentWorkspace.id}/members`).then(setMembers).catch(() => {});
    apiFetch(`/api/boards/workspace/${currentWorkspace.id}`).then((b: Board[]) => {
      setBoards(b);
      const active = b.find(x => x.is_archived === 0);
      if (active) setCurrentBoardId(active.id);
    }).catch(() => {});
  }, [currentWorkspace]);

  useEffect(() => {
    if (currentBoardId) {
      loadBoardData(currentBoardId);
      socketRef.current?.emit('join-board', currentBoardId);
    }
  }, [currentBoardId, loadBoardData]);

  async function mutateWithOffline(url: string, method: 'POST' | 'PATCH' | 'DELETE', body?: any) {
    if (!navigator.onLine || connectionStatus === 'offline') {
      enqueueOfflineAction({ url, method, body });
      setPendingOfflineCount(getOfflineQueue().length);
      return;
    }
    try {
      await apiFetch(url, { method, body: body ? JSON.stringify(body) : undefined });
      if (currentBoardIdRef.current) loadBoardData(currentBoardIdRef.current);
    } catch (err: any) {
      if (err.status === 409 && err.data?.serverCard) {
        setConflicts(prev => [...prev, { cardId: err.data.serverCard.id, localUpdates: body, serverCard: err.data.serverCard }]);
      } else if (!err.status) {
        enqueueOfflineAction({ url, method, body });
        setPendingOfflineCount(getOfflineQueue().length);
        setConnectionStatus('offline');
      } else {
        alert(err.message);
      }
    }
  }

  return {
    connectionStatus, pendingOfflineCount, workspaces, setWorkspaces, currentWorkspace, setCurrentWorkspace,
    members, setMembers, boards, setBoards, currentBoardId, setCurrentBoardId, board, lists, cards,
    activities, role, presence, notifications, conflictInfo, conflicts, dismissFirstConflict, socketRef, loadBoardData, mutateWithOffline
  };
}
