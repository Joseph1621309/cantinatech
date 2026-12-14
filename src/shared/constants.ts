import type { OrderStatus, PaymentStatus, UserRole } from './types.ts';

export const ROLE_LABELS: Record<UserRole, string> = {
  CLIENTE_INTERNO: 'Colaborador Interno',
  CLIENTE_EXTERNO: 'Visitante / Externo',
  FUNCIONARIO_CANTINA: 'Equipe da Cantina',
  GERENTE: 'Gerente',
  PROPRIETARIO: 'Proprietário',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  AGUARDANDO_PAGAMENTO: 'Aguardando Pagamento',
  AGUARDANDO_PREPARO: 'Aguardando Preparo',
  EM_PREPARO: 'Em Preparo',
  PRONTO_PARA_RETIRADA: 'Pronto para Retirada',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDENTE: 'Pendente',
  PROCESSANDO: 'Processando',
  APROVADO: 'Aprovado',
  RECUSADO: 'Recusado',
  CANCELADO: 'Cancelado',
  ESTORNADO: 'Estornado',
};

export const DAY_NAMES_PT: string[] = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

export function cleanDigits(input: string): string {
  return (input || '').replace(/\D/g, '');
}

export function isValidCPF(rawCpf: string): boolean {
  const cpf = cleanDigits(rawCpf);
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(cpf[i]) * (10 - i);
  }
  let check1 = (sum * 10) % 11;
  if (check1 === 10) check1 = 0;
  if (check1 !== Number(cpf[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(cpf[i]) * (11 - i);
  }
  let check2 = (sum * 10) % 11;
  if (check2 === 10) check2 = 0;
  return check2 === Number(cpf[10]);
}

export function formatCPF(rawCpf?: string | null): string {
  if (!rawCpf) return '—';
  const d = cleanDigits(rawCpf);
  if (d.length !== 11) return rawCpf;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function maskCPF(rawCpf?: string | null): string {
  if (!rawCpf) return '—';
  const d = cleanDigits(rawCpf);
  if (d.length !== 11) return '***';
  return `***.${d.slice(3, 6)}.***-${d.slice(9)}`;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email || '').trim());
}
