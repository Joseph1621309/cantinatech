import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Edit3,
  History,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { ROLE_LABELS } from '../../shared/constants.ts';
import type { User, UserRole } from '../../shared/types.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/api.ts';

interface TeamAuditEntry {
  id: number;
  userId: number | null;
  userName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: string | null;
  createdAt: string;
}

const OPERATIONAL_FUNCTIONS = [
  'Cozinha e Preparo',
  'Atendimento e Balcão',
  'Caixa e Retirada',
  'Reposição e Estoque',
  'Auxiliar Operacional',
];

export const TeamManagementPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();

  const isOwner = currentUser?.role === 'PROPRIETARIO';
  const [tab, setTab] = useState<'MEMBERS' | 'AUDIT'>('MEMBERS');
  const [members, setMembers] = useState<User[]>([]);
  const [auditLogs, setAuditLogs] = useState<TeamAuditEntry[]>([]);
  const [search, setSearch] = useState('');
  const [teamToken, setTeamToken] = useState('5121295');
  const [editingToken, setEditingToken] = useState(false);
  const [tokenDraft, setTokenDraft] = useState('5121295');

  // Create form modal
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createFunction, setCreateFunction] = useState(OPERATIONAL_FUNCTIONS[0]);
  const [createRole, setCreateRole] = useState<UserRole>('FUNCIONARIO_CANTINA');
  const [createTempPass, setCreateTempPass] = useState('');

  // Issued credentials card (one-time view after create or reset)
  const [issuedCredentials, setIssuedCredentials] = useState<{
    name: string;
    email: string;
    role: UserRole;
    temporaryPassword: string;
  } | null>(null);

  // Edit modal
  const [editingMember, setEditingMember] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editFunction, setEditFunction] = useState('');

  const load = useCallback(async () => {
    const q = new URLSearchParams();
    if (search) q.set('search', search);
    const [teamList, auditList, mgrSettings] = await Promise.all([
      apiRequest<User[]>(`/team?${q.toString()}`),
      apiRequest<TeamAuditEntry[]>('/team/audit'),
      apiRequest<{ teamAccessToken: string }>('/settings/manager'),
    ]);
    setMembers(teamList);
    setAuditLogs(auditList);
    setTeamToken(mgrSettings.teamAccessToken);
    setTokenDraft(mgrSettings.teamAccessToken);
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ user: User; temporaryPassword: string }>('/team', {
        method: 'POST',
        body: JSON.stringify({
          name: createName,
          email: createEmail,
          phone: createPhone,
          operationalFunction: createRole === 'GERENTE' ? 'Gerência Geral' : createFunction,
          role: isOwner ? createRole : 'FUNCIONARIO_CANTINA',
          temporaryPassword: createTempPass.trim() || undefined,
        }),
      });
      setIssuedCredentials({
        name: res.user.name,
        email: res.user.email,
        role: res.user.role,
        temporaryPassword: res.temporaryPassword,
      });
      setShowCreate(false);
      setCreateName('');
      setCreateEmail('');
      setCreatePhone('');
      setCreateTempPass('');
      setCreateRole('FUNCIONARIO_CANTINA');
      showToast('Membro da equipe cadastrado com senha temporária!', 'success');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao cadastrar membro.', 'error');
    }
  };

  const openEdit = (m: User) => {
    setEditingMember(m);
    setEditName(m.name);
    setEditEmail(m.email);
    setEditPhone(m.phone || '');
    setEditFunction(m.operationalFunction || OPERATIONAL_FUNCTIONS[0]);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    try {
      await apiRequest(`/team/${editingMember.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName,
          email: editEmail,
          phone: editPhone,
          operationalFunction: editFunction,
        }),
      });
      setEditingMember(null);
      showToast('Cadastro do membro atualizado!', 'success');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao atualizar.', 'error');
    }
  };

  const handleToggleStatus = async (m: User) => {
    try {
      await apiRequest(`/team/${m.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !m.isActive }),
      });
      showToast(`Conta ${m.isActive ? 'desativada' : 'reativada'}.`, 'info');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Operação bloqueada.', 'error');
    }
  };

  const handleResetTempPassword = async (m: User) => {
    try {
      const res = await apiRequest<{ user: User; temporaryPassword: string }>(`/team/${m.id}/reset-temp-password`, {
        method: 'POST',
      });
      setIssuedCredentials({
        name: res.user.name,
        email: res.user.email,
        role: res.user.role,
        temporaryPassword: res.temporaryPassword,
      });
      showToast('Nova senha temporária gerada.', 'success');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao gerar credencial.', 'error');
    }
  };

  const handleSaveToken = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ teamAccessToken: string }>('/settings', {
        method: 'PATCH',
        body: JSON.stringify({ teamAccessToken: tokenDraft }),
      });
      setTeamToken(res.teamAccessToken);
      setEditingToken(false);
      showToast('Token de acesso da gestão atualizado!', 'success');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Token inválido.', 'error');
    }
  };

  const activeCount = members.filter((m) => m.isActive).length;
  const pendingFirstAccess = members.filter((m) => m.mustChangePassword).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#39877F] uppercase tracking-wide">CantinaTech Gestão</p>
          <h1 className="text-2xl font-bold text-[#79364F]">
            {isOwner ? 'Equipe & Provisionamento de Gerentes' : 'Módulo Equipe — Funcionários da Cantina'}
          </h1>
          <p className="text-sm text-[#6A6368]">
            {isOwner
              ? 'Crie contas de gerentes e supervisione colaboradores operacionais com trilha de auditoria.'
              : 'Cadastre funcionários operacionais, gere credenciais temporárias, gerencie acessos e consulte o histórico.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#39877F] hover:bg-[#286660] text-white text-xs font-semibold transition-colors"
        >
          <UserPlus className="w-4 h-4" />
          <span>{isOwner ? 'Cadastrar Gerente / Funcionário' : 'Cadastrar Funcionário'}</span>
        </button>
      </div>

      {/* KPIs + Team Access Token Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 grid grid-cols-3 gap-3">
          <div className="rounded-2xl bg-white border border-[#EBDCDC] p-4">
            <p className="text-xs text-[#6A6368]">Equipe cadastrada</p>
            <p className="text-2xl font-bold font-mono-tabular text-[#79364F] mt-1">{members.length}</p>
          </div>
          <div className="rounded-2xl bg-white border border-[#EBDCDC] p-4">
            <p className="text-xs text-[#6A6368]">Contas ativas</p>
            <p className="text-2xl font-bold font-mono-tabular text-[#39877F] mt-1">{activeCount}</p>
          </div>
          <div className="rounded-2xl bg-white border border-[#EBDCDC] p-4">
            <p className="text-xs text-[#6A6368]">1º acesso pendente</p>
            <p className="text-2xl font-bold font-mono-tabular text-[#E5B75B] mt-1">{pendingFirstAccess}</p>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl bg-white border border-[#39877F]/35 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EAF4F3] text-[#286660] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#79364F]">Token de acesso do Portal da Equipe (/gestao/login)</p>
              <p className="text-[11px] text-[#6A6368]">
                Exigido no login da equipe junto ao e-mail e senha (padrão 5121295).
              </p>
            </div>
          </div>

          {!editingToken ? (
            <div className="flex items-center gap-2">
              <code className="px-3 py-1.5 rounded-lg bg-[#EAF4F3] border border-[#39877F]/30 font-mono-tabular text-sm font-bold text-[#286660]">
                {teamToken}
              </code>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(teamToken);
                  showToast('Token copiado!', 'success');
                }}
                className="p-2 rounded-lg border border-[#EBDCDC] text-[#39877F] hover:bg-[#EAF4F3]"
                title="Copiar token"
              >
                <Copy className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setEditingToken(true)}
                className="px-3 py-1.5 rounded-lg bg-[#F5F2F1] text-xs font-semibold text-[#343238] hover:bg-[#EBDCDC]"
              >
                Alterar
              </button>
            </div>
          ) : (
            <form onSubmit={handleSaveToken} className="flex items-center gap-2">
              <input
                type="text"
                required
                minLength={4}
                maxLength={32}
                value={tokenDraft}
                onChange={(e) => setTokenDraft(e.target.value)}
                className="w-32 min-h-[36px] rounded-lg border border-[#39877F] px-2.5 text-xs font-mono-tabular"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#39877F] text-white text-xs font-semibold"
              >
                Salvar
              </button>
              <button
                type="button"
                onClick={() => setEditingToken(false)}
                className="px-2 py-1.5 text-xs text-[#6A6368]"
              >
                Cancelar
              </button>
            </form>
          )}
        </div>
      </div>

      {/* One-time Temporary Credentials Box */}
      {issuedCredentials && (
        <div className="rounded-2xl bg-[#EAF4F3] border border-[#39877F] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#286660] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Credenciais Temporárias Geradas — Redefinição Obrigatória no 1º Acesso</span>
            </p>
            <p className="text-xs text-[#343238]">
              <strong>{issuedCredentials.name}</strong> ({ROLE_LABELS[issuedCredentials.role]}) · Portal:{' '}
              <code className="font-mono-tabular">/gestao/login</code>
            </p>
            <div className="flex flex-wrap gap-3 text-xs font-mono-tabular pt-1">
              <span>E-mail: {issuedCredentials.email}</span>
              <span>
                Senha temporária: <strong className="text-[#79364F]">{issuedCredentials.temporaryPassword}</strong>
              </span>
              <span>
                Token portal: <strong className="text-[#286660]">{teamToken}</strong>
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const txt = `Acesso CantinaTech Gestão (/gestao/login)\nE-mail: ${issuedCredentials.email}\nSenha temporária: ${issuedCredentials.temporaryPassword}\nToken de validação: ${teamToken}`;
                void navigator.clipboard?.writeText(txt);
                showToast('Convite completo copiado!', 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#39877F] text-white text-xs font-semibold"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar Convite</span>
            </button>
            <button
              type="button"
              onClick={() => setIssuedCredentials(null)}
              className="p-2 rounded-lg text-[#6A6368] hover:text-[#343238]"
              aria-label="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-white border border-[#EBDCDC] p-1">
          <button
            type="button"
            onClick={() => setTab('MEMBERS')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'MEMBERS' ? 'bg-[#79364F] text-white' : 'text-[#6A6368]'
            }`}
          >
            Membros da Equipe
          </button>
          <button
            type="button"
            onClick={() => setTab('AUDIT')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
              tab === 'AUDIT' ? 'bg-[#79364F] text-white' : 'text-[#6A6368]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Histórico de Alterações</span>
          </button>
        </div>

        {tab === 'MEMBERS' && (
          <div className="relative">
            <Search className="w-4 h-4 text-[#6A6368] absolute left-3 top-2.5" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome, e-mail ou função"
              className="min-h-[38px] w-64 rounded-xl border border-[#EBDCDC] bg-white pl-9 pr-3 text-xs"
            />
          </div>
        )}
      </div>

      {tab === 'MEMBERS' ? (
        <div className="rounded-2xl bg-white border border-[#EBDCDC] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#EBDCDC] bg-[#FFF7F7] text-[#79364F]">
                <th className="py-3 px-4 font-semibold">Nome</th>
                <th className="py-3 px-4 font-semibold">E-mail</th>
                <th className="py-3 px-4 font-semibold">Perfil</th>
                <th className="py-3 px-4 font-semibold">Função Operacional</th>
                <th className="py-3 px-4 font-semibold">Acesso</th>
                <th className="py-3 px-4 font-semibold text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5F2F1]">
              {members.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#6A6368]">
                    Nenhum membro encontrado.
                  </td>
                </tr>
              ) : (
                members.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 px-4 font-semibold text-[#343238]">
                      <div>{m.name}</div>
                      {m.phone && <div className="text-[11px] text-[#6A6368] font-normal">{m.phone}</div>}
                    </td>
                    <td className="py-3 px-4 text-[#6A6368] font-mono-tabular">{m.email}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-semibold ${
                          m.role === 'GERENTE'
                            ? 'bg-[#F7DDE1] text-[#79364F]'
                            : 'bg-[#EAF4F3] text-[#286660]'
                        }`}
                      >
                        {ROLE_LABELS[m.role]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#343238]">{m.operationalFunction || m.department || '-'}</td>
                    <td className="py-3 px-4">
                      <div className="flex flex-col gap-0.5">
                        <span className={m.isActive ? 'text-[#356444] font-semibold' : 'text-[#C85B61] font-semibold'}>
                          {m.isActive ? 'Ativo' : 'Desativado'}
                        </span>
                        {m.mustChangePassword && (
                          <span className="text-[11px] text-[#8E6514]">Aguardando troca de senha</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          title="Editar"
                          className="p-1.5 rounded-lg border border-[#EBDCDC] text-[#79364F] hover:bg-[#FFF7F7]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResetTempPassword(m)}
                          title="Gerar nova senha temporária"
                          className="p-1.5 rounded-lg border border-[#EBDCDC] text-[#39877F] hover:bg-[#EAF4F3]"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleStatus(m)}
                          title={m.isActive ? 'Desativar conta' : 'Reativar conta'}
                          className={`p-1.5 rounded-lg border border-[#EBDCDC] ${
                            m.isActive ? 'text-[#C85B61] hover:bg-[#FAECEE]' : 'text-[#356444] hover:bg-[#EEF5F0]'
                          }`}
                        >
                          {m.isActive ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-[#EBDCDC] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#EBDCDC] bg-[#FFF7F7] text-[#79364F]">
                <th className="py-3 px-4 font-semibold">Data / Hora</th>
                <th className="py-3 px-4 font-semibold">Responsável</th>
                <th className="py-3 px-4 font-semibold">Evento</th>
                <th className="py-3 px-4 font-semibold">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5F2F1]">
              {auditLogs.map((a) => (
                <tr key={a.id}>
                  <td className="py-3 px-4 font-mono-tabular text-[#6A6368] whitespace-nowrap">{a.createdAt}</td>
                  <td className="py-3 px-4 font-semibold text-[#343238]">{a.userName || 'Sistema'}</td>
                  <td className="py-3 px-4 font-mono-tabular text-[#39877F]">{a.action}</td>
                  <td className="py-3 px-4 text-[#343238]">{a.details || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md rounded-2xl bg-white border border-[#EBDCDC] p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#79364F] flex items-center gap-2">
                <Plus className="w-5 h-5 text-[#39877F]" />
                <span>{isOwner ? 'Novo Membro da Gestão / Equipe' : 'Cadastrar Funcionário'}</span>
              </h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-[#6A6368]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Nome completo *</label>
              <input
                type="text"
                required
                minLength={3}
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">E-mail corporativo *</label>
                <input
                  type="email"
                  required
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Telefone</label>
                <input
                  type="tel"
                  value={createPhone}
                  onChange={(e) => setCreatePhone(e.target.value)}
                  placeholder="(11) 99999-0000"
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
                />
              </div>
            </div>

            {isOwner && (
              <div>
                <label className="block text-xs font-semibold mb-1">Perfil de Acesso *</label>
                <select
                  value={createRole}
                  onChange={(e) => setCreateRole(e.target.value as UserRole)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm bg-white"
                >
                  <option value="GERENTE">Gerente (Administração da Cantina)</option>
                  <option value="FUNCIONARIO_CANTINA">Funcionário da Cantina (Operação)</option>
                </select>
              </div>
            )}

            {createRole === 'FUNCIONARIO_CANTINA' && (
              <div>
                <label className="block text-xs font-semibold mb-1">Função operacional *</label>
                <select
                  value={createFunction}
                  onChange={(e) => setCreateFunction(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm bg-white"
                >
                  {OPERATIONAL_FUNCTIONS.map((fn) => (
                    <option key={fn} value={fn}>
                      {fn}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">
                Senha temporária (deixe vazio para gerar automaticamente)
              </label>
              <input
                type="text"
                value={createTempPass}
                onChange={(e) => setCreateTempPass(e.target.value)}
                placeholder="Gerada automaticamente com segurança"
                className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm font-mono-tabular"
              />
              <p className="mt-1 text-[11px] text-[#6A6368]">
                No primeiro login, o usuário será obrigado a redefinir esta senha.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-xl border border-[#EBDCDC] text-xs font-semibold text-[#6A6368]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#39877F] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Criar Conta</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md rounded-2xl bg-white border border-[#EBDCDC] p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#79364F]">Editar Membro da Equipe</h2>
              <button type="button" onClick={() => setEditingMember(null)} className="text-[#6A6368]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nome completo</label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">E-mail</label>
              <input
                type="email"
                required
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Telefone</label>
              <input
                type="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
              />
            </div>
            {editingMember.role === 'FUNCIONARIO_CANTINA' && (
              <div>
                <label className="block text-xs font-semibold mb-1">Função operacional</label>
                <select
                  value={editFunction}
                  onChange={(e) => setEditFunction(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm bg-white"
                >
                  {OPERATIONAL_FUNCTIONS.map((fn) => (
                    <option key={fn} value={fn}>
                      {fn}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="px-4 py-2 rounded-xl border border-[#EBDCDC] text-xs font-semibold"
              >
                Cancelar
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#79364F] text-white text-xs font-semibold">
                Salvar Alterações
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
