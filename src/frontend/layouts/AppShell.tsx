import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  DollarSign,
  FileText,
  Flame,
  HelpCircle,
  History,
  Home,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Package,
  PackageCheck,
  Receipt,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Tag,
  TrendingUp,
  Truck,
  User,
  UserCog,
  Users,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import { ROLE_LABELS } from '../../shared/constants.ts';
import type { UserRole } from '../../shared/types.ts';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { OfflineBanner, PWAInstallButton, syncOfflineSupportDrafts } from '../components/PWAInstallButton.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useCart } from '../contexts/CartContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/api.ts';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const ROLE_NAV: Record<UserRole, NavItem[]> = {
  CLIENTE_INTERNO: [
    { to: '/cliente', label: 'Início', icon: Home, end: true },
    { to: '/cliente/cardapio', label: 'Cardápio', icon: UtensilsCrossed },
    { to: '/cliente/pedidos', label: 'Meus pedidos', icon: Clock },
    { to: '/cliente/historico', label: 'Histórico', icon: History },
    { to: '/cliente/comprovantes', label: 'Comprovantes', icon: Receipt },
    { to: '/cliente/suporte', label: 'Suporte', icon: HelpCircle },
    { to: '/cliente/perfil', label: 'Meu perfil', icon: User },
  ],
  CLIENTE_EXTERNO: [
    { to: '/cliente', label: 'Início', icon: Home, end: true },
    { to: '/cliente/cardapio', label: 'Cardápio', icon: UtensilsCrossed },
    { to: '/cliente/pedidos', label: 'Meus pedidos', icon: Clock },
    { to: '/cliente/historico', label: 'Histórico', icon: History },
    { to: '/cliente/comprovantes', label: 'Comprovantes', icon: Receipt },
    { to: '/cliente/suporte', label: 'Suporte', icon: HelpCircle },
    { to: '/cliente/perfil', label: 'Meu perfil', icon: User },
  ],
  FUNCIONARIO_CANTINA: [
    { to: '/operacao', label: 'Painel operacional', icon: LayoutDashboard, end: true },
    { to: '/operacao/fila', label: 'Fila de pedidos', icon: ClipboardList },
    { to: '/operacao/preparo', label: 'Em preparo', icon: Flame },
    { to: '/operacao/prontos', label: 'Prontos retirada', icon: PackageCheck },
    { to: '/operacao/concluidos', label: 'Concluídos', icon: CheckCircle2 },
    { to: '/operacao/cancelados', label: 'Cancelados', icon: XCircle },
    { to: '/operacao/ocorrencias', label: 'Ocorrências', icon: AlertTriangle },
    { to: '/operacao/perfil', label: 'Perfil', icon: User },
  ],
  GERENTE: [
    { to: '/gerente', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/gerente/pedidos', label: 'Pedidos', icon: ClipboardList },
    { to: '/gerente/produtos', label: 'Cardápio & Pratos', icon: Package },
    { to: '/gerente/especiais', label: 'Especiais Semana', icon: CalendarDays },
    { to: '/gerente/promocoes', label: 'Promoções', icon: Tag },
    { to: '/gerente/categorias', label: 'Categorias', icon: Layers },
    { to: '/gerente/disponibilidade', label: 'Disponibilidade', icon: SlidersHorizontal },
    { to: '/gerente/estoque', label: 'Estoque', icon: Boxes },
    { to: '/gerente/fornecedores', label: 'Fornecedores', icon: Truck },
    { to: '/gerente/equipe', label: 'Equipe', icon: UserCog },
    { to: '/gerente/usuarios', label: 'Usuários', icon: Users },
    { to: '/gerente/relatorios', label: 'Relatórios', icon: FileText },
    { to: '/gerente/configuracoes', label: 'Configurações', icon: Settings },
  ],
  PROPRIETARIO: [
    { to: '/proprietario', label: 'Visão geral', icon: LayoutDashboard, end: true },
    { to: '/proprietario/vendas', label: 'Vendas', icon: BarChart3 },
    { to: '/proprietario/faturamento', label: 'Faturamento', icon: DollarSign },
    { to: '/proprietario/custos', label: 'Custos', icon: TrendingUp },
    { to: '/proprietario/ticket-medio', label: 'Ticket médio', icon: Receipt },
    { to: '/proprietario/mais-vendidos', label: 'Mais vendidos', icon: Package },
    { to: '/proprietario/desempenho', label: 'Desempenho', icon: CheckCircle2 },
    { to: '/proprietario/equipe', label: 'Equipe & Gerentes', icon: UserCog },
    { to: '/proprietario/relatorios', label: 'Relatórios', icon: FileText },
    { to: '/proprietario/historico', label: 'Histórico admin', icon: History },
  ],
};

