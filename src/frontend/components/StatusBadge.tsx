import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Flame,
  PackageCheck,
  XCircle,
} from 'lucide-react';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '../../shared/constants.ts';
import type { Ingredient, OrderStatus, PaymentStatus } from '../../shared/types.ts';

export const OrderStatusBadge: React.FC<{ status: OrderStatus }> = ({ status }) => {
  const map: Record<OrderStatus, { icon: React.ComponentType<{ className?: string }>; cls: string }> = {
    AGUARDANDO_PAGAMENTO: { icon: CreditCard, cls: 'bg-[#FCF6E8] text-[#8E6518] border-[#E5B75B]/50' },
    AGUARDANDO_PREPARO: { icon: Clock, cls: 'bg-[#F7DDE1] text-[#79364F] border-[#E98F9A]/60' },
    EM_PREPARO: { icon: Flame, cls: 'bg-[#EAF4F3] text-[#286660] border-[#39877F]/45' },
    PRONTO_PARA_RETIRADA: { icon: PackageCheck, cls: 'bg-[#EEF5F0] text-[#356444] border-[#6D9D7B]/50' },
    ENTREGUE: { icon: CheckCircle2, cls: 'bg-[#F5F2F1] text-[#343238] border-[#D8CECE]' },
    CANCELADO: { icon: XCircle, cls: 'bg-[#FAECEE] text-[#9E3940] border-[#C85B61]/50' },
  };
  const cfg = map[status];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap ${cfg.cls}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{ORDER_STATUS_LABELS[status]}</span>
    </span>
  );
};

export const PaymentStatusBadge: React.FC<{ status: PaymentStatus }> = ({ status }) => {
  const cls =
    status === 'APROVADO'
      ? 'bg-[#EEF5F0] text-[#356444] border-[#6D9D7B]/50'
      : status === 'PENDENTE' || status === 'PROCESSANDO'
      ? 'bg-[#FCF6E8] text-[#8E6518] border-[#E5B75B]/50'
      : 'bg-[#FAECEE] text-[#9E3940] border-[#C85B61]/50';
  const Icon = status === 'APROVADO' ? CheckCircle2 : status === 'PENDENTE' ? Clock : XCircle;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap ${cls}`}>
      <Icon className="w-3 h-3 shrink-0" />
      <span>{PAYMENT_STATUS_LABELS[status]}</span>
    </span>
  );
};

export const InventoryAlertBadge: React.FC<{ level: Ingredient['alertLevel'] }> = ({ level }) => {
  const map: Record<Ingredient['alertLevel'], { label: string; cls: string; Icon: React.ComponentType<{ className?: string }> }> = {
    NORMAL: { label: 'Normal', cls: 'bg-[#EEF5F0] text-[#356444] border-[#6D9D7B]/45', Icon: CheckCircle2 },
    BAIXO: { label: 'Estoque Baixo', cls: 'bg-[#FCF6E8] text-[#8E6518] border-[#E5B75B]/55', Icon: AlertTriangle },
    CRITICO: { label: 'Crítico', cls: 'bg-[#FAECEE] text-[#9E3940] border-[#C85B61]/55', Icon: AlertTriangle },
    ESGOTADO: { label: 'Esgotado', cls: 'bg-[#C85B61] text-white border-[#C85B61]', Icon: XCircle },
  };
  const cfg = map[level];
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap ${cfg.cls}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{cfg.label}</span>
    </span>
  );
};
