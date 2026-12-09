import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import db from '../db';

const JWT_SECRET = process.env.JWT_SECRET || 'taskboard_secret_key_2026';

export interface AuthRequest extends Request {
  user?: {
    userId: string;
    email: string;
  };
  memberRole?: 'Owner' | 'Admin' | 'Member' | 'Viewer';
}

export function authenticateToken(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { userId: string; email: string };
    req.user = decoded;
    next();
  } catch {
    return res.status(403).json({ error: 'Invalid or expired token' });
  }
}

export function requireRole(allowedRoles: Array<'Owner' | 'Admin' | 'Member' | 'Viewer'>) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const userId = req.user?.userId;
    const workspaceId = req.params.workspaceId || req.body.workspaceId || req.query.workspaceId;

    if (!userId || !workspaceId) {
      return res.status(400).json({ error: 'Workspace ID and user authentication required' });
    }

    const member = db.prepare(
      'SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?'
    ).get(workspaceId, userId) as { role: 'Owner' | 'Admin' | 'Member' | 'Viewer' } | undefined;

    if (!member) {
      return res.status(403).json({ error: 'You do not belong to this workspace' });
    }

    if (!allowedRoles.includes(member.role)) {
      return res.status(403).json({ error: `Role '${member.role}' is not allowed to perform this action` });
    }

    req.memberRole = member.role;
    next();
  };
}
