import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { cleanDigits, isValidCPF, isValidEmail } from '../../shared/constants.ts';
import type { User, UserRole } from '../../shared/types.ts';
import { recordAuditLog } from '../middlewares/auth.ts';
import { SupportRepository } from '../repositories/supportRepository.ts';
import { UserRepository } from '../repositories/userRepository.ts';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from '../utils/errors.ts';
import { createSessionToken, hashPassword, sanitizeText, sha256Hex, verifyPassword } from '../utils/security.ts';

const TEAM_ROLES: UserRole[] = ['FUNCIONARIO_CANTINA', 'GERENTE', 'PROPRIETARIO'];
const CLIENT_ROLES: UserRole[] = ['CLIENTE_INTERNO', 'CLIENTE_EXTERNO'];

function generateTemporaryPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(8);
  let out = 'Ct#';
  for (let i = 0; i < 8; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export class AuthService {
  private users: UserRepository;

  constructor(private db: DatabaseSync) {
    this.users = new UserRepository(db);
  }

  /**
   * Cadastro público exclusivo para a Área do Cliente (CLIENTE_INTERNO e CLIENTE_EXTERNO).
   * Não exige token de equipe e bloqueia qualquer papel administrativo ou operacional.
   */
  register(input: {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
    userType: string;
    cpf?: string;
    department?: string;
    phone?: string;
  }): { user: User; token: string } {
    const name = sanitizeText(input.name, 120);
    const email = sanitizeText(input.email, 160).toLowerCase();
    const password = input.password || '';
    const confirmPassword = input.confirmPassword || '';

    if (name.length < 3) throw new ValidationError('Nome completo deve ter pelo menos 3 caracteres.');
    if (!isValidEmail(email)) throw new ValidationError('Informe um e-mail válido.');
    if (password.length < 6) throw new ValidationError('A senha deve possuir no mínimo 6 caracteres.');
    if (password !== confirmPassword) throw new ValidationError('As senhas não conferem.');

    let role: UserRole;
    if (input.userType === 'CLIENTE_INTERNO') {
      role = 'CLIENTE_INTERNO';
    } else if (input.userType === 'CLIENTE_EXTERNO') {
      role = 'CLIENTE_EXTERNO';
    } else {
      throw new ForbiddenError('Cadastro público permitido apenas para clientes internos ou externos.');
    }

    let normalizedCpf: string | null = null;
    if (role === 'CLIENTE_EXTERNO') {
      normalizedCpf = cleanDigits(input.cpf || '');
      if (!isValidCPF(normalizedCpf)) {
        throw new ValidationError('CPF obrigatório e válido para clientes externos.');
      }
      if (this.users.findByCpf(normalizedCpf)) {
        throw new ConflictError('Já existe uma conta cadastrada com este CPF.');
      }
    } else if (input.cpf) {
      normalizedCpf = cleanDigits(input.cpf);
      if (normalizedCpf && !isValidCPF(normalizedCpf)) {
        throw new ValidationError('CPF informado é inválido.');
      }
      if (normalizedCpf && this.users.findByCpf(normalizedCpf)) {
        throw new ConflictError('Já existe uma conta cadastrada com este CPF.');
      }
      if (!normalizedCpf) normalizedCpf = null;
    }

    if (this.users.findByEmailWithHash(email)) {
      throw new ConflictError('Este e-mail já está cadastrado.');
    }

    const user = this.users.create({
      name,
      email,
      passwordHash: hashPassword(password),
      role,
      cpf: normalizedCpf,
      department: sanitizeText(input.department, 80) || null,
      phone: sanitizeText(input.phone, 30) || null,
      mustChangePassword: false,
    });

    const token = createSessionToken({ sub: user.id, email: user.email, role: user.role, name: user.name });
    recordAuditLog(user.id, 'USER_REGISTERED', 'USER', user.id, `Cadastro de cliente (${role})`);
    return { user, token };
  }

  /**
   * Autenticação unificada com separação de portais:
   * - CLIENTE: permite apenas CLIENTE_INTERNO / CLIENTE_EXTERNO
   * - GESTAO: exige token institucional (padrão 5121295) e permite apenas equipe autorizada
   * - DEMO: acesso direto de demonstração (/acesso-demo)
   */
  login(
    email: string,
    password: string,
    options?: { portal?: 'CLIENTE' | 'GESTAO' | 'DEMO'; teamToken?: string }
  ): { user: User; token: string } {
    const cleanEmail = sanitizeText(email, 160).toLowerCase();
    if (!isValidEmail(cleanEmail) || !password) {
      throw new ValidationError('Informe e-mail e senha válidos.');
    }

    const portal = options?.portal ?? 'CLIENTE';

    if (portal === 'GESTAO') {
      const providedToken = sanitizeText(options?.teamToken, 64);
      if (!providedToken) {
        throw new ValidationError('Token de acesso da gestão é obrigatório.');
      }
      const expectedToken = new SupportRepository(this.db).getTeamAccessToken();
      const providedHash = Buffer.from(sha256Hex(providedToken), 'hex');
      const expectedHash = Buffer.from(sha256Hex(expectedToken), 'hex');
      if (!crypto.timingSafeEqual(providedHash, expectedHash)) {
        throw new ForbiddenError('Token de acesso da gestão inválido.');
      }
    }

    const found = this.users.findByEmailWithHash(cleanEmail);
    if (!found || !verifyPassword(password, found.passwordHash)) {
      throw new UnauthorizedError('Credenciais inválidas.');
    }
    if (!found.isActive) {
      throw new ForbiddenError('Esta conta está desativada. Procure a gerência.');
    }

    if (portal === 'CLIENTE' && !CLIENT_ROLES.includes(found.role)) {
      throw new ForbiddenError('Contas da equipe devem acessar pelo portal CantinaTech Gestão (/gestao/login).');
    }

    if (portal === 'GESTAO' && !TEAM_ROLES.includes(found.role)) {
      throw new ForbiddenError('Acesso restrito a membros autorizados da equipe CantinaTech Gestão.');
    }

    const { passwordHash: _ignored, ...user } = found;
    const token = createSessionToken({ sub: user.id, email: user.email, role: user.role, name: user.name });
    recordAuditLog(user.id, 'USER_LOGIN', 'USER', user.id, `Login no portal ${portal} (${user.role})`);
    return { user, token };
  }

  changeInitialPassword(
    userId: number,
    temporaryPassword: string,
    newPassword: string,
    confirmPassword: string
  ): User {
    const userSummary = this.users.findById(userId);
    if (!userSummary) throw new NotFoundError('Usuário não encontrado.');
    const found = this.users.findByEmailWithHash(userSummary.email);
    if (!found) throw new NotFoundError('Usuário não encontrado.');

    if (!temporaryPassword || !verifyPassword(temporaryPassword, found.passwordHash)) {
      throw new UnauthorizedError('Senha temporária atual incorreta.');
    }
    if (!newPassword || newPassword.length < 6) {
      throw new ValidationError('A nova senha deve possuir no mínimo 6 caracteres.');
    }
    if (newPassword !== confirmPassword) {
      throw new ValidationError('A confirmação de senha não confere.');
    }
    if (newPassword === temporaryPassword) {
      throw new ValidationError('A nova senha deve ser diferente da senha temporária.');
    }

    this.users.updatePassword(userId, hashPassword(newPassword), false);
    recordAuditLog(userId, 'INITIAL_PASSWORD_CHANGED', 'USER', userId, 'Senha redefinida no primeiro acesso');
    return this.users.findById(userId)!;
  }

  requestPasswordReset(email: string): { resetRequested: boolean; demoResetToken?: string } {
    const cleanEmail = sanitizeText(email, 160).toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      throw new ValidationError('Informe um e-mail válido.');
    }
    const found = this.users.findByEmailWithHash(cleanEmail);
    if (!found) {
      return { resetRequested: true };
    }
    const rawToken = crypto.randomBytes(16).toString('hex');
    const tokenHash = sha256Hex(rawToken);
    const expires = new Date(Date.now() + 30 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
    this.users.createPasswordResetToken(found.id, tokenHash, expires);
    recordAuditLog(found.id, 'PASSWORD_RESET_REQUESTED', 'USER', found.id);
    return { resetRequested: true, demoResetToken: rawToken };
  }

  resetPassword(token: string, newPassword: string, confirmPassword: string): void {
    if (!token) throw new ValidationError('Token de recuperação obrigatório.');
    if (!newPassword || newPassword.length < 6) {
      throw new ValidationError('A nova senha deve possuir no mínimo 6 caracteres.');
    }
    if (newPassword !== confirmPassword) {
      throw new ValidationError('As senhas não conferem.');
    }
    const reset = this.users.findValidPasswordReset(sha256Hex(token.trim()));
    if (!reset) {
      throw new ValidationError('Token de recuperação inválido ou expirado.');
    }
    this.users.updatePassword(reset.userId, hashPassword(newPassword), false);
    this.users.markPasswordResetUsed(reset.id);
    recordAuditLog(reset.userId, 'PASSWORD_RESET_COMPLETED', 'USER', reset.userId);
  }

  /**
   * Provisionamento controlado de equipe (Módulo Equipe):
   * - GERENTE cria apenas FUNCIONARIO_CANTINA
   * - PROPRIETARIO pode criar GERENTE ou FUNCIONARIO_CANTINA (nunca outro PROPRIETARIO por API)
   */
  createTeamMember(params: {
    actorId: number;
    actorRole: UserRole;
    name: string;
    email: string;
    phone?: string;
    operationalFunction?: string;
    role?: UserRole;
    temporaryPassword?: string;
  }): { user: User; temporaryPassword: string } {
    if (!['GERENTE', 'PROPRIETARIO'].includes(params.actorRole)) {
      throw new ForbiddenError('Apenas gerentes ou proprietários podem cadastrar membros da equipe.');
    }

    const name = sanitizeText(params.name, 120);
    const email = sanitizeText(params.email, 160).toLowerCase();
    const phone = sanitizeText(params.phone, 30) || null;
    const operationalFunction = sanitizeText(params.operationalFunction, 80) || 'Operação Cantina';

    if (name.length < 3) throw new ValidationError('Informe o nome completo (mínimo 3 caracteres).');
    if (!isValidEmail(email)) throw new ValidationError('Informe um e-mail corporativo válido.');
    if (this.users.findByEmailWithHash(email)) {
      throw new ConflictError('Este e-mail já está cadastrado.');
    }

    const requestedRole: UserRole = params.role || 'FUNCIONARIO_CANTINA';
    if (requestedRole === 'PROPRIETARIO' || !['FUNCIONARIO_CANTINA', 'GERENTE'].includes(requestedRole)) {
      throw new ForbiddenError('Não é permitido criar contas deste perfil através do módulo Equipe.');
    }
    if (params.actorRole === 'GERENTE' && requestedRole !== 'FUNCIONARIO_CANTINA') {
      throw new ForbiddenError('Gerentes podem cadastrar apenas funcionários operacionais da cantina.');
    }

    const tempPassword =
      params.temporaryPassword && params.temporaryPassword.trim().length >= 6
        ? params.temporaryPassword.trim()
        : generateTemporaryPassword();

    const user = this.users.create({
      name,
      email,
      passwordHash: hashPassword(tempPassword),
      role: requestedRole,
      cpf: null,
      department: requestedRole === 'GERENTE' ? 'Administração' : 'Operação Cantina',
      operationalFunction,
      phone,
      mustChangePassword: true,
      invitedByUserId: params.actorId,
    });

    recordAuditLog(
      params.actorId,
      requestedRole === 'GERENTE' ? 'MANAGER_CREATED' : 'STAFF_CREATED',
      'STAFF',
      user.id,
      `${user.name} (${user.role} · ${operationalFunction})`
    );

    return { user, temporaryPassword: tempPassword };
  }

  updateTeamMember(params: {
    actorId: number;
    actorRole: UserRole;
    targetUserId: number;
    name?: string;
    email?: string;
    phone?: string | null;
    operationalFunction?: string | null;
    role?: UserRole;
  }): User {
    if (!['GERENTE', 'PROPRIETARIO'].includes(params.actorRole)) {
      throw new ForbiddenError('Permissão insuficiente.');
    }
    const target = this.users.findById(params.targetUserId);
    if (!target) throw new NotFoundError('Membro da equipe não encontrado.');
    if (target.role === 'PROPRIETARIO') {
      throw new ForbiddenError('A conta do Proprietário não pode ser alterada por este módulo.');
    }

    if (params.actorId === params.targetUserId && params.role && params.role !== target.role) {
      throw new ForbiddenError('Não é permitido alterar as próprias permissões.');
    }

    if (params.actorRole === 'GERENTE') {
      if (target.role !== 'FUNCIONARIO_CANTINA') {
        throw new ForbiddenError('Gerentes só podem editar contas de funcionários da cantina.');
      }
      if (params.role && params.role !== 'FUNCIONARIO_CANTINA') {
        throw new ForbiddenError('Gerentes não têm permissão para atribuir cargos superiores.');
      }
    } else if (params.actorRole === 'PROPRIETARIO') {
      if (params.role && !['FUNCIONARIO_CANTINA', 'GERENTE'].includes(params.role)) {
        throw new ForbiddenError('Perfil inválido para membro da equipe.');
      }
    }

    let nextEmail: string | undefined;
    if (params.email !== undefined) {
      const cleanEmail = sanitizeText(params.email, 160).toLowerCase();
      if (!isValidEmail(cleanEmail)) throw new ValidationError('E-mail inválido.');
      const existing = this.users.findByEmailWithHash(cleanEmail);
      if (existing && existing.id !== target.id) {
        throw new ConflictError('Outro usuário já utiliza este e-mail.');
      }
      nextEmail = cleanEmail;
    }

    const updated = this.users.updateProfile(target.id, {
      name: params.name ? sanitizeText(params.name, 120) : undefined,
      email: nextEmail,
      phone: params.phone !== undefined ? sanitizeText(params.phone || '', 30) || null : undefined,
      operationalFunction:
        params.operationalFunction !== undefined ? sanitizeText(params.operationalFunction || '', 80) || null : undefined,
      role: params.role,
    })!;

    recordAuditLog(
      params.actorId,
      'STAFF_UPDATED',
      'STAFF',
      updated.id,
      `${updated.name} · Função: ${updated.operationalFunction || '-'} · Perfil: ${updated.role}`
    );
    return updated;
  }

  resetTeamMemberPassword(params: {
    actorId: number;
    actorRole: UserRole;
    targetUserId: number;
  }): { user: User; temporaryPassword: string } {
    const target = this.users.findById(params.targetUserId);
    if (!target) throw new NotFoundError('Membro da equipe não encontrado.');
    if (target.role === 'PROPRIETARIO') {
      throw new ForbiddenError('Não é permitido redefinir senha de Proprietário por este módulo.');
    }
    if (params.actorRole === 'GERENTE' && target.role !== 'FUNCIONARIO_CANTINA') {
      throw new ForbiddenError('Gerentes só podem gerar credenciais temporárias para funcionários.');
    }

    const tempPassword = generateTemporaryPassword();
    this.users.updatePassword(target.id, hashPassword(tempPassword), true);
    recordAuditLog(
      params.actorId,
      'STAFF_TEMP_PASSWORD_ISSUED',
      'STAFF',
      target.id,
      `Nova senha temporária emitida para ${target.email}`
    );
    return { user: this.users.findById(target.id)!, temporaryPassword: tempPassword };
  }

  updateUserByManager(
    targetUserId: number,
    actorRole: UserRole,
    actorId: number,
    data: { name?: string; role?: UserRole; department?: string | null; phone?: string | null }
  ): User {
    const target = this.users.findById(targetUserId);
    if (!target) throw new NotFoundError('Usuário não encontrado.');

    if (actorId === targetUserId && data.role && data.role !== target.role) {
      throw new ForbiddenError('Não é permitido promover a si próprio ou alterar suas próprias permissões.');
    }

    if (data.role) {
      if (
        actorRole === 'GERENTE' &&
        (data.role === 'PROPRIETARIO' || data.role === 'GERENTE' || target.role === 'PROPRIETARIO' || target.role === 'GERENTE')
      ) {
        throw new ForbiddenError('Gerentes não têm permissão para atribuir ou alterar perfis de Gerente ou Proprietário.');
      }
      if (actorRole === 'PROPRIETARIO' && data.role === 'PROPRIETARIO') {
        throw new ForbiddenError('Não é permitido criar novos proprietários por alteração de usuário.');
      }
    }

    const updated = this.users.updateProfile(targetUserId, data)!;
    recordAuditLog(actorId, 'USER_UPDATED_BY_ADMIN', 'USER', targetUserId, `Perfil: ${updated.role}`);
    return updated;
  }

  toggleUserStatus(targetUserId: number, actorRole: UserRole, actorId: number, isActive: boolean): User {
    const target = this.users.findById(targetUserId);
    if (!target) throw new NotFoundError('Usuário não encontrado.');
    if (actorId === targetUserId) {
      throw new ForbiddenError('Você não pode desativar a própria conta.');
    }
    if (target.role === 'PROPRIETARIO') {
      throw new ForbiddenError('A conta do Proprietário não pode ser desativada.');
    }
    if (actorRole === 'GERENTE' && target.role === 'GERENTE') {
      throw new ForbiddenError('Gerentes não podem desativar contas de outros gerentes.');
    }
    const updated = this.users.updateStatus(targetUserId, isActive)!;
    recordAuditLog(actorId, isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', 'USER', targetUserId, target.name);
    return updated;
  }
}
