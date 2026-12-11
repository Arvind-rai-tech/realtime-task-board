import { useState } from 'react';
import type { Workspace, Board, WorkspaceMember, User } from '../types';
import { Plus, Users, Link2, LogOut, Trash2, Copy, Check, Archive, RotateCcw } from 'lucide-react';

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
  onCreateInvite: (role: string, hours: number) => Promise<string>;
  onJoinInvite: (token: string) => Promise<void>;
  onChangeRole: (userId: string, role: string) => void;
  onRemoveMember: (userId: string) => void;
  onLogout: () => void;
}

export default function Sidebar(props: Props) {
  const { currentUser, workspaces, currentWorkspace, onSelectWorkspace, onCreateWorkspace, boards, currentBoardId, onSelectBoard, onCreateBoard, onToggleArchiveBoard, members, onCreateInvite, onJoinInvite, onChangeRole, onRemoveMember, onLogout } = props;

  const [wsName, setWsName] = useState('');
  const [boardTitle, setBoardTitle] = useState('');
  const [showArchivedBoards, setShowArchivedBoards] = useState(false);
  const [inviteRole, setInviteRole] = useState('Member');
  const [inviteHours, setInviteHours] = useState(24);
  const [generatedToken, setGeneratedToken] = useState('');
  const [joinToken, setJoinToken] = useState('');
  const [copied, setCopied] = useState(false);

  const myRole = currentWorkspace?.role || 'Viewer';
  const canManage = myRole === 'Owner' || myRole === 'Admin';
  const canEdit = myRole !== 'Viewer';
  const visibleBoards = boards.filter(b => (showArchivedBoards ? b.is_archived === 1 : b.is_archived === 0));

  return (
    <aside className="w-60 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col h-full overflow-y-auto p-3 text-xs">
      <div className="flex items-center gap-2 pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold">{currentUser.name[0]?.toUpperCase()}</div>
        <div className="truncate">
          <div className="font-semibold truncate">{currentUser.name}</div>
          <div className="text-[11px] text-slate-400 truncate">{currentUser.email}</div>
        </div>
      </div>

      <div className="mb-3">
        <div className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] mb-1.5">Workspaces</div>
        <div className="space-y-1 mb-2">
          {workspaces.map(ws => (
            <button key={ws.id} onClick={() => onSelectWorkspace(ws)} className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between ${currentWorkspace?.id === ws.id ? 'bg-indigo-600 text-white font-medium' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
              <span className="truncate">{ws.name}</span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-black/20">{ws.role}</span>
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <input value={wsName} onChange={e => setWsName(e.target.value)} placeholder="Type workspace name..." className="flex-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700" />
          <button onClick={() => { if (wsName.trim()) { onCreateWorkspace(wsName.trim()); setWsName(''); } }} className="p-1.5 rounded bg-indigo-600 text-white"><Plus className="w-3.5 h-3.5" /></button>
        </div>
      </div>

      <div className="mb-3 pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] mb-1.5">Join via Invite Token</div>
        <div className="flex gap-1">
          <input value={joinToken} onChange={e => setJoinToken(e.target.value)} placeholder="Paste invite token..." className="flex-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]" />
          <button onClick={async () => { if (joinToken.trim()) { await onJoinInvite(joinToken.trim()); setJoinToken(''); } }} className="px-2.5 py-1 rounded bg-indigo-600 text-white text-[11px]">Join</button>
        </div>
      </div>

      {currentWorkspace && (
        <>
          <div className="mb-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Boards</span>
              <button onClick={() => setShowArchivedBoards(!showArchivedBoards)} className="text-[10px] text-indigo-400 hover:underline">
                {showArchivedBoards ? 'Active' : 'Archived'}
              </button>
            </div>
            <div className="space-y-1 mb-2">
              {visibleBoards.map(b => (
                <div key={b.id} className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg ${currentBoardId === b.id ? 'bg-slate-200 dark:bg-slate-800 font-semibold text-indigo-500' : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'}`}>
                  <button onClick={() => onSelectBoard(b.id)} className="flex-1 text-left truncate">{b.title}</button>
                  {canEdit && (
                    <button onClick={() => onToggleArchiveBoard(b)} className="text-slate-400 hover:text-amber-500 ml-1" title={b.is_archived ? 'Restore' : 'Archive'}>
                      {b.is_archived ? <RotateCcw className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                    </button>
                  )}
                </div>
              ))}
            </div>
            {canEdit && !showArchivedBoards && (
              <div className="flex gap-1">
                <input value={boardTitle} onChange={e => setBoardTitle(e.target.value)} placeholder="New board..." className="flex-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700" />
                <button onClick={() => { if (boardTitle.trim()) { onCreateBoard(boardTitle.trim()); setBoardTitle(''); } }} className="p-1.5 rounded bg-indigo-600 text-white"><Plus className="w-3.5 h-3.5" /></button>
              </div>
            )}
          </div>

          <div className="mb-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] mb-1.5 flex items-center gap-1"><Users className="w-3 h-3" /> Members ({members.length})</div>
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {members.map(m => (
                <div key={m.id} className="flex items-center justify-between gap-1 bg-slate-50 dark:bg-slate-800/60 p-1.5 rounded">
                  <div className="truncate">
                    <div className="font-medium truncate">{m.name}</div>
                    <div className="text-[10px] text-slate-400">{m.role}</div>
                  </div>
                  {canManage && m.role !== 'Owner' && m.id !== currentUser.id && (
                    <div className="flex items-center gap-1">
                      <select value={m.role} onChange={e => onChangeRole(m.id, e.target.value)} className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 text-[10px]">
                        <option value="Admin">Admin</option>
                        <option value="Member">Member</option>
                        <option value="Viewer">Viewer</option>
                      </select>
                      <button onClick={() => onRemoveMember(m.id)} className="text-red-400 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {canManage && (
            <div className="mb-3 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] flex items-center gap-1"><Link2 className="w-3 h-3" /> Create Invite Link</div>
              <div className="flex gap-1">
                <select value={inviteRole} onChange={e => setInviteRole(e.target.value)} className="flex-1 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1">
                  <option value="Admin">Admin</option>
                  <option value="Member">Member</option>
                  <option value="Viewer">Viewer</option>
                </select>
                <select value={inviteHours} onChange={e => setInviteHours(Number(e.target.value))} className="w-16 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-1 py-1">
                  <option value={1}>1h</option>
                  <option value={24}>24h</option>
                  <option value={168}>7d</option>
                </select>
              </div>
              <button onClick={async () => setGeneratedToken(await onCreateInvite(inviteRole, inviteHours))} className="w-full py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-medium">Generate Invite Token</button>
              {generatedToken && (
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1.5 rounded border border-slate-300 dark:border-slate-700">
                  <input readOnly value={generatedToken} className="flex-1 bg-transparent text-[10px] font-mono truncate" />
                  <button onClick={() => { navigator.clipboard.writeText(generatedToken); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="text-indigo-400">
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <button onClick={onLogout} className="mt-auto flex items-center gap-2 px-2.5 py-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30">
        <LogOut className="w-3.5 h-3.5" />
        <span>Sign Out</span>
      </button>
    </aside>
  );
}