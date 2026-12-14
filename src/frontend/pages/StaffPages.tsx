import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  Maximize2,
  PackageCheck,
  Plus,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { formatCurrencyBRL } from '../../shared/constants.ts';
import type { Incident, Order, OrderStatus, Product, SupportTicket } from '../../shared/types.ts';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/StatusBadge.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/api.ts';

function elapsedMinutesLabel(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso.replace(' ', 'T') + 'Z').getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export const StaffOperationsPage: React.FC<{
  view: 'overview' | 'queue' | 'preparing' | 'ready' | 'completed' | 'cancelled';
}> = ({ view }) => {
  const { lastRealtimeTick } = useAuth();
  const { showToast } = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [nowClock, setNowClock] = useState(() => new Date().toLocaleTimeString('pt-BR'));
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [deliverModalOrder, setDeliverModalOrder] = useState<Order | null>(null);
  const [pickupCodeInput, setPickupCodeInput] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNowClock(new Date().toLocaleTimeString('pt-BR')), 1000);
    return () => clearInterval(t);
  }, []);

  const load = useCallback(async () => {
    const all = await apiRequest<Order[]>('/orders');
    setOrders(all);
  }, []);

  useEffect(() => {
    void load();
  }, [load, lastRealtimeTick]);

  const counts = useMemo(() => {
    return {
      pending: orders.filter((o) => o.status === 'AGUARDANDO_PREPARO').length,
      preparing: orders.filter((o) => o.status === 'EM_PREPARO').length,
      ready: orders.filter((o) => o.status === 'PRONTO_PARA_RETIRADA').length,
      completed: orders.filter((o) => o.status === 'ENTREGUE').length,
      cancelled: orders.filter((o) => o.status === 'CANCELADO').length,
    };
  }, [orders]);

  const visibleOrders = useMemo(() => {
    const statusMap: Record<typeof view, OrderStatus[] | null> = {
      overview: ['AGUARDANDO_PREPARO', 'EM_PREPARO', 'PRONTO_PARA_RETIRADA'],
      queue: ['AGUARDANDO_PREPARO'],
      preparing: ['EM_PREPARO'],
      ready: ['PRONTO_PARA_RETIRADA'],
      completed: ['ENTREGUE'],
      cancelled: ['CANCELADO'],
    };
    const allowed = statusMap[view];
    const list = allowed ? orders.filter((o) => allowed.includes(o.status)) : orders;
    // Chronological order for active queue so oldest waiting orders appear first
    if (view !== 'completed' && view !== 'cancelled') {
      return [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    return list;
  }, [orders, view]);

  const runAction = async (order: Order, endpoint: string, body?: object, successMsg?: string) => {
    setBusyId(order.id);
    try {
      await apiRequest(`/orders/${order.id}/${endpoint}`, {
        method: 'POST',
        body: body ? JSON.stringify(body) : undefined,
      });
      showToast(successMsg || `Pedido #${order.publicOrderNumber} atualizado`, 'success');
      await load();
      setSelectedOrder(null);
      setDeliverModalOrder(null);
      setPickupCodeInput('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao atualizar pedido.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const titleMap: Record<typeof view, string> = {
    overview: 'Painel Operacional da Cozinha',
    queue: 'Fila de Pedidos Recebidos',
    preparing: 'Pedidos Em Preparo',
    ready: 'Prontos para Retirada',
    completed: 'Pedidos Concluídos',
    cancelled: 'Pedidos Cancelados',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#79364F]">{titleMap[view]}</h1>
          <p className="text-sm text-[#6A6368] font-mono-tabular">
            Horário atual: {nowClock} · Fila ordenada cronologicamente
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#EBDCDC] bg-white text-xs font-semibold text-[#79364F] inline-flex items-center gap-2 hover:bg-[#FFF7F7]"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Atualizar Fila</span>
          </button>
          <Link
            to="/painel-cozinha"
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#79364F] text-white text-xs font-semibold inline-flex items-center gap-2"
          >
            <Maximize2 className="w-4 h-4" />
            <span>Modo Monitor</span>
          </Link>
        </div>
      </div>

      {/* Operational Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Na Fila', value: counts.pending, cls: 'text-[#79364F] bg-[#FFF7F7]' },
          { label: 'Em Preparo', value: counts.preparing, cls: 'text-[#286660] bg-[#EAF4F3]' },
          { label: 'Prontos', value: counts.ready, cls: 'text-[#356444] bg-[#EEF5F0]' },
          { label: 'Concluídos', value: counts.completed, cls: 'text-[#343238] bg-white' },
          { label: 'Cancelados', value: counts.cancelled, cls: 'text-[#9E3940] bg-[#FAECEE]' },
        ].map((k) => (
          <div key={k.label} className={`rounded-xl border border-[#EBDCDC] p-4 ${k.cls}`}>
            <p className="text-xs font-medium opacity-80">{k.label}</p>
            <p className="text-2xl font-bold font-mono-tabular mt-1">{k.value}</p>
          </div>
        ))}
      </div>

      {/* Queue List */}
      {visibleOrders.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-10 text-center">
          <p className="text-sm font-semibold text-[#343238]">Nenhum pedido nesta etapa no momento.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleOrders.map((o) => (
            <div
              key={o.id}
              className="rounded-2xl bg-white border border-[#EBDCDC] p-5 flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xl font-bold font-mono-tabular text-[#79364F]">
                        #{o.publicOrderNumber}
                      </span>
                      {o.isContingency && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#FCF6E8] text-[#8E6518]">
                          Contingência
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#6A6368] mt-0.5">
                      {o.customerName?.split(' ')[0]} · {elapsedMinutesLabel(o.createdAt)} atrás
                    </p>
                  </div>
                  <OrderStatusBadge status={o.status} />
                </div>

                <div className="mt-4 pt-3 border-t border-[#F5F2F1] space-y-1.5">
                  {o.items.map((it) => (
                    <div key={it.id} className="text-sm">
                      <span className="font-bold tabular-nums text-[#79364F]">{it.quantity}x</span>{' '}
                      <span className="font-medium text-[#343238]">{it.productName}</span>
                      {it.customizations.length > 0 && (
                        <p className="text-xs text-[#C96D83] pl-5">
                          {it.customizations.map((c) => c.optionName).join(' · ')}
                        </p>
                      )}
                      {it.notes && <p className="text-xs text-[#8E6518] pl-5">Obs: {it.notes}</p>}
                    </div>
                  ))}
                  {o.notes && (
                    <p className="text-xs bg-[#FCF6E8] text-[#735112] p-2 rounded-lg mt-2">
                      Observação geral: {o.notes}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-[#F5F2F1] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(o)}
                  className="text-xs font-semibold text-[#79364F] hover:underline"
                >
                  Detalhes
                </button>

                <div className="flex items-center gap-2">
                  {o.status === 'AGUARDANDO_PREPARO' && (
                    <button
                      type="button"
                      disabled={busyId === o.id}
                      onClick={() => void runAction(o, 'prepare', undefined, `Preparo iniciado (#${o.publicOrderNumber})`)}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#39877F] hover:bg-[#2F716A] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Flame className="w-4 h-4" />
                      <span>Iniciar Preparo</span>
                    </button>
                  )}
                  {o.status === 'EM_PREPARO' && (
                    <button
                      type="button"
                      disabled={busyId === o.id}
                      onClick={() =>
                        void runAction(
                          o,
                          'complete-preparation',
                          undefined,
                          `Pedido #${o.publicOrderNumber} pronto para retirada!`
                        )
                      }
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#6D9D7B] hover:bg-[#578364] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <PackageCheck className="w-4 h-4" />
                      <span>Concluir Preparo</span>
                    </button>
                  )}
                  {o.status === 'PRONTO_PARA_RETIRADA' && (
                    <button
                      type="button"
                      disabled={busyId === o.id}
                      onClick={() => {
                        setDeliverModalOrder(o);
                        setPickupCodeInput('');
                      }}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#79364F] hover:bg-[#C96D83] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Confirmar Entrega</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-[#EBDCDC] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#EBDCDC] pb-3">
              <div>
                <h3 className="text-lg font-bold text-[#79364F] font-mono-tabular">
                  Pedido #{selectedOrder.publicOrderNumber}
                </h3>
                <p className="text-xs text-[#6A6368]">
                  Cliente: {selectedOrder.customerName} · {selectedOrder.payment?.method}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedOrder(null)} className="p-1 text-[#6A6368]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <OrderStatusBadge status={selectedOrder.status} />
              {selectedOrder.payment && <PaymentStatusBadge status={selectedOrder.payment.status} />}
            </div>

            <div className="space-y-2 border-y border-[#F5F2F1] py-3">
              {selectedOrder.items.map((it) => (
                <div key={it.id} className="flex justify-between text-sm">
                  <span>
                    <strong>{it.quantity}x</strong> {it.productName}
                  </span>
                  <span className="font-mono-tabular">{formatCurrencyBRL(it.totalPrice)}</span>
                </div>
              ))}
            </div>

            {selectedOrder.statusHistory && selectedOrder.statusHistory.length > 0 && (
              <div>
                <p className="text-xs font-bold text-[#79364F] mb-2">Histórico de Alterações</p>
                <div className="space-y-1.5 max-h-36 overflow-y-auto text-xs text-[#6A6368]">
                  {selectedOrder.statusHistory.map((h) => (
                    <div key={h.id} className="flex items-center justify-between gap-2">
                      <span>
                        <strong className="text-[#343238]">{h.toStatus}</strong> — {h.reason} ({h.changedByName || 'Sistema'})
                      </span>
                      <span className="font-mono-tabular shrink-0">
                        {new Date(h.createdAt.replace(' ', 'T') + 'Z').toLocaleTimeString('pt-BR')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Pickup Code Validation Modal (RN05) */}
      {deliverModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-[#EBDCDC] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#79364F]">
                Validar Retirada · #{deliverModalOrder.publicOrderNumber}
              </h3>
              <button type="button" onClick={() => setDeliverModalOrder(null)} className="p-1 text-[#6A6368]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#6A6368]">
              Solicite ao consumidor o código de 4 dígitos exibido no aplicativo para evitar entregas duplicadas (RN05).
            </p>
            <input
              type="text"
              maxLength={6}
              value={pickupCodeInput}
              onChange={(e) => setPickupCodeInput(e.target.value)}
              placeholder="Código de retirada (ex: 3147)"
              className="w-full min-h-[46px] rounded-xl border border-[#EBDCDC] px-4 text-center text-lg font-mono-tabular font-bold tracking-widest"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDeliverModalOrder(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#EBDCDC] text-xs font-semibold text-[#6A6368]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyId === deliverModalOrder.id}
                onClick={() =>
                  void runAction(
                    deliverModalOrder,
                    'deliver',
                    { pickupCode: pickupCodeInput },
                    `Pedido #${deliverModalOrder.publicOrderNumber} entregue!`
                  )
                }
                className="flex-1 min-h-[44px] rounded-xl bg-[#79364F] text-white text-xs font-semibold"
              >
                Confirmar Entrega
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const StaffIncidentsPage: React.FC = () => {
  const { showToast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  const [unavailProdId, setUnavailProdId] = useState('');
  const [unavailDesc, setUnavailDesc] = useState('');
  const [contProdId, setContProdId] = useState('');
  const [contQty, setContQty] = useState(1);
  const [contNotes, setContNotes] = useState('');

  const load = useCallback(async () => {
    const [p, i, t] = await Promise.all([
      apiRequest<Product[]>('/products?includeInactive=true'),
      apiRequest<Incident[]>('/incidents'),
      apiRequest<SupportTicket[]>('/support/tickets'),
    ]);
    setProducts(p);
    setIncidents(i);
    setTickets(t);
    if (p.length && !unavailProdId) setUnavailProdId(String(p[0].id));
    if (p.length && !contProdId) setContProdId(String(p[0].id));
  }, [contProdId, unavailProdId]);

  useEffect(() => {
    void load();
  }, [load]);

  const reportUnavailability = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/incidents', {
        method: 'POST',
        body: JSON.stringify({
          productId: Number(unavailProdId),
          incidentType: 'INDISPONIBILIDADE',
          severity: 'ALTA',
          description: unavailDesc || 'Produto pausado por falta de ingrediente na cozinha.',
          pauseProduct: true,
        }),
      });
      showToast('Indisponibilidade registrada e gerência notificada', 'warning');
      setUnavailDesc('');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao registrar indisponibilidade.', 'error');
    }
  };

  const registerContingencyOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiRequest<Order>('/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: [{ productId: Number(contProdId), quantity: Number(contQty) }],
          paymentMethod: 'PIX',
          notes: contNotes || 'Pedido manual de contingência no balcão',
          isContingency: true,
        }),
      });
      if (created.payment) {
        await apiRequest(`/payments/${created.payment.id}/confirm`, { method: 'POST' });
      }
      showToast(
        `Pedido de contingência #${created.publicOrderNumber} registrado`,
        'info',
        'Marcado para validação gerencial (RN06).'
      );
      setContNotes('');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro no registro de contingência.', 'error');
    }
  };

  const resolveTicket = async (id: number) => {
    await apiRequest(`/support/tickets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'RESOLVIDO', resolutionNotes: 'Atendido pela equipe da cantina.' }),
    });
    showToast('Chamado marcado como resolvido', 'success');
    void load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#79364F]">Ocorrências, Indisponibilidade e Contingência</h1>
        <p className="text-sm text-[#6A6368]">
          Informe falta de itens imediatamente ou registre pedidos manuais em modo de contingência (RN06).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={reportUnavailability} className="rounded-2xl bg-white border border-[#EBDCDC] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#79364F] flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-[#E5B75B]" />
            <span>Informar Indisponibilidade de Produto (RF22)</span>
          </h2>
          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">Produto</label>
            <select
              value={unavailProdId}
              onChange={(e) => setUnavailProdId(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm bg-white"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.isAvailable ? 'Disponível' : 'Pausado'})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">Motivo operacional</label>
            <input
              type="text"
              required
              value={unavailDesc}
              onChange={(e) => setUnavailDesc(e.target.value)}
              placeholder="Ex: Acabou queijo cheddar para reposição imediata"
              className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
            />
          </div>
          <button
            type="submit"
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#C85B61] text-white text-xs font-semibold"
          >
            Pausar Produto e Notificar Gerente
          </button>
        </form>

        <form onSubmit={registerContingencyOrder} className="rounded-2xl bg-white border border-[#EBDCDC] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#79364F] flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#39877F]" />
            <span>Pedido Manual de Contingência (RN06)</span>
          </h2>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-[#343238] mb-1">Produto</label>
              <select
                value={contProdId}
                onChange={(e) => setContProdId(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm bg-white"
              >
                {products
                  .filter((p) => p.isAvailable)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatCurrencyBRL(p.price)})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#343238] mb-1">Qtd</label>
              <input
                type="number"
                min={1}
                max={20}
                value={contQty}
                onChange={(e) => setContQty(Number(e.target.value))}
                className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">Justificativa de contingência</label>
            <input
              type="text"
              value={contNotes}
              onChange={(e) => setContNotes(e.target.value)}
              placeholder="Ex: Registro de balcão durante oscilação de rede"
              className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
            />
          </div>
          <button
            type="submit"
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#79364F] text-white text-xs font-semibold inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar Pedido de Contingência</span>
          </button>
        </form>
      </div>

      {/* Incidents & Support Tickets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-6">
          <h2 className="text-base font-bold text-[#79364F] mb-3">Registro de Ocorrências</h2>
          <div className="space-y-3 max-h-80 overflow-y-auto">
            {incidents.map((inc) => (
              <div key={inc.id} className="p-3.5 rounded-xl border border-[#EBDCDC] bg-[#FFF7F7]/40 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#79364F]">{inc.incidentType}</span>
                  <span className={inc.isResolved ? 'text-[#356444] font-semibold' : 'text-[#8E6518] font-semibold'}>
                    {inc.isResolved ? 'Validado/Resolvido' : 'Pendente'}
                  </span>
                </div>
                <p className="mt-1 text-[#343238]">{inc.description}</p>
                <p className="mt-1 text-[#6A6368]">Por {inc.reportedByName}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-6">
          <h2 className="text-base font-bold text-[#79364F] mb-3">Chamados de Suporte dos Clientes</h2>
          <div className="space-y-3 max-h-80 overflow-y-auto">
            {tickets.map((t) => (
              <div key={t.id} className="p-3.5 rounded-xl border border-[#EBDCDC] text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#343238]">{t.subject}</span>
                  <span className="font-semibold text-[#39877F]">{t.status}</span>
                </div>
                <p className="text-[#6A6368] mt-1">{t.description}</p>
                {t.status !== 'RESOLVIDO' && (
                  <button
                    type="button"
                    onClick={() => void resolveTicket(t.id)}
                    className="mt-2 px-3 py-1 rounded-lg bg-[#EAF4F3] text-[#286660] font-semibold"
                  >
                    Marcar como Resolvido
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
