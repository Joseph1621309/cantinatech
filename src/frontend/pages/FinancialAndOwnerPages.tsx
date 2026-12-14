import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Printer, TrendingDown, TrendingUp } from 'lucide-react';
import { formatCurrencyBRL } from '../../shared/constants.ts';
import type { FinancialDashboardData, Ingredient, Order, Product } from '../../shared/types.ts';
import { InventoryAlertBadge } from '../components/StatusBadge.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/api.ts';

const CHART_COLORS = ['#79364F', '#C96D83', '#39877F', '#E5B75B', '#6D9D7B', '#E98F9A'];

export const ManagerDashboardPage: React.FC = () => {
  const [fin, setFin] = useState<FinancialDashboardData | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);

  useEffect(() => {
    void Promise.all([
      apiRequest<FinancialDashboardData>('/financial/dashboard?period=today'),
      apiRequest<Order[]>('/orders'),
      apiRequest<Product[]>('/products'),
      apiRequest<Ingredient[]>('/inventory'),
    ]).then(([f, o, p, i]) => {
      setFin(f);
      setOrders(o);
      setProducts(p);
      setIngredients(i);
    });
  }, []);

  const pendingOrders = orders.filter((o) => ['AGUARDANDO_PREPARO', 'EM_PREPARO', 'PRONTO_PARA_RETIRADA'].includes(o.status)).length;
  const completedOrders = orders.filter((o) => o.status === 'ENTREGUE').length;
  const cancelledOrders = orders.filter((o) => o.status === 'CANCELADO').length;
  const availableProducts = products.filter((p) => p.isAvailable).length;
  const unavailableProducts = products.length - availableProducts;
  const lowStock = ingredients.filter((i) => i.alertLevel !== 'NORMAL');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#79364F]">Dashboard Administrativo — Gerência</h1>
        <p className="text-sm text-[#6A6368]">Visão consolidada da operação diária, disponibilidade e alertas de estoque.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-5">
          <p className="text-xs text-[#6A6368]">Vendas de Hoje</p>
          <p className="text-2xl font-bold font-mono-tabular text-[#79364F] mt-1">
            {formatCurrencyBRL(fin?.totalRevenue ?? 0)}
          </p>
          <p className="text-xs text-[#39877F] mt-1 tabular-nums">{fin?.orderCount ?? 0} pedido(s) válido(s)</p>
        </div>
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-5">
          <p className="text-xs text-[#6A6368]">Fila Operacional</p>
          <p className="text-2xl font-bold font-mono-tabular text-[#39877F] mt-1">{pendingOrders}</p>
          <p className="text-xs text-[#6A6368] mt-1 tabular-nums">
            {completedOrders} concluídos · {cancelledOrders} cancelados
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-5">
          <p className="text-xs text-[#6A6368]">Cardápio Ativo</p>
          <p className="text-2xl font-bold font-mono-tabular text-[#6D9D7B] mt-1">{availableProducts}</p>
          <p className="text-xs text-[#C85B61] mt-1 tabular-nums">{unavailableProducts} indisponível(is)</p>
        </div>
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-5">
          <p className="text-xs text-[#6A6368]">Alertas de Estoque</p>
          <p className="text-2xl font-bold font-mono-tabular text-[#C85B61] mt-1">{lowStock.length}</p>
          <p className="text-xs text-[#6A6368] mt-1">Insumos em atenção/crítico</p>
        </div>
      </div>

      {lowStock.length > 0 && (
        <div className="rounded-2xl bg-white border border-[#E5B75B] p-5">
          <h2 className="text-sm font-bold text-[#79364F] mb-3">Insumos Próximos do Limite Mínimo</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {lowStock.map((ing) => (
              <div key={ing.id} className="p-3 rounded-xl bg-[#FFF7F7] border border-[#EBDCDC] flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#343238]">{ing.name}</p>
                  <p className="text-xs text-[#6A6368] font-mono-tabular">
                    {ing.currentQuantity} / mín. {ing.minimumQuantity} {ing.unit}
                  </p>
                </div>
                <InventoryAlertBadge level={ing.alertLevel} />
              </div>
            ))}
          </div>
        </div>
      )}

      <FinancialAnalyticsView title="Resumo Financeiro Operacional" section="overview" />
    </div>
  );
};

