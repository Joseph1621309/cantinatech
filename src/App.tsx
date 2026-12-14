import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { UserRole } from './shared/types.ts';
import { CartDrawer } from './frontend/components/CartDrawer.tsx';
import { AuthProvider, useAuth } from './frontend/contexts/AuthContext.tsx';
import { CartProvider } from './frontend/contexts/CartContext.tsx';
import { ToastProvider } from './frontend/contexts/ToastContext.tsx';
import { AppShell } from './frontend/layouts/AppShell.tsx';
import {
  DemoAccessPage,
  FirstAccessPasswordPage,
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  TeamLoginPage,
} from './frontend/pages/AuthPages.tsx';
import {
  ClientHomePage,
  ClientMenuPage,
  ClientOrdersPage,
  ClientSupportPage,
  ProfilePage,
} from './frontend/pages/ClientPages.tsx';
import { KitchenPanelDisplayPage, PublicCustomerMonitorPage } from './frontend/pages/DisplayPages.tsx';
import { DocumentationPage } from './frontend/pages/DocumentationPage.tsx';
import {
  FinancialAnalyticsView,
  ManagerDashboardPage,
  OwnerAuditHistoryPage,
} from './frontend/pages/FinancialAndOwnerPages.tsx';
import {
  ManagerAvailabilityPage,
  ManagerCategoriesPage,
  ManagerProductsPage,
  ManagerSuppliersPage,
} from './frontend/pages/ManagerCatalogPages.tsx';
import {
  ManagerInventoryPage,
  ManagerOrdersPage,
  ManagerSettingsPage,
  ManagerUsersPage,
} from './frontend/pages/ManagerInventoryAndUsersPages.tsx';
import {
  ManagerPromotionsPage,
  ManagerWeeklySpecialsPage,
} from './frontend/pages/ManagerMenuExpansionPages.tsx';
import { StaffIncidentsPage, StaffOperationsPage } from './frontend/pages/StaffPages.tsx';
import { TeamManagementPage } from './frontend/pages/TeamManagementPage.tsx';

function homeRouteForRole(role: UserRole): string {
  switch (role) {
    case 'FUNCIONARIO_CANTINA':
      return '/operacao';
    case 'GERENTE':
      return '/gerente';
    case 'PROPRIETARIO':
      return '/proprietario';
    default:
      return '/cliente';
  }
}

const RootRedirect: React.FC = () => {
  const { user } = useAuth();
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.mustChangePassword) {
    return <Navigate to="/primeiro-acesso" replace />;
  }
  return <Navigate to={homeRouteForRole(user.role)} replace />;
};

const RequireAuth: React.FC<{
  allowedRoles: UserRole[];
  loginPath?: string;
  children: React.ReactNode;
}> = ({ allowedRoles, loginPath = '/login', children }) => {
  const { user } = useAuth();
  if (!user) {
    return <Navigate to={loginPath} replace />;
  }
  if (user.mustChangePassword) {
    return <Navigate to="/primeiro-acesso" replace />;
  }
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={homeRouteForRole(user.role)} replace />;
  }
  return <>{children}</>;
};

