import type { DatabaseSync } from 'node:sqlite';
import type {
  BusinessSettings,
  Incident,
  IncidentSeverity,
  NotificationItem,
  OperatingHour,
  SupportTicket,
  TicketStatus,
  UserRole,
} from '../../shared/types.ts';

export class SupportRepository {
  constructor(private db: DatabaseSync) {}

  createTicket(data: { userId: number; orderId?: number | null; subject: string; description: string }): SupportTicket {
    const res = this.db
      .prepare(
        `INSERT INTO support_tickets (user_id, order_id, subject, description, status)
         VALUES (?, ?, ?, ?, 'ABERTO')`
      )
      .run(data.userId, data.orderId ?? null, data.subject, data.description);
    return this.findTicketById(Number(res.lastInsertRowid))!;
  }

  findTicketById(id: number): SupportTicket | null {
    const row = this.db
      .prepare(
        `SELECT t.*, u.name as user_name, o.public_order_number
         FROM support_tickets t
         JOIN users u ON u.id = t.user_id
         LEFT JOIN orders o ON o.id = t.order_id
         WHERE t.id = ?`
      )
      .get(id) as
      | {
          id: number;
          user_id: number;
          user_name: string;
          order_id: number | null;
          public_order_number: number | null;
          subject: string;
          description: string;
          status: TicketStatus;
          resolution_notes: string | null;
          created_at: string;
          updated_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      userName: row.user_name,
      orderId: row.order_id,
      publicOrderNumber: row.public_order_number,
      subject: row.subject,
      description: row.description,
      status: row.status,
      resolutionNotes: row.resolution_notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  listTickets(userId?: number): SupportTicket[] {
    let sql = `
      SELECT t.*, u.name as user_name, o.public_order_number
      FROM support_tickets t
      JOIN users u ON u.id = t.user_id
      LEFT JOIN orders o ON o.id = t.order_id
      WHERE 1=1
    `;
    const params: number[] = [];
    if (userId) {
      sql += ' AND t.user_id = ?';
      params.push(userId);
    }
    sql += ' ORDER BY t.created_at DESC';
    const rows = this.db.prepare(sql).all(...params) as Array<{
      id: number;
      user_id: number;
      user_name: string;
      order_id: number | null;
      public_order_number: number | null;
      subject: string;
      description: string;
      status: TicketStatus;
      resolution_notes: string | null;
      created_at: string;
      updated_at: string;
    }>;

    return rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      userName: row.user_name,
      orderId: row.order_id,
      publicOrderNumber: row.public_order_number,
      subject: row.subject,
      description: row.description,
      status: row.status,
      resolutionNotes: row.resolution_notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  updateTicket(id: number, data: { status?: TicketStatus; resolutionNotes?: string | null }): SupportTicket | null {
    const current = this.findTicketById(id);
    if (!current) return null;
    this.db
      .prepare(
        `UPDATE support_tickets
         SET status = ?, resolution_notes = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        data.status ?? current.status,
        data.resolutionNotes !== undefined ? data.resolutionNotes : current.resolutionNotes ?? null,
        id
      );
    return this.findTicketById(id);
  }

  createIncident(data: {
    reportedByUserId: number;
    orderId?: number | null;
    productId?: number | null;
    ingredientId?: number | null;
    incidentType: 'INDISPONIBILIDADE' | 'PROBLEMA_PEDIDO' | 'CONTINGENCIA' | 'OUTRO';
    severity: IncidentSeverity;
    description: string;
    isContingency?: boolean;
  }): Incident {
    const res = this.db
      .prepare(
        `INSERT INTO incidents
         (reported_by_user_id, order_id, product_id, ingredient_id, incident_type, severity, description, is_resolved, is_contingency, validated_by_manager)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0)`
      )
      .run(
        data.reportedByUserId,
        data.orderId ?? null,
        data.productId ?? null,
        data.ingredientId ?? null,
        data.incidentType,
        data.severity,
        data.description,
        data.isContingency ? 1 : 0
      );
    return this.listIncidents().find((i) => i.id === Number(res.lastInsertRowid))!;
  }

  listIncidents(): Incident[] {
    const rows = this.db
      .prepare(
        `SELECT i.*, u.name as reported_by_name, o.public_order_number, p.name as product_name, ing.name as ingredient_name
         FROM incidents i
         JOIN users u ON u.id = i.reported_by_user_id
         LEFT JOIN orders o ON o.id = i.order_id
         LEFT JOIN products p ON p.id = i.product_id
         LEFT JOIN ingredients ing ON ing.id = i.ingredient_id
         ORDER BY i.created_at DESC`
      )
      .all() as Array<{
      id: number;
      reported_by_user_id: number;
      reported_by_name: string;
      order_id: number | null;
      public_order_number: number | null;
      product_id: number | null;
      product_name: string | null;
      ingredient_id: number | null;
      ingredient_name: string | null;
      incident_type: Incident['incidentType'];
      severity: IncidentSeverity;
      description: string;
      is_resolved: number;
      is_contingency: number;
      validated_by_manager: number;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      reportedByUserId: r.reported_by_user_id,
      reportedByName: r.reported_by_name,
      orderId: r.order_id,
      publicOrderNumber: r.public_order_number,
      productId: r.product_id,
      productName: r.product_name,
      ingredientId: r.ingredient_id,
      ingredientName: r.ingredient_name,
      incidentType: r.incident_type,
      severity: r.severity,
      description: r.description,
      isResolved: r.is_resolved === 1,
      isContingency: r.is_contingency === 1,
      validatedByManager: r.validated_by_manager === 1,
      createdAt: r.created_at,
    }));
  }

  validateOrResolveIncident(id: number, managerId: number, resolve = true): void {
    this.db
      .prepare(
        `UPDATE incidents
         SET is_resolved = ?, validated_by_manager = 1, validated_by_user_id = ?
         WHERE id = ?`
      )
      .run(resolve ? 1 : 0, managerId, id);
  }

  createNotification(data: {
    userId?: number | null;
    targetRole?: UserRole | null;
    title: string;
    message: string;
    eventType: string;
    relatedOrderId?: number | null;
  }): NotificationItem {
    const res = this.db
      .prepare(
        `INSERT INTO notifications (user_id, target_role, title, message, event_type, related_order_id, is_read)
         VALUES (?, ?, ?, ?, ?, ?, 0)`
      )
      .run(
        data.userId ?? null,
        data.targetRole ?? null,
        data.title,
        data.message,
        data.eventType,
        data.relatedOrderId ?? null
      );
    const r = this.db.prepare('SELECT * FROM notifications WHERE id = ?').get(Number(res.lastInsertRowid)) as {
      id: number;
      user_id: number | null;
      target_role: UserRole | null;
      title: string;
      message: string;
      event_type: string;
      related_order_id: number | null;
      is_read: number;
      created_at: string;
    };
    return {
      id: r.id,
      userId: r.user_id,
      targetRole: r.target_role,
      title: r.title,
      message: r.message,
      eventType: r.event_type,
      relatedOrderId: r.related_order_id,
      isRead: r.is_read === 1,
      createdAt: r.created_at,
    };
  }

  listNotificationsForUser(userId: number, role: UserRole): NotificationItem[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM notifications
         WHERE user_id = ? OR (user_id IS NULL AND target_role = ?)
         ORDER BY created_at DESC, id DESC
         LIMIT 30`
      )
      .all(userId, role) as Array<{
      id: number;
      user_id: number | null;
      target_role: UserRole | null;
      title: string;
      message: string;
      event_type: string;
      related_order_id: number | null;
      is_read: number;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      targetRole: r.target_role,
      title: r.title,
      message: r.message,
      eventType: r.event_type,
      relatedOrderId: r.related_order_id,
      isRead: r.is_read === 1,
      createdAt: r.created_at,
    }));
  }