export const FinancialAnalyticsView: React.FC<{
  title: string;
  section?: 'overview' | 'sales' | 'revenue' | 'costs' | 'ticket' | 'top' | 'performance' | 'reports';
}> = ({ title }) => {
  const { showToast } = useToast();
  const [period, setPeriod] = useState<'today' | '7d' | '30d' | 'month' | 'prev_month' | 'custom'>('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [data, setData] = useState<FinancialDashboardData | null>(null);

  const load = useCallback(async () => {
    const q = new URLSearchParams({ period });
    if (period === 'custom' && customStart && customEnd) {
      q.set('startDate', customStart);
      q.set('endDate', customEnd);
    }
    const res = await apiRequest<FinancialDashboardData>(`/financial/dashboard?${q.toString()}`);
    setData(res);
  }, [period, customStart, customEnd]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportCsv = async () => {
    try {
      const q = new URLSearchParams({ period });
      if (period === 'custom' && customStart && customEnd) {
        q.set('startDate', customStart);
        q.set('endDate', customEnd);
      }
      const csv = await apiRequest<string>(`/financial/reports/export?${q.toString()}`);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cantinatech-relatorio-${period}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Relatório CSV exportado!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao exportar CSV.', 'error');
    }
  };

  if (!data) {
    return <div className="h-64 rounded-2xl bg-white border border-[#EBDCDC] animate-pulse" />;
  }

  const growthPositive = data.revenueGrowthPercent >= 0;

  return (
    <div className="space-y-6">
      {/* Header & Period Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#79364F]">{title}</h1>
          <p className="text-xs text-[#6A6368] font-mono-tabular">
            Período analisado: {data.startDate} até {data.endDate} (dados reais persistidos)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as typeof period)}
            aria-label="Filtrar período"
            className="min-h-[40px] rounded-xl border border-[#EBDCDC] bg-white px-3 text-xs font-semibold text-[#343238]"
          >
            <option value="today">Hoje</option>
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
            <option value="month">Mês atual</option>
            <option value="prev_month">Mês anterior</option>
            <option value="custom">Personalizado</option>
          </select>

          {period === 'custom' && (
            <>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#EBDCDC] bg-white px-2.5 text-xs"
              />
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#EBDCDC] bg-white px-2.5 text-xs"
              />
            </>
          )}

          <button
            type="button"
            onClick={() => void exportCsv()}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#39877F] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>Exportar CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#EBDCDC] bg-white text-[#79364F] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>PDF / Imprimir</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-4">
          <p className="text-xs text-[#6A6368]">Faturamento</p>
          <p className="text-xl font-bold font-mono-tabular text-[#79364F] mt-1">
            {formatCurrencyBRL(data.totalRevenue)}
          </p>
          <div className="mt-1 flex items-center gap-1 text-xs font-semibold">
            {growthPositive ? (
              <span className="inline-flex items-center gap-1 text-[#356444]">
                <TrendingUp className="w-3.5 h-3.5" /> +{data.revenueGrowthPercent}% vs anterior
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#C85B61]">
                <TrendingDown className="w-3.5 h-3.5" /> {data.revenueGrowthPercent}% vs anterior
              </span>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-4">
          <p className="text-xs text-[#6A6368]">Custos Registrados</p>
          <p className="text-xl font-bold font-mono-tabular text-[#343238] mt-1">
            {formatCurrencyBRL(data.totalCosts)}
          </p>
          <p className="text-xs text-[#6A6368] mt-1">Baseado nos insumos</p>
        </div>

        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-4">
          <p className="text-xs text-[#6A6368]">Margem Estimada</p>
          <p className="text-xl font-bold font-mono-tabular text-[#39877F] mt-1">
            {formatCurrencyBRL(data.estimatedProfit)}
          </p>
          <p className="text-xs text-[#6A6368] mt-1">Receita - Custos</p>
        </div>

        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-4">
          <p className="text-xs text-[#6A6368]">Ticket Médio</p>
          <p className="text-xl font-bold font-mono-tabular text-[#C96D83] mt-1">
            {formatCurrencyBRL(data.averageTicket)}
          </p>
          <p className="text-xs text-[#6A6368] mt-1">Por pedido válido</p>
        </div>

        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-4">
          <p className="text-xs text-[#6A6368]">Qtd. de Vendas</p>
          <p className="text-xl font-bold font-mono-tabular text-[#343238] mt-1">{data.orderCount}</p>
          <p className="text-xs text-[#C85B61] mt-1 tabular-nums">{data.cancelledCount} cancelado(s)</p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Line Chart: Revenue Evolution */}
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-5">
          <h2 className="text-sm font-bold text-[#79364F] mb-4">Evolução do Faturamento e Custos (R$)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.revenueSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F5F2F1" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6A6368' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6A6368' }} />
                <Tooltip />
                <Line type="monotone" dataKey="revenue" name="Faturamento" stroke="#C96D83" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="costs" name="Custos" stroke="#39877F" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Bar Chart: Sales per period */}
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-5">
          <h2 className="text-sm font-bold text-[#79364F] mb-4">Quantidade de Vendas por Dia</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.revenueSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F5F2F1" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6A6368' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6A6368' }} />
                <Tooltip />
                <Bar dataKey="orders" name="Pedidos" fill="#E98F9A" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Horizontal Bar Chart: Top Products */}
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-5">
          <h2 className="text-sm font-bold text-[#79364F] mb-4">Produtos Mais Vendidos (Qtd)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.topProducts} layout="vertical" margin={{ left: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F5F2F1" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#6A6368' }} />
                <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: '#343238' }} />
                <Tooltip />
                <Bar dataKey="quantitySold" name="Unidades" fill="#39877F" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Donut Chart: Category Distribution */}
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-5">
          <h2 className="text-sm font-bold text-[#79364F] mb-4">Distribuição por Categoria (R$)</h2>
          <div className="h-64 flex flex-col sm:flex-row items-center">
            <div className="w-full sm:w-2/3 h-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.categoryDistribution}
                    dataKey="revenue"
                    nameKey="categoryName"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={3}
                  >
                    {data.categoryDistribution.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="w-full sm:w-1/3 space-y-2 text-xs">
              {data.categoryDistribution.map((c, idx) => (
                <div key={c.categoryName} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                    />
                    <span className="truncate">{c.categoryName}</span>
                  </div>
                  <span className="font-mono-tabular font-semibold">{formatCurrencyBRL(c.revenue)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const OwnerAuditHistoryPage: React.FC = () => {
  const [logs, setLogs] = useState<
    Array<{
      id: number;
      userName: string | null;
      action: string;
      entityType: string;
      entityId: string | null;
      details: string | null;
      createdAt: string;
    }>
  >([]);

  useEffect(() => {
    void apiRequest<typeof logs>('/audit-logs').then(setLogs);
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#79364F]">Histórico Administrativo e Auditoria</h1>
        <p className="text-sm text-[#6A6368]">
          Rastreabilidade de alterações críticas e segurança LGPD (sem exposição desnecessária de dados pessoais).
        </p>
      </div>

      <div className="rounded-2xl bg-white border border-[#EBDCDC] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#EBDCDC] bg-[#FFF7F7] text-[#79364F]">
              <th className="py-3 px-4 font-semibold">Data/Hora</th>
              <th className="py-3 px-4 font-semibold">Ação</th>
              <th className="py-3 px-4 font-semibold">Entidade</th>
              <th className="py-3 px-4 font-semibold">Responsável</th>
              <th className="py-3 px-4 font-semibold">Detalhes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F5F2F1]">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="py-3 px-4 font-mono-tabular text-[#6A6368]">
                  {new Date(l.createdAt.replace(' ', 'T') + 'Z').toLocaleString('pt-BR')}
                </td>
                <td className="py-3 px-4 font-semibold text-[#79364F]">{l.action}</td>
                <td className="py-3 px-4">
                  {l.entityType} {l.entityId ? `#${l.entityId}` : ''}
                </td>
                <td className="py-3 px-4">{l.userName || 'Sistema'}</td>
                <td className="py-3 px-4 text-[#6A6368]">{l.details || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
