import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { User, UserRole } from '../src/types.ts';
import { getDb, sanitizeUser } from './store.ts';

export interface SessionData {
  token: string;
  userId: string;
  tenantId: string;
  role: UserRole;
  impersonatingFromUserId?: string;
  createdAt: number;
  expiresAt: number;
}

export interface AuthenticatedRequest extends Request {
  session?: SessionData;
  currentUser?: User;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const sessions = new Map<string, SessionData>();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function verifyEnvPasscode(input: string): boolean {
  const configured = process.env.ADMIN_PASSCODE?.trim();
  if (!configured) return false;
  const a = Buffer.from(input);
  const b = Buffer.from(configured);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSession(params: {
  userId: string;
  tenantId: string;
  role: UserRole;
  impersonatingFromUserId?: string;
}): SessionData {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const data: SessionData = {
    token,
    userId: params.userId,
    tenantId: params.tenantId,
    role: params.role,
    impersonatingFromUserId: params.impersonatingFromUserId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  sessions.set(token, data);
  return data;
}

export function revokeSession(token: string): void {
  sessions.delete(token);
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (session) sessions.delete(token);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  const db = getDb();
  const storedUser = db.users.find((u) => u.id === session.userId);
  if (!storedUser) {
    sessions.delete(token);
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }

  const tenant = db.tenants.find((t) => t.id === session.tenantId);
  if (!tenant) {
    res.status(403).json({ error: 'Workspace not found.' });
    return;
  }
  if (tenant.status === 'SUSPENDED' && session.role !== 'SUPER_ADMIN' && !session.impersonatingFromUserId) {
    res.status(403).json({ error: 'This workspace is suspended. Contact platform support.' });
    return;
  }

  req.session = session;
  req.currentUser = {
    ...sanitizeUser(storedUser),
    tenantId: session.tenantId,
    role: session.role,
  };
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.currentUser || !allowedRoles.includes(req.currentUser.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
