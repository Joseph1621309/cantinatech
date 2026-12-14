import type { DatabaseSync } from 'node:sqlite';
import type { FinancialDashboardData } from '../../shared/types.ts';

export interface DateRange {
  period: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  prevStartDate: string;
  prevEndDate: string;
}

export function resolvePeriodRange(period = '30d', customStart?: string, customEnd?: string): DateRange {
  const now = new Date();
  const toIsoDate = (d: Date) => d.toISOString().slice(0, 10);

  let start = new Date(now);
  let end = new Date(now);

  if (period === 'today') {
    start = new Date(now);
  } else if (period === '7d') {
    start.setDate(now.getDate() - 6);
  } else if (period === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
  } else if (period === 'prev_month') {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    end = new Date(now.getFullYear(), now.getMonth(), 0);
  } else if (period === 'custom' && customStart && customEnd) {
    start = new Date(customStart);
    end = new Date(customEnd);
  } else {
    // 30d default
    start.setDate(now.getDate() - 29);
  }

  const diffDays = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1);
  const prevEnd = new Date(start);
  prevEnd.setDate(start.getDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevEnd.getDate() - (diffDays - 1));

  return {
    period,
    startDate: toIsoDate(start),
    endDate: toIsoDate(end),
    prevStartDate: toIsoDate(prevStart),
    prevEndDate: toIsoDate(prevEnd),
  };
}

export class FinancialRepository {
  constructor(private db: DatabaseSync) {}

