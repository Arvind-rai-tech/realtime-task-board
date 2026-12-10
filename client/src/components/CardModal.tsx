import React, { useState, useEffect } from 'react';
import type { Card, WorkspaceMember, ChecklistItem, CommentItem } from '../types';
import { apiFetch } from '../api';
import { X, CheckSquare, MessageSquare, Tag, Calendar, UserCheck, Trash2, Archive } from 'lucide-react';

interface Props {
  card: Card;
  members: WorkspaceMember[];
  canEdit: boolean;
  onClose: () => void;
  onUpdateCard: (cardId: string, updates: any, expectedVersion: number) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
}

export default function CardModal({ card, members, canEdit, onClose, onUpdateCard, onDeleteCard }: Props) {
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description || '');
  const [assigneeId, setAssigneeId] = useState(card.assignee_id || '');
  const [dueDate, setDueDate] = useState(card.due_date ? new Date(card.due_date).toISOString().slice(0, 16) : '');
  const [labels, setLabels] = useState<string[]>(() => {
    try { return JSON.parse(card.labels || '[]'); } catch { return []; }
  });
  const [newLabel, setNewLabel] = useState('');
  const [checklist, setChecklist] = useState<ChecklistItem[]>(() => {
    try { return JSON.parse(card.checklist || '[]'); } catch { return []; }
  });
  const [newCheckItem, setNewCheckItem] = useState('');
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [newComment, setNewComment] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch(`/api/boards/cards/${card.id}/comments`).then(setComments).catch(() => {});
  }, [card.id]);

  async function handleSave() {
    setSaving(true);
    try {
      await onUpdateCard(card.id, {
        title,
        description,
        assignee_id: assigneeId || null,
        due_date: dueDate ? new Date(dueDate).getTime() : null,
        labels,
        checklist
      }, card.version);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  function addLabel() {
    if (newLabel.trim() && !labels.includes(newLabel.trim())) {
      setLabels([...labels, newLabel.trim()]);
      setNewLabel('');
    }
  }

  function addChecklistItem() {
    if (newCheckItem.trim()) {
      setChecklist([...checklist, { id: crypto.randomUUID(), text: newCheckItem.trim(), done: false }]);
      setNewCheckItem('');
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!newComment.trim()) return;
    const created = await apiFetch(`/api/boards/cards/${card.id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: newComment.trim() })
    });
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    setComments([...comments, { ...created, user_name: user.name || 'You' }]);
    setNewComment('');
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-2xl text-slate-900 dark:text-slate-100">
        <div className="flex items-start justify-between gap-4 mb-4">
          <input
            disabled={!canEdit}
            value={title}
            onChange={e => setTitle(e.target.value)}
            className="text-lg font-bold bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none flex-1"
          />
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1">
              <UserCheck className="w-3.5 h-3.5" /> Assignee
            </label>
            <select
              disabled={!canEdit}
              value={assigneeId}
              onChange={e => setAssigneeId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            >
              <option value="">Unassigned</option>
              {members.map(m => (
                <option key={m.id} value={m.id}>{m.name} ({m.role})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1">
              <Calendar className="w-3.5 h-3.5" /> Due Date
            </label>
            <input
              disabled={!canEdit}
              type="datetime-local"
              value={dueDate}
              onChange={e => setDueDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
        </div>

        <div className="mb-5">
          <label className="block text-xs font-medium text-slate-400 mb-1">Description</label>
          <textarea
            disabled={!canEdit}
            rows={3}
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Add task details..."
            className="w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          />
        </div>

        <div className="mb-5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-2">
            <Tag className="w-3.5 h-3.5" /> Labels
          </label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {labels.map(lbl => (
              <span key={lbl} className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                {lbl}
                {canEdit && <button onClick={() => setLabels(labels.filter(l => l !== lbl))} className="hover:text-red-500">×</button>}
              </span>
            ))}
          </div>
          {canEdit && (
            <div className="flex gap-2">
              <input
                value={newLabel}
                onChange={e => setNewLabel(e.target.value)}
                placeholder="Add label (e.g. Urgent, Backend)..."
                className="flex-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
              <button type="button" onClick={addLabel} className="px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 text-white text-xs">Add</button>
            </div>
          )}
        </div>

        <div className="mb-5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-2">
            <CheckSquare className="w-3.5 h-3.5" /> Checklist ({checklist.filter(i => i.done).length}/{checklist.length})
          </label>
          <div className="space-y-1.5 mb-2">
            {checklist.map(item => (
              <div key={item.id} className="flex items-center gap-2 text-sm">
                <input
                  disabled={!canEdit}
                  type="checkbox"
                  checked={item.done}
                  onChange={() => setChecklist(checklist.map(c => c.id === item.id ? { ...c, done: !c.done } : c))}
                />
                <span className={item.done ? 'line-through text-slate-400 flex-1' : 'flex-1'}>{item.text}</span>
                {canEdit && (
                  <button onClick={() => setChecklist(checklist.filter(c => c.id !== item.id))} className="text-xs text-red-400">Remove</button>
                )}
              </div>
            ))}
          </div>
          {canEdit && (
            <div className="flex gap-2">
              <input
                value={newCheckItem}
                onChange={e => setNewCheckItem(e.target.value)}
                placeholder="Add subtask..."
                className="flex-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
              <button type="button" onClick={addChecklistItem} className="px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 text-white text-xs">Add</button>
            </div>
          )}
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex gap-2">
              <button
                onClick={async () => { await onUpdateCard(card.id, { is_archived: card.is_archived ? 0 : 1 }, card.version); onClose(); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-medium"
              >
                <Archive className="w-3.5 h-3.5" /> {card.is_archived ? 'Restore' : 'Archive'}
              </button>
              <button
                onClick={async () => { await onDeleteCard(card.id); onClose(); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 text-red-600 dark:text-red-400 text-xs font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>

            <button
              onClick={handleSave}
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        )}

        <div className="pt-5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-2">
            <MessageSquare className="w-3.5 h-3.5" /> Comments (use @name to mention)
          </label>

          <div className="space-y-2 mb-3">
            {comments.map(c => (
              <div key={c.id} className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-0.5">{c.user_name}</div>
                <div>{c.content}</div>
              </div>
            ))}
          </div>

          {canEdit && (
            <form onSubmit={handleAddComment} className="flex gap-2">
              <input
                value={newComment}
                onChange={e => setNewComment(e.target.value)}
                placeholder="Write a comment... e.g. @Rahul please check this"
                className="flex-1 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
              <button type="submit" className="px-3 py-2 rounded-lg bg-slate-800 dark:bg-slate-700 text-white text-xs">
                Post
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}