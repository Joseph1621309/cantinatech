import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { createDatabase, setDbForTesting } from '../src/database/connection.ts';
import { runMigrations } from '../src/database/migrations.ts';
import { seedDatabase } from '../src/database/seed.ts';
import { errorHandler } from '../src/backend/middlewares/auth.ts';
import { createApiRouter } from '../src/backend/routes/apiRouter.ts';
import type { DatabaseSync } from 'node:sqlite';

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
}

let db: DatabaseSync;
let server: http.Server;
let baseUrl: string;

async function api<T = unknown>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; json: ApiEnvelope<T>; text: string }> {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let json: ApiEnvelope<T> = { success: false };
  try {
    json = JSON.parse(text) as ApiEnvelope<T>;
  } catch {
    // Non-JSON response (e.g., CSV export)
  }
  return { status: res.status, json, text };
}

const TEAM_DEMO_EMAILS = new Set([
  'cozinha@cantinatech.demo',
  'gerente@cantinatech.demo',
  'proprietario@cantinatech.demo',
]);

async function loginAs(
  email: string,
  password = 'Cantina@2026',
  options?: { portal?: 'CLIENTE' | 'GESTAO'; teamToken?: string }
): Promise<{ token: string; user: { id: number; role: string; mustChangePassword?: boolean } }> {
  const isTeam = options?.portal === 'GESTAO' || TEAM_DEMO_EMAILS.has(email);
  const res = await api<{ token: string; user: { id: number; role: string; mustChangePassword?: boolean } }>(
    isTeam ? '/auth/team-login' : '/auth/login',
    {
      method: 'POST',
      body: isTeam
        ? { email, password, teamToken: options?.teamToken ?? '5121295' }
        : { email, password, portal: 'CLIENTE' },
    }
  );
  assert.equal(res.status, 200, `Login failed for ${email}: ${res.text}`);
  return res.json.data!;
}

before(async () => {
  db = createDatabase(':memory:');
  setDbForTesting(db);
  runMigrations(db);
  seedDatabase(db);

  const app = express();
  app.use(express.json());
  app.use('/api/v1', createApiRouter(db));
  app.use(errorHandler);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  db.close();
  setDbForTesting(null);
});

