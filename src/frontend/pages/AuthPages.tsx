import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  KeyRound,
  Lock,
  Mail,
  Monitor,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { ROLE_LABELS } from '../../shared/constants.ts';
import type { UserRole } from '../../shared/types.ts';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/api.ts';

export function homeRouteForRole(role: UserRole): string {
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

/* ==================== A. ÁREA DO CLIENTE (Consumidores) ==================== */

export const LoginPage: React.FC = () => {
  const { login, loading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const u = await login(email, password, { portal: 'CLIENTE' });
      showToast(`Bem-vindo(a), ${u.name}!`, 'success');
      navigate(homeRouteForRole(u.role));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Falha no login.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#FFF7F7] flex flex-col lg:flex-row">
      <div className="lg:w-1/2 relative overflow-hidden bg-[#79364F] text-white flex flex-col justify-between p-8 lg:p-14">
        <img
          src="/src/assets/images/hero_cantina_counter_1797183191831.jpg"
          alt="Balcão moderno da CantinaTech"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#79364F] via-[#79364F]/75 to-[#79364F]/40" />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2.5 bg-white/95 px-3.5 py-2 rounded-xl">
            <BrandLogo size="sm" />
          </div>
          <Link
            to="/monitor-clientes"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-medium text-white backdrop-blur-xs whitespace-nowrap"
          >
            <Monitor className="w-4 h-4" />
            <span>Monitor de Retirada</span>
          </Link>
        </div>

        <div className="relative z-10 max-w-lg my-10 lg:my-0">
          <p className="text-xs font-semibold tracking-wide text-[#F7DDE1] uppercase">
            Área do Cliente · CantinaTech
          </p>
          <h1 className="mt-3 text-3xl sm:text-4xl font-bold leading-tight text-balance">
            Antecipe seu pedido, evite filas e acompanhe o preparo em tempo real.
          </h1>
          <p className="mt-4 text-sm text-[#F7DDE1]/90 leading-relaxed">
            Ambiente exclusivo para colaboradores internos e visitantes realizarem pedidos no cardápio, pagamentos e
            retirada ágil no balcão.
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-4 text-xs text-[#F7DDE1]">
          <Link to="/gestao/login" className="underline underline-offset-4 hover:text-white font-semibold">
            CantinaTech Gestão (Equipe)
          </Link>
          <span>·</span>
          <Link to="/acesso-demo" className="underline underline-offset-4 hover:text-white">
            Acesso demonstrativo
          </Link>
          <span>·</span>
          <Link to="/documentacao" className="underline underline-offset-4 hover:text-white">
            Documentação & API
          </Link>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white rounded-2xl border border-[#EBDCDC] p-6 sm:p-8 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#C96D83] uppercase tracking-wide">Área do Cliente</p>
              <h2 className="text-2xl font-bold text-[#79364F]">Entrar na Cantina</h2>
            </div>
            <PWAInstallButton />
          </div>
          <p className="text-sm text-[#6A6368] mt-1">Acesse com seu e-mail e senha de consumidor.</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-[#343238] mb-1.5">
                E-mail
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#6A6368] absolute left-3 top-3" />
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@empresa.com"
                  className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] pl-10 pr-3 py-2 text-sm focus:border-[#79364F]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-pass" className="text-xs font-semibold text-[#343238]">
                  Senha
                </label>
                <Link to="/recuperar-senha" className="text-xs font-medium text-[#C96D83] hover:text-[#79364F]">
                  Esqueci minha senha
                </Link>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6A6368] absolute left-3 top-3" />
                <input
                  id="login-pass"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] pl-10 pr-3 py-2 text-sm focus:border-[#79364F]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] rounded-xl bg-[#C96D83] hover:bg-[#79364F] text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span>{loading ? 'Autenticando...' : 'Entrar e Ver Cardápio'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#EBDCDC] space-y-3 text-center">
            <p className="text-xs text-[#6A6368]">
              Ainda não possui conta?{' '}
              <Link to="/cadastro" className="font-semibold text-[#79364F] hover:underline">
                Criar conta de cliente
              </Link>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Link
                to="/gestao/login"
                className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#39877F]/50 bg-[#EAF4F3] text-xs font-semibold text-[#286660] hover:bg-[#D7ECEA] transition-colors px-3"
              >
                <Building2 className="w-4 h-4 shrink-0" />
                <span>CantinaTech Gestão</span>
              </Link>
              <Link
                to="/acesso-demo"
                className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#E98F9A] bg-[#FFF7F7] text-xs font-semibold text-[#79364F] hover:bg-[#F7DDE1]/60 transition-colors px-3"
              >
                <UserCheck className="w-4 h-4 shrink-0" />
                <span>Perfis Demo</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== B. ÁREA DA EQUIPE — CANTINATECH GESTÃO ==================== */

export const TeamLoginPage: React.FC = () => {
  const { login, loading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [teamToken, setTeamToken] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const u = await login(email, password, { portal: 'GESTAO', teamToken });
      if (u.mustChangePassword) {
        showToast('Primeiro acesso detectado. Defina sua nova senha.', 'info');
        navigate('/primeiro-acesso');
        return;
      }
      showToast(`Acesso autorizado (${ROLE_LABELS[u.role]})`, 'success');
      navigate(homeRouteForRole(u.role));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Acesso negado ao portal da gestão.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F2F1] flex flex-col lg:flex-row">
      {/* Left Institutional Panel — Wine + Teal Corporate Identity */}
      <div className="lg:w-1/2 relative overflow-hidden bg-[#244E4A] text-white flex flex-col justify-between p-8 lg:p-14">
        <div
          className="absolute inset-0 opacity-20"
          style={{
            background:
              'radial-gradient(circle at 20% 20%, #E98F9A 0%, transparent 45%), radial-gradient(circle at 85% 80%, #39877F 0%, transparent 50%)',
          }}
        />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2.5 bg-white/95 px-3.5 py-2 rounded-xl">
            <BrandLogo size="sm" />
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#39877F]/35 border border-white/20 text-xs font-semibold text-[#EAF4F3]">
            <ShieldCheck className="w-4 h-4" />
            <span>Acesso Restrito</span>
          </span>
        </div>

        <div className="relative z-10 max-w-lg my-10 lg:my-0">
          <p className="text-xs font-semibold tracking-wider text-[#F7DDE1] uppercase">
            CantinaTech Gestão · Operação, Gerência & Diretoria
          </p>
          <h1 className="mt-3 text-3xl sm:text-4xl font-bold leading-tight text-balance">
            Ambiente corporativo exclusivo para a equipe autorizada.
          </h1>
          <p className="mt-4 text-sm text-[#EAF4F3]/90 leading-relaxed">
            O sistema identifica automaticamente seu perfil operacional ou gerencial e encaminha você para o painel
            correspondente após a validação das credenciais e do token institucional.
          </p>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-white/10 border border-white/15 p-3">
              <p className="font-semibold text-[#F7DDE1]">Funcionários</p>
              <p className="mt-1 text-white/80">Fila, preparo e retirada</p>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/15 p-3">
              <p className="font-semibold text-[#F7DDE1]">Gerência</p>
              <p className="mt-1 text-white/80">Cardápio, estoque e equipe</p>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/15 p-3">
              <p className="font-semibold text-[#F7DDE1]">Proprietário</p>
              <p className="mt-1 text-white/80">Indicadores e diretoria</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-4 text-xs text-[#EAF4F3]/90">
          <Link to="/login" className="underline underline-offset-4 hover:text-white font-semibold">
            Ir para Área do Cliente
          </Link>
          <span>·</span>
          <Link to="/painel-cozinha" className="underline underline-offset-4 hover:text-white">
            Monitor Cozinha (KDS)
          </Link>
          <span>·</span>
          <Link to="/acesso-demo" className="underline underline-offset-4 hover:text-white">
            Contas Demo
          </Link>
        </div>
      </div>

      {/* Right Login Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white rounded-2xl border border-[#39877F]/30 p-6 sm:p-8 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#39877F] uppercase tracking-wide">CantinaTech Gestão</p>
              <h2 className="text-2xl font-bold text-[#79364F]">Portal da Equipe</h2>
            </div>
            <PWAInstallButton />
          </div>
          <p className="text-sm text-[#6A6368] mt-1">
            Acesso restrito a contas provisionadas. Não há autocadastro público neste ambiente.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="team-email" className="block text-xs font-semibold text-[#343238] mb-1.5">
                E-mail corporativo *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#39877F] absolute left-3 top-3" />
                <input
                  id="team-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="colaborador@cantinatech.demo"
                  className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] pl-10 pr-3 py-2 text-sm focus:border-[#39877F]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="team-pass" className="text-xs font-semibold text-[#343238]">
                  Senha *
                </label>
                <Link
                  to="/gestao/recuperar-senha"
                  className="text-xs font-medium text-[#39877F] hover:text-[#286660]"
                >
                  Esqueci minha senha
                </Link>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#39877F] absolute left-3 top-3" />
                <input
                  id="team-pass"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] pl-10 pr-3 py-2 text-sm focus:border-[#39877F]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="team-token" className="block text-xs font-semibold text-[#343238] mb-1.5">
                Token de validação da equipe *
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#39877F] absolute left-3 top-3" />
                <input
                  id="team-token"
                  type="text"
                  required
                  value={teamToken}
                  onChange={(e) => setTeamToken(e.target.value)}
                  placeholder="Código fornecido pelo gerente"
                  className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] pl-10 pr-3 py-2 text-sm font-mono-tabular focus:border-[#39877F]"
                />
              </div>
              <p className="mt-1 text-[11px] text-[#6A6368]">
                Token institucional exigido para liberar o acesso operacional e administrativo.
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] rounded-xl bg-[#39877F] hover:bg-[#286660] text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span>{loading ? 'Validando acesso...' : 'Acessar Painel da Gestão'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#EBDCDC] flex flex-wrap items-center justify-between gap-2 text-xs">
            <Link to="/login" className="font-semibold text-[#79364F] hover:underline">
              ← Sou cliente (Área do Cliente)
            </Link>
            <Link to="/acesso-demo" className="text-[#39877F] font-semibold hover:underline">
              Perfis de demonstração
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== CADASTRO DE CLIENTES (Sem token, sem cargos admin) ==================== */

export const RegisterPage: React.FC = () => {
  const { register, loading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [userType, setUserType] = useState<'CLIENTE_INTERNO' | 'CLIENTE_EXTERNO'>('CLIENTE_INTERNO');
  const [cpf, setCpf] = useState('');
  const [department, setDepartment] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [consent, setConsent] = useState(true);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent) {
      showToast('É necessário aceitar os termos de privacidade (LGPD).', 'warning');
      return;
    }
    try {
      const user = await register({
        name,
        email,
        password,
        confirmPassword,
        userType,
        cpf: userType === 'CLIENTE_EXTERNO' ? cpf : undefined,
        department,
        phone,
      });
      showToast('Cadastro realizado com sucesso!', 'success');
      navigate(homeRouteForRole(user.role));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao cadastrar.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#FFF7F7] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-[#EBDCDC] p-6 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between">
          <BrandLogo size="sm" />
          <Link to="/login" className="text-xs font-semibold text-[#79364F] hover:underline">
            Voltar ao login
          </Link>
        </div>

        <p className="mt-5 text-xs font-semibold text-[#C96D83] uppercase tracking-wide">Área do Cliente</p>
        <h1 className="text-2xl font-bold text-[#79364F]">Criar Conta de Consumidor</h1>
        <p className="text-sm text-[#6A6368] mt-1">
          Contas da equipe são criadas exclusivamente no módulo administrativo CantinaTech Gestão.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F5F2F1]">
            <button
              type="button"
              onClick={() => setUserType('CLIENTE_INTERNO')}
              className={`min-h-[42px] rounded-lg text-xs font-semibold transition-colors ${
                userType === 'CLIENTE_INTERNO' ? 'bg-white text-[#79364F] shadow-xs' : 'text-[#6A6368]'
              }`}
            >
              Cliente Interno
            </button>
            <button
              type="button"
              onClick={() => setUserType('CLIENTE_EXTERNO')}
              className={`min-h-[42px] rounded-lg text-xs font-semibold transition-colors ${
                userType === 'CLIENTE_EXTERNO' ? 'bg-white text-[#79364F] shadow-xs' : 'text-[#6A6368]'
              }`}
            >
              Cliente Externo (CPF)
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">Nome completo *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#343238] mb-1">E-mail *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#343238] mb-1">Telefone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(11) 99999-0000"
                className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 py-2 text-sm"
              />
            </div>
          </div>

          {userType === 'CLIENTE_EXTERNO' ? (
            <div>
              <label className="block text-xs font-semibold text-[#343238] mb-1">CPF obrigatório *</label>
              <input
                type="text"
                required
                value={cpf}
                onChange={(e) => setCpf(e.target.value)}
                placeholder="000.000.000-00"
                className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 py-2 text-sm font-mono-tabular"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-[#343238] mb-1">Setor / Departamento</label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Ex: Engenharia, Financeiro"
                className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 py-2 text-sm"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#343238] mb-1">Senha (mín. 6 caracteres) *</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#343238] mb-1">Confirmar senha *</label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#6A6368] cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 accent-[#79364F]"
            />
            <span>
              Concordo com o tratamento dos meus dados estritamente para operação dos pedidos conforme a{' '}
              <strong>LGPD</strong>.
            </span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] rounded-xl bg-[#C96D83] hover:bg-[#79364F] text-white text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {loading ? 'Criando conta...' : 'Finalizar Cadastro'}
          </button>
        </form>
      </div>
    </div>
  );
};

/* ==================== RECUPERAÇÃO DE SENHA (CLIENTE & GESTÃO) ==================== */

export const ForgotPasswordPage: React.FC<{ portal?: 'CLIENTE' | 'GESTAO' }> = ({ portal = 'CLIENTE' }) => {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [step, setStep] = useState<'REQUEST' | 'RESET'>('REQUEST');

  const isTeam = portal === 'GESTAO';
  const backPath = isTeam ? '/gestao/login' : '/login';

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ resetRequested: boolean; demoResetToken?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (res.demoResetToken) {
        setToken(res.demoResetToken);
      }
      setStep('RESET');
      showToast('Token de recuperação gerado para demonstração.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro na solicitação.', 'error');
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword, confirmPassword }),
      });
      showToast('Senha redefinida com sucesso!', 'success');
      navigate(backPath);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao redefinir senha.', 'error');
    }
  };

  return (
    <div className={`min-h-screen flex items-center justify-center p-4 ${isTeam ? 'bg-[#F5F2F1]' : 'bg-[#FFF7F7]'}`}>
      <div
        className={`w-full max-w-md bg-white rounded-2xl border p-6 sm:p-8 shadow-sm ${
          isTeam ? 'border-[#39877F]/30' : 'border-[#EBDCDC]'
        }`}
      >
        <BrandLogo size="sm" />
        <p className={`mt-4 text-xs font-semibold uppercase ${isTeam ? 'text-[#39877F]' : 'text-[#C96D83]'}`}>
          {isTeam ? 'CantinaTech Gestão' : 'Área do Cliente'}
        </p>
        <h1 className="mt-1 text-xl font-bold text-[#79364F] flex items-center gap-2">
          <KeyRound className="w-5 h-5" />
          <span>Recuperar Senha</span>
        </h1>

        {step === 'REQUEST' ? (
          <form onSubmit={handleRequest} className="mt-4 space-y-4">
            <p className="text-xs text-[#6A6368]">
              Informe seu e-mail cadastrado para gerar um token temporário de redefinição.
            </p>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seu@email.com"
              className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className={`w-full min-h-[44px] rounded-xl text-white text-sm font-semibold ${
                isTeam ? 'bg-[#39877F] hover:bg-[#286660]' : 'bg-[#79364F] hover:bg-[#642B40]'
              }`}
            >
              Solicitar Recuperação
            </button>
          </form>
        ) : (
          <form onSubmit={handleReset} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#343238] mb-1">Token de recuperação</label>
              <input
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 py-2 text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#343238] mb-1">Nova senha</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#343238] mb-1">Confirmar nova senha</label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#39877F] text-white text-sm font-semibold"
            >
              Confirmar Nova Senha
            </button>
          </form>
        )}

        <div className="mt-5 text-center">
          <Link to={backPath} className="text-xs font-semibold text-[#C96D83] hover:underline">
            Voltar ao login
          </Link>
        </div>
      </div>
    </div>
  );
};

/* ==================== PRIMEIRO ACESSO (REDEFINIÇÃO OBRIGATÓRIA) ==================== */

export const FirstAccessPasswordPage: React.FC = () => {
  const { user, changeInitialPassword, logout, loading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  if (!user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await changeInitialPassword(temporaryPassword, newPassword, confirmPassword);
      showToast('Senha definitiva configurada com sucesso!', 'success');
      navigate(homeRouteForRole(updated.role));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao alterar senha.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F2F1] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#39877F]/35 p-6 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between">
          <BrandLogo size="sm" />
          <button
            type="button"
            onClick={() => void logout().then(() => navigate('/gestao/login'))}
            className="text-xs font-semibold text-[#6A6368] hover:text-[#79364F]"
          >
            Sair
          </button>
        </div>

        <p className="mt-5 text-xs font-semibold text-[#39877F] uppercase tracking-wide">Primeiro Acesso Obrigatório</p>
        <h1 className="mt-1 text-xl font-bold text-[#79364F]">Defina sua senha pessoal</h1>
        <p className="text-xs text-[#6A6368] mt-1">
          Olá, <strong>{user.name}</strong> ({ROLE_LABELS[user.role]}). Sua conta foi criada com credencial
          temporária. Cadastre uma nova senha definitiva para continuar.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Senha temporária recebida *</label>
            <input
              type="password"
              required
              value={temporaryPassword}
              onChange={(e) => setTemporaryPassword(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Nova senha definitiva (mín. 6 caracteres) *</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Confirmar nova senha *</label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] rounded-xl bg-[#39877F] hover:bg-[#286660] text-white text-sm font-semibold disabled:opacity-60"
          >
            {loading ? 'Salvando...' : 'Atualizar Senha e Acessar Painel'}
          </button>
        </form>
      </div>
    </div>
  );
};

/* ==================== ACESSO DEMONSTRATIVO ==================== */

interface DemoAccountCard {
  role: UserRole;
  email: string;
  password: string;
  description: string;
  scope: string;
  environment: 'CLIENTE' | 'GESTAO';
}

const DEMO_ACCOUNTS: DemoAccountCard[] = [
  {
    role: 'CLIENTE_INTERNO',
    email: 'interno@cantinatech.demo',
    password: 'Cantina@2026',
    description: 'Colaborador da empresa com pedido antecipado, acompanhamento e comprovantes.',
    scope: 'Área do Cliente',
    environment: 'CLIENTE',
  },
  {
    role: 'CLIENTE_EXTERNO',
    email: 'externo@cantinatech.demo',
    password: 'Cantina@2026',
    description: 'Cliente externo cadastrado com CPF validado, acesso restrito aos próprios pedidos.',
    scope: 'Área do Cliente',
    environment: 'CLIENTE',
  },
  {
    role: 'FUNCIONARIO_CANTINA',
    email: 'cozinha@cantinatech.demo',
    password: 'Cantina@2026',
    description: 'Operação da fila cronológica, preparo, validação de retirada e ocorrências.',
    scope: 'CantinaTech Gestão · Operação',
    environment: 'GESTAO',
  },
  {
    role: 'GERENTE',
    email: 'gerente@cantinatech.demo',
    password: 'Cantina@2026',
    description: 'Gestão completa de cardápio, ficha técnica, estoque, fornecedores e Equipe.',
    scope: 'CantinaTech Gestão · Gerência',
    environment: 'GESTAO',
  },
  {
    role: 'PROPRIETARIO',
    email: 'proprietario@cantinatech.demo',
    password: 'Cantina@2026',
    description: 'Visão estratégica de faturamento, custos, provisionamento de gerentes e auditoria.',
    scope: 'CantinaTech Gestão · Diretoria',
    environment: 'GESTAO',
  },
];

export const DemoAccessPage: React.FC = () => {
  const { login, loading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const enterAs = async (acc: DemoAccountCard) => {
    try {
      const user = await login(acc.email, acc.password, { portal: 'DEMO' });
      showToast(`Conectado como ${ROLE_LABELS[user.role]}`, 'success');
      navigate(homeRouteForRole(user.role));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro no acesso demonstrativo.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#FFF7F7] px-4 py-8 sm:px-8">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#EBDCDC]">
          <Link to="/login">
            <BrandLogo size="md" />
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/monitor-clientes"
              className="px-3 py-2 rounded-lg border border-[#39877F]/40 bg-[#EAF4F3] text-xs font-semibold text-[#286660]"
            >
              Monitor Público
            </Link>
            <Link
              to="/login"
              className="px-3 py-2 rounded-lg border border-[#EBDCDC] bg-white text-xs font-semibold text-[#79364F]"
            >
              Login Cliente
            </Link>
            <Link
              to="/gestao/login"
              className="px-3 py-2 rounded-lg bg-[#39877F] text-xs font-semibold text-white hover:bg-[#286660]"
            >
              Login Gestão (Equipe)
            </Link>
          </div>
        </div>

        <div className="mt-8">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#39877F]">
            <Users className="w-4 h-4" />
            <span>Ambiente de Demonstração com Separação de Portais</span>
          </div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-[#79364F]">
            Selecione um perfil para navegar na plataforma
          </h1>
          <p className="mt-2 text-sm text-[#6A6368] max-w-2xl">
            Utilize os portais dedicados (<code className="font-mono-tabular text-xs">/login</code> para clientes e{' '}
            <code className="font-mono-tabular text-xs">/gestao/login</code> para equipe) ou entre diretamente com um
            clique abaixo.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {DEMO_ACCOUNTS.map((acc) => (
            <div
              key={acc.role}
              className={`rounded-2xl bg-white border p-5 flex flex-col justify-between transition-colors ${
                acc.environment === 'GESTAO'
                  ? 'border-[#39877F]/35 hover:border-[#39877F]'
                  : 'border-[#EBDCDC] hover:border-[#E98F9A]'
              }`}
            >
              <div>
                <p
                  className={`text-xs font-semibold ${
                    acc.environment === 'GESTAO' ? 'text-[#39877F]' : 'text-[#C96D83]'
                  }`}
                >
                  {acc.scope}
                </p>
                <h2 className="mt-1 text-lg font-bold text-[#79364F]">{ROLE_LABELS[acc.role]}</h2>
                <p className="mt-2 text-xs text-[#6A6368] leading-relaxed">{acc.description}</p>
                <div className="mt-4 p-3 rounded-xl bg-[#FFF7F7] border border-[#EBDCDC] text-xs space-y-1 font-mono-tabular">
                  <p className="truncate text-[#343238]">{acc.email}</p>
                  <p className="text-[#6A6368]">Senha: {acc.password}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => void enterAs(acc)}
                className={`mt-4 w-full min-h-[44px] rounded-xl text-white text-xs font-semibold transition-colors ${
                  acc.environment === 'GESTAO'
                    ? 'bg-[#39877F] hover:bg-[#286660]'
                    : 'bg-[#79364F] hover:bg-[#642B40]'
                }`}
              >
                Entrar como {ROLE_LABELS[acc.role]}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
