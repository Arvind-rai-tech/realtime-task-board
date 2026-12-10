import { useState } from 'react';
import type { Board, PresenceUser, NotificationItem } from '../types';
import { Search, Undo2, Bell, Sun, Moon, Wifi, WifiOff, RefreshCw, Archive, Pencil, Check } from 'lucide-react';

interface Props {
  workspaceName: string;
  board: Board | null;
  role: string;
  connectionStatus: 'online' | 'offline' | 'reconnecting' | 'syncing';
  pendingOfflineCount: number;
  presence: PresenceUser[];
  notifications: NotificationItem[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  filterAssignee: string;
  onFilterAssigneeChange: (val: string) => void;
  filterLabel: string;
  onFilterLabelChange: (val: string) => void;
  filterDueSoon: boolean;
  onFilterDueSoonChange: (val: boolean) => void;
  members: Array<{ id: string; name: string }>;
  allLabels: string[];
  showArchivedCards: boolean;
  onToggleArchivedCards: () => void;
  onUndo: () => void;
  onRenameBoard: (newTitle: string) => void;
  showHistory: boolean;
  onToggleHistory: () => void;
  darkMode: boolean;
  onToggleTheme: () => void;
}

export default function BoardHeader(props: Props) {
  const {
    workspaceName, board, role, connectionStatus, pendingOfflineCount, presence, notifications,
    searchQuery, onSearchChange, filterAssignee, onFilterAssigneeChange,
    filterLabel, onFilterLabelChange, filterDueSoon, onFilterDueSoonChange,
    members, allLabels, showArchivedCards, onToggleArchivedCards,
    onUndo, onRenameBoard, showHistory, onToggleHistory, darkMode, onToggleTheme
  } = props;

  const [showNotifs, setShowNotifs] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  const statusBadge = {
    online: { label: 'Online', color: 'bg-emerald-500/15 text-emerald-500', icon: <Wifi className="w-3.5 h-3.5" /> },
    offline: { label: `Offline (${pendingOfflineCount})`, color: 'bg-red-500/15 text-red-500', icon: <WifiOff className="w-3.5 h-3.5" /> },
    reconnecting: { label: 'Reconnecting', color: 'bg-amber-500/15 text-amber-500', icon: <RefreshCw className="w-3.5 h-3.5 animate-spin" /> },
    syncing: { label: 'Syncing', color: 'bg-indigo-500/15 text-indigo-500', icon: <RefreshCw className="w-3.5 h-3.5 animate-spin" /> }
  }[connectionStatus];

  return (
    <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2.5">
        <div>
          <div className="text-[11px] text-slate-400">{workspaceName}</div>
          <div className="flex items-center gap-1.5">
            {editingTitle && board ? (
              <div className="flex items-center gap-1">
                <input
                  value={titleDraft}
                  onChange={e => setTitleDraft(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && titleDraft.trim()) { onRenameBoard(titleDraft.trim()); setEditingTitle(false); } }}
                  className="px-2 py-0.5 text-sm font-bold rounded bg-slate-100 dark:bg-slate-800 border border-indigo-500"
                  autoFocus
                />
                <button onClick={() => { if (titleDraft.trim()) onRenameBoard(titleDraft.trim()); setEditingTitle(false); }} className="p-1 text-emerald-500">
                  <Check className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                <h1 className="text-base font-bold">{board?.title || 'Select a Board'}</h1>
                {board && role !== 'Viewer' && (
                  <button onClick={() => { setTitleDraft(board.title); setEditingTitle(true); }} className="p-1 text-slate-400 hover:text-indigo-500" title="Rename Board">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400">{role}</span>
          </div>
        </div>

        <div className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${statusBadge.color}`}>
          {statusBadge.icon}
          <span>{statusBadge.label}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
          <input value={searchQuery} onChange={e => onSearchChange(e.target.value)} placeholder="Search..." className="pl-7 pr-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs w-36" />
        </div>

        <select value={filterAssignee} onChange={e => onFilterAssigneeChange(e.target.value)} className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
          <option value="">Assignees</option>
          {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>

        <select value={filterLabel} onChange={e => onFilterLabelChange(e.target.value)} className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
          <option value="">Labels</option>
          {allLabels.map(l => <option key={l} value={l}>{l}</option>)}
        </select>

        <button onClick={() => onFilterDueSoonChange(!filterDueSoon)} className={`px-2 py-1 rounded-lg text-xs border ${filterDueSoon ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'}`}>
          Due 24h
        </button>

        <button onClick={onToggleArchivedCards} className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs border ${showArchivedCards ? 'bg-amber-500/20 border-amber-500 text-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'}`}>
          <Archive className="w-3.5 h-3.5" />
          <span>{showArchivedCards ? 'Archived' : 'Active'}</span>
        </button>

        {role !== 'Viewer' && (
          <button onClick={onUndo} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium">
            <Undo2 className="w-3.5 h-3.5" /> Undo
          </button>
        )}

        <button onClick={onToggleHistory} className={`px-2 py-1 rounded-lg text-xs border ${showHistory ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'}`}>
          History
        </button>

        <div className="flex -space-x-1.5 px-1">
          {presence.map(p => (
            <div key={p.socketId} className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-slate-900" title={p.name}>
              {p.name.charAt(0).toUpperCase()}
            </div>
          ))}
        </div>

        <div className="relative">
          <button onClick={() => setShowNotifs(!showNotifs)} className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 relative">
            <Bell className="w-4 h-4" />
            {notifications.length > 0 && <span className="w-2 h-2 rounded-full bg-red-500 absolute top-1 right-1" />}
          </button>
          {showNotifs && (
            <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-3 z-40 max-h-60 overflow-y-auto">
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs font-semibold">Notifications</span>
                <button onClick={() => setShowNotifs(false)} className="text-xs text-slate-400">×</button>
              </div>
              {notifications.length === 0 ? <div className="text-xs text-slate-400">No notifications</div> : notifications.map(n => <div key={n.id} className="text-xs p-2 mb-1 rounded bg-slate-50 dark:bg-slate-800">{n.message}</div>)}
            </div>
          )}
        </div>

        <button onClick={onToggleTheme} className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800">
          {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
        </button>
      </div>
    </header>
  );
}
