import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../../database/connection.ts';
import type { UserRole } from '../../shared/types.ts';
import { AppError, ForbiddenError, UnauthorizedError } from '../utils/errors.ts';
import { verifySessionToken, type SessionTokenPayload } from '../utils/security.ts';

export interface AuthenticatedRequest extends Request {
  auth?: SessionTokenPayload & { mustChangePassword?: boolean };
}

export function authenticate(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next(new UnauthorizedError('Token de autenticação ausente.'));
    return;
  }

  const token = header.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    next(new UnauthorizedError('Sessão inválida ou expirada.'));
    return;
  }

  const db = getDb();
  const userRow = db
    .prepare('SELECT id, email, role, name, is_active, must_change_password FROM users WHERE id = ?')
    .get(payload.sub) as
    | { id: number; email: string; role: UserRole; name: string; is_active: number; must_change_password: number }
    | undefined;

  if (!userRow || userRow.is_active !== 1) {
    next(new UnauthorizedError('Usuário inativo ou não encontrado.'));
    return;
  }

  req.auth = {
    sub: userRow.id,
    email: userRow.email,
    role: userRow.role,
    name: userRow.name,
    exp: payload.exp,
    mustChangePassword: userRow.must_change_password === 1,
  };
  next();
}

export function requirePasswordUpdated(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (req.auth?.mustChangePassword) {
    res.status(403).json({
      success: false,
      error: {
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'Redefina sua senha temporária no primeiro acesso antes de utilizar o sistema.',
      },
    });
    return;
  }
  next();
}

export function authorize(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new UnauthorizedError());
      return;
    }
    if (req.auth.mustChangePassword) {
      next(new ForbiddenError('Redefina sua senha temporária antes de acessar esta funcionalidade.'));
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      next(new ForbiddenError('Perfil sem autorização para esta funcionalidade.'));
      return;
    }
    next();
  };
}

export function recordAuditLog(
  userId: number | null,
  action: string,
  entityType: string,
  entityId: string | number | null,
  details?: string
): void {
  try {
    const db = getDb();
    db.prepare(
      'INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, action, entityType, entityId !== null ? String(entityId) : null, details ?? null);
  } catch {
    // Audit write failures should not crash non-critical flows
  }
}

export function rateLimit(windowMs = 60_000, maxRequests = 120) {
  const rateBucket = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'local'}:${req.baseUrl}`;
    const now = Date.now();
    const entry = rateBucket.get(key);
    if (!entry || entry.resetAt <= now) {
      rateBucket.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      res.status(429).json({
        success: false,
        error: { code: 'RATE_LIMITED', message: 'Muitas requisições em sequência. Aguarde alguns segundos.' },
      });
      return;
    }
    next();
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Erro interno do servidor.';
  console.error('[CantinaTech API Error]', err);
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: process.env.NODE_ENV === 'production' ? 'Erro interno inesperado.' : message,
    },
  });
}