  markNotificationRead(id: number, userId: number, role: UserRole): void {
    this.db
      .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND (user_id = ? OR (user_id IS NULL AND target_role = ?))')
      .run(id, userId, role);
  }

  getOperatingHours(): OperatingHour[] {
    const rows = this.db.prepare('SELECT * FROM operating_hours ORDER BY day_of_week ASC').all() as Array<{
      id: number;
      day_of_week: number;
      day_name: string;
      is_open: number;
      open_time: string;
      close_time: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      dayOfWeek: r.day_of_week,
      dayName: r.day_name,
      isOpen: r.is_open === 1,
      openTime: r.open_time,
      closeTime: r.close_time,
    }));
  }

  updateOperatingHour(dayOfWeek: number, data: { isOpen: boolean; openTime: string; closeTime: string }): void {
    this.db
      .prepare('UPDATE operating_hours SET is_open = ?, open_time = ?, close_time = ? WHERE day_of_week = ?')
      .run(data.isOpen ? 1 : 0, data.openTime, data.closeTime, dayOfWeek);
  }

  getBusinessSettings(): BusinessSettings {
    const rows = this.db.prepare('SELECT key, value FROM business_settings').all() as Array<{
      key: string;
      value: string;
    }>;
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      canteenName: map.get('canteenName') ?? 'CantinaTech Corporativa',
      maxOrdersPerEmployeePerDay: Number(map.get('maxOrdersPerEmployeePerDay') ?? '5'),
      preorderCutoffTime: map.get('preorderCutoffTime') ?? '22:30',
      enforceOperatingHours: (map.get('enforceOperatingHours') ?? 'true') === 'true',
      allowDemoCheckoutInstant: (map.get('allowDemoCheckoutInstant') ?? 'true') === 'true',
    };
  }

  updateBusinessSettings(settings: Partial<BusinessSettings>): BusinessSettings {
    const upsert = this.db.prepare(
      `INSERT INTO business_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    );
    if (settings.canteenName !== undefined) upsert.run('canteenName', String(settings.canteenName));
    if (settings.maxOrdersPerEmployeePerDay !== undefined) {
      upsert.run('maxOrdersPerEmployeePerDay', String(settings.maxOrdersPerEmployeePerDay));
    }
    if (settings.preorderCutoffTime !== undefined) upsert.run('preorderCutoffTime', String(settings.preorderCutoffTime));
    if (settings.enforceOperatingHours !== undefined) {
      upsert.run('enforceOperatingHours', settings.enforceOperatingHours ? 'true' : 'false');
    }
    if (settings.allowDemoCheckoutInstant !== undefined) {
      upsert.run('allowDemoCheckoutInstant', settings.allowDemoCheckoutInstant ? 'true' : 'false');
    }
    return this.getBusinessSettings();
  }

  getTeamAccessToken(): string {
    const row = this.db
      .prepare("SELECT value FROM business_settings WHERE key = 'teamAccessToken'")
      .get() as { value: string } | undefined;
    const token = row?.value?.trim();
    return token && token.length > 0 ? token : '5121295';
  }

  updateTeamAccessToken(token: string): string {
    const clean = token.trim();
    this.db
      .prepare(
        `INSERT INTO business_settings (key, value, updated_at) VALUES ('teamAccessToken', ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      )
      .run(clean);
    return clean;
  }

  listAuditLogs(limit = 80): Array<{
    id: number;
    userId: number | null;
    userName: string | null;
    action: string;
    entityType: string;
    entityId: string | null;
    details: string | null;
    createdAt: string;
  }> {
    const rows = this.db
      .prepare(
        `SELECT a.*, u.name as user_name
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.user_id
         ORDER BY a.created_at DESC, a.id DESC
         LIMIT ?`
      )
      .all(limit) as Array<{
      id: number;
      user_id: number | null;
      user_name: string | null;
      action: string;
      entity_type: string;
      entity_id: string | null;
      details: string | null;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      userName: r.user_name,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      details: r.details,
      createdAt: r.created_at,
    }));
  }

  listTeamAuditLogs(limit = 80): Array<{
    id: number;
    userId: number | null;
    userName: string | null;
    action: string;
    entityType: string;
    entityId: string | null;
    details: string | null;
    createdAt: string;
  }> {
    const rows = this.db
      .prepare(
        `SELECT a.*, u.name as user_name
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.user_id
         WHERE a.entity_type IN ('USER', 'STAFF', 'SETTINGS')
         ORDER BY a.created_at DESC, a.id DESC
         LIMIT ?`
      )
      .all(limit) as Array<{
      id: number;
      user_id: number | null;
      user_name: string | null;
      action: string;
      entity_type: string;
      entity_id: string | null;
      details: string | null;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      userName: r.user_name,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      details: r.details,
      createdAt: r.created_at,
    }));
  }
}
