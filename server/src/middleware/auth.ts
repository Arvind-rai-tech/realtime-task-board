import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import db from '../db';

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is required');
}

export interface AuthRequest extends Request {
  user?: {
    userId: string;
    email: string;
  };
}

export function authenticateToken(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET!) as { userId: string; email: string };
    req.user = decoded;
    next();
  } catch {
    return res.status(403).json({ error: 'Invalid or expired token' });
  }
}

export function requireRole(allowedRoles: Array<'Owner' | 'Admin' | 'Member' | 'Viewer'>) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const workspaceId = req.params.workspaceId || req.body.workspaceId;
    const userId = req.user?.userId;

    if (!workspaceId || !userId) {
      return res.status(400).json({ error: 'Workspace ID and User ID required' });
    }

    const member = db.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?')
      .get(workspaceId, userId) as { role: 'Owner' | 'Admin' | 'Member' | 'Viewer' } | undefined;

    if (!member) {
      return res.status(403).json({ error: 'Not a member of this workspace' });
    }

    if (!allowedRoles.includes(member.role)) {
      return res.status(403).json({ error: `Permission denied for role: ${member.role}` });
    }

    next();
  };
}
