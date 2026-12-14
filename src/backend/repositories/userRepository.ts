import type { DatabaseSync } from 'node:sqlite';
import type { User, UserRole } from '../../shared/types.ts';

interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  cpf: string | null;
  department: string | null;
  operational_function: string | null;
  phone: string | null;
  is_active: number;
  must_change_password: number;
  lgpd_consent_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapUser(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    cpf: row.cpf,
    department: row.department,
    operationalFunction: row.operational_function,
    phone: row.phone,
    isActive: row.is_active === 1,
    mustChangePassword: row.must_change_password === 1,
    lgpdConsentAt: row.lgpd_consent_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class UserRepository {
  constructor(private db: DatabaseSync) {}

  findByEmailWithHash(email: string): (User & { passwordHash: string }) | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as UserRow | undefined;
    if (!row) return null;
    return { ...mapUser(row), passwordHash: row.password_hash };
  }

  findById(id: number): User | null {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  findByCpf(cpf: string): User | null {
    const row = this.db.prepare('SELECT * FROM users WHERE cpf = ?').get(cpf) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  list(filters?: { search?: string; role?: UserRole | ''; activeOnly?: boolean }): User[] {
    let sql = 'SELECT * FROM users WHERE 1=1';
    const params: (string | number)[] = [];
    if (filters?.search) {
      sql += ' AND (name LIKE ? OR email LIKE ?)';
      const like = `%${filters.search}%`;
      params.push(like, like);
    }
    if (filters?.role) {
      sql += ' AND role = ?';
      params.push(filters.role);
    }
    if (filters?.activeOnly) {
      sql += ' AND is_active = 1';
    }
    sql += ' ORDER BY created_at DESC';
    const rows = this.db.prepare(sql).all(...params) as unknown as UserRow[];
    return rows.map(mapUser);
  }

  listByRoles(roles: UserRole[], search?: string): User[] {
    if (!roles.length) return [];
    const placeholders = roles.map(() => '?').join(',');
    let sql = `SELECT * FROM users WHERE role IN (${placeholders})`;
    const params: string[] = [...roles];
    if (search) {
      sql += ' AND (name LIKE ? OR email LIKE ? OR operational_function LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    sql += ' ORDER BY created_at DESC';
    const rows = this.db.prepare(sql).all(...params) as unknown as UserRow[];
    return rows.map(mapUser);
  }

  create(data: {
    name: string;
    email: string;
    passwordHash: string;
    role: UserRole;
    cpf: string | null;
    department: string | null;
    phone: string | null;
    operationalFunction?: string | null;
    mustChangePassword?: boolean;
    invitedByUserId?: number | null;
  }): User {
    const result = this.db
      .prepare(
        `INSERT INTO users (name, email, password_hash, role, cpf, department, operational_function, phone, is_active, must_change_password, invited_by_user_id, lgpd_consent_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, datetime('now'))`
      )
      .run(
        data.name,
        data.email.trim().toLowerCase(),
        data.passwordHash,
        data.role,
        data.cpf,
        data.department,
        data.operationalFunction ?? null,
        data.phone,
        data.mustChangePassword ? 1 : 0,
        data.invitedByUserId ?? null
      );

    const id = Number(result.lastInsertRowid);
    this.db
      .prepare('INSERT INTO lgpd_consents (user_id, purpose, granted) VALUES (?, ?, 1)')
      .run(id, 'TERMO_USO_E_PRIVACIDADE_CANTINATECH');
    return this.findById(id)!;
  }

  updateProfile(
    id: number,
    data: {
      name?: string;
      email?: string;
      department?: string | null;
      operationalFunction?: string | null;
      phone?: string | null;
      role?: UserRole;
    }
  ): User | null {
    const current = this.findById(id);
    if (!current) return null;

    this.db
      .prepare(
        `UPDATE users
         SET name = ?, email = ?, department = ?, operational_function = ?, phone = ?, role = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        data.name ?? current.name,
        data.email ? data.email.trim().toLowerCase() : current.email,
        data.department !== undefined ? data.department : current.department ?? null,
        data.operationalFunction !== undefined ? data.operationalFunction : current.operationalFunction ?? null,
        data.phone !== undefined ? data.phone : current.phone ?? null,
        data.role ?? current.role,
        id
      );

    return this.findById(id);
  }

  updateStatus(id: number, isActive: boolean): User | null {
    this.db
      .prepare("UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?")
      .run(isActive ? 1 : 0, id);
    return this.findById(id);
  }

  updatePassword(id: number, passwordHash: string, mustChangePassword = false): void {
    this.db
      .prepare("UPDATE users SET password_hash = ?, must_change_password = ?, updated_at = datetime('now') WHERE id = ?")
      .run(passwordHash, mustChangePassword ? 1 : 0, id);
  }

  createPasswordResetToken(userId: number, tokenHash: string, expiresAtIso: string): void {
    this.db
      .prepare('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)')
      .run(userId, tokenHash, expiresAtIso);
  }

  findValidPasswordReset(tokenHash: string): { id: number; userId: number } | null {
    const row = this.db
      .prepare(
        `SELECT id, user_id FROM password_resets
         WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now')`
      )
      .get(tokenHash) as { id: number; user_id: number } | undefined;
    return row ? { id: row.id, userId: row.user_id } : null;
  }

  markPasswordResetUsed(resetId: number): void {
    this.db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE id = ?").run(resetId);
  }

  requestLgpdDeletion(userId: number): void {
    this.db
      .prepare("UPDATE users SET deletion_requested_at = datetime('now'), updated_at = datetime('now') WHERE id = ?")
      .run(userId);
  }
}
