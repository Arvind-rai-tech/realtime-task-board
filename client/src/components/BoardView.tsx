import { useState } from 'react';
import type { BoardList, Card, WorkspaceMember, PresenceUser, ActivityLog } from '../types';
import { Plus, Calendar, CheckSquare, Activity, Pencil, Archive, RotateCcw } from 'lucide-react';

interface Props {
  lists: BoardList[];
  cards: Card[];
  members: WorkspaceMember[];
  presence: PresenceUser[];
  activities: ActivityLog[];
  currentUserId: string;
  canEdit: boolean;
  showHistory: boolean;
  onSelectCard: (card: Card) => void;
  onCreateCard: (listId: string, title: string) => void;
  onCreateList: (title: string) => void;
  onUpdateList: (listId: string, updates: { title?: string; is_archived?: number }) => void;
  onDropCard: (cardId: string, targetListId: string, targetIndex?: number) => void;
}

export default function BoardView(props: Props) {
  const { lists, cards, members, presence, activities, currentUserId, canEdit, showHistory, onSelectCard, onCreateCard, onCreateList, onUpdateList, onDropCard } = props;
  const [newListTitle, setNewListTitle] = useState('');
  const [newCardTitles, setNewCardTitles] = useState<Record<string, string>>({});
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [listTitleDraft, setListTitleDraft] = useState('');
  const [showArchivedLists, setShowArchivedLists] = useState(false);

  const visibleLists = lists.filter(l => (showArchivedLists ? l.is_archived === 1 : l.is_archived === 0));

  return (
    <div className="flex-1 flex overflow-hidden">
      <main className="flex-1 overflow-x-auto p-4 flex items-start gap-3">
        {visibleLists.map(list => {
          const listCards = cards.filter(c => c.list_id === list.id);
          return (
            <div
              key={list.id}
              onDragOver={e => e.preventDefault()}
              onDrop={() => { if (draggedCardId) { onDropCard(draggedCardId, list.id); setDraggedCardId(null); } }}
              className="w-64 shrink-0 bg-slate-200/70 dark:bg-slate-900 border border-slate-300/60 dark:border-slate-800 rounded-xl p-2.5 flex flex-col max-h-full"
            >
              <div className="flex items-center justify-between gap-1 mb-2.5 px-1">
                {editingListId === list.id ? (
                  <input
                    value={listTitleDraft}
                    onChange={e => setListTitleDraft(e.target.value)}
                    onBlur={() => { if (listTitleDraft.trim()) onUpdateList(list.id, { title: listTitleDraft.trim() }); setEditingListId(null); }}
                    onKeyDown={e => { if (e.key === 'Enter') { if (listTitleDraft.trim()) onUpdateList(list.id, { title: listTitleDraft.trim() }); setEditingListId(null); } }}
                    className="flex-1 px-1.5 py-0.5 text-sm font-semibold rounded bg-white dark:bg-slate-800 border border-indigo-500"
                    autoFocus
                  />
                ) : (
                  <h3 className="font-semibold text-sm truncate flex-1">{list.title}</h3>
                )}

                <div className="flex items-center gap-1">
                  <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-slate-300/70 dark:bg-slate-800">{listCards.length}</span>
                  {canEdit && (
                    <>
                      <button onClick={() => { setEditingListId(list.id); setListTitleDraft(list.title); }} className="p-1 text-slate-400 hover:text-indigo-500" title="Rename List">
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button onClick={() => onUpdateList(list.id, { is_archived: list.is_archived ? 0 : 1 })} className="p-1 text-slate-400 hover:text-amber-500" title={list.is_archived ? 'Restore List' : 'Archive List'}>
                        {list.is_archived ? <RotateCcw className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="space-y-2 overflow-y-auto flex-1 pr-0.5">
                {listCards.map((card, idx) => {
                  const cardLabels: string[] = JSON.parse(card.labels || '[]');
                  const cardChecks: any[] = JSON.parse(card.checklist || '[]');
                  const editingUser = presence.find(p => p.editingCardId === card.id && p.userId !== currentUserId);
                  const assignee = members.find(m => m.id === card.assignee_id);

                  return (
                    <div
                      key={card.id}
                      draggable={canEdit}
                      onDragStart={() => setDraggedCardId(card.id)}
                      onDragOver={e => e.preventDefault()}
                      onDrop={e => {
                        e.stopPropagation();
                        if (draggedCardId && draggedCardId !== card.id) {
                          onDropCard(draggedCardId, list.id, idx);
                          setDraggedCardId(null);
                        }
                      }}
                      onClick={() => onSelectCard(card)}
                      className={`p-2.5 rounded-lg bg-white dark:bg-slate-800 border shadow-sm cursor-pointer transition hover:border-indigo-500 ${editingUser ? 'border-indigo-500 ring-2 ring-indigo-500/30' : 'border-slate-200 dark:border-slate-700'}`}
                    >
                      {editingUser && <div className="text-[10px] font-medium text-indigo-500 mb-1">✎ {editingUser.name} editing...</div>}
                      {cardLabels.length > 0 && (
                        <div className="flex flex-wrap gap-1 mb-1">
                          {cardLabels.map(lbl => <span key={lbl} className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-500/15 text-indigo-500">{lbl}</span>)}
                        </div>
                      )}
                      <div className="text-xs font-medium mb-1.5">{card.title}</div>
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <div className="flex items-center gap-2">
                          {card.due_date && <span className="flex items-center gap-0.5"><Calendar className="w-3 h-3" />{new Date(card.due_date).toLocaleDateString()}</span>}
                          {cardChecks.length > 0 && <span className="flex items-center gap-0.5"><CheckSquare className="w-3 h-3" />{cardChecks.filter(i => i.done).length}/{cardChecks.length}</span>}
                        </div>
                        {assignee && <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">{assignee.name.split(' ')[0]}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>

              {canEdit && !list.is_archived && (
                <div className="mt-2.5 pt-2 border-t border-slate-300/60 dark:border-slate-800 flex gap-1">
                  <input value={newCardTitles[list.id] || ''} onChange={e => setNewCardTitles(prev => ({ ...prev, [list.id]: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter' && newCardTitles[list.id]?.trim()) { onCreateCard(list.id, newCardTitles[list.id].trim()); setNewCardTitles(prev => ({ ...prev, [list.id]: '' })); } }} placeholder="+ Add a card..." className="flex-1 px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs" />
                  <button onClick={() => { if (newCardTitles[list.id]?.trim()) { onCreateCard(list.id, newCardTitles[list.id].trim()); setNewCardTitles(prev => ({ ...prev, [list.id]: '' })); } }} className="p-1 rounded bg-indigo-600 text-white"><Plus className="w-4 h-4" /></button>
                </div>
              )}
            </div>
          );
        })}

        {canEdit && (
          <div className="w-56 shrink-0 space-y-2">
            {!showArchivedLists && (
              <div className="bg-slate-200/50 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl p-2.5 flex gap-1">
                <input value={newListTitle} onChange={e => setNewListTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && newListTitle.trim()) { onCreateList(newListTitle.trim()); setNewListTitle(''); } }} placeholder="New list..." className="flex-1 px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs" />
                <button onClick={() => { if (newListTitle.trim()) { onCreateList(newListTitle.trim()); setNewListTitle(''); } }} className="px-2.5 py-1 rounded bg-indigo-600 text-white text-xs">Add</button>
              </div>
            )}
            <button onClick={() => setShowArchivedLists(!showArchivedLists)} className="w-full py-1.5 px-3 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-300/60 dark:border-slate-800 text-xs text-slate-400 hover:text-indigo-500">
              {showArchivedLists ? '← Back to Active Lists' : 'View Archived Lists'}
            </button>
          </div>
        )}
      </main>

      {showHistory && (
        <aside className="w-60 shrink-0 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 p-3.5 overflow-y-auto">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3"><Activity className="w-3.5 h-3.5" /> Activity History</div>
          <div className="space-y-2">
            {activities.map(act => (
              <div key={act.id} className="text-xs border-b border-slate-100 dark:border-slate-800 pb-2">
                <span className="font-semibold text-indigo-500">{act.user_name}</span>{' '}
                <span className="text-slate-600 dark:text-slate-300">{act.details}</span>
                <div className="text-[10px] text-slate-400 mt-0.5">{new Date(act.created_at).toLocaleTimeString()}</div>
              </div>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}