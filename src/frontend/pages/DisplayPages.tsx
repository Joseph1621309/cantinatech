import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, Flame, PackageCheck } from 'lucide-react';
import type { Order, PublicMonitorOrder } from '../../shared/types.ts';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/api.ts';

/**
 * 20.2. Monitor dos clientes (Tela Pública sem PII)
 * Exibe apenas número par do pedido, status e horário de atualização.
 */
export const PublicCustomerMonitorPage: React.FC = () => {
  const [orders, setOrders] = useState<PublicMonitorOrder[]>([]);
  const [serverTime, setServerTime] = useState('');
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString('pt-BR'));

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ orders: PublicMonitorOrder[]; serverTime: string }>('/monitor/public');
      setOrders(res.orders);
      setServerTime(new Date(res.serverTime).toLocaleTimeString('pt-BR'));
    } catch {
      // Ignore temporary glitch
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => setClock(new Date().toLocaleTimeString('pt-BR')), 1000);
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws?monitor=1`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as { type: string; payload?: PublicMonitorOrder[] };
        if (msg.type === 'monitor:update' && Array.isArray(msg.payload)) {
          setOrders(msg.payload);
          setServerTime(new Date().toLocaleTimeString('pt-BR'));
        }
      } catch {
        // Ignore
      }
    };
    const poll = setInterval(() => void load(), 15000);
    return () => {
      clearInterval(timer);
      clearInterval(poll);
      ws.close();
    };
  }, [load]);

  const readyOrders = orders.filter((o) => o.status === 'PRONTO_PARA_RETIRADA');
  const preparingOrders = orders.filter((o) => o.status === 'EM_PREPARO' || o.status === 'AGUARDANDO_PREPARO');

  return (
    <div className="min-h-screen bg-[#FFF7F7] text-[#343238] flex flex-col">
      <header className="bg-white border-b border-[#EBDCDC] px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <BrandLogo size="md" />
          <span className="hidden sm:inline text-sm font-medium text-[#6A6368]">
            Painel Público de Acompanhamento de Retirada
          </span>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-lg font-bold font-mono-tabular text-[#79364F]">{clock}</p>
            {serverTime && <p className="text-[11px] text-[#6A6368]">Atualizado às {serverTime}</p>}
          </div>
          <Link
            to="/login"
            className="px-3 py-2 rounded-lg border border-[#EBDCDC] text-xs font-semibold text-[#79364F] hover:bg-[#FFF7F7]"
          >
            Voltar
          </Link>
        </div>
      </header>

      <main className="flex-1 p-6 lg:p-10 grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-7xl w-full mx-auto">
        {/* Ready for Pickup */}
        <section className="rounded-3xl bg-white border-2 border-[#6D9D7B] p-6 sm:p-8 flex flex-col">
          <div className="flex items-center gap-3 pb-4 border-b border-[#EBDCDC]">
            <div className="w-11 h-11 rounded-2xl bg-[#EEF5F0] text-[#356444] flex items-center justify-center">
              <PackageCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#356444]">Prontos para Retirada</h1>
              <p className="text-xs text-[#6A6368]">Apresente o número e seu código no balcão</p>
            </div>
          </div>

          {readyOrders.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-16 text-sm text-[#6A6368]">
              Nenhum pedido aguardando retirada no momento.
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-4">
              {readyOrders.map((o) => (
                <div
                  key={o.publicOrderNumber}
                  className="rounded-2xl bg-[#EEF5F0] border border-[#6D9D7B]/50 p-5 text-center"
                >
                  <p className="text-4xl sm:text-5xl font-extrabold font-mono-tabular text-[#356444]">
                    #{o.publicOrderNumber}
                  </p>
                  <p className="text-xs font-semibold text-[#356444] mt-2">Retirar no balcão</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Preparing / Queue */}
        <section className="rounded-3xl bg-white border border-[#EBDCDC] p-6 sm:p-8 flex flex-col">
          <div className="flex items-center gap-3 pb-4 border-b border-[#EBDCDC]">
            <div className="w-11 h-11 rounded-2xl bg-[#F7DDE1] text-[#79364F] flex items-center justify-center">
              <Flame className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#79364F]">Em Preparo / Na Fila</h2>
              <p className="text-xs text-[#6A6368]">Acompanhe pelo número do seu pedido</p>
            </div>
          </div>

          {preparingOrders.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-16 text-sm text-[#6A6368]">
              Fila de produção livre no momento.
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-4">
              {preparingOrders.map((o) => (
                <div
                  key={o.publicOrderNumber}
                  className={`rounded-2xl border p-4 text-center ${
                    o.status === 'EM_PREPARO'
                      ? 'bg-[#EAF4F3] border-[#39877F]/50 text-[#286660]'
                      : 'bg-[#FFF7F7] border-[#EBDCDC] text-[#79364F]'
                  }`}
                >
                  <p className="text-3xl font-bold font-mono-tabular">#{o.publicOrderNumber}</p>
                  <p className="text-xs font-semibold mt-1.5">
                    {o.status === 'EM_PREPARO' ? 'Em Preparo' : 'Na Fila'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

/**
 * 20.1. Tela dos funcionários (Painel KDS em formato de monitor)
 */
export const KitchenPanelDisplayPage: React.FC = () => {
  const { lastRealtimeTick } = useAuth();
  const { showToast } = useToast();
  const [orders, setOrders] = useState<Order[]>([]);

  const load = useCallback(async () => {
    try {
      const list = await apiRequest<Order[]>('/orders');
      setOrders(list);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, lastRealtimeTick]);

  const cols = [
    {
      title: 'Recebidos',
      icon: Clock,
      items: orders.filter((o) => o.status === 'AGUARDANDO_PREPARO'),
      accent: 'border-[#E98F9A]',
      btnLabel: 'Iniciar',
      action: 'prepare',
    },
    {
      title: 'Em Preparo',
      icon: Flame,
      items: orders.filter((o) => o.status === 'EM_PREPARO'),
      accent: 'border-[#39877F]',
      btnLabel: 'Concluir',
      action: 'complete-preparation',
    },
    {
      title: 'Prontos para Retirada',
      icon: PackageCheck,
      items: orders.filter((o) => o.status === 'PRONTO_PARA_RETIRADA'),
      accent: 'border-[#6D9D7B]',
      btnLabel: null,
      action: null,
    },
    {
      title: 'Concluídos Recentes',
      icon: CheckCircle2,
      items: orders.filter((o) => o.status === 'ENTREGUE').slice(0, 6),
      accent: 'border-[#EBDCDC]',
      btnLabel: null,
      action: null,
    },
  ];

  const triggerStep = async (orderId: number, action: string) => {
    try {
      await apiRequest(`/orders/${orderId}/${action}`, { method: 'POST' });
      showToast('Status atualizado no painel da cozinha', 'success');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#343238] text-white flex flex-col">
      <header className="px-6 py-3 bg-[#79364F] flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            to="/operacao"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Painel Padrão</span>
          </Link>
          <h1 className="text-lg font-bold">Monitor Operacional de Produção — CantinaTech</h1>
        </div>
        <span className="text-xs font-mono-tabular text-[#F7DDE1]">
          {new Date().toLocaleTimeString('pt-BR')}
        </span>
      </header>

      <div className="flex-1 p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {cols.map((col) => {
          const Icon = col.icon;
          return (
            <div key={col.title} className={`rounded-2xl bg-white/5 border-t-4 ${col.accent} p-4 flex flex-col`}>
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <Icon className="w-5 h-5 text-[#E98F9A]" />
                  <h2 className="font-bold text-base">{col.title}</h2>
                </div>
                <span className="font-mono-tabular text-sm font-bold px-2 py-0.5 rounded bg-white/10">
                  {col.items.length}
                </span>
              </div>

              <div className="mt-3 space-y-3 flex-1 overflow-y-auto">
                {col.items.map((o) => (
                  <div key={o.id} className="rounded-xl bg-white text-[#343238] p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xl font-extrabold font-mono-tabular text-[#79364F]">
                        #{o.publicOrderNumber}
                      </span>
                      <span className="text-xs text-[#6A6368]">{o.customerName?.split(' ')[0]}</span>
                    </div>
                    <ul className="text-xs space-y-1">
                      {o.items.map((it) => (
                        <li key={it.id}>
                          <strong>{it.quantity}x</strong> {it.productName}
                        </li>
                      ))}
                    </ul>
                    {col.action && col.btnLabel && (
                      <button
                        type="button"
                        onClick={() => void triggerStep(o.id, col.action!)}
                        className="w-full min-h-[40px] rounded-lg bg-[#79364F] hover:bg-[#C96D83] text-white text-xs font-semibold"
                      >
                        {col.btnLabel}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