  getDashboard(range: DateRange): FinancialDashboardData {
    const summary = this.db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN o.status NOT IN ('CANCELADO', 'AGUARDANDO_PAGAMENTO') THEN o.total_amount ELSE 0 END), 0) as total_revenue,
           COUNT(CASE WHEN o.status NOT IN ('CANCELADO', 'AGUARDANDO_PAGAMENTO') THEN 1 END) as order_count,
           COUNT(CASE WHEN o.status = 'CANCELADO' THEN 1 END) as cancelled_count
         FROM orders o
         WHERE date(o.created_at) BETWEEN ? AND ?`
      )
      .get(range.startDate, range.endDate) as {
      total_revenue: number;
      order_count: number;
      cancelled_count: number;
    };

    const costsRow = this.db
      .prepare(
        `SELECT COALESCE(SUM(oi.quantity * p.unit_cost), 0) as item_costs
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         JOIN products p ON p.id = oi.product_id
         WHERE o.status NOT IN ('CANCELADO', 'AGUARDANDO_PAGAMENTO')
           AND date(o.created_at) BETWEEN ? AND ?`
      )
      .get(range.startDate, range.endDate) as { item_costs: number };

    const invEntryCosts = this.db
      .prepare(
        `SELECT COALESCE(SUM(total_cost), 0) as entry_costs
         FROM inventory_movements
         WHERE movement_type = 'ENTRADA'
           AND date(created_at) BETWEEN ? AND ?`
      )
      .get(range.startDate, range.endDate) as { entry_costs: number };

    const prevRow = this.db
      .prepare(
        `SELECT COALESCE(SUM(total_amount), 0) as prev_revenue
         FROM orders
         WHERE status NOT IN ('CANCELADO', 'AGUARDANDO_PAGAMENTO')
           AND date(created_at) BETWEEN ? AND ?`
      )
      .get(range.prevStartDate, range.prevEndDate) as { prev_revenue: number };

    const seriesRows = this.db
      .prepare(
        `SELECT
           date(o.created_at) as dt,
           COALESCE(SUM(o.total_amount), 0) as revenue,
           COUNT(DISTINCT o.id) as orders,
           COALESCE(SUM((SELECT SUM(oi.quantity * p.unit_cost) FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = o.id)), 0) as costs
         FROM orders o
         WHERE o.status NOT IN ('CANCELADO', 'AGUARDANDO_PAGAMENTO')
           AND date(o.created_at) BETWEEN ? AND ?
         GROUP BY date(o.created_at)
         ORDER BY dt ASC`
      )
      .all(range.startDate, range.endDate) as Array<{
      dt: string;
      revenue: number;
      orders: number;
      costs: number;
    }>;

    const topProductRows = this.db
      .prepare(
        `SELECT
           oi.product_id,
           oi.product_name as name,
           SUM(oi.quantity) as qty_sold,
           SUM(oi.total_price) as revenue
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE o.status NOT IN ('CANCELADO', 'AGUARDANDO_PAGAMENTO')
           AND date(o.created_at) BETWEEN ? AND ?
         GROUP BY oi.product_id, oi.product_name
         ORDER BY qty_sold DESC, revenue DESC
         LIMIT 8`
      )
      .all(range.startDate, range.endDate) as Array<{
      product_id: number;
      name: string;
      qty_sold: number;
      revenue: number;
    }>;

    const categoryRows = this.db
      .prepare(
        `SELECT
           c.name as category_name,
           SUM(oi.quantity) as items_count,
           SUM(oi.total_price) as revenue
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         JOIN products p ON p.id = oi.product_id
         JOIN categories c ON c.id = p.category_id
         WHERE o.status NOT IN ('CANCELADO', 'AGUARDANDO_PAGAMENTO')
           AND date(o.created_at) BETWEEN ? AND ?
         GROUP BY c.id, c.name
         ORDER BY revenue DESC`
      )
      .all(range.startDate, range.endDate) as Array<{
      category_name: string;
      items_count: number;
      revenue: number;
    }>;

    const totalRevenue = Number(summary.total_revenue.toFixed(2));
    const totalCosts = Number(Math.max(costsRow.item_costs, invEntryCosts.entry_costs > 0 ? costsRow.item_costs : 0).toFixed(2));
    const avgTicket = summary.order_count > 0 ? Number((totalRevenue / summary.order_count).toFixed(2)) : 0;
    const prevRev = Number(prevRow.prev_revenue.toFixed(2));
    const growth =
      prevRev > 0 ? Number((((totalRevenue - prevRev) / prevRev) * 100).toFixed(1)) : totalRevenue > 0 ? 100 : 0;

    return {
      period: range.period,
      startDate: range.startDate,
      endDate: range.endDate,
      totalRevenue,
      totalCosts,
      estimatedProfit: Number((totalRevenue - totalCosts).toFixed(2)),
      orderCount: summary.order_count,
      cancelledCount: summary.cancelled_count,
      averageTicket: avgTicket,
      previousPeriodRevenue: prevRev,
      revenueGrowthPercent: growth,
      revenueSeries: seriesRows.map((s) => ({
        date: s.dt,
        revenue: Number(s.revenue.toFixed(2)),
        orders: s.orders,
        costs: Number(s.costs.toFixed(2)),
      })),
      topProducts: topProductRows.map((p) => ({
        productId: p.product_id,
        name: p.name,
        quantitySold: p.qty_sold,
        revenue: Number(p.revenue.toFixed(2)),
      })),
      categoryDistribution: categoryRows.map((c) => ({
        categoryName: c.category_name,
        orderItemsCount: c.items_count,
        revenue: Number(c.revenue.toFixed(2)),
      })),
    };
  }

  getSalesExportRows(range: DateRange): Array<{
    publicOrderNumber: number;
    createdAt: string;
    status: string;
    paymentMethod: string;
    totalAmount: number;
    itemsSummary: string;
  }> {
    const rows = this.db
      .prepare(
        `SELECT
           o.public_order_number,
           o.created_at,
           o.status,
           COALESCE(pay.method, 'N/A') as payment_method,
           o.total_amount,
           GROUP_CONCAT(oi.quantity || 'x ' || oi.product_name, '; ') as items_summary
         FROM orders o
         LEFT JOIN payments pay ON pay.order_id = o.id
         LEFT JOIN order_items oi ON oi.order_id = o.id
         WHERE date(o.created_at) BETWEEN ? AND ?
         GROUP BY o.id
         ORDER BY o.created_at DESC`
      )
      .all(range.startDate, range.endDate) as Array<{
      public_order_number: number;
      created_at: string;
      status: string;
      payment_method: string;
      total_amount: number;
      items_summary: string | null;
    }>;

    return rows.map((r) => ({
      publicOrderNumber: r.public_order_number,
      createdAt: r.created_at,
      status: r.status,
      paymentMethod: r.payment_method,
      totalAmount: r.total_amount,
      itemsSummary: r.items_summary ?? '',
    }));
  }
}
