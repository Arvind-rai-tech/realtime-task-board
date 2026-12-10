import { useState } from 'react';
import type { User, Workspace, Board, WorkspaceMember } from '../types';
import { FolderKanban, Plus, Link2, Users, Archive, RotateCcw, Trash2, LogOut } from 'lucide-react';

interface Props {
  currentUser: User;
  workspaces: Workspace[];
  currentWorkspace: Workspace | null;
  onSelectWorkspace: (ws: Workspace) => void;
  onCreateWorkspace: (name: string) => void;
  boards: Board[];
  currentBoardId: string | null;
  onSelectBoard: (boardId: string) => void;
  onCreateBoard: (title: string) => void;
  onToggleArchiveBoard: (board: Board) => void;
  members: WorkspaceMember[];
  onCreateInvite: (role: 'Admin' | 'Member' | 'Viewer', hours: number) => Promise<string>;
  onJoinInvite: (token: string) => void;
  onChangeRole: (userId: string, role: 'Admin' | 'Member' | 'Viewer') => void;
  onRemoveMember: (userId: string) => void;
  onLogout: () => void;
}

export default function Sidebar(props: Props) {
  const {
    currentUser, workspaces, currentWorkspace, onSelectWorkspace, onCreateWorkspace,
    boards, currentBoardId, onSelectBoard, onCreateBoard, onToggleArchiveBoard,
    members, onCreateInvite, onJoinInvite, onChangeRole, onRemoveMember, onLogout
  } = props;

  const [newWsName, setNewWsName] = useState('');
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [inviteRole, setInviteRole] = useState<'Admin' | 'Member' | 'Viewer'>('Member');
  const [inviteHours, setInviteHours] = useState(24);
  const [generatedToken, setGeneratedToken] = useState('');
  const [joinToken, setJoinToken] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const isManager = currentWorkspace?.role === 'Owner' || currentWorkspace?.role === 'Admin';
  const canEdit = currentWorkspace?.role !== 'Viewer';
  const visibleBoards = boards.filter(b => (showArchived ? b.is_archived === 1 : b.is_archived === 0));

  return (
    <aside className="w-72 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col h-screen overflow-y-auto p-4 text-sm">
      <div className="mb-4 p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center shrink-0">
          {currentUser.name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <div className="text-xs font-bold truncate">{currentUser.name}</div>
          <div className="text-[10px] text-slate-400 truncate">{currentUser.email}</div>
        </div>
      </div>

      <div className="mb-5">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Workspaces</div>
        <div className="space-y-1 mb-2">
          {workspaces.map(ws => (
            <button
              key={ws.id}
              onClick={() => onSelectWorkspace(ws)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition ${
                currentWorkspace?.id === ws.id
                  ? 'bg-indigo-600 text-white font-medium'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              <span className="truncate">{ws.name}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/15">{ws.role}</span>
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <input
            value={newWsName}
            onChange={e => setNewWsName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && newWsName.trim()) { onCreateWorkspace(newWsName.trim()); setNewWsName(''); } }}
            placeholder="Type workspace name..."
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
          />
          <button
            onClick={() => { if (newWsName.trim()) { onCreateWorkspace(newWsName.trim()); setNewWsName(''); } }}
            className="p-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {currentWorkspace && (
        <div className="mb-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {showArchived ? 'Archived Boards' : 'Boards'}
            </span>
            <button onClick={() => setShowArchived(!showArchived)} className="text-xs text-indigo-500 hover:underline">
              {showArchived ? 'Active' : 'Archived'}
            </button>
          </div>

          <div className="space-y-1 mb-2">
            {visibleBoards.map(b => (
              <div
                key={b.id}
                className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg cursor-pointer ${
                  currentBoardId === b.id ? 'bg-slate-200 dark:bg-slate-800 font-medium' : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
                }`}
              >
                <div onClick={() => onSelectBoard(b.id)} className="flex items-center gap-2 flex-1 truncate">
                  <FolderKanban className="w-4 h-4 text-indigo-500 shrink-0" />
                  <span className="truncate">{b.title}</span>
                </div>
                {canEdit && (
                  <button onClick={() => onToggleArchiveBoard(b)} className="p-1 text-slate-400 hover:text-indigo-500">
                    {b.is_archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
            ))}
          </div>

          {canEdit && !showArchived && (
            <div className="flex gap-1.5">
              <input
                value={newBoardTitle}
                onChange={e => setNewBoardTitle(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && newBoardTitle.trim()) { onCreateBoard(newBoardTitle.trim()); setNewBoardTitle(''); } }}
                placeholder="New board title..."
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
              <button
                onClick={() => { if (newBoardTitle.trim()) { onCreateBoard(newBoardTitle.trim()); setNewBoardTitle(''); } }}
                className="p-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 text-white"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {currentWorkspace && (
        <div className="mb-5">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
            <Users className="w-3.5 h-3.5" /> Team Members
          </div>
          <div className="space-y-2 mb-3">
            {members.map(m => (
              <div key={m.id} className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-800/50 p-2 rounded-lg">
                <div className="truncate pr-1">
                  <div className="font-medium truncate">{m.name}</div>
                  <div className="text-[10px] text-slate-400 truncate">{m.email}</div>
                </div>
                <div className="flex items-center gap-1">
                  {isManager && m.role !== 'Owner' ? (
                    <>
                      <select
                        value={m.role}
                        onChange={e => onChangeRole(m.id, e.target.value as any)}
                        className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 text-[11px]"
                      >
                        <option value="Admin">Admin</option>
                        <option value="Member">Member</option>
                        <option value="Viewer">Viewer</option>
                      </select>
                      <button onClick={() => onRemoveMember(m.id)} className="text-red-500 p-0.5">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px]">{m.role}</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {isManager && (
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="text-xs font-medium flex items-center gap-1"><Link2 className="w-3.5 h-3.5" /> Create Invite Link</div>
              <div className="flex gap-1">
                <select value={inviteRole} onChange={e => setInviteRole(e.target.value as 'Admin' | 'Member' | 'Viewer')} className="flex-1 text-xs rounded px-1.5 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
                  <option value="Member">Member</option>
                  <option value="Admin">Admin</option>
                  <option value="Viewer">Viewer</option>
                </select>
                <select value={inviteHours} onChange={e => setInviteHours(Number(e.target.value))} className="text-xs rounded px-1.5 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
                  <option value={1}>1h</option>
                  <option value={24}>24h</option>
                  <option value={72}>3d</option>
                </select>
              </div>
              <button
                onClick={async () => setGeneratedToken(await onCreateInvite(inviteRole, inviteHours))}
                className="w-full py-1.5 rounded bg-indigo-600 text-white text-xs font-medium"
              >
                Generate Invite Token
              </button>
              {generatedToken && (
                <div className="break-all text-[10px] rounded bg-slate-100 dark:bg-slate-900 p-2 text-slate-600 dark:text-slate-300">
                  {generatedToken}
                </div>
              )}
            </div>
          )}

          <div className="flex gap-1.5">
            <input
              value={joinToken}
              onChange={e => setJoinToken(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && joinToken.trim()) { onJoinInvite(joinToken.trim()); setJoinToken(''); } }}
              placeholder="Paste invite token..."
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <button
              onClick={() => { if (joinToken.trim()) { onJoinInvite(joinToken.trim()); setJoinToken(''); } }}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium"
            >
              Join
            </button>
          </div>
        </div>
      )}

      <button
        onClick={onLogout}
        className="mt-auto w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
      >
        <LogOut className="w-4 h-4" />
        Sign Out
      </button>
    </aside>
  );
}
