import express, { type NextFunction, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../../database/connection.ts';
import type { DiscountType, OrderStatus, TicketStatus, UserRole } from '../../shared/types.ts';
import {
  authenticate,
  authorize,
  rateLimit,
  recordAuditLog,
  requirePasswordUpdated,
  type AuthenticatedRequest,
} from '../middlewares/auth.ts';
import { CatalogRepository } from '../repositories/catalogRepository.ts';
import { InventoryRepository } from '../repositories/inventoryRepository.ts';
import { OrderRepository } from '../repositories/orderRepository.ts';
import { SupplierRepository } from '../repositories/supplierRepository.ts';
import { SupportRepository } from '../repositories/supportRepository.ts';
import { UserRepository } from '../repositories/userRepository.ts';
import { AuthService } from '../services/authService.ts';
import { FinancialService } from '../services/financialService.ts';
import { InventoryService } from '../services/inventoryService.ts';
import { OrderService } from '../services/orderService.ts';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.ts';
import { getOpenApiSpec } from '../utils/openapi.ts';
import { sanitizeText } from '../utils/security.ts';
import { realtimeHub } from '../ws/realtime.ts';

function asyncHandler(fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void> | void) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function createApiRouter(customDb?: DatabaseSync) {
  const router = express.Router();
  const db = () => customDb ?? getDb();

  router.use(rateLimit(60_000, 300));

  // OpenAPI Docs JSON
  router.get('/openapi.json', (_req, res) => {
    res.json(getOpenApiSpec());
  });

  // Public Monitor (NO PII!)
  router.get(
    '/monitor/public',
    asyncHandler((_req, res) => {
      const orders = new OrderRepository(db()).listPublicMonitor();
      const support = new SupportRepository(db());
      const settings = support.getBusinessSettings();
      const hours = support.getOperatingHours();
      res.json({ success: true, data: { orders, settings, hours, serverTime: new Date().toISOString() } });
    })
  );

  // ==================== AUTH ====================
  router.post(
    '/auth/register',
    rateLimit(60_000, 30),
    asyncHandler((req, res) => {
      const svc = new AuthService(db());
      const result = svc.register(req.body || {});
      res.status(201).json({ success: true, data: result });
    })
  );

  router.post(
    '/auth/login',
    rateLimit(60_000, 40),
    asyncHandler((req, res) => {
      const svc = new AuthService(db());
      const portal = req.body?.portal === 'GESTAO' || req.body?.portal === 'DEMO' ? req.body.portal : 'CLIENTE';
      const result = svc.login(req.body?.email, req.body?.password, {
        portal,
        teamToken: req.body?.teamToken,
      });
      res.json({ success: true, data: result });
    })
  );

  router.post(
    '/auth/team-login',
    rateLimit(60_000, 40),
    asyncHandler((req, res) => {
      const svc = new AuthService(db());
      const result = svc.login(req.body?.email, req.body?.password, {
        portal: 'GESTAO',
        teamToken: req.body?.teamToken,
      });
      res.json({ success: true, data: result });
    })
  );

  router.post(
    '/auth/change-initial-password',
    authenticate,
    asyncHandler((req, res) => {
      const svc = new AuthService(db());
      const updated = svc.changeInitialPassword(
        req.auth!.sub,
        String(req.body?.temporaryPassword || ''),
        String(req.body?.newPassword || ''),
        String(req.body?.confirmPassword || '')
      );
      res.json({ success: true, data: updated });
    })
  );

  router.post('/auth/logout', (_req, res) => {
    res.json({ success: true, data: { loggedOut: true } });
  });

  router.post(
    '/auth/forgot-password',
    rateLimit(60_000, 20),
    asyncHandler((req, res) => {
      const svc = new AuthService(db());
      const result = svc.requestPasswordReset(req.body?.email);
      res.json({ success: true, data: result });
    })
  );

  router.post(
    '/auth/reset-password',
    rateLimit(60_000, 20),
    asyncHandler((req, res) => {
      const svc = new AuthService(db());
      svc.resetPassword(req.body?.token, req.body?.newPassword, req.body?.confirmPassword);
      res.json({ success: true, data: { reset: true } });
    })
  );

  router.get(
    '/auth/me',
    authenticate,
    asyncHandler((req, res) => {
      const user = new UserRepository(db()).findById(req.auth!.sub);
      if (!user) throw new NotFoundError('Usuário não encontrado.');
      res.json({ success: true, data: user });
    })
  );

  router.patch(
    '/auth/me',
    authenticate,
    asyncHandler((req, res) => {
      const repo = new UserRepository(db());
      const updated = repo.updateProfile(req.auth!.sub, {
        name: req.body?.name ? sanitizeText(req.body.name, 120) : undefined,
        department: req.body?.department !== undefined ? sanitizeText(req.body.department, 80) : undefined,
        phone: req.body?.phone !== undefined ? sanitizeText(req.body.phone, 30) : undefined,
      });
      recordAuditLog(req.auth!.sub, 'PROFILE_UPDATED', 'USER', req.auth!.sub);
      res.json({ success: true, data: updated });
    })
  );

  router.get(
    '/auth/lgpd-export',
    authenticate,
    asyncHandler((req, res) => {
      const database = db();
      const user = new UserRepository(database).findById(req.auth!.sub);
      const orders = new OrderRepository(database).listOrders({ userId: req.auth!.sub, limit: 200 });
      const tickets = new SupportRepository(database).listTickets(req.auth!.sub);
      recordAuditLog(req.auth!.sub, 'LGPD_DATA_EXPORTED', 'USER', req.auth!.sub);
      res.json({
        success: true,
        data: { exportedAt: new Date().toISOString(), profile: user, orders, supportTickets: tickets },
      });
    })
  );

  router.post(
    '/auth/lgpd-deletion-request',
    authenticate,
    asyncHandler((req, res) => {
      new UserRepository(db()).requestLgpdDeletion(req.auth!.sub);
      recordAuditLog(req.auth!.sub, 'LGPD_DELETION_REQUESTED', 'USER', req.auth!.sub);
      res.json({
        success: true,
        data: {
          requested: true,
          message: 'Solicitação de exclusão/anonimização registrada conforme LGPD e encaminhada ao encarregado de dados.',
        },
      });
    })
  );

  // ==================== TEAM ("EQUIPE") MODULE ====================
  router.get(
    '/team',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const roles: UserRole[] =
        req.auth!.role === 'PROPRIETARIO' ? ['GERENTE', 'FUNCIONARIO_CANTINA'] : ['FUNCIONARIO_CANTINA'];
      const members = new UserRepository(db()).listByRoles(roles, search);
      res.json({ success: true, data: members });
    })
  );

  router.post(
    '/team',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const result = new AuthService(db()).createTeamMember({
        actorId: req.auth!.sub,
        actorRole: req.auth!.role,
        name: req.body?.name,
        email: req.body?.email,
        phone: req.body?.phone,
        operationalFunction: req.body?.operationalFunction,
        role: req.body?.role,
        temporaryPassword: req.body?.temporaryPassword,
      });
      res.status(201).json({ success: true, data: result });
    })
  );

  router.patch(
    '/team/:id',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const updated = new AuthService(db()).updateTeamMember({
        actorId: req.auth!.sub,
        actorRole: req.auth!.role,
        targetUserId: Number(req.params.id),
        name: req.body?.name,
        email: req.body?.email,
        phone: req.body?.phone,
        operationalFunction: req.body?.operationalFunction,
        role: req.body?.role,
      });
      res.json({ success: true, data: updated });
    })
  );

  router.patch(
    '/team/:id/status',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const updated = new AuthService(db()).toggleUserStatus(
        Number(req.params.id),
        req.auth!.role,
        req.auth!.sub,
        Boolean(req.body?.isActive)
      );
      res.json({ success: true, data: updated });
    })
  );

  router.post(
    '/team/:id/reset-temp-password',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const result = new AuthService(db()).resetTeamMemberPassword({
        actorId: req.auth!.sub,
        actorRole: req.auth!.role,
        targetUserId: Number(req.params.id),
      });
      res.json({ success: true, data: result });
    })
  );

  router.get(
    '/team/audit',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((_req, res) => {
      res.json({ success: true, data: new SupportRepository(db()).listTeamAuditLogs(80) });
    })
  );

  // ==================== USERS (Manager only, blocks Owner/Manager promotion) ====================
  router.get(
    '/users',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      const repo = new UserRepository(db());
      const users = repo.list({
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        role: typeof req.query.role === 'string' ? (req.query.role as UserRole | '') : undefined,
      });
      res.json({ success: true, data: users });
    })
  );

  router.get(
    '/users/:id',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      const user = new UserRepository(db()).findById(Number(req.params.id));
      if (!user) throw new NotFoundError('Usuário não encontrado.');
      res.json({ success: true, data: user });
    })
  );

  router.patch(
    '/users/:id',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      const svc = new AuthService(db());
      const updated = svc.updateUserByManager(Number(req.params.id), req.auth!.role, req.auth!.sub, {
        name: req.body?.name ? sanitizeText(req.body.name, 120) : undefined,
        role: req.body?.role,
        department: req.body?.department !== undefined ? sanitizeText(req.body.department, 80) : undefined,
        phone: req.body?.phone !== undefined ? sanitizeText(req.body.phone, 30) : undefined,
      });
      res.json({ success: true, data: updated });
    })
  );

  router.patch(
    '/users/:id/status',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      const svc = new AuthService(db());
      const updated = svc.toggleUserStatus(
        Number(req.params.id),
        req.auth!.role,
        req.auth!.sub,
        Boolean(req.body?.isActive)
      );
      res.json({ success: true, data: updated });
    })
  );

  // ==================== CATEGORIES ====================
  router.get(
    '/categories',
    asyncHandler((req, res) => {
      const includeInactive = req.query.includeInactive === 'true';
      const cats = new CatalogRepository(db()).listCategories(includeInactive);
      res.json({ success: true, data: cats });
    })
  );

  router.post(
    '/categories',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      const name = sanitizeText(req.body?.name, 60);
      if (!name) throw new ValidationError('Nome da categoria é obrigatório.');
      const cat = new CatalogRepository(db()).createCategory({
        name,
        description: sanitizeText(req.body?.description, 200),
        sortOrder: Number(req.body?.sortOrder ?? 0),
      });
      recordAuditLog(req.auth!.sub, 'CATEGORY_CREATED', 'CATEGORY', cat.id, name);
      res.status(201).json({ success: true, data: cat });
    })
  );

  router.patch(
    '/categories/:id',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      const cat = new CatalogRepository(db()).updateCategory(Number(req.params.id), {
        name: req.body?.name ? sanitizeText(req.body.name, 60) : undefined,
        description: req.body?.description !== undefined ? sanitizeText(req.body.description, 200) : undefined,
        sortOrder: req.body?.sortOrder !== undefined ? Number(req.body.sortOrder) : undefined,
        isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : undefined,
      });
      if (!cat) throw new NotFoundError('Categoria não encontrada.');
      res.json({ success: true, data: cat });
    })
  );

  router.delete(
    '/categories/:id',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      const cat = new CatalogRepository(db()).updateCategory(Number(req.params.id), { isActive: false });
      if (!cat) throw new NotFoundError('Categoria não encontrada.');
      res.json({ success: true, data: cat });
    })
  );

  // ==================== PRODUCTS, MENU, SPECIALS & PROMOTIONS ====================
  router.get(
    '/menu',
    asyncHandler((_req, res) => {
      const repo = new CatalogRepository(db());
      const now = new Date();
      res.json({
        success: true,
        data: {
          todaySpecial: repo.getTodaySpecial(now),
          promotions: repo.listPromotions(false, now),
          categories: repo.listCategories(false),
          products: repo.listProducts({ includeInactive: false, now }),
        },
      });
    })
  );

  router.get(
    '/products',
    asyncHandler((req, res) => {
      const repo = new CatalogRepository(db());
      const products = repo.listProducts({
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        categoryId: req.query.categoryId ? Number(req.query.categoryId) : undefined,
        includeInactive: req.query.includeInactive === 'true',
        onlyAvailable: req.query.onlyAvailable === 'true',
        dietaryTag: typeof req.query.dietaryTag === 'string' && req.query.dietaryTag ? req.query.dietaryTag : undefined,
        excludeAllergen:
          typeof req.query.excludeAllergen === 'string' && req.query.excludeAllergen
            ? req.query.excludeAllergen
            : undefined,
        minPrice: req.query.minPrice ? Number(req.query.minPrice) : undefined,
        maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
        onlyPromotions: req.query.onlyPromotions === 'true',
        sort:
          req.query.sort === 'price_asc' || req.query.sort === 'price_desc' || req.query.sort === 'name'
            ? req.query.sort
            : undefined,
      });
      res.json({ success: true, data: products });
    })
  );

  router.get(
    '/products/:id',
    asyncHandler((req, res) => {
      const prod = new CatalogRepository(db()).findProductById(Number(req.params.id));
      if (!prod) throw new NotFoundError('Produto não encontrado.');
      res.json({ success: true, data: prod });
    })
  );

  router.post(
    '/products',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const name = sanitizeText(req.body?.name, 100);
      const description = sanitizeText(req.body?.description, 400);
      const price = Number(req.body?.price);
      const unitCost = Number(req.body?.unitCost ?? 0);
      const categoryId = Number(req.body?.categoryId);

      if (!name || !description || !Number.isFinite(price) || price <= 0 || !categoryId) {
        throw new ValidationError('Informe nome, descrição, categoria e preço válido maior que zero.');
      }

      const prod = new CatalogRepository(db()).createProduct({
        categoryId,
        name,
        description,
        price,
        unitCost: Number.isFinite(unitCost) && unitCost >= 0 ? unitCost : 0,
        imageUrl: req.body?.imageUrl ? sanitizeText(req.body.imageUrl, 300) : null,
        prepTimeMinutes: Number(req.body?.prepTimeMinutes ?? 10),
        isAvailable: req.body?.isAvailable !== false,
        isFeatured: Boolean(req.body?.isFeatured),
        ingredientsSummary: req.body?.ingredientsSummary ? sanitizeText(req.body.ingredientsSummary, 300) : null,
        allergens: req.body?.allergens ? sanitizeText(req.body.allergens, 200) : null,
        dietaryTags: Array.isArray(req.body?.dietaryTags)
          ? req.body.dietaryTags.map((t: unknown) => sanitizeText(String(t), 40)).filter(Boolean)
          : undefined,
        allowCustomization: req.body?.allowCustomization !== false,
        customizationGroups: Array.isArray(req.body?.customizationGroups) ? req.body.customizationGroups : undefined,
        options: Array.isArray(req.body?.options) ? req.body.options : undefined,
        bom: Array.isArray(req.body?.bom) ? req.body.bom : undefined,
      });
      realtimeHub.broadcastPublicMonitor({ type: 'menu:updated', payload: { productId: prod.id } });
      recordAuditLog(req.auth!.sub, 'PRODUCT_CREATED', 'PRODUCT', prod.id, prod.name);
      res.status(201).json({ success: true, data: prod });
    })
  );

  router.patch(
    '/products/:id',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const repo = new CatalogRepository(db());
      if (req.body?.price !== undefined && (!Number.isFinite(Number(req.body.price)) || Number(req.body.price) <= 0)) {
        throw new ValidationError('O preço do prato deve ser maior que zero.');
      }
      const prod = repo.updateProduct(Number(req.params.id), {
        categoryId: req.body?.categoryId !== undefined ? Number(req.body.categoryId) : undefined,
        name: req.body?.name ? sanitizeText(req.body.name, 100) : undefined,
        description: req.body?.description ? sanitizeText(req.body.description, 400) : undefined,
        price: req.body?.price !== undefined ? Number(req.body.price) : undefined,
        unitCost: req.body?.unitCost !== undefined ? Number(req.body.unitCost) : undefined,
        imageUrl: req.body?.imageUrl !== undefined ? sanitizeText(req.body.imageUrl, 300) || null : undefined,
        prepTimeMinutes: req.body?.prepTimeMinutes !== undefined ? Number(req.body.prepTimeMinutes) : undefined,
        isAvailable: req.body?.isAvailable !== undefined ? Boolean(req.body.isAvailable) : undefined,
        isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : undefined,
        isFeatured: req.body?.isFeatured !== undefined ? Boolean(req.body.isFeatured) : undefined,
        ingredientsSummary:
          req.body?.ingredientsSummary !== undefined ? sanitizeText(req.body.ingredientsSummary, 300) || null : undefined,
        allergens: req.body?.allergens !== undefined ? sanitizeText(req.body.allergens, 200) || null : undefined,
        dietaryTags: Array.isArray(req.body?.dietaryTags)
          ? req.body.dietaryTags.map((t: unknown) => sanitizeText(String(t), 40)).filter(Boolean)
          : undefined,
        allowCustomization:
          req.body?.allowCustomization !== undefined ? Boolean(req.body.allowCustomization) : undefined,
        customizationGroups: Array.isArray(req.body?.customizationGroups) ? req.body.customizationGroups : undefined,
        bom: Array.isArray(req.body?.bom) ? req.body.bom : undefined,
      });
      if (!prod) throw new NotFoundError('Produto não encontrado.');
      realtimeHub.broadcastPublicMonitor({ type: 'menu:updated', payload: { productId: prod.id } });
      recordAuditLog(req.auth!.sub, 'PRODUCT_UPDATED', 'PRODUCT', prod.id, prod.name);
      res.json({ success: true, data: prod });
    })
  );

  router.put(
    '/products/:id/customizations',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const groups = Array.isArray(req.body?.groups) ? req.body.groups : [];
      const prod = new CatalogRepository(db()).replaceCustomizationGroupsAndOptions(Number(req.params.id), groups);
      recordAuditLog(req.auth!.sub, 'PRODUCT_CUSTOMIZATIONS_UPDATED', 'PRODUCT', prod.id, prod.name);
      res.json({ success: true, data: prod });
    })
  );

  router.delete(
    '/products/:id',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const repo = new CatalogRepository(db());
      const prod = repo.findProductById(id);
      if (!prod) throw new NotFoundError('Produto não encontrado.');
      if (repo.hasOrderReferences(id)) {
        // Preserve historical order integrity via logical deactivation
        repo.softDeactivateProduct(id);
        recordAuditLog(req.auth!.sub, 'PRODUCT_DEACTIVATED', 'PRODUCT', id, 'Preservado por histórico de pedidos');
        res.json({ success: true, data: { deactivated: true, preservedHistory: true } });
        return;
      }
      repo.hardDeleteProduct(id);
      recordAuditLog(req.auth!.sub, 'PRODUCT_DELETED', 'PRODUCT', id);
      res.json({ success: true, data: { deleted: true } });
    })
  );

  router.patch(
    '/products/:id/availability',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const repo = new CatalogRepository(db());
      const prod = repo.setProductAvailability(Number(req.params.id), Boolean(req.body?.isAvailable));
      if (!prod) throw new NotFoundError('Produto não encontrado.');
      realtimeHub.broadcastPublicMonitor({ type: 'product:availability', payload: prod });
      recordAuditLog(
        req.auth!.sub,
        'PRODUCT_AVAILABILITY_CHANGED',
        'PRODUCT',
        prod.id,
        prod.isAvailable ? 'Disponível' : 'Indisponível'
      );
      res.json({ success: true, data: prod });
    })
  );

  // Weekly Specials
  router.get(
    '/specials',
    asyncHandler((_req, res) => {
      res.json({ success: true, data: new CatalogRepository(db()).listWeeklySpecials(false) });
    })
  );

  router.get(
    '/specials/all',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO', 'FUNCIONARIO_CANTINA'),
    asyncHandler((_req, res) => {
      res.json({ success: true, data: new CatalogRepository(db()).listWeeklySpecials(true) });
    })
  );

  router.get(
    '/specials/today',
    asyncHandler((_req, res) => {
      res.json({ success: true, data: new CatalogRepository(db()).getTodaySpecial() });
    })
  );

  router.put(
    '/specials/:dayOfWeek',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const dayOfWeek = Number(req.params.dayOfWeek);
      const productId = Number(req.body?.productId);
      if (!productId) throw new ValidationError('Selecione o prato vinculado ao especial do dia.');
      const special = new CatalogRepository(db()).upsertWeeklySpecial(dayOfWeek, {
        productId,
        title: req.body?.title !== undefined ? sanitizeText(req.body.title, 120) || null : null,
        customDescription:
          req.body?.customDescription !== undefined ? sanitizeText(req.body.customDescription, 400) || null : null,
        customImageUrl:
          req.body?.customImageUrl !== undefined ? sanitizeText(req.body.customImageUrl, 300) || null : null,
        specialPrice:
          req.body?.specialPrice !== undefined && req.body?.specialPrice !== '' && req.body?.specialPrice !== null
            ? Number(req.body.specialPrice)
            : null,
        startDate: req.body?.startDate ? sanitizeText(req.body.startDate, 20) : null,
        endDate: req.body?.endDate ? sanitizeText(req.body.endDate, 20) : null,
        isActive: req.body?.isActive !== false,
      });
      realtimeHub.broadcastPublicMonitor({ type: 'specials:updated', payload: special });
      recordAuditLog(req.auth!.sub, 'WEEKLY_SPECIAL_UPDATED', 'WEEKLY_SPECIAL', dayOfWeek, special.dayName);
      res.json({ success: true, data: special });
    })
  );

  // Promotions
  router.get(
    '/promotions',
    asyncHandler((_req, res) => {
      res.json({ success: true, data: new CatalogRepository(db()).listPromotions(false) });
    })
  );

  router.get(
    '/promotions/all',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO', 'FUNCIONARIO_CANTINA'),
    asyncHandler((_req, res) => {
      res.json({ success: true, data: new CatalogRepository(db()).listPromotions(true) });
    })
  );

  router.post(
    '/promotions',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const promo = new CatalogRepository(db()).createPromotion({
        title: sanitizeText(req.body?.title, 120),
        description: req.body?.description ? sanitizeText(req.body.description, 400) : null,
        badgeLabel: req.body?.badgeLabel ? sanitizeText(req.body.badgeLabel, 30) : 'PROMOÇÃO',
        discountType: req.body?.discountType as DiscountType,
        discountValue: Number(req.body?.discountValue),
        startsAt: String(req.body?.startsAt || ''),
        endsAt: String(req.body?.endsAt || ''),
        maxUnits:
          req.body?.maxUnits !== undefined && req.body?.maxUnits !== null && req.body?.maxUnits !== ''
            ? Number(req.body.maxUnits)
            : null,
        productIds: Array.isArray(req.body?.productIds) ? req.body.productIds.map(Number) : [],
        createdByUserId: req.auth!.sub,
      });
      realtimeHub.broadcastPublicMonitor({ type: 'promotions:updated', payload: promo });
      recordAuditLog(req.auth!.sub, 'PROMOTION_CREATED', 'PROMOTION', promo.id, promo.title);
      res.status(201).json({ success: true, data: promo });
    })
  );

  router.patch(
    '/promotions/:id',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const promo = new CatalogRepository(db()).updatePromotion(Number(req.params.id), {
        title: req.body?.title !== undefined ? sanitizeText(req.body.title, 120) : undefined,
        description:
          req.body?.description !== undefined ? sanitizeText(req.body.description, 400) || null : undefined,
        badgeLabel: req.body?.badgeLabel !== undefined ? sanitizeText(req.body.badgeLabel, 30) : undefined,
        discountType: req.body?.discountType as DiscountType | undefined,
        discountValue: req.body?.discountValue !== undefined ? Number(req.body.discountValue) : undefined,
        startsAt: req.body?.startsAt !== undefined ? String(req.body.startsAt) : undefined,
        endsAt: req.body?.endsAt !== undefined ? String(req.body.endsAt) : undefined,
        maxUnits:
          req.body?.maxUnits !== undefined
            ? req.body.maxUnits === '' || req.body.maxUnits === null
              ? null
              : Number(req.body.maxUnits)
            : undefined,
        isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : undefined,
        productIds: Array.isArray(req.body?.productIds) ? req.body.productIds.map(Number) : undefined,
      });
      realtimeHub.broadcastPublicMonitor({ type: 'promotions:updated', payload: promo });
      recordAuditLog(req.auth!.sub, 'PROMOTION_UPDATED', 'PROMOTION', promo.id, promo.title);
      res.json({ success: true, data: promo });
    })
  );

  router.post(
    '/promotions/:id/end',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const promo = new CatalogRepository(db()).endPromotionEarly(Number(req.params.id));
      realtimeHub.broadcastPublicMonitor({ type: 'promotions:updated', payload: promo });
      recordAuditLog(req.auth!.sub, 'PROMOTION_ENDED_EARLY', 'PROMOTION', promo.id, promo.title);
      res.json({ success: true, data: promo });
    })
  );

  // ==================== ORDERS ====================
  router.get(
    '/orders/queue',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE'),
    asyncHandler((_req, res) => {
      const queue = new OrderRepository(db()).listOperationalQueue();
      res.json({ success: true, data: queue });
    })
  );

  router.get(
    '/orders/history',
    authenticate,
    requirePasswordUpdated,
    asyncHandler((req, res) => {
      const repo = new OrderRepository(db());
      const isStaffOrMgr = ['FUNCIONARIO_CANTINA', 'GERENTE'].includes(req.auth!.role);
      const orders = repo.listOrders({
        userId: isStaffOrMgr && req.query.scope === 'all' ? undefined : req.auth!.sub,
        status: typeof req.query.status === 'string' ? (req.query.status as OrderStatus | '') : undefined,
        limit: 150,
      });
      res.json({ success: true, data: orders });
    })
  );

  router.get(
    '/orders',
    authenticate,
    requirePasswordUpdated,
    asyncHandler((req, res) => {
      const repo = new OrderRepository(db());
      const isStaffOrMgr = ['FUNCIONARIO_CANTINA', 'GERENTE'].includes(req.auth!.role);
      const isOwner = req.auth!.role === 'PROPRIETARIO';
      if (isOwner && req.query.scope === 'all') {
        // Owner gets aggregated financial metrics, not unrestricted customer PII order lists
        throw new ForbiddenError('Proprietário deve consultar indicadores agregados no módulo financeiro.');
      }
      const orders = repo.listOrders({
        userId: isStaffOrMgr ? undefined : req.auth!.sub,
        status: typeof req.query.status === 'string' ? (req.query.status as OrderStatus | '') : undefined,
        limit: 150,
      });
      res.json({ success: true, data: orders });
    })
  );

  router.get(
    '/orders/:id',
    authenticate,
    requirePasswordUpdated,
    asyncHandler((req, res) => {
      const order = new OrderRepository(db()).findById(Number(req.params.id));
      if (!order) throw new NotFoundError('Pedido não encontrado.');
      const isStaffOrMgr = ['FUNCIONARIO_CANTINA', 'GERENTE'].includes(req.auth!.role);
      if (!isStaffOrMgr && order.userId !== req.auth!.sub) {
        throw new ForbiddenError('Você não tem permissão para visualizar este pedido.');
      }
      res.json({ success: true, data: order });
    })
  );

  router.post(
    '/orders',
    authenticate,
    requirePasswordUpdated,
    asyncHandler((req, res) => {
      const svc = new OrderService(db());
      const order = svc.createOrder({
        userId: req.auth!.sub,
        userRole: req.auth!.role,
        items: req.body?.items,
        paymentMethod: req.body?.paymentMethod,
        cardBrand: req.body?.cardBrand,
        cardLast4: req.body?.cardLast4,
        notes: req.body?.notes,
        isContingency: req.body?.isContingency,
      });
      res.status(201).json({ success: true, data: order });
    })
  );

  router.patch(
    '/orders/:id',
    authenticate,
    asyncHandler((req, res) => {
      const svc = new OrderService(db());
      const updated = svc.updateOrderItemsBeforePrep(
        Number(req.params.id),
        req.auth!.sub,
        req.auth!.role,
        req.body?.items || []
      );
      res.json({ success: true, data: updated });
    })
  );

  router.post(
    '/orders/:id/cancel',
    authenticate,
    asyncHandler((req, res) => {
      const svc = new OrderService(db());
      const cancelled = svc.cancelOrder(Number(req.params.id), req.auth!.sub, req.auth!.role, req.body?.reason);
      res.json({ success: true, data: cancelled });
    })
  );

  router.post(
    '/orders/:id/prepare',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE'),
    asyncHandler((req, res) => {
      const order = new OrderService(db()).startPreparation(Number(req.params.id), req.auth!.sub);
      res.json({ success: true, data: order });
    })
  );

  router.post(
    '/orders/:id/complete-preparation',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE'),
    asyncHandler((req, res) => {
      const order = new OrderService(db()).completePreparation(Number(req.params.id), req.auth!.sub);
      res.json({ success: true, data: order });
    })
  );

  router.post(
    '/orders/:id/deliver',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE'),
    asyncHandler((req, res) => {
      const order = new OrderService(db()).deliverOrder(
        Number(req.params.id),
        req.auth!.sub,
        String(req.body?.pickupCode || '')
      );
      res.json({ success: true, data: order });
    })
  );

  router.patch(
    '/orders/:id/status',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE'),
    asyncHandler((req, res) => {
      const svc = new OrderService(db());
      const orderId = Number(req.params.id);
      const nextStatus = req.body?.status as OrderStatus;
      let order;
      if (nextStatus === 'EM_PREPARO') order = svc.startPreparation(orderId, req.auth!.sub);
      else if (nextStatus === 'PRONTO_PARA_RETIRADA') order = svc.completePreparation(orderId, req.auth!.sub);
      else if (nextStatus === 'ENTREGUE') order = svc.deliverOrder(orderId, req.auth!.sub, String(req.body?.pickupCode || ''));
      else if (nextStatus === 'CANCELADO') order = svc.cancelOrder(orderId, req.auth!.sub, req.auth!.role, req.body?.reason);
      else throw new ValidationError('Transição de status inválida.');
      res.json({ success: true, data: order });
    })
  );

  router.post(
    '/orders/:id/validate-contingency',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      const order = new OrderService(db()).validateContingencyOrder(Number(req.params.id), req.auth!.sub);
      res.json({ success: true, data: order });
    })
  );

  // ==================== PAYMENTS ====================
  router.get(
    '/payments/:id',
    authenticate,
    asyncHandler((req, res) => {
      const repo = new OrderRepository(db());
      const pay = repo.findPaymentById(Number(req.params.id));
      if (!pay) throw new NotFoundError('Pagamento não encontrado.');
      const order = repo.findById(pay.orderId)!;
      if (order.userId !== req.auth!.sub && !['FUNCIONARIO_CANTINA', 'GERENTE'].includes(req.auth!.role)) {
        throw new ForbiddenError('Acesso negado ao pagamento.');
      }
      res.json({ success: true, data: pay });
    })
  );

  router.post(
    '/payments/:id/confirm',
    authenticate,
    asyncHandler((req, res) => {
      const order = new OrderService(db()).confirmPayment(Number(req.params.id), req.auth!.sub, req.auth!.role);
      res.json({ success: true, data: order });
    })
  );

  router.post(
    '/payments/:id/refund',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      const repo = new OrderRepository(db());
      const pay = repo.findPaymentById(Number(req.params.id));
      if (!pay) throw new NotFoundError('Pagamento não encontrado.');
      const cancelled = new OrderService(db()).cancelOrder(pay.orderId, req.auth!.sub, req.auth!.role, 'Estorno solicitado');
      res.json({ success: true, data: cancelled });
    })
  );

  // ==================== INVENTORY ====================
  router.get(
    '/inventory/movements',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE', 'PROPRIETARIO'),
    asyncHandler((_req, res) => {
      const movements = new InventoryRepository(db()).listMovements(150);
      res.json({ success: true, data: movements });
    })
  );

  router.get(
    '/inventory',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE', 'PROPRIETARIO'),
    asyncHandler((_req, res) => {
      const items = new InventoryRepository(db()).listIngredients();
      res.json({ success: true, data: items });
    })
  );

  router.get(
    '/inventory/:id',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const item = new InventoryRepository(db()).findIngredientById(Number(req.params.id));
      if (!item) throw new NotFoundError('Insumo não encontrado.');
      res.json({ success: true, data: item });
    })
  );

  router.get(
    '/inventory/:id/products',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const products = new CatalogRepository(db()).listProductsUsingIngredient(Number(req.params.id));
      res.json({ success: true, data: products });
    })
  );

  router.post(
    '/inventory',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const name = sanitizeText(req.body?.name, 100);
      const unit = sanitizeText(req.body?.unit, 20);
      if (!name || !unit) throw new ValidationError('Nome e unidade do insumo são obrigatórios.');
      const ing = new InventoryRepository(db()).createIngredient({
        name,
        description: sanitizeText(req.body?.description, 200) || null,
        unit,
        currentQuantity: Number(req.body?.currentQuantity ?? 0),
        minimumQuantity: Number(req.body?.minimumQuantity ?? 5),
        unitCost: Number(req.body?.unitCost ?? 0),
        supplierId: req.body?.supplierId ? Number(req.body.supplierId) : null,
        isAllergen: Boolean(req.body?.isAllergen),
        allergenInfo: req.body?.allergenInfo ? sanitizeText(req.body.allergenInfo, 120) : null,
      });
      recordAuditLog(req.auth!.sub, 'INGREDIENT_CREATED', 'INGREDIENT', ing.id, ing.name);
      res.status(201).json({ success: true, data: ing });
    })
  );

  router.patch(
    '/inventory/:id',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const updated = new InventoryRepository(db()).updateIngredient(Number(req.params.id), {
        name: req.body?.name ? sanitizeText(req.body.name, 100) : undefined,
        description: req.body?.description !== undefined ? sanitizeText(req.body.description, 200) || null : undefined,
        unit: req.body?.unit ? sanitizeText(req.body.unit, 20) : undefined,
        minimumQuantity: req.body?.minimumQuantity !== undefined ? Number(req.body.minimumQuantity) : undefined,
        unitCost: req.body?.unitCost !== undefined ? Number(req.body.unitCost) : undefined,
        supplierId:
          req.body?.supplierId !== undefined
            ? req.body.supplierId
              ? Number(req.body.supplierId)
              : null
            : undefined,
        isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : undefined,
        isAllergen: req.body?.isAllergen !== undefined ? Boolean(req.body.isAllergen) : undefined,
        allergenInfo:
          req.body?.allergenInfo !== undefined ? sanitizeText(req.body.allergenInfo, 120) || null : undefined,
      });
      if (!updated) throw new NotFoundError('Ingrediente não encontrado.');
      realtimeHub.broadcastPublicMonitor({ type: 'menu:updated', payload: { ingredientId: updated.id } });
      recordAuditLog(req.auth!.sub, 'INGREDIENT_UPDATED', 'INGREDIENT', updated.id, updated.name);
      res.json({ success: true, data: updated });
    })
  );

  router.post(
    '/inventory/entries',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      const updated = new InventoryService(db()).registerEntry({
        ingredientId: Number(req.body?.ingredientId),
        quantity: Number(req.body?.quantity),
        supplierId: req.body?.supplierId ? Number(req.body.supplierId) : null,
        unitCost: req.body?.unitCost !== undefined ? Number(req.body.unitCost) : undefined,
        referenceDoc: req.body?.referenceDoc,
        notes: req.body?.notes,
        actorId: req.auth!.sub,
      });
      res.json({ success: true, data: updated });
    })
  );

  router.post(
    '/inventory/exits',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      const updated = new InventoryService(db()).registerExit({
        ingredientId: Number(req.body?.ingredientId),
        quantity: Number(req.body?.quantity),
        reason: req.body?.reason,
        notes: req.body?.notes,
        isAdjustment: Boolean(req.body?.isAdjustment),
        actorId: req.auth!.sub,
      });
      res.json({ success: true, data: updated });
    })
  );

  router.patch(
    '/inventory/:id/minimum-level',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      const updated = new InventoryService(db()).updateMinimumLevel(
        Number(req.params.id),
        Number(req.body?.minimumQuantity),
        req.auth!.sub
      );
      res.json({ success: true, data: updated });
    })
  );

  // ==================== SUPPLIERS ====================
  router.get(
    '/suppliers',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((_req, res) => {
      res.json({ success: true, data: new SupplierRepository(db()).list(true) });
    })
  );

  router.get(
    '/suppliers/:id',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const sup = new SupplierRepository(db()).findById(Number(req.params.id));
      if (!sup) throw new NotFoundError('Fornecedor não encontrado.');
      res.json({ success: true, data: sup });
    })
  );

  router.post(
    '/suppliers',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const name = sanitizeText(req.body?.name, 120);
      const document = sanitizeText(req.body?.document, 30);
      const email = sanitizeText(req.body?.email, 120);
      const phone = sanitizeText(req.body?.phone, 30);
      if (!name || !document || !email || !phone) {
        throw new ValidationError('Nome, documento, e-mail e telefone do fornecedor são obrigatórios.');
      }
      const sup = new SupplierRepository(db()).create({
        name,
        document,
        email,
        phone,
        address: sanitizeText(req.body?.address, 200) || null,
        suppliedItemsNote: sanitizeText(req.body?.suppliedItemsNote, 200) || null,
        notes: sanitizeText(req.body?.notes, 300) || null,
      });
      recordAuditLog(req.auth!.sub, 'SUPPLIER_CREATED', 'SUPPLIER', sup.id, sup.name);
      res.status(201).json({ success: true, data: sup });
    })
  );

  router.patch(
    '/suppliers/:id',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const sup = new SupplierRepository(db()).update(Number(req.params.id), {
        name: req.body?.name ? sanitizeText(req.body.name, 120) : undefined,
        document: req.body?.document ? sanitizeText(req.body.document, 30) : undefined,
        email: req.body?.email ? sanitizeText(req.body.email, 120) : undefined,
        phone: req.body?.phone ? sanitizeText(req.body.phone, 30) : undefined,
        address: req.body?.address !== undefined ? sanitizeText(req.body.address, 200) : undefined,
        suppliedItemsNote:
          req.body?.suppliedItemsNote !== undefined ? sanitizeText(req.body.suppliedItemsNote, 200) : undefined,
        notes: req.body?.notes !== undefined ? sanitizeText(req.body.notes, 300) : undefined,
        isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : undefined,
      });
      if (!sup) throw new NotFoundError('Fornecedor não encontrado.');
      res.json({ success: true, data: sup });
    })
  );

  router.delete(
    '/suppliers/:id',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const sup = new SupplierRepository(db()).deactivate(Number(req.params.id));
      if (!sup) throw new NotFoundError('Fornecedor não encontrado.');
      res.json({ success: true, data: sup });
    })
  );

  // ==================== FINANCIAL ====================
  router.get(
    '/financial/dashboard',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const svc = new FinancialService(db());
      const data = svc.getDashboard(
        typeof req.query.period === 'string' ? req.query.period : '30d',
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
        typeof req.query.endDate === 'string' ? req.query.endDate : undefined
      );
      res.json({ success: true, data });
    })
  );

  router.get(
    '/financial/sales',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const data = new FinancialService(db()).getDashboard(
        typeof req.query.period === 'string' ? req.query.period : '30d',
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
        typeof req.query.endDate === 'string' ? req.query.endDate : undefined
      );
      res.json({ success: true, data: { orderCount: data.orderCount, series: data.revenueSeries } });
    })
  );

  router.get(
    '/financial/revenue',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const data = new FinancialService(db()).getDashboard(
        typeof req.query.period === 'string' ? req.query.period : '30d'
      );
      res.json({ success: true, data: { totalRevenue: data.totalRevenue, series: data.revenueSeries } });
    })
  );

  router.get(
    '/financial/costs',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const data = new FinancialService(db()).getDashboard(
        typeof req.query.period === 'string' ? req.query.period : '30d'
      );
      res.json({ success: true, data: { totalCosts: data.totalCosts, estimatedProfit: data.estimatedProfit } });
    })
  );

  router.get(
    '/financial/average-ticket',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const data = new FinancialService(db()).getDashboard(
        typeof req.query.period === 'string' ? req.query.period : '30d'
      );
      res.json({ success: true, data: { averageTicket: data.averageTicket } });
    })
  );

  router.get(
    '/financial/top-products',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const data = new FinancialService(db()).getDashboard(
        typeof req.query.period === 'string' ? req.query.period : '30d'
      );
      res.json({ success: true, data: data.topProducts });
    })
  );

  router.get(
    '/financial/comparison',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const data = new FinancialService(db()).getDashboard(
        typeof req.query.period === 'string' ? req.query.period : '30d'
      );
      res.json({
        success: true,
        data: {
          currentRevenue: data.totalRevenue,
          previousPeriodRevenue: data.previousPeriodRevenue,
          growthPercent: data.revenueGrowthPercent,
        },
      });
    })
  );

  router.get(
    '/financial/reports/export',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const csv = new FinancialService(db()).exportCsv(
        typeof req.query.period === 'string' ? req.query.period : '30d',
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
        typeof req.query.endDate === 'string' ? req.query.endDate : undefined
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="relatorio-cantinatech.csv"');
      res.send(csv);
    })
  );

  // ==================== SUPPORT & INCIDENTS ====================
  router.get(
    '/support/tickets',
    authenticate,
    asyncHandler((req, res) => {
      const isMgr = ['GERENTE', 'FUNCIONARIO_CANTINA'].includes(req.auth!.role);
      const tickets = new SupportRepository(db()).listTickets(isMgr ? undefined : req.auth!.sub);
      res.json({ success: true, data: tickets });
    })
  );

  router.post(
    '/support/tickets',
    authenticate,
    asyncHandler((req, res) => {
      const subject = sanitizeText(req.body?.subject, 120);
      const description = sanitizeText(req.body?.description, 600);
      if (!subject || !description) {
        throw new ValidationError('Informe o assunto e a descrição da solicitação.');
      }
      const ticket = new SupportRepository(db()).createTicket({
        userId: req.auth!.sub,
        orderId: req.body?.orderId ? Number(req.body.orderId) : null,
        subject,
        description,
      });
      res.status(201).json({ success: true, data: ticket });
    })
  );

  router.patch(
    '/support/tickets/:id',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE'),
    asyncHandler((req, res) => {
      const ticket = new SupportRepository(db()).updateTicket(Number(req.params.id), {
        status: req.body?.status as TicketStatus | undefined,
        resolutionNotes:
          req.body?.resolutionNotes !== undefined ? sanitizeText(req.body.resolutionNotes, 400) : undefined,
      });
      if (!ticket) throw new NotFoundError('Solicitação não encontrada.');
      res.json({ success: true, data: ticket });
    })
  );

  router.get(
    '/incidents',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE', 'PROPRIETARIO'),
    asyncHandler((_req, res) => {
      res.json({ success: true, data: new SupportRepository(db()).listIncidents() });
    })
  );

  router.post(
    '/incidents',
    authenticate,
    authorize('FUNCIONARIO_CANTINA', 'GERENTE', 'CLIENTE_INTERNO', 'CLIENTE_EXTERNO'),
    asyncHandler((req, res) => {
      const description = sanitizeText(req.body?.description, 400);
      if (!description) throw new ValidationError('Descreva a ocorrência.');
      const database = db();
      const support = new SupportRepository(database);
      const incident = support.createIncident({
        reportedByUserId: req.auth!.sub,
        orderId: req.body?.orderId ? Number(req.body.orderId) : null,
        productId: req.body?.productId ? Number(req.body.productId) : null,
        ingredientId: req.body?.ingredientId ? Number(req.body.ingredientId) : null,
        incidentType: req.body?.incidentType || 'OUTRO',
        severity: req.body?.severity || 'MEDIA',
        description,
        isContingency: Boolean(req.body?.isContingency),
      });

      // If staff reports product unavailability, notify manager and optionally pause product
      if (req.body?.incidentType === 'INDISPONIBILIDADE' && req.body?.productId) {
        const catRepo = new CatalogRepository(database);
        if (req.body?.pauseProduct !== false && ['FUNCIONARIO_CANTINA', 'GERENTE'].includes(req.auth!.role)) {
          catRepo.setProductAvailability(Number(req.body.productId), false);
        }
        support.createNotification({
          targetRole: 'GERENTE',
          title: 'Indisponibilidade reportada pela operação',
          message: description,
          eventType: 'PRODUTO_INDISPONIVEL',
        });
      }

      realtimeHub.broadcastToRoles(['GERENTE', 'FUNCIONARIO_CANTINA'], {
        type: 'incident:new',
        payload: incident,
      });
      res.status(201).json({ success: true, data: incident });
    })
  );

  router.patch(
    '/incidents/:id/validate',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      new SupportRepository(db()).validateOrResolveIncident(Number(req.params.id), req.auth!.sub, true);
      recordAuditLog(req.auth!.sub, 'INCIDENT_VALIDATED', 'INCIDENT', req.params.id);
      res.json({ success: true, data: { resolved: true } });
    })
  );

  // ==================== NOTIFICATIONS, SETTINGS & AUDIT ====================
  router.get(
    '/notifications',
    authenticate,
    asyncHandler((req, res) => {
      const list = new SupportRepository(db()).listNotificationsForUser(req.auth!.sub, req.auth!.role);
      res.json({ success: true, data: list });
    })
  );

  router.patch(
    '/notifications/:id/read',
    authenticate,
    asyncHandler((req, res) => {
      new SupportRepository(db()).markNotificationRead(Number(req.params.id), req.auth!.sub, req.auth!.role);
      res.json({ success: true, data: { read: true } });
    })
  );

  router.get(
    '/settings',
    asyncHandler((_req, res) => {
      const support = new SupportRepository(db());
      res.json({
        success: true,
        data: {
          settings: support.getBusinessSettings(),
          operatingHours: support.getOperatingHours(),
        },
      });
    })
  );

  router.get(
    '/settings/manager',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((_req, res) => {
      const support = new SupportRepository(db());
      res.json({
        success: true,
        data: {
          settings: support.getBusinessSettings(),
          operatingHours: support.getOperatingHours(),
          teamAccessToken: support.getTeamAccessToken(),
        },
      });
    })
  );

  router.patch(
    '/settings',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((req, res) => {
      const support = new SupportRepository(db());
      const updated =
        req.auth!.role === 'GERENTE'
          ? support.updateBusinessSettings(req.body || {})
          : support.getBusinessSettings();
      let teamAccessToken = support.getTeamAccessToken();
      if (req.body?.teamAccessToken !== undefined) {
        const nextToken = sanitizeText(String(req.body.teamAccessToken), 32);
        if (nextToken.length < 4) {
          throw new ValidationError('O token de acesso da gestão deve possuir entre 4 e 32 caracteres.');
        }
        teamAccessToken = support.updateTeamAccessToken(nextToken);
        recordAuditLog(req.auth!.sub, 'TEAM_TOKEN_UPDATED', 'SETTINGS', 'teamAccessToken');
      }
      if (req.auth!.role === 'GERENTE') {
        recordAuditLog(req.auth!.sub, 'SETTINGS_UPDATED', 'SETTINGS', 'business_settings');
      }
      res.json({ success: true, data: { ...updated, teamAccessToken } });
    })
  );

  router.patch(
    '/settings/operating-hours/:dayOfWeek',
    authenticate,
    authorize('GERENTE'),
    asyncHandler((req, res) => {
      new SupportRepository(db()).updateOperatingHour(Number(req.params.dayOfWeek), {
        isOpen: Boolean(req.body?.isOpen),
        openTime: String(req.body?.openTime || '07:00'),
        closeTime: String(req.body?.closeTime || '20:00'),
      });
      res.json({ success: true, data: new SupportRepository(db()).getOperatingHours() });
    })
  );

  router.get(
    '/audit-logs',
    authenticate,
    authorize('GERENTE', 'PROPRIETARIO'),
    asyncHandler((_req, res) => {
      res.json({ success: true, data: new SupportRepository(db()).listAuditLogs(80) });
    })
  );

  return router;
}