export const AppShell: React.FC = () => {
  const { user, logout, notifications, unreadCount, markNotificationRead } = useAuth();
  const { totalItems, setDrawerOpen } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSyncDrafts = React.useCallback(async () => {
    if (!user) return;
    const synced = await syncOfflineSupportDrafts((draft) =>
      apiRequest('/support/tickets', {
        method: 'POST',
        body: JSON.stringify(draft),
      })
    );
    if (synced > 0) {
      showToast(`${synced} solicitação(ões) de suporte offline sincronizada(s).`, 'success');
    }
  }, [user, showToast]);

  if (!user) return null;

  const navItems = ROLE_NAV[user.role];
  const isClient = user.role === 'CLIENTE_INTERNO' || user.role === 'CLIENTE_EXTERNO';
  const mobilePrimaryTabs = navItems.slice(0, 4);

  const handleLogout = async () => {
    const target = isClient ? '/login' : '/gestao/login';
    await logout();
    navigate(target);
  };

  return (
    <div className="min-h-screen flex bg-[#FFF7F7] text-[#343238]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-[#EBDCDC] sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center border-b border-[#EBDCDC]">
          <Link to={navItems[0].to} className="focus-visible:outline-none">
            <BrandLogo size="md" />
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Navegação principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#F7DDE1]/70 text-[#79364F] font-semibold'
                      : 'text-[#544D52] hover:bg-[#FFF7F7] hover:text-[#79364F]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}

          <div className="pt-4 mt-4 border-t border-[#EBDCDC] space-y-1">
            <Link
              to="/monitor-clientes"
              className="flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-[#39877F] hover:bg-[#EAF4F3] transition-colors whitespace-nowrap"
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span>Monitor Público</span>
            </Link>
            {(user.role === 'FUNCIONARIO_CANTINA' || user.role === 'GERENTE') && (
              <Link
                to="/painel-cozinha"
                className="flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-[#79364F] hover:bg-[#FFF7F7] transition-colors whitespace-nowrap"
              >
                <Flame className="w-4 h-4 shrink-0" />
                <span>Painel Cozinha (Monitor)</span>
              </Link>
            )}
            <Link
              to="/documentacao"
              className="flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-[#6A6368] hover:bg-[#F5F2F1] transition-colors whitespace-nowrap"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>Documentação & API</span>
            </Link>
          </div>
        </nav>

        <div className="p-4 border-t border-[#EBDCDC] bg-[#FFF7F7]/60">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#343238] truncate">{user.name}</p>
            <p className="text-xs text-[#6A6368] truncate">{ROLE_LABELS[user.role]}</p>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Link
              to="/acesso-demo"
              className="flex-1 text-center px-2.5 py-1.5 rounded-lg border border-[#EBDCDC] bg-white text-xs font-medium text-[#79364F] hover:bg-[#F7DDE1]/40 whitespace-nowrap"
            >
              Trocar perfil
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              title="Sair"
              className="inline-flex items-center justify-center p-1.5 rounded-lg border border-[#EBDCDC] bg-white text-[#6A6368] hover:text-[#C85B61] hover:border-[#C85B61]/50"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <OfflineBanner onSyncDrafts={handleSyncDrafts} />

        {/* Single-Row Top Header */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-[#EBDCDC] px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden">
              <Link to={navItems[0].to}>
                <BrandLogo size="sm" />
              </Link>
            </div>
            <div className="hidden lg:flex items-center gap-2 min-w-0">
              {!isClient && (
                <span className="px-2 py-0.5 rounded bg-[#EAF4F3] border border-[#39877F]/30 text-[11px] font-semibold text-[#286660] shrink-0">
                  CantinaTech Gestão
                </span>
              )}
              <p className="text-xs text-[#6A6368] truncate">
                {ROLE_LABELS[user.role]} · {user.name}
                {user.operationalFunction ? ` (${user.operationalFunction})` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />

            {isClient && (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="relative inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg bg-[#E98F9A] hover:bg-[#C96D83] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Carrinho</span>
                <span className="tabular-nums font-mono-tabular bg-white/25 px-1.5 py-0.5 rounded text-[11px]">
                  {totalItems}
                </span>
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notificações"
                className="relative inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#EBDCDC] bg-white text-[#343238] hover:bg-[#FFF7F7]"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C96D83] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-white border border-[#EBDCDC] shadow-xl z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#EBDCDC] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#79364F]">Notificações</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-[#6A6368] hover:text-[#343238]"
                    >
                      Fechar
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#F5F2F1]">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-[#6A6368]">Nenhuma notificação recente.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => void markNotificationRead(n.id)}
                          className={`w-full text-left px-4 py-3 hover:bg-[#FFF7F7] transition-colors ${
                            n.isRead ? 'opacity-65' : 'bg-[#FFF7F7]/60'
                          }`}
                        >
                          <p className="text-xs font-semibold text-[#343238]">{n.title}</p>
                          <p className="text-xs text-[#6A6368] mt-0.5">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Menu completo"
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#EBDCDC] bg-white text-[#79364F]"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navegação móvel"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#EBDCDC] pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {mobilePrimaryTabs.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center min-h-[44px] px-1 text-[10px] font-medium transition-colors ${
                    isActive ? 'text-[#79364F] font-semibold' : 'text-[#6A6368]'
                  }`
                }
              >
                <Icon className="w-5 h-5 mb-0.5" />
                <span className="truncate max-w-full">{item.label}</span>
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center min-h-[44px] px-1 text-[10px] font-medium text-[#6A6368]"
          >
            <Menu className="w-5 h-5 mb-0.5" />
            <span>Mais</span>
          </button>
        </div>
      </nav>

      {/* Mobile Full Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs">
          <div className="w-80 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl">
            <div className="px-5 h-14 border-b border-[#EBDCDC] flex items-center justify-between">
              <BrandLogo size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="p-2 text-[#6A6368]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 border-b border-[#F5F2F1] bg-[#FFF7F7]">
              <p className="text-sm font-semibold text-[#343238]">{user.name}</p>
              <p className="text-xs text-[#6A6368]">{ROLE_LABELS[user.role]}</p>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-3 min-h-[44px] rounded-lg text-sm font-medium ${
                        isActive ? 'bg-[#F7DDE1] text-[#79364F] font-semibold' : 'text-[#343238]'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
              <div className="pt-3 mt-3 border-t border-[#EBDCDC] space-y-1">
                <Link
                  to="/monitor-clientes"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-3 py-3 min-h-[44px] rounded-lg text-sm text-[#39877F]"
                >
                  <Monitor className="w-4 h-4" />
                  <span>Monitor Público</span>
                </Link>
                <Link
                  to="/acesso-demo"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-3 py-3 min-h-[44px] rounded-lg text-sm text-[#79364F]"
                >
                  <Users className="w-4 h-4" />
                  <span>Trocar perfil demo</span>
                </Link>
                <Link
                  to="/documentacao"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-3 py-3 min-h-[44px] rounded-lg text-sm text-[#6A6368]"
                >
                  <FileText className="w-4 h-4" />
                  <span>Documentação & API</span>
                </Link>
              </div>
            </div>
            <div className="p-4 border-t border-[#EBDCDC]">
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#C85B61]/50 text-[#C85B61] text-sm font-semibold hover:bg-[#FAECEE]"
              >
                <LogOut className="w-4 h-4" />
                <span>Encerrar sessão</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