describe('CantinaTech API & Regras de Negócio', () => {
  it('Autenticação: separa portais Cliente e Gestão, exige token 5121295 na equipe e libera cadastro externo sem token', async () => {
    const unauth = await api('/orders');
    assert.equal(unauth.status, 401);

    // Cadastro público bloqueado para qualquer perfil da equipe/administração
    for (const forbiddenRole of ['FUNCIONARIO_CANTINA', 'GERENTE', 'PROPRIETARIO']) {
      const selfAdmin = await api('/auth/register', {
        method: 'POST',
        body: {
          name: 'Tentativa Invasão',
          email: `invasor.${forbiddenRole.toLowerCase()}@cantinatech.demo`,
          password: 'Password123',
          confirmPassword: 'Password123',
          userType: forbiddenRole,
        },
      });
      assert.equal(selfAdmin.status, 403);
    }

    // Rota pública /settings não deve expor o token de acesso da gestão
    const publicSettings = await api<{ settings: Record<string, unknown> }>('/settings');
    assert.equal(publicSettings.status, 200);
    assert.equal('teamAccessToken' in publicSettings.json.data!.settings, false);
    assert.equal('externalRegistrationToken' in publicSettings.json.data!.settings, false);

    // Cadastro de cliente externo valida CPF e NÃO exige token de validação
    const badCpf = await api('/auth/register', {
      method: 'POST',
      body: {
        name: 'Visitante Inválido',
        email: 'badcpf@cantinatech.demo',
        password: 'Password123',
        confirmPassword: 'Password123',
        userType: 'CLIENTE_EXTERNO',
        cpf: '11111111111',
      },
    });
    assert.equal(badCpf.status, 400);

    const validExt = await api('/auth/register', {
      method: 'POST',
      body: {
        name: 'Visitante Válido',
        email: 'visitante.novo@cantinatech.demo',
        password: 'Password123',
        confirmPassword: 'Password123',
        userType: 'CLIENTE_EXTERNO',
        cpf: '39053344705',
      },
    });
    assert.equal(validExt.status, 201);

    // Duplicidade de CPF ou e-mail bloqueada
    const dupEmail = await api('/auth/register', {
      method: 'POST',
      body: {
        name: 'Outro Visitante',
        email: 'visitante.novo@cantinatech.demo',
        password: 'Password123',
        confirmPassword: 'Password123',
        userType: 'CLIENTE_EXTERNO',
        cpf: '71428793860',
      },
    });
    assert.equal(dupEmail.status, 409);

    // Separação de portais: cliente NÃO entra no login da gestão e equipe NÃO entra no portal de cliente
    const clientInTeamPortal = await api('/auth/team-login', {
      method: 'POST',
      body: { email: 'visitante.novo@cantinatech.demo', password: 'Password123', teamToken: '5121295' },
    });
    assert.equal(clientInTeamPortal.status, 403);

    const teamInClientPortal = await api('/auth/login', {
      method: 'POST',
      body: { email: 'cozinha@cantinatech.demo', password: 'Cantina@2026', portal: 'CLIENTE' },
    });
    assert.equal(teamInClientPortal.status, 403);

    // Login da gestão exige token válido (padrão 5121295) e identifica automaticamente o perfil
    const missingTeamToken = await api('/auth/team-login', {
      method: 'POST',
      body: { email: 'gerente@cantinatech.demo', password: 'Cantina@2026' },
    });
    assert.equal(missingTeamToken.status, 400);

    const wrongTeamToken = await api('/auth/team-login', {
      method: 'POST',
      body: { email: 'gerente@cantinatech.demo', password: 'Cantina@2026', teamToken: '0000000' },
    });
    assert.equal(wrongTeamToken.status, 403);

    const mgr = await loginAs('gerente@cantinatech.demo');
    assert.equal(mgr.user.role, 'GERENTE');

    // Gerente visualiza e rotaciona o token de acesso da equipe
    const mgrSettings = await api<{ teamAccessToken: string }>('/settings/manager', { token: mgr.token });
    assert.equal(mgrSettings.status, 200);
    assert.equal(mgrSettings.json.data?.teamAccessToken, '5121295');

    const rotated = await api('/settings', {
      method: 'PATCH',
      token: mgr.token,
      body: { teamAccessToken: '9988776' },
    });
    assert.equal(rotated.status, 200);

    const oldTokenFail = await api('/auth/team-login', {
      method: 'POST',
      body: { email: 'cozinha@cantinatech.demo', password: 'Cantina@2026', teamToken: '5121295' },
    });
    assert.equal(oldTokenFail.status, 403);

    const newTokenOk = await loginAs('cozinha@cantinatech.demo', 'Cantina@2026', {
      portal: 'GESTAO',
      teamToken: '9988776',
    });
    assert.equal(newTokenOk.user.role, 'FUNCIONARIO_CANTINA');

    // Restaura token padrão para demais testes
    await api('/settings', {
      method: 'PATCH',
      token: mgr.token,
      body: { teamAccessToken: '5121295' },
    });

    // Fluxo de recuperação de senha
    const forgot = await api<{ resetRequested: boolean; demoResetToken?: string }>('/auth/forgot-password', {
      method: 'POST',
      body: { email: 'visitante.novo@cantinatech.demo' },
    });
    assert.equal(forgot.status, 200);
    assert.ok(forgot.json.data?.demoResetToken);

    const reset = await api('/auth/reset-password', {
      method: 'POST',
      body: {
        token: forgot.json.data?.demoResetToken,
        newPassword: 'NovaSenha@2026',
        confirmPassword: 'NovaSenha@2026',
      },
    });
    assert.equal(reset.status, 200);

    const relogin = await loginAs('visitante.novo@cantinatech.demo', 'NovaSenha@2026');
    assert.equal(relogin.user.role, 'CLIENTE_EXTERNO');
  });

  it('RN02 & RN03: bloqueia pedido fora de horário/cutoff e bloqueia produto indisponível', async () => {
    const manager = await loginAs('gerente@cantinatech.demo');
    const externo = await loginAs('externo@cantinatech.demo');

    // Força horário limite passado para validar RN02
    const setCutoff = await api('/settings', {
      method: 'PATCH',
      token: manager.token,
      body: { enforceOperatingHours: true, preorderCutoffTime: '00:01' },
    });
    assert.equal(setCutoff.status, 200);

    const prods = await api<Array<{ id: number; name: string; isAvailable: boolean; price: number }>>('/products');
    const xBurger = prods.json.data!.find((p) => p.name.includes('X-Burger'))!;

    const blockedByCutoff = await api('/orders', {
      method: 'POST',
      token: externo.token,
      body: {
        items: [{ productId: xBurger.id, quantity: 1 }],
        paymentMethod: 'PIX',
      },
    });
    assert.equal(blockedByCutoff.status, 400);

    // Desativa enforcement de horário para testes determinísticos independentes da hora do relógio
    await api('/settings', {
      method: 'PATCH',
      token: manager.token,
      body: { enforceOperatingHours: false, preorderCutoffTime: '23:59' },
    });

    // Marca produto indisponível e valida RN03
    await api(`/products/${xBurger.id}/availability`, {
      method: 'PATCH',
      token: manager.token,
      body: { isAvailable: false },
    });

    const blockedUnavailable = await api('/orders', {
      method: 'POST',
      token: externo.token,
      body: {
        items: [{ productId: xBurger.id, quantity: 1 }],
        paymentMethod: 'PIX',
      },
    });
    assert.equal(blockedUnavailable.status, 400);

    // Restaura disponibilidade
    await api(`/products/${xBurger.id}/availability`, {
      method: 'PATCH',
      token: manager.token,
      body: { isAvailable: true },
    });
  });

  it('RN05, RN07, RN08, RN09, RN10: fluxo completo de pedido, cálculo no servidor, baixa atômica única, código de retirada e cancelamento', async () => {
    const externo = await loginAs('externo@cantinatech.demo');
    const staff = await loginAs('cozinha@cantinatech.demo');

    const prods = await api<Array<{ id: number; name: string; price: number }>>('/products');
    const coxinha = prods.json.data!.find((p) => p.name.includes('Coxinha'))!;

    // Consulta estoque inicial de Massa de Coxinha
    const invBefore = await api<Array<{ id: number; name: string; currentQuantity: number }>>('/inventory', {
      token: staff.token,
    });
    const massaBefore = invBefore.json.data!.find((i) => i.name.includes('Coxinha'))!;

    // Tenta adulterar preço no body — servidor deve ignorar e calcular corretamente
    const created = await api<{
      id: number;
      publicOrderNumber: number;
      pickupCode: string;
      status: string;
      totalAmount: number;
      payment?: { id: number; status: string };
    }>('/orders', {
      method: 'POST',
      token: externo.token,
      body: {
        items: [{ productId: coxinha.id, quantity: 2 }],
        paymentMethod: 'PIX',
        totalAmount: 0.01,
      },
    });
    assert.equal(created.status, 201);
    const order = created.json.data!;
    assert.equal(order.publicOrderNumber % 2, 0, 'RN10: número público deve ser par');
    assert.equal(order.totalAmount, Number((coxinha.price * 2).toFixed(2)), 'Preço deve ser calculado no servidor');
    assert.equal(order.status, 'AGUARDANDO_PAGAMENTO');

    // RN07: não pode iniciar preparo antes do pagamento aprovado
    const prepBeforePay = await api(`/orders/${order.id}/prepare`, {
      method: 'POST',
      token: staff.token,
    });
    assert.equal(prepBeforePay.status, 409);

    // Confirma pagamento (PIX) -> baixa estoque atomicamente (RN08)
    const confirmed = await api<{ status: string; stockDeducted: boolean }>(`/payments/${order.payment!.id}/confirm`, {
      method: 'POST',
      token: externo.token,
    });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.json.data!.status, 'AGUARDANDO_PREPARO');

    const invAfterPay = await api<Array<{ id: number; name: string; currentQuantity: number }>>('/inventory', {
      token: staff.token,
    });
    const massaAfterPay = invAfterPay.json.data!.find((i) => i.name.includes('Coxinha'))!;
    assert.equal(massaAfterPay.currentQuantity, massaBefore.currentQuantity - 2);

    // Inicia preparo -> não duplica baixa de estoque e bloqueia cancelamento do cliente (RN09)
    const started = await api<{ status: string }>(`/orders/${order.id}/prepare`, {
      method: 'POST',
      token: staff.token,
    });
    assert.equal(started.status, 200);
    assert.equal(started.json.data!.status, 'EM_PREPARO');

    const invDuringPrep = await api<Array<{ id: number; name: string; currentQuantity: number }>>('/inventory', {
      token: staff.token,
    });
    const massaDuringPrep = invDuringPrep.json.data!.find((i) => i.name.includes('Coxinha'))!;
    assert.equal(massaDuringPrep.currentQuantity, massaBefore.currentQuantity - 2, 'RN08: sem baixa duplicada');

    const cancelBlocked = await api(`/orders/${order.id}/cancel`, {
      method: 'POST',
      token: externo.token,
      body: { reason: 'Desisti' },
    });
    assert.equal(cancelBlocked.status, 409, 'RN09: cliente não pode cancelar pedido EM_PREPARO');

    // Finaliza preparo -> pronto para retirada
    const ready = await api<{ status: string }>(`/orders/${order.id}/complete-preparation`, {
      method: 'POST',
      token: staff.token,
    });
    assert.equal(ready.status, 200);
    assert.equal(ready.json.data!.status, 'PRONTO_PARA_RETIRADA');

    // Monitor público zero PII
    const monitor = await api<{ orders: Array<Record<string, unknown>> }>('/monitor/public');
    assert.equal(monitor.status, 200);
    const monEntry = monitor.json.data!.orders.find((o) => o.publicOrderNumber === order.publicOrderNumber);
    assert.ok(monEntry);
    assert.equal('customerName' in monEntry, false);
    assert.equal('pickupCode' in monEntry, false);

    // RN05: código incorreto bloqueado; código correto entrega; dupla entrega bloqueada
    const wrongDeliver = await api(`/orders/${order.id}/deliver`, {
      method: 'POST',
      token: staff.token,
      body: { pickupCode: '0000' },
    });
    assert.equal(wrongDeliver.status, 400);

    const delivered = await api<{ status: string }>(`/orders/${order.id}/deliver`, {
      method: 'POST',
      token: staff.token,
      body: { pickupCode: order.pickupCode },
    });
    assert.equal(delivered.status, 200);
    assert.equal(delivered.json.data!.status, 'ENTREGUE');

    const doubleDeliver = await api(`/orders/${order.id}/deliver`, {
      method: 'POST',
      token: staff.token,
      body: { pickupCode: order.pickupCode },
    });
    assert.equal(doubleDeliver.status, 409);
  });

  it('RN01 & RN08 estorno: aplica limite diário para colaborador interno e restaura estoque no cancelamento antes do preparo', async () => {
    const manager = await loginAs('gerente@cantinatech.demo');
    const interno = await loginAs('interno@cantinatech.demo');

    // Interno já possui 2 pedidos seedados hoje; ajusta limite para 3 e valida bloqueio no 4º
    await api('/settings', {
      method: 'PATCH',
      token: manager.token,
      body: { maxOrdersPerEmployeePerDay: 3 },
    });

    const prods = await api<Array<{ id: number; name: string }>>('/products');
    const suco = prods.json.data!.find((p) => p.name.includes('Suco'))!;

    const invBefore = await api<Array<{ id: number; name: string; currentQuantity: number }>>('/inventory', {
      token: manager.token,
    });
    const laranjaBefore = invBefore.json.data!.find((i) => i.name.includes('Laranja'))!;

    // Cria 1º pedido, confirma pagamento e cancela antes do preparo
    const ord1 = await api<{ id: number; payment?: { id: number } }>('/orders', {
      method: 'POST',
      token: interno.token,
      body: { items: [{ productId: suco.id, quantity: 1 }], paymentMethod: 'PIX' },
    });
    assert.equal(ord1.status, 201);

    await api(`/payments/${ord1.json.data!.payment!.id}/confirm`, {
      method: 'POST',
      token: interno.token,
    });

    // 2º pedido deve ser bloqueado por RN01 (limite diário = 1)
    const ord2Blocked = await api('/orders', {
      method: 'POST',
      token: interno.token,
      body: { items: [{ productId: suco.id, quantity: 1 }], paymentMethod: 'PIX' },
    });
    assert.equal(ord2Blocked.status, 400);

    // Cancela o 1º pedido ainda em AGUARDANDO_PREPARO -> estoque deve ser devolvido
    const cancelled = await api<{ status: string }>(`/orders/${ord1.json.data!.id}/cancel`, {
      method: 'POST',
      token: interno.token,
      body: { reason: 'Cancelamento de teste' },
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.json.data!.status, 'CANCELADO');

    const invAfterCancel = await api<Array<{ id: number; name: string; currentQuantity: number }>>('/inventory', {
      token: manager.token,
    });
    const laranjaAfter = invAfterCancel.json.data!.find((i) => i.name.includes('Laranja'))!;
    assert.equal(laranjaAfter.currentQuantity, laranjaBefore.currentQuantity, 'Estoque deve ser estornado no cancelamento');

    // Restaura limite padrão
    await api('/settings', {
      method: 'PATCH',
      token: manager.token,
      body: { maxOrdersPerEmployeePerDay: 5 },
    });
  });

  it('Estoque e RBAC: impede saldo negativo, gera movimentação e isola permissões por perfil', async () => {
    const manager = await loginAs('gerente@cantinatech.demo');
    const staff = await loginAs('cozinha@cantinatech.demo');
    const externo = await loginAs('externo@cantinatech.demo');
    const owner = await loginAs('proprietario@cantinatech.demo');

    const invList = await api<Array<{ id: number; name: string; currentQuantity: number }>>('/inventory', {
      token: manager.token,
    });
    const firstIng = invList.json.data![0];

    // Saída maior que saldo -> bloqueada
    const negExit = await api('/inventory/exits', {
      method: 'POST',
      token: manager.token,
      body: {
        ingredientId: firstIng.id,
        quantity: firstIng.currentQuantity + 9999,
        reason: 'Teste negativo',
      },
    });
    assert.equal(negExit.status, 400);

    // Entrada válida -> incrementa e grava histórico
    const entry = await api<{ currentQuantity: number }>('/inventory/entries', {
      method: 'POST',
      token: manager.token,
      body: {
        ingredientId: firstIng.id,
        quantity: 5,
        reason: 'Reposição teste',
      },
    });
    assert.equal(entry.status, 200);
    assert.equal(entry.json.data!.currentQuantity, firstIng.currentQuantity + 5);

    const movements = await api<Array<{ movementType: string; ingredientId: number }>>('/inventory/movements', {
      token: manager.token,
    });
    assert.ok(movements.json.data!.some((m) => m.ingredientId === firstIng.id && m.movementType === 'ENTRADA'));

    // RBAC: cliente não acessa gestão de estoque ou usuários
    const clientUsers = await api('/users', { token: externo.token });
    assert.equal(clientUsers.status, 403);

    // RBAC: funcionário não altera papel de usuário
    const staffUsers = await api('/users', { token: staff.token });
    assert.equal(staffUsers.status, 403);

    // RBAC: gerente não pode promover usuário a PROPRIETARIO
    const usersRes = await api<Array<{ id: number; email: string; role: string }>>('/users', { token: manager.token });
    const extTarget = usersRes.json.data!.find((u) => u.email === 'externo@cantinatech.demo')!;
    const promoteOwner = await api(`/users/${extTarget.id}`, {
      method: 'PATCH',
      token: manager.token,
      body: { role: 'PROPRIETARIO' },
    });
    assert.equal(promoteOwner.status, 403);

    // RBAC: proprietário acessa analytics e exportação CSV, mas não listagem operacional irrestrita de clientes
    const ownerOrdersBlocked = await api('/orders?scope=all', { token: owner.token });
    assert.equal(ownerOrdersBlocked.status, 403);

    const ownerFin = await api<{ totalRevenue: number; averageTicket: number }>('/financial/dashboard?period=30d', {
      token: owner.token,
    });
    assert.equal(ownerFin.status, 200);
    assert.ok(typeof ownerFin.json.data!.totalRevenue === 'number');

    const ownerCsv = await api('/financial/reports/export?period=30d', { token: owner.token });
    assert.equal(ownerCsv.status, 200);
    assert.ok(ownerCsv.text.includes('Pedido'));
  });

  it('Módulo Equipe & Provisionamento: gerente cadastra funcionários com primeiro acesso obrigatório, bloqueia escalonamento e proprietário cria gerentes', async () => {
    const manager = await loginAs('gerente@cantinatech.demo');
    const owner = await loginAs('proprietario@cantinatech.demo');

    // Gerente NÃO pode criar GERENTE nem PROPRIETARIO
    const mgrCreateOwner = await api('/team', {
      method: 'POST',
      token: manager.token,
      body: {
        name: 'Novo Dono Inválido',
        email: 'fake.owner@cantinatech.demo',
        operationalFunction: 'Diretoria',
        role: 'PROPRIETARIO',
      },
    });
    assert.equal(mgrCreateOwner.status, 403);

    const mgrCreateMgr = await api('/team', {
      method: 'POST',
      token: manager.token,
      body: {
        name: 'Novo Gerente Inválido',
        email: 'fake.mgr@cantinatech.demo',
        operationalFunction: 'Gerência',
        role: 'GERENTE',
      },
    });
    assert.equal(mgrCreateMgr.status, 403);

    // Gerente NÃO pode se autopromover
    const selfPromote = await api(`/users/${manager.user.id}`, {
      method: 'PATCH',
      token: manager.token,
      body: { role: 'PROPRIETARIO' },
    });
    assert.equal(selfPromote.status, 403);

    // Gerente cadastra funcionário da cantina com credencial temporária
    const createdStaff = await api<{ user: { id: number; role: string; mustChangePassword: boolean; operationalFunction: string }; temporaryPassword: string }>(
      '/team',
      {
        method: 'POST',
        token: manager.token,
        body: {
          name: 'Ana Operacional',
          email: 'ana.operacional@cantinatech.demo',
          phone: '(11) 98888-7777',
          operationalFunction: 'Atendimento e Balcão',
        },
      }
    );
    assert.equal(createdStaff.status, 201);
    assert.equal(createdStaff.json.data!.user.role, 'FUNCIONARIO_CANTINA');
    assert.equal(createdStaff.json.data!.user.mustChangePassword, true);
    const tempPwd = createdStaff.json.data!.temporaryPassword;
    assert.ok(tempPwd.length >= 8);

    // Funcionário faz login no portal da gestão com token 5121295 -> exige redefinição antes de operar
    const firstLogin = await loginAs('ana.operacional@cantinatech.demo', tempPwd, { portal: 'GESTAO' });
    assert.equal(firstLogin.user.mustChangePassword, true);

    const blockedOrders = await api('/orders', { token: firstLogin.token });
    assert.equal(blockedOrders.status, 403);

    const changedPwd = await api<{ mustChangePassword: boolean }>('/auth/change-initial-password', {
      method: 'POST',
      token: firstLogin.token,
      body: {
        temporaryPassword: tempPwd,
        newPassword: 'AnaDefinitiva@2026',
        confirmPassword: 'AnaDefinitiva@2026',
      },
    });
    assert.equal(changedPwd.status, 200);
    assert.equal(changedPwd.json.data!.mustChangePassword, false);

    // Após redefinição obrigatória, acessa normalmente os pedidos
    const secondLogin = await loginAs('ana.operacional@cantinatech.demo', 'AnaDefinitiva@2026', { portal: 'GESTAO' });
    assert.equal(secondLogin.user.mustChangePassword, false);
    const allowedOrders = await api('/orders', { token: secondLogin.token });
    assert.equal(allowedOrders.status, 200);

    // Gerente edita, desativa e verifica histórico de auditoria da equipe
    const staffId = createdStaff.json.data!.user.id;
    const edited = await api<{ operationalFunction: string }>(`/team/${staffId}`, {
      method: 'PATCH',
      token: manager.token,
      body: { operationalFunction: 'Caixa e Retirada' },
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.json.data!.operationalFunction, 'Caixa e Retirada');

    const deactivated = await api<{ isActive: boolean }>(`/team/${staffId}/status`, {
      method: 'PATCH',
      token: manager.token,
      body: { isActive: false },
    });
    assert.equal(deactivated.status, 200);
    assert.equal(deactivated.json.data!.isActive, false);

    // Conta desativada não faz login
    const deactivatedLogin = await api('/auth/team-login', {
      method: 'POST',
      body: { email: 'ana.operacional@cantinatech.demo', password: 'AnaDefinitiva@2026', teamToken: '5121295' },
    });
    assert.equal(deactivatedLogin.status, 403);

    // Auditoria contém operações registradas
    const auditRes = await api<Array<{ action: string }>>('/team/audit', { token: manager.token });
    assert.equal(auditRes.status, 200);
    assert.ok(auditRes.json.data!.some((entry) => entry.action === 'STAFF_CREATED'));
    assert.ok(auditRes.json.data!.some((entry) => entry.action === 'STAFF_UPDATED'));

    // Proprietário consegue provisionar novo Gerente
    const createdMgr = await api<{ user: { id: number; role: string; mustChangePassword: boolean }; temporaryPassword: string }>(
      '/team',
      {
        method: 'POST',
        token: owner.token,
        body: {
          name: 'Gerente Provisionado',
          email: 'gerente.novo@cantinatech.demo',
          operationalFunction: 'Gerência Operacional',
          role: 'GERENTE',
        },
      }
    );
    assert.equal(createdMgr.status, 201);
    assert.equal(createdMgr.json.data!.user.role, 'GERENTE');

    // Gerente não pode desativar outro Gerente
    const mgrBlockOtherMgr = await api(`/team/${createdMgr.json.data!.user.id}/status`, {
      method: 'PATCH',
      token: manager.token,
      body: { isActive: false },
    });
    assert.equal(mgrBlockOtherMgr.status, 403);
  });

  it('Cardápio diversificado, Prato Especial da Semana, Personalizações Estruturadas e Snapshots', async () => {
    const manager = await loginAs('gerente@cantinatech.demo');
    const externo = await loginAs('externo@cantinatech.demo');

    // 1. Verifica cardápio diversificado de refeições e endpoint /menu
    const menuRes = await api<{
      todaySpecial: { dayOfWeek: number; productId: number; specialPrice?: number | null } | null;
      promotions: Array<{ id: number; title: string; statusLabel: string }>;
      categories: Array<{ id: number; name: string }>;
      products: Array<{
        id: number;
        name: string;
        price: number;
        effectivePrice: number;
        allergens?: string | null;
        dietaryTags?: string[];
        customizationGroups?: Array<{
          id: number;
          name: string;
          groupType: string;
          selectionMode: string;
          options: Array<{ id: number; name: string; optionType: string; priceDelta: number; ingredientId?: number | null }>;
        }>;
      }>;
    }>('/menu');
    assert.equal(menuRes.status, 200);
    const catNames = menuRes.json.data!.categories.map((c) => c.name);
    for (const expected of ['Pratos Feitos (PF)', 'Massas', 'Comidas Brasileiras', 'Refeições Leves', 'Opções Vegetarianas']) {
      assert.ok(catNames.includes(expected), `Categoria ausente: ${expected}`);
    }
    assert.ok(menuRes.json.data!.products.length >= 20, 'Deve possuir refeições variadas e lanches');
    assert.ok(menuRes.json.data!.todaySpecial, 'Deve retornar Prato Especial do Dia ativo');

    // 2. Gerente cria ingrediente novo e prato personalizado estruturado
    const ingRes = await api<{ id: number; name: string }>('/inventory', {
      method: 'POST',
      token: manager.token,
      body: {
        name: 'Queijo Coalho Grelhado',
        unit: 'porcao',
        currentQuantity: 15,
        minimumQuantity: 5,
        unitCost: 2.5,
        isAllergen: true,
        allergenInfo: 'Lactose',
      },
    });
    assert.equal(ingRes.status, 201);
    const coalhoId = ingRes.json.data!.id;

    const pfCat = menuRes.json.data!.categories.find((c) => c.name.includes('Pratos Feitos'))!;
    const createdDishRes = await api<{
      id: number;
      name: string;
      price: number;
      customizationGroups: Array<{
        id: number;
        name: string;
        groupType: string;
        options: Array<{ id: number; name: string; priceDelta: number }>;
      }>;
    }>('/products', {
      method: 'POST',
      token: manager.token,
      body: {
        categoryId: pfCat.id,
        name: 'Baião Especial Teste',
        description: 'Baião de dois completo com carne seca acebolada e queijo coalho.',
        price: 30.0,
        unitCost: 11.0,
        prepTimeMinutes: 18,
        allergens: 'Lactose',
        dietaryTags: ['Caseiro', 'Proteico'],
        customizationGroups: [
          {
            name: 'Tamanho da Porção',
            groupType: 'TAMANHO',
            selectionMode: 'SINGLE',
            minSelections: 1,
            maxSelections: 1,
            options: [
              { name: 'Porção Padrão (450g)', optionType: 'ESCOLHA', priceDelta: 0, isDefault: true },
              { name: 'Porção Executiva Grande (650g)', optionType: 'ESCOLHA', priceDelta: 6.0 },
            ],
          },
          {
            name: 'Remover Ingredientes',
            groupType: 'REMOCAO',
            selectionMode: 'MULTIPLE',
            options: [{ name: 'Sem cebola roxa', optionType: 'REMOVER', priceDelta: 0 }],
          },
          {
            name: 'Adicionais',
            groupType: 'ADICIONAL',
            selectionMode: 'MULTIPLE',
            options: [
              { name: 'Queijo Coalho Extra', optionType: 'ADICIONAR', priceDelta: 4.5, ingredientId: coalhoId },
            ],
          },
        ],
      },
    });
    assert.equal(createdDishRes.status, 201);
    const dish = createdDishRes.json.data!;
    assert.equal(dish.customizationGroups.length, 3);

    const optSizeLarge = dish.customizationGroups[0].options[1];
    const optNoOnion = dish.customizationGroups[1].options[0];
    const optExtraCheese = dish.customizationGroups[2].options[0];

    // 3. Cliente faz pedido com tamanho grande (+6.00), remoção (0) e adicional (+4.50) => 30 + 6 + 4.5 = 40.50
    const orderRes = await api<{
      id: number;
      totalAmount: number;
      items: Array<{
        productId: number;
        productName: string;
        unitPrice: number;
        totalPrice: number;
        customizations: Array<{ optionName: string; groupName?: string | null; priceDelta: number }>;
      }>;
    }>('/orders', {
      method: 'POST',
      token: externo.token,
      body: {
        items: [
          {
            productId: dish.id,
            quantity: 1,
            optionIds: [optSizeLarge.id, optNoOnion.id, optExtraCheese.id],
            notes: 'Caprichar no coentro',
          },
        ],
        paymentMethod: 'PIX',
      },
    });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.json.data!.totalAmount, 40.5);
    assert.equal(orderRes.json.data!.items[0].customizations.length, 3);

    // 4. Gerente edita preço e nome do prato após pedido -> snapshot do pedido permanece imutável
    await api(`/products/${dish.id}`, {
      method: 'PATCH',
      token: manager.token,
      body: { name: 'Baião Renomeado Futuro', price: 45.0 },
    });
    const persistedOrder = await api<{
      totalAmount: number;
      items: Array<{ productName: string; unitPrice: number; customizations: Array<{ optionName: string }> }>;
    }>(`/orders/${orderRes.json.data!.id}`, { token: externo.token });
    assert.equal(persistedOrder.status, 200);
    assert.equal(persistedOrder.json.data!.totalAmount, 40.5);
    assert.equal(persistedOrder.json.data!.items[0].productName, 'Baião Especial Teste');
    assert.equal(persistedOrder.json.data!.items[0].customizations.length, 3);

    // 5. Desativar ingrediente vinculado desabilita a opção adicional associada
    const deactIng = await api(`/inventory/${coalhoId}`, {
      method: 'PATCH',
      token: manager.token,
      body: { isActive: false },
    });
    assert.equal(deactIng.status, 200);
    const refreshedDish = await api<{
      customizationGroups: Array<{ options: Array<{ id: number; isAvailable: boolean }> }>;
    }>(`/products/${dish.id}`);
    const extraOptState = refreshedDish.json.data!.customizationGroups
      .flatMap((g) => g.options)
      .find((o) => o.id === optExtraCheese.id);
    assert.equal(extraOptState?.isAvailable, false, 'Opção vinculada a insumo inativo deve ficar indisponível');

    // Pedido tentando usar opção com insumo desativado deve ser bloqueado
    const blockedOptOrder = await api('/orders', {
      method: 'POST',
      token: externo.token,
      body: {
        items: [{ productId: dish.id, quantity: 1, optionIds: [optSizeLarge.id, optExtraCheese.id] }],
        paymentMethod: 'PIX',
      },
    });
    assert.equal(blockedOptOrder.status, 400);

    // 6. Prato Especial do Dia: configuração pelo gerente e ocultação se produto ficar indisponível
    const todayDow = new Date().getDay();
    const specialSet = await api<{ dayOfWeek: number; specialPrice: number }>(`/specials/${todayDow}`, {
      method: 'PUT',
      token: manager.token,
      body: {
        productId: dish.id,
        title: 'Especial Teste do Dia',
        specialPrice: 36.0,
        isActive: true,
      },
    });
    assert.equal(specialSet.status, 200);

    const todaySpecial1 = await api<{ productId: number; specialPrice: number }>('/specials/today');
    assert.equal(todaySpecial1.status, 200);
    assert.equal(todaySpecial1.json.data?.productId, dish.id);

    // Pausa o prato -> especial do dia não deve ser exibido para o cliente
    await api(`/products/${dish.id}/availability`, {
      method: 'PATCH',
      token: manager.token,
      body: { isAvailable: false },
    });
    const todaySpecialHidden = await api<unknown>('/specials/today');
    assert.equal(todaySpecialHidden.json.data, null, 'Especial vinculado a prato pausado não pode ficar disponível');
  });

  it('Promoções, anti-empilhamento, expiração, bloqueio de indisponível e RBAC de catálogo', async () => {
    const manager = await loginAs('gerente@cantinatech.demo');
    const staff = await loginAs('cozinha@cantinatech.demo');
    const externo = await loginAs('externo@cantinatech.demo');

    const prodsRes = await api<
      Array<{
        id: number;
        name: string;
        price: number;
        effectivePrice: number;
        activePromotion?: { title: string; promotionalPrice: number } | null;
      }>
    >('/products');
    const strogonoff = prodsRes.json.data!.find((p) => p.name === 'Strogonoff de Frango')!;
    const pfBife = prodsRes.json.data!.find((p) => p.name.includes('Bife Acebolado'))!;

    // 1. Promoção ativa seedada (20% OFF no Strogonoff: 25.00 -> 20.00)
    assert.equal(strogonoff.price, 25);
    assert.equal(strogonoff.effectivePrice, 20);

    // 2. Promoção expirada seedada no PF Bife Acebolado NÃO deve reduzir o preço
    assert.equal(pfBife.effectivePrice, pfBife.price, 'Promoção expirada nunca deve ser aplicada');

    // 3. Impede promoção com desconto que resulte em preço <= 0
    const invalidFixedPromo = await api('/promotions', {
      method: 'POST',
      token: manager.token,
      body: {
        title: 'Desconto Negativo Inválido',
        discountType: 'FIXED_AMOUNT',
        discountValue: pfBife.price + 5,
        startsAt: new Date(Date.now() - 3600000).toISOString(),
        endsAt: new Date(Date.now() + 86400000).toISOString(),
        productIds: [pfBife.id],
      },
    });
    assert.equal(invalidFixedPromo.status, 400);

    const invalidPctPromo = await api('/promotions', {
      method: 'POST',
      token: manager.token,
      body: {
        title: 'Desconto 100% Inválido',
        discountType: 'PERCENTAGE',
        discountValue: 100,
        startsAt: new Date(Date.now() - 3600000).toISOString(),
        endsAt: new Date(Date.now() + 86400000).toISOString(),
        productIds: [pfBife.id],
      },
    });
    assert.equal(invalidPctPromo.status, 400);

    // 4. Anti-empilhamento: cria promoção de R$ 8 OFF no Strogonoff (25 - 8 = 17 < 20) -> prevalece menor preço único (17.00, não acumula 20% + 8)
    const betterPromoRes = await api<{ id: number }>('/promotions', {
      method: 'POST',
      token: manager.token,
      body: {
        title: 'Flash R$ 8 OFF Strogonoff',
        badgeLabel: 'OFERTA',
        discountType: 'FIXED_AMOUNT',
        discountValue: 8,
        startsAt: new Date(Date.now() - 3600000).toISOString(),
        endsAt: new Date(Date.now() + 86400000).toISOString(),
        maxUnits: 10,
        productIds: [strogonoff.id],
      },
    });
    assert.equal(betterPromoRes.status, 201);
    const betterPromoId = betterPromoRes.json.data!.id;

    // Cria pedido com Strogonoff -> servidor calcula R$ 17.00 e registra snapshot de desconto
    const promoOrder = await api<{
      id: number;
      totalAmount: number;
      items: Array<{ originalUnitPrice: number; unitPrice: number; discountAmount: number; appliedPromotionLabel: string }>;
    }>('/orders', {
      method: 'POST',
      token: externo.token,
      body: {
        items: [{ productId: strogonoff.id, quantity: 1 }],
        paymentMethod: 'PIX',
      },
    });
    assert.equal(promoOrder.status, 201);
    assert.equal(promoOrder.json.data!.totalAmount, 17);
    assert.equal(promoOrder.json.data!.items[0].originalUnitPrice, 25);
    assert.equal(promoOrder.json.data!.items[0].discountAmount, 8);

    // 5. Encerrar promoção antecipadamente -> volta à promoção anterior (20.00)
    const endRes = await api<{ statusLabel: string }>(`/promotions/${betterPromoId}/end`, {
      method: 'POST',
      token: manager.token,
    });
    assert.equal(endRes.status, 200);
    assert.equal(endRes.json.data!.statusLabel, 'ENCERRADA');

    const strogAfterEnd = await api<{ effectivePrice: number }>(`/products/${strogonoff.id}`);
    assert.equal(strogAfterEnd.json.data!.effectivePrice, 20);

    // 6. Prato em promoção porém pausado/indisponível deve ser bloqueado no pedido
    await api(`/products/${strogonoff.id}/availability`, {
      method: 'PATCH',
      token: manager.token,
      body: { isAvailable: false },
    });
    const blockedPromoOrder = await api('/orders', {
      method: 'POST',
      token: externo.token,
      body: { items: [{ productId: strogonoff.id, quantity: 1 }], paymentMethod: 'PIX' },
    });
    assert.equal(blockedPromoOrder.status, 400);

    await api(`/products/${strogonoff.id}/availability`, {
      method: 'PATCH',
      token: manager.token,
      body: { isAvailable: true },
    });

    // 7. RBAC: cliente e funcionário não criam promoções, especiais ou pratos
    for (const token of [externo.token, staff.token]) {
      const pCreate = await api('/promotions', {
        method: 'POST',
        token,
        body: {
          title: 'Não autorizado',
          discountType: 'PERCENTAGE',
          discountValue: 10,
          startsAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
          productIds: [pfBife.id],
        },
      });
      assert.equal(pCreate.status, 403);

      const sPut = await api('/specials/1', {
        method: 'PUT',
        token,
        body: { productId: pfBife.id, isActive: true },
      });
      assert.equal(sPut.status, 403);
    }
  });
});