const RequireFirstAccess: React.FC = () => {
  const { user } = useAuth();
  if (!user) {
    return <Navigate to="/gestao/login" replace />;
  }
  if (!user.mustChangePassword) {
    return <Navigate to={homeRouteForRole(user.role)} replace />;
  }
  return <FirstAccessPasswordPage />;
};

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <CartDrawer />
            <Routes>
              <Route path="/" element={<RootRedirect />} />

              {/* Rotas públicas — Área do Cliente */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/cadastro" element={<RegisterPage />} />
              <Route path="/recuperar-senha" element={<ForgotPasswordPage portal="CLIENTE" />} />

              {/* Rotas públicas — Área da Equipe (CantinaTech Gestão) */}
              <Route path="/gestao/login" element={<TeamLoginPage />} />
              <Route path="/equipe/login" element={<TeamLoginPage />} />
              <Route path="/gestao/recuperar-senha" element={<ForgotPasswordPage portal="GESTAO" />} />
              <Route path="/primeiro-acesso" element={<RequireFirstAccess />} />

              {/* Utilitários / Telas públicas */}
              <Route path="/acesso-demo" element={<DemoAccessPage />} />
              <Route path="/monitor-clientes" element={<PublicCustomerMonitorPage />} />
              <Route path="/documentacao" element={<DocumentationPage />} />

              {/* Painel KDS de Cozinha (Tela dedicada para equipe da cantina e gerência) */}
              <Route
                path="/painel-cozinha"
                element={
                  <RequireAuth allowedRoles={['FUNCIONARIO_CANTINA', 'GERENTE']} loginPath="/gestao/login">
                    <KitchenPanelDisplayPage />
                  </RequireAuth>
                }
              />

              {/* Área do Cliente (Colaborador Interno & Visitante Externo) */}
              <Route
                path="/cliente"
                element={
                  <RequireAuth allowedRoles={['CLIENTE_INTERNO', 'CLIENTE_EXTERNO']}>
                    <AppShell />
                  </RequireAuth>
                }
              >
                <Route index element={<ClientHomePage />} />
                <Route path="cardapio" element={<ClientMenuPage />} />
                <Route path="pedidos" element={<ClientOrdersPage mode="active" />} />
                <Route path="historico" element={<ClientOrdersPage mode="history" />} />
                <Route path="comprovantes" element={<ClientOrdersPage mode="receipts" />} />
                <Route path="suporte" element={<ClientSupportPage />} />
                <Route path="perfil" element={<ProfilePage />} />
              </Route>

              {/* Área Operacional (Funcionário da Cantina) */}
              <Route
                path="/operacao"
                element={
                  <RequireAuth allowedRoles={['FUNCIONARIO_CANTINA', 'GERENTE']} loginPath="/gestao/login">
                    <AppShell />
                  </RequireAuth>
                }
              >
                <Route index element={<StaffOperationsPage view="overview" />} />
                <Route path="fila" element={<StaffOperationsPage view="queue" />} />
                <Route path="preparo" element={<StaffOperationsPage view="preparing" />} />
                <Route path="prontos" element={<StaffOperationsPage view="ready" />} />
                <Route path="concluidos" element={<StaffOperationsPage view="completed" />} />
                <Route path="cancelados" element={<StaffOperationsPage view="cancelled" />} />
                <Route path="ocorrencias" element={<StaffIncidentsPage />} />
                <Route path="perfil" element={<ProfilePage />} />
              </Route>

              {/* Área Administrativa (Gerente) */}
              <Route
                path="/gerente"
                element={
                  <RequireAuth allowedRoles={['GERENTE']} loginPath="/gestao/login">
                    <AppShell />
                  </RequireAuth>
                }
              >
                <Route index element={<ManagerDashboardPage />} />
                <Route path="pedidos" element={<ManagerOrdersPage />} />
                <Route path="produtos" element={<ManagerProductsPage />} />
                <Route path="especiais" element={<ManagerWeeklySpecialsPage />} />
                <Route path="promocoes" element={<ManagerPromotionsPage />} />
                <Route path="categorias" element={<ManagerCategoriesPage />} />
                <Route path="disponibilidade" element={<ManagerAvailabilityPage />} />
                <Route path="estoque" element={<ManagerInventoryPage />} />
                <Route path="fornecedores" element={<ManagerSuppliersPage />} />
                <Route path="equipe" element={<TeamManagementPage />} />
                <Route path="usuarios" element={<ManagerUsersPage />} />
                <Route
                  path="relatorios"
                  element={<FinancialAnalyticsView title="Relatórios Gerenciais & Exportação" section="reports" />}
                />
                <Route path="configuracoes" element={<ManagerSettingsPage />} />
              </Route>

              {/* Área Executiva e Financeira (Proprietário / Dono) */}
              <Route
                path="/proprietario"
                element={
                  <RequireAuth allowedRoles={['PROPRIETARIO']} loginPath="/gestao/login">
                    <AppShell />
                  </RequireAuth>
                }
              >
                <Route
                  index
                  element={<FinancialAnalyticsView title="Visão Geral Executiva" section="overview" />}
                />
                <Route
                  path="vendas"
                  element={<FinancialAnalyticsView title="Análise de Vendas" section="sales" />}
                />
                <Route
                  path="faturamento"
                  element={<FinancialAnalyticsView title="Faturamento e Receita Líquida" section="revenue" />}
                />
                <Route
                  path="custos"
                  element={<FinancialAnalyticsView title="Custos de Insumos e Margem Bruta" section="costs" />}
                />
                <Route
                  path="ticket-medio"
                  element={<FinancialAnalyticsView title="Evolução do Ticket Médio" section="ticket" />}
                />
                <Route
                  path="mais-vendidos"
                  element={<FinancialAnalyticsView title="Ranking de Produtos Mais Vendidos" section="top" />}
                />
                <Route
                  path="desempenho"
                  element={<FinancialAnalyticsView title="Desempenho Operacional e Cancelamentos" section="performance" />}
                />
                <Route path="equipe" element={<TeamManagementPage />} />
                <Route
                  path="relatorios"
                  element={<FinancialAnalyticsView title="Relatórios Financeiros e Exportação CSV" section="reports" />}
                />
                <Route path="historico" element={<OwnerAuditHistoryPage />} />
              </Route>

              <Route path="*" element={<RootRedirect />} />
            </Routes>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
