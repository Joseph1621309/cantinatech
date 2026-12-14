import type { DatabaseSync } from 'node:sqlite';
import type {
  Order,
  OrderItem,
  OrderStatus,
  OrderStatusHistoryEntry,
  Payment,
  PaymentMethod,
  PaymentStatus,
  PublicMonitorOrder,
  UserRole,
} from '../../shared/types.ts';

interface OrderRow {
  id: number;
  public_order_number: number;
  pickup_code: string;
  user_id: number;
  customer_name: string;
  customer_role: UserRole;
  status: OrderStatus;
  subtotal: number;
  total_amount: number;
  notes: string | null;
  is_contingency: number;
  contingency_validated: number;
  contingency_validated_by: number | null;
  stock_deducted: number;
  stock_restored: number;
  created_at: string;
  updated_at: string;
}

export class OrderRepository {
  constructor(private db: DatabaseSync) {}

  getNextEvenPublicNumber(): number {
    const row = this.db.prepare('SELECT MAX(public_order_number) as maxNum FROM orders').get() as {
      maxNum: number | null;
    };
    const base = row.maxNum && row.maxNum >= 1000 ? row.maxNum : 1000;
    return base % 2 === 0 ? base + 2 : base + 1;
  }

  countUserOrdersToday(userId: number): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) as cnt FROM orders
         WHERE user_id = ?
           AND date(created_at) = date('now')
           AND status != 'CANCELADO'`
      )
      .get(userId) as { cnt: number };
    return row.cnt;
  }

  findById(id: number): Order | null {
    const row = this.db
      .prepare(
        `SELECT o.*, u.name as customer_name, u.role as customer_role
         FROM orders o
         JOIN users u ON u.id = o.user_id
         WHERE o.id = ?`
      )
      .get(id) as OrderRow | undefined;
    return row ? this.hydrateOrder(row) : null;
  }

  findPaymentById(paymentId: number): Payment | null {
    const row = this.db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId) as
      | {
          id: number;
          order_id: number;
          method: PaymentMethod;
          status: PaymentStatus;
          amount: number;
          transaction_code: string;
          pix_copy_paste: string | null;
          card_brand: string | null;
          card_last4: string | null;
          confirmed_at: string | null;
          refunded_at: string | null;
          created_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      orderId: row.order_id,
      method: row.method,
      status: row.status,
      amount: row.amount,
      transactionCode: row.transaction_code,
      pixCopyPaste: row.pix_copy_paste,
      cardBrand: row.card_brand,
      cardLast4: row.card_last4,
      confirmedAt: row.confirmed_at,
      refundedAt: row.refunded_at,
      createdAt: row.created_at,
    };
  }

  findPaymentByOrderId(orderId: number): Payment | null {
    const row = this.db.prepare('SELECT id FROM payments WHERE order_id = ?').get(orderId) as
      | { id: number }
      | undefined;
    return row ? this.findPaymentById(row.id) : null;
  }

  listOrders(filters?: {
    userId?: number;
    status?: OrderStatus | '';
    limit?: number;
    excludeDeliveredAndCancelled?: boolean;
  }): Order[] {
    let sql = `
      SELECT o.*, u.name as customer_name, u.role as customer_role
      FROM orders o
      JOIN users u ON u.id = o.user_id
      WHERE 1=1
    `;
    const params: (string | number)[] = [];
    if (filters?.userId) {
      sql += ' AND o.user_id = ?';
      params.push(filters.userId);
    }
    if (filters?.status) {
      sql += ' AND o.status = ?';
      params.push(filters.status);
    }
    if (filters?.excludeDeliveredAndCancelled) {
      sql += " AND o.status IN ('AGUARDANDO_PREPARO', 'EM_PREPARO', 'PRONTO_PARA_RETIRADA')";
    }
    sql += ' ORDER BY o.created_at DESC, o.id DESC LIMIT ?';
    params.push(filters?.limit ?? 100);

    const rows = this.db.prepare(sql).all(...params) as unknown as OrderRow[];
    return rows.map((r) => this.hydrateOrder(r));
  }

  listOperationalQueue(): Order[] {
    const rows = this.db
      .prepare(
        `SELECT o.*, u.name as customer_name, u.role as customer_role
         FROM orders o
         JOIN users u ON u.id = o.user_id
         WHERE o.status IN ('AGUARDANDO_PREPARO', 'EM_PREPARO', 'PRONTO_PARA_RETIRADA')
         ORDER BY
           CASE o.status
             WHEN 'EM_PREPARO' THEN 1
             WHEN 'AGUARDANDO_PREPARO' THEN 2
             WHEN 'PRONTO_PARA_RETIRADA' THEN 3
             ELSE 4
           END,
           o.created_at ASC`
      )
      .all() as unknown as OrderRow[];
    return rows.map((r) => this.hydrateOrder(r));
  }

  listPublicMonitor(): PublicMonitorOrder[] {
    const rows = this.db
      .prepare(
        `SELECT public_order_number, status, updated_at
         FROM orders
         WHERE status IN ('AGUARDANDO_PREPARO', 'EM_PREPARO', 'PRONTO_PARA_RETIRADA')
         ORDER BY
           CASE status
             WHEN 'PRONTO_PARA_RETIRADA' THEN 1
             WHEN 'EM_PREPARO' THEN 2
             ELSE 3
           END,
           updated_at DESC
         LIMIT 40`
      )
      .all() as Array<{ public_order_number: number; status: OrderStatus; updated_at: string }>;

    return rows.map((r) => ({
      publicOrderNumber: r.public_order_number,
      status: r.status,
      updatedAt: r.updated_at,
    }));
  }

  private hydrateOrder(row: OrderRow): Order {
    const itemRows = this.db
      .prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
      .all(row.id) as Array<{
      id: number;
      order_id: number;
      product_id: number;
      product_name: string;
      quantity: number;
      original_unit_price: number | null;
      unit_price: number;
      discount_amount: number | null;
      applied_promotion_id: number | null;
      applied_promotion_label: string | null;
      total_price: number;
      notes: string | null;
    }>;

    const items: OrderItem[] = itemRows.map((it) => {
      const custRows = this.db
        .prepare('SELECT * FROM order_item_customizations WHERE order_item_id = ?')
        .all(it.id) as Array<{
        id: number;
        option_id: number | null;
        group_name: string | null;
        option_type: string | null;
        option_name: string;
        replaces_ingredient_name: string | null;
        price_delta: number;
      }>;
      return {
        id: it.id,
        orderId: it.order_id,
        productId: it.product_id,
        productName: it.product_name,
        quantity: it.quantity,
        originalUnitPrice: it.original_unit_price ?? it.unit_price,
        unitPrice: it.unit_price,
        discountAmount: it.discount_amount ?? 0,
        appliedPromotionId: it.applied_promotion_id ?? null,
        appliedPromotionLabel: it.applied_promotion_label ?? null,
        totalPrice: it.total_price,
        notes: it.notes,
        customizations: custRows.map((c) => ({
          id: c.id,
          optionId: c.option_id,
          groupName: c.group_name,
          optionType: c.option_type,
          optionName: c.option_name,
          replacesIngredientName: c.replaces_ingredient_name,
          priceDelta: c.price_delta,
        })),
      };
    });

    const histRows = this.db
      .prepare(
        `SELECT h.*, u.name as changed_by_name
         FROM order_status_history h
         LEFT JOIN users u ON u.id = h.changed_by_user_id
         WHERE h.order_id = ?
         ORDER BY h.created_at ASC, h.id ASC`
      )
      .all(row.id) as Array<{
      id: number;
      order_id: number;
      from_status: OrderStatus | null;
      to_status: OrderStatus;
      changed_by_user_id: number | null;
      changed_by_name: string | null;
      reason: string | null;
      created_at: string;
    }>;

    const statusHistory: OrderStatusHistoryEntry[] = histRows.map((h) => ({
      id: h.id,
      orderId: h.order_id,
      fromStatus: h.from_status,
      toStatus: h.to_status,
      changedByUserId: h.changed_by_user_id,
      changedByName: h.changed_by_name,
      reason: h.reason,
      createdAt: h.created_at,
    }));

    return {
      id: row.id,
      publicOrderNumber: row.public_order_number,
      pickupCode: row.pickup_code,
      userId: row.user_id,
      customerName: row.customer_name,
      customerRole: row.customer_role,
      status: row.status,
      subtotal: row.subtotal,
      totalAmount: row.total_amount,
      notes: row.notes,
      isContingency: row.is_contingency === 1,
      contingencyValidated: row.contingency_validated === 1,
      contingencyValidatedBy: row.contingency_validated_by,
      stockDeducted: row.stock_deducted === 1,
      stockRestored: row.stock_restored === 1,
      items,
      payment: this.findPaymentByOrderId(row.id),
      statusHistory,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
