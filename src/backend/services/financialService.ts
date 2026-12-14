import type { DatabaseSync } from 'node:sqlite';
import { FinancialRepository, resolvePeriodRange } from '../repositories/financialRepository.ts';

export class FinancialService {
  private repo: FinancialRepository;

  constructor(private db: DatabaseSync) {
    this.repo = new FinancialRepository(db);
  }

  getDashboard(period?: string, startDate?: string, endDate?: string) {
    const range = resolvePeriodRange(period, startDate, endDate);
    return this.repo.getDashboard(range);
  }

  exportCsv(period?: string, startDate?: string, endDate?: string): string {
    const range = resolvePeriodRange(period, startDate, endDate);
    const rows = this.repo.getSalesExportRows(range);
    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '');
      if (/[",\n;]/.test(s)) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const header = ['Numero_Pedido', 'Data_Hora', 'Status', 'Pagamento', 'Total_BRL', 'Itens'].join(',');
    const lines = rows.map((r) =>
      [
        r.publicOrderNumber,
        r.createdAt,
        r.status,
        r.paymentMethod,
        r.totalAmount.toFixed(2),
        r.itemsSummary,
      ]
        .map(escapeCsv)
        .join(',')
    );
    return [header, ...lines].join('\n');
  }
}
