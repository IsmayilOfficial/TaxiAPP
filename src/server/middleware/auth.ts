import type { Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { auditLogs, users } from '../../db/schema.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';

export function getJwtSecret(): string {
  const secret = process.env['JWT_SECRET'];
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 characters');
  }
  return secret;
}

export interface DbUser {
  id: number;
  uid: string | null;
  email: string;
  fullName: string;
  mobileNumber: string;
  avatarUrl: string | null;
  roleId: number;
  role: string;
  walletBalance: number;
  privacyShareLocation: boolean;
  notificationsEnabled: boolean;
}

export interface AuthRequest extends Request {
  currentUser?: DbUser;
}

export function signAppToken(user: { id: number; email: string; roleId: number; role: string }): string {
  return jwt.sign(
    { sub: user.id, email: user.email, role_id: user.roleId, role: user.role },
    getJwtSecret(),
    { expiresIn: '24h' }
  );
}

export async function verifyBearerToken(token: string): Promise<DbUser | null> {
  if (!token) return null;

  // 1. Try custom JWT first if structured like our app token
  try {
    const payload = jwt.verify(token, getJwtSecret()) as { sub?: number };
    if (payload && typeof payload.sub === 'number') {
      const rows = await db.select().from(users).where(eq(users.id, payload.sub)).limit(1);
      if (rows[0]) {
        return rows[0];
      }
    }
  } catch {
    // Fall through to Firebase ID token verification
  }

  // 2. Verify Firebase Auth ID token
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    const uid = decoded.uid;

    let rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (!rows[0] && email) {
      rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    }

    if (rows[0]) {
      if (!rows[0].uid) {
        const updated = await db
          .update(users)
          .set({ uid, avatarUrl: decoded.picture || rows[0].avatarUrl || '', updatedAt: new Date() })
          .where(eq(users.id, rows[0].id))
          .returning();
        return updated[0];
      }
      return rows[0];
    }

    const initialAdmin = (process.env['INITIAL_ADMIN_EMAIL'] || '').toLowerCase();
    const isInitialAdmin = Boolean(initialAdmin && email && email === initialAdmin);

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email: email || `${uid}@firebase.local`,
        fullName: decoded.name || email.split('@')[0] || 'Rider',
        avatarUrl: decoded.picture || '',
        roleId: isInitialAdmin ? 3 : 1,
        role: isInitialAdmin ? 'admin' : 'customer',
        walletBalance: 25.0,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: email || `${uid}@firebase.local`, updatedAt: new Date() },
      })
      .returning();

    return inserted[0] || null;
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const user = await verifyBearerToken(match[1].trim());
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired authentication token' });
      return;
    }
    req.currentUser = user;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Authentication failed' });
  }
};

export const requireRole = (...allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.currentUser) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.currentUser.role)) {
      res.status(403).json({ error: 'Forbidden: insufficient permissions' });
      return;
    }
    next();
  };
};

export async function recordAuditLog(
  actorUserId: number | null,
  action: string,
  entityType: string,
  entityId: string | number,
  details: string,
  ipAddress = ''
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorUserId,
      action,
      entityType,
      entityId: String(entityId),
      details,
      ipAddress,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again shortly.' },
});

export const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded. Please slow down requests.' },
});
