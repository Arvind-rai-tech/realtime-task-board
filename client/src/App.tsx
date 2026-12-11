import { useState } from 'react';
import { apiFetch } from './api';
import { useBoardSync } from './useBoardSync';
import type { User, Workspace, Card } from './types';
import AuthScreen from './components/AuthScreen';
import Sidebar from './components/Sidebar';
import BoardHeader from './components/BoardHeader';
import BoardView from './components/BoardView';
import CardModal from './components/CardModal';
import { AlertTriangle, Plus } from 'lucide-react';

export default function App() {
  const [user, setUser] = useState<User | null>(() => { try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; } });
  const [darkMode, setDarkMode] = useState(true);
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [quickWsName, setQuickWsName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAssignee, setFilterAssignee] = useState('');
  const [filterLabel, setFilterLabel] = useState('');
  const [filterDueSoon, setFilterDueSoon] = useState(false);
  const [showArchivedCards, setShowArchivedCards] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const sync = useBoardSync(user);

  async function handleCreateWorkspace(name: string) {
    try {
      const res = await apiFetch('/api/workspaces', { method: 'POST', body: JSON.stringify({ name }) });
      const ws = await apiFetch('/api/workspaces');
      sync.setWorkspaces(ws);
      const created = ws.find((w: Workspace) => w.id === res.id);
      if (created) sync.setCurrentWorkspace(created);
    } catch (err: any) { alert(err.message || 'Failed to create workspace'); }
  }

  if (!user) return <div className={darkMode ? 'dark' : ''}><AuthScreen onAuthSuccess={setUser} darkMode={darkMode} onToggleTheme={() => setDarkMode(!darkMode)} /></div>;

  const canEdit = sync.role !== 'Viewer';
  const allLabels = Array.from(new Set(sync.cards.flatMap(c => { try { return JSON.parse(c.labels || '[]'); } catch { return []; } })));
  const filteredCards = sync.cards.filter(c => {
    if (showArchivedCards ? c.is_archived === 0 : c.is_archived === 1) return false;
    if (searchQuery && !c.title.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    if (filterAssignee && c.assignee_id !== filterAssignee) return false;
    if (filterLabel && !JSON.parse(c.labels || '[]').includes(filterLabel)) return false;
    if (filterDueSoon && (!c.due_date || c.due_date > Date.now() + 86400000)) return false;
    return true;
  });

  return (
    <div className={darkMode ? 'dark' : ''}>
      <div className="min-h-screen h-screen flex bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
        <Sidebar currentUser={user} workspaces={sync.workspaces} currentWorkspace={sync.currentWorkspace} onSelectWorkspace={sync.setCurrentWorkspace} onCreateWorkspace={handleCreateWorkspace} boards={sync.boards} currentBoardId={sync.currentBoardId} onSelectBoard={sync.setCurrentBoardId} onCreateBoard={async t => { if (!sync.currentWorkspace) return; const c = await apiFetch(`/api/boards/workspace/${sync.currentWorkspace.id}`, { method: 'POST', body: JSON.stringify({ title: t }) }); sync.setBoards(p => [...p, c]); sync.setCurrentBoardId(c.id); }} onToggleArchiveBoard={async b => { await apiFetch(`/api/boards/${b.id}`, { method: 'PATCH', body: JSON.stringify({ is_archived: b.is_archived ? 0 : 1 }) }); if (sync.currentWorkspace) sync.setBoards(await apiFetch(`/api/boards/workspace/${sync.currentWorkspace.id}`)); }} members={sync.members} onCreateInvite={async (r, h) => (await apiFetch(`/api/workspaces/${sync.currentWorkspace!.id}/invites`, { method: 'POST', body: JSON.stringify({ role: r, expiresInHours: h }) })).token} onJoinInvite={async tok => { try { await apiFetch(`/api/workspaces/invites/${tok}/accept`, { method: 'POST' }); sync.setWorkspaces(await apiFetch('/api/workspaces')); } catch (e: any) { alert(e.message); } }} onChangeRole={async (u, r) => { await apiFetch(`/api/workspaces/${sync.currentWorkspace!.id}/members/${u}`, { method: 'PATCH', body: JSON.stringify({ role: r }) }); sync.setMembers(await apiFetch(`/api/workspaces/${sync.currentWorkspace!.id}/members`)); }} onRemoveMember={async u => { await apiFetch(`/api/workspaces/${sync.currentWorkspace!.id}/members/${u}`, { method: 'DELETE' }); sync.setMembers(p => p.filter(m => m.id !== u)); }} onLogout={() => { localStorage.clear(); setUser(null); }} />
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <BoardHeader workspaceName={sync.currentWorkspace?.name || 'SyncBoard'} board={sync.board} role={sync.role} connectionStatus={sync.connectionStatus} pendingOfflineCount={sync.pendingOfflineCount} presence={sync.presence} notifications={sync.notifications} searchQuery={searchQuery} onSearchChange={setSearchQuery} filterAssignee={filterAssignee} onFilterAssigneeChange={setFilterAssignee} filterLabel={filterLabel} onFilterLabelChange={setFilterLabel} filterDueSoon={filterDueSoon} onFilterDueSoonChange={setFilterDueSoon} members={sync.members} allLabels={allLabels} showArchivedCards={showArchivedCards} onToggleArchivedCards={() => setShowArchivedCards(!showArchivedCards)} onUndo={async () => { if (!sync.currentBoardId) return; try { await apiFetch(`/api/boards/${sync.currentBoardId}/undo`, { method: 'POST' }); sync.loadBoardData(sync.currentBoardId); } catch (e: any) { alert(e.message); } }} onRenameBoard={async title => { if (sync.currentBoardId) await sync.mutateWithOffline(`/api/boards/${sync.currentBoardId}`, 'PATCH', { title }); }} showHistory={showHistory} onToggleHistory={() => setShowHistory(!showHistory)} darkMode={darkMode} onToggleTheme={() => setDarkMode(!darkMode)} />
          {sync.conflictInfo && (
            <div className="bg-amber-500/15 border-b border-amber-500/30 px-5 py-2 flex items-center justify-between text-xs">
              <span className="text-amber-500 font-medium flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> Conflict on "{sync.conflictInfo.serverCard.title}"</span>
              <div className="flex gap-2">
                <button onClick={() => { sync.dismissFirstConflict(); if (sync.currentBoardId) sync.loadBoardData(sync.currentBoardId); }} className="px-3 py-1 rounded bg-slate-800 text-white">Keep Server</button>
                <button onClick={async () => { await apiFetch(`/api/boards/cards/${sync.conflictInfo!.cardId}`, { method: 'PATCH', body: JSON.stringify({ ...sync.conflictInfo!.localUpdates, expectedVersion: sync.conflictInfo!.serverCard.version, forceOverwrite: true }) }); sync.dismissFirstConflict(); if (sync.currentBoardId) sync.loadBoardData(sync.currentBoardId); }} className="px-3 py-1 rounded bg-amber-600 text-white">Overwrite</button>

              </div>
            </div>
          )}
          {!sync.currentWorkspace ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <h2 className="text-xl font-bold mb-2">Welcome, {user.name}!</h2>
              <p className="text-sm text-slate-400 max-w-md mb-4">Type a workspace name below to create your first Kanban board:</p>
              <div className="flex gap-2 w-full max-w-sm">
                <input value={quickWsName} onChange={e => setQuickWsName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && quickWsName.trim()) { handleCreateWorkspace(quickWsName.trim()); setQuickWsName(''); } }} placeholder="e.g. Engineering Team" className="flex-1 px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm" />
                <button onClick={() => { if (quickWsName.trim()) { handleCreateWorkspace(quickWsName.trim()); setQuickWsName(''); } }} className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium flex items-center gap-1"><Plus className="w-4 h-4" /> Create</button>
              </div>
            </div>
          ) : (
            <BoardView lists={sync.lists} cards={filteredCards} members={sync.members} presence={sync.presence} activities={sync.activities} currentUserId={user.id} canEdit={canEdit} showHistory={showHistory} onSelectCard={c => { setSelectedCard(c); if (sync.currentBoardId) sync.socketRef.current?.emit('editing-card', { boardId: sync.currentBoardId, cardId: c.id }); }} onCreateCard={async (listId, title) => { if (!sync.currentBoardId) return; const lc = sync.cards.filter(c => c.list_id === listId); await sync.mutateWithOffline(`/api/boards/${sync.currentBoardId}/cards`, 'POST', { listId, title, position: lc.length > 0 ? Math.max(...lc.map(c => c.position)) + 1000 : 1000 }); }} onCreateList={async title => { if (sync.currentBoardId) await sync.mutateWithOffline(`/api/boards/${sync.currentBoardId}/lists`, 'POST', { title, position: (sync.lists.length + 1) * 1000 }); }} onUpdateList={async (listId, updates) => { await sync.mutateWithOffline(`/api/boards/lists/${listId}`, 'PATCH', updates); }} onDropCard={async (cardId, targetListId, targetIndex) => {
              const c = sync.cards.find(x => x.id === cardId);
              if (!c) return;
              const tc = sync.cards.filter(x => x.list_id === targetListId && x.id !== c.id);
              let position = tc.length > 0 ? Math.max(...tc.map(x => x.position)) + 1000 : 1000;
              if (targetIndex !== undefined && tc.length > 0) {
                if (targetIndex === 0) position = tc[0].position / 2;
                else if (targetIndex < tc.length) position = (tc[targetIndex - 1].position + tc[targetIndex].position) / 2;
              }
              await sync.mutateWithOffline(`/api/boards/cards/${c.id}`, 'PATCH', { list_id: targetListId, position, expectedVersion: c.version });
            }} />
          )}
        </div>
      </div>
      {selectedCard && <CardModal card={selectedCard} members={sync.members} canEdit={canEdit} onClose={() => { setSelectedCard(null); if (sync.currentBoardId) sync.socketRef.current?.emit('editing-card', { boardId: sync.currentBoardId, cardId: null }); }} onUpdateCard={(id, u, v) => sync.mutateWithOffline(`/api/boards/cards/${id}`, 'PATCH', { ...u, expectedVersion: v })} onDeleteCard={id => sync.mutateWithOffline(`/api/boards/cards/${id}`, 'DELETE')} />}
    </div>
  );
}
