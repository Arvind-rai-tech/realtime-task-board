export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Workspace {
  id: string;
  name: string;
  owner_id: string;
  role: 'Owner' | 'Admin' | 'Member' | 'Viewer';
}

export interface WorkspaceMember {
  id: string;
  name: string;
  email: string;
  role: 'Owner' | 'Admin' | 'Member' | 'Viewer';
  joined_at: number;
}

export interface Board {
  id: string;
  workspace_id: string;
  title: string;
  is_archived: number;
}

export interface BoardList {
  id: string;
  board_id: string;
  title: string;
  position: number;
  is_archived: number;
  version: number;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface Card {
  id: string;
  list_id: string;
  board_id: string;
  title: string;
  description: string;
  assignee_id: string | null;
  labels: string;
  due_date: number | null;
  checklist: string;
  position: number;
  is_archived: number;
  version: number;
  updated_at: number;
}

export interface CommentItem {
  id: string;
  card_id: string;
  user_id: string;
  user_name: string;
  content: string;
  created_at: number;
}

export interface ActivityLog {
  id: string;
  board_id: string;
  card_id: string | null;
  user_id: string;
  user_name: string;
  action: string;
  details: string;
  is_undone: number;
  created_at: number;
}

export interface NotificationItem {
  id: string;
  board_id: string;
  card_id: string | null;
  message: string;
  is_read: number;
  created_at: number;
}

export interface PresenceUser {
  socketId: string;
  userId: string;
  name: string;
  editingCardId: string | null;
}

export interface OfflineAction {
  id: string;
  url: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  body?: any;
  timestamp: number;
}
