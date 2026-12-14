import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../../database/connection.ts';
import type { Order, OrderStatus, PaymentMethod, UserRole } from '../../shared/types.ts';
import { recordAuditLog } from '../middlewares/auth.ts';
import { CatalogRepository } from '../repositories/catalogRepository.ts';
import { InventoryRepository } from '../repositories/inventoryRepository.ts';
import { OrderRepository } from '../repositories/orderRepository.ts';
import { SupportRepository } from '../repositories/supportRepository.ts';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.ts';
import { sanitizeText } from '../utils/security.ts';
import { realtimeHub } from '../ws/realtime.ts';

export class OrderService {
  private orders: OrderRepository;
  private catalog: CatalogRepository;
  private inventory: InventoryRepository;
  private support: SupportRepository;

  constructor(private db: DatabaseSync) {
    this.orders = new OrderRepository(db);
    this.catalog = new CatalogRepository(db);
    this.inventory = new InventoryRepository(db);
    this.support = new SupportRepository(db);
  }

  private assertOperatingHoursAndCutoff(now = new Date()): void {
    const settings = this.support.getBusinessSettings();
    if (!settings.enforceOperatingHours) return;

    const hours = this.support.getOperatingHours();
    const dayRule = hours.find((h) => h.dayOfWeek === now.getDay());
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    if (!dayRule || !dayRule.isOpen) {
      throw new ValidationError('A cantina está fechada hoje. Pedidos estão bloqueados fora do horário de funcionamento.');
    }
    if (hhmm < dayRule.openTime || hhmm > dayRule.closeTime) {
      throw new ValidationError(
        `Pedidos bloqueados fora do horário de funcionamento (${dayRule.openTime} às ${dayRule.closeTime}).`
      );
    }
    if (hhmm > settings.preorderCutoffTime) {
      throw new ValidationError(
        `Horário-limite para pedidos antecipados encerrado (${settings.preorderCutoffTime}).`
      );
    }
  }

  createOrder(params: {
    userId: number;
    userRole: UserRole;
    items: Array<{
      productId: number;
      quantity: number;
      optionIds?: number[];
      notes?: string;
    }>;
    paymentMethod: PaymentMethod;
    cardBrand?: string;
    cardLast4?: string;
    notes?: string;
    isContingency?: boolean;
    now?: Date;
  }): Order {
    if (!params.items || params.items.length === 0) {
      throw new ValidationError('Adicione pelo menos um produto ao pedido.');
    }
    if (params.paymentMethod !== 'PIX' && params.paymentMethod !== 'CARTAO') {
      throw new ValidationError('Forma de pagamento inválida. Utilize PIX ou CARTAO.');
    }

    const isContingency = Boolean(params.isContingency);
    if (isContingency && !['FUNCIONARIO_CANTINA', 'GERENTE'].includes(params.userRole)) {
      throw new ForbiddenError('Apenas funcionários da cantina ou gerentes podem registrar pedidos de contingência.');
    }

    if (!isContingency) {
      // RN02 & RF30: Operating hours & cutoff
      this.assertOperatingHoursAndCutoff(params.now);

      // RN01: Configurable daily order limit for internal employees
      if (params.userRole === 'CLIENTE_INTERNO') {
        const settings = this.support.getBusinessSettings();
        const todayCount = this.orders.countUserOrdersToday(params.userId);
        if (todayCount >= settings.maxOrdersPerEmployeePerDay) {
          throw new ValidationError(
            `Limite diário atingido: máximo de ${settings.maxOrdersPerEmployeePerDay} pedidos por colaborador ao dia.`
          );
        }
      }
    }

    const evalNow = params.now ?? new Date();

    const createdOrder = withTransaction(this.db, () => {
      // Validate every product, option, customization group, promotion, and stock requirement server-side
      const ingredientDemand = new Map<number, number>();
      const promoUnitDemand = new Map<number, number>();
      let subtotal = 0;

      const resolvedItems: Array<{
        productId: number;
        productName: string;
        quantity: number;
        originalUnitPrice: number;
        unitPrice: number;
        discountAmount: number;
        appliedPromotionId: number | null;
        appliedPromotionLabel: string | null;
        totalPrice: number;
        notes: string | null;
        customizations: Array<{
          optionId: number;
          groupName: string | null;
          optionType: string;
          optionName: string;
          replacesIngredientName: string | null;
          priceDelta: number;
        }>;
      }> = [];

      for (const item of params.items) {
        const qty = Number(item.quantity);
        if (!Number.isInteger(qty) || qty <= 0 || qty > 50) {
          throw new ValidationError('Quantidade de item inválida.');
        }
        const product = this.catalog.findProductById(item.productId, evalNow);
        if (!product || !product.isActive) {
          throw new NotFoundError(`Produto #${item.productId} não encontrado.`);
        }
        // RN03: Block unavailable products (even if they are in an active promotion or special!)
        if (!product.isAvailable) {
          throw new ValidationError(`Produto "${product.name}" está indisponível no momento.`);
        }

        // Accumulate BOM ingredient requirements
        for (const bom of product.bom || []) {
          const prev = ingredientDemand.get(bom.ingredientId) ?? 0;
          ingredientDemand.set(bom.ingredientId, prev + bom.quantityRequired * qty);
        }

        // Resolve allowed options strictly from DB & enforce group rules
        const uniqueOptionIds = Array.from(new Set(item.optionIds || []));
        const allowedMap = new Map((product.options || []).map((o) => [o.id, o]));
        const selectedOptions = uniqueOptionIds.map((optId) => {
          const opt = allowedMap.get(optId);
          if (!opt || !opt.isAvailable) {
            throw new ValidationError(`Personalização selecionada não está disponível para "${product.name}".`);
          }
          return opt;
        });

        for (const group of product.customizationGroups || []) {
          const inGroup = selectedOptions.filter((o) => o.groupId === group.id);
          if (group.selectionMode === 'SINGLE' && inGroup.length > 1) {
            throw new ValidationError(`Selecione apenas uma opção em "${group.name}".`);
          }
          if (inGroup.length > group.maxSelections) {
            throw new ValidationError(`Máximo de ${group.maxSelections} opção(ões) em "${group.name}".`);
          }
          if (inGroup.length === 0 && group.minSelections > 0) {
            const defaultOpt = group.options.find((o) => o.isDefault && o.isAvailable);
            if (defaultOpt) {
              selectedOptions.push(defaultOpt);
            } else {
              throw new ValidationError(`Selecione pelo menos ${group.minSelections} opção(ões) em "${group.name}".`);
            }
          } else if (inGroup.length < group.minSelections) {
            throw new ValidationError(`Selecione pelo menos ${group.minSelections} opção(ões) em "${group.name}".`);
          }
        }

        const customizations: Array<{
          optionId: number;
          groupName: string | null;
          optionType: string;
          optionName: string;
          replacesIngredientName: string | null;
          priceDelta: number;
        }> = [];
        let optionsDelta = 0;

        for (const opt of selectedOptions) {
          optionsDelta += opt.priceDelta;
          customizations.push({
            optionId: opt.id,
            groupName: opt.groupName ?? null,
            optionType: opt.optionType,
            optionName: opt.name,
            replacesIngredientName: opt.replacesIngredientName ?? null,
            priceDelta: opt.priceDelta,
          });
          if (opt.optionType === 'ADICIONAR' && opt.ingredientId) {
            const prev = ingredientDemand.get(opt.ingredientId) ?? 0;
            ingredientDemand.set(opt.ingredientId, prev + qty);
          }
        }

        const baseOriginal = product.price;
        const baseEffective = product.effectivePrice ?? product.price;
        const originalUnitPrice = Number((baseOriginal + optionsDelta).toFixed(2));
        const unitPrice = Math.max(0.01, Number((baseEffective + optionsDelta).toFixed(2)));
        const discountAmount = Number(Math.max(0, originalUnitPrice - unitPrice).toFixed(2));
        const appliedPromotionId =
          product.activePromotion?.source === 'PROMOTION' ? product.activePromotion.id : null;
        const appliedPromotionLabel = product.activePromotion
          ? `${product.activePromotion.badgeLabel}: ${product.activePromotion.title}`
          : null;

        if (appliedPromotionId !== null) {
          promoUnitDemand.set(appliedPromotionId, (promoUnitDemand.get(appliedPromotionId) ?? 0) + qty);
        }

        const totalPrice = Number((unitPrice * qty).toFixed(2));
        subtotal = Number((subtotal + totalPrice).toFixed(2));

        resolvedItems.push({
          productId: product.id,
          productName: product.name,
          quantity: qty,
          originalUnitPrice,
          unitPrice,
          discountAmount,
          appliedPromotionId,
          appliedPromotionLabel,
          totalPrice,
          notes: sanitizeText(item.notes, 200) || null,
          customizations,
        });
      }

      // Verify promotion unit caps and increment used_units atomically
      for (const [promoId, qtyUsed] of promoUnitDemand.entries()) {
        const promoRow = this.db
          .prepare('SELECT id, title, max_units, used_units FROM promotions WHERE id = ?')
          .get(promoId) as { id: number; title: string; max_units: number | null; used_units: number } | undefined;
        if (!promoRow) continue;
        if (promoRow.max_units !== null && promoRow.used_units + qtyUsed > promoRow.max_units) {
          throw new ValidationError(
            `Limite de unidades promocionais atingido para "${promoRow.title}" (restam ${Math.max(0, promoRow.max_units - promoRow.used_units)}).`
          );
        }
        this.db
          .prepare("UPDATE promotions SET used_units = used_units + ?, updated_at = datetime('now') WHERE id = ?")
          .run(qtyUsed, promoId);
      }

      // Verify sufficient stock for aggregated BOM + add-ons demand
      for (const [ingredientId, requiredQty] of ingredientDemand.entries()) {
        const ing = this.inventory.findIngredientById(ingredientId);
        if (!ing || ing.isActive === false || ing.currentQuantity < requiredQty) {
          throw new ValidationError(
            `Estoque insuficiente de "${ing?.name ?? ingredientId}" para atender à quantidade solicitada.`
          );
        }
      }

      // RN10: Strictly even public pickup number distinct from internal primary key
      const publicOrderNumber = this.orders.getNextEvenPublicNumber();
      // RN05: 4-digit pickup verification code
      const pickupCode = String(crypto.randomInt(1000, 9999));

      const orderRes = this.db
        .prepare(
          `INSERT INTO orders
           (public_order_number, pickup_code, user_id, status, subtotal, total_amount, notes, is_contingency, contingency_validated, stock_deducted, stock_restored)
           VALUES (?, ?, ?, 'AGUARDANDO_PAGAMENTO', ?, ?, ?, ?, 0, 0, 0)`
        )
        .run(
          publicOrderNumber,
          pickupCode,
          params.userId,
          subtotal,
          subtotal,
          sanitizeText(params.notes, 300) || null,
          isContingency ? 1 : 0
        );

      const orderId = Number(orderRes.lastInsertRowid);

      const insItem = this.db.prepare(
        `INSERT INTO order_items
         (order_id, product_id, product_name, quantity, original_unit_price, unit_price, discount_amount, applied_promotion_id, applied_promotion_label, total_price, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insCust = this.db.prepare(
        `INSERT INTO order_item_customizations
         (order_item_id, option_id, group_name, option_type, option_name, replaces_ingredient_name, price_delta)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );

      for (const rItem of resolvedItems) {
        const itemId = Number(
          insItem.run(
            orderId,
            rItem.productId,
            rItem.productName,
            rItem.quantity,
            rItem.originalUnitPrice,
            rItem.unitPrice,
            rItem.discountAmount,
            rItem.appliedPromotionId,
            rItem.appliedPromotionLabel,
            rItem.totalPrice,
            rItem.notes
          ).lastInsertRowid
        );
        for (const cust of rItem.customizations) {
          insCust.run(
            itemId,
            cust.optionId,
            cust.groupName,
            cust.optionType,
            cust.optionName,
            cust.replacesIngredientName,
            cust.priceDelta
          );
        }
      }

      this.db
        .prepare(
          `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by_user_id, reason)
           VALUES (?, NULL, 'AGUARDANDO_PAGAMENTO', ?, ?)`
        )
        .run(orderId, params.userId, isContingency ? 'Registro manual de contingência' : 'Pedido criado pelo cliente');

      // Create pending payment record (demo adapter)
      const txCode = `CT-${publicOrderNumber}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const pixCopyPaste =
        params.paymentMethod === 'PIX'
          ? `00020126580014BR.GOV.BCB.PIX0136cantinatech-${txCode}520400005303986540${subtotal.toFixed(2)}5802BR`
          : null;
      const safeLast4 =
        params.paymentMethod === 'CARTAO'
          ? (params.cardLast4 || '4242').replace(/\D/g, '').slice(-4) || '4242'
          : null;
      const safeBrand = params.paymentMethod === 'CARTAO' ? sanitizeText(params.cardBrand || 'Cartão Demo', 30) : null;

      const payRes = this.db
        .prepare(
          `INSERT INTO payments (order_id, method, status, amount, transaction_code, pix_copy_paste, card_brand, card_last4)
           VALUES (?, ?, 'PENDENTE', ?, ?, ?, ?, ?)`
        )
        .run(orderId, params.paymentMethod, subtotal, txCode, pixCopyPaste, safeBrand, safeLast4);

      this.db
        .prepare(
          `INSERT INTO payment_transactions (payment_id, event_type, status, amount, gateway_reference)
           VALUES (?, 'CREATED', 'PENDENTE', ?, ?)`
        )
        .run(Number(payRes.lastInsertRowid), subtotal, `${txCode}-INIT`);

      if (isContingency) {
        this.support.createIncident({
          reportedByUserId: params.userId,
          orderId,
          incidentType: 'CONTINGENCIA',
          severity: 'ALTA',
          description: `Pedido de contingência #${publicOrderNumber} registrado manualmente. Aguardando validação gerencial.`,
          isContingency: true,
        });
      }

      return this.orders.findById(orderId)!;
    });

    recordAuditLog(params.userId, 'ORDER_CREATED', 'ORDER', createdOrder.id, `Pedido #${createdOrder.publicOrderNumber}`);
    return createdOrder;
  }

  confirmPayment(paymentId: number, actorId: number, actorRole: UserRole): Order {
    const payment = this.orders.findPaymentById(paymentId);
    if (!payment) throw new NotFoundError('Pagamento não encontrado.');

    const order = this.orders.findById(payment.orderId);
    if (!order) throw new NotFoundError('Pedido associado não encontrado.');

    if (
      order.userId !== actorId &&
      !['FUNCIONARIO_CANTINA', 'GERENTE'].includes(actorRole)
    ) {
      throw new ForbiddenError('Você não pode confirmar o pagamento deste pedido.');
    }

    if (payment.status === 'APROVADO') {
      throw new ConflictError('Este pagamento já foi confirmado anteriormente.');
    }
    if (payment.status === 'CANCELADO' || payment.status === 'ESTORNADO' || order.status === 'CANCELADO') {
      throw new ConflictError('Não é possível confirmar pagamento de um pedido cancelado.');
    }

    const updatedOrder = withTransaction(this.db, () => {
      // Re-validate order amount matches payment amount
      if (Math.abs(order.totalAmount - payment.amount) > 0.01) {
        throw new ConflictError('Divergência detectada no valor do pagamento.');
      }

      // RN08: Deduct stock atomically once (guard with stock_deducted = 0)
      if (!order.stockDeducted) {
        const demand = new Map<number, number>();
        for (const item of order.items) {
          const prod = this.catalog.findProductById(item.productId);
          if (!prod || !prod.isAvailable) {
            throw new ValidationError(`Produto "${item.productName}" ficou indisponível antes da confirmação.`);
          }
          for (const bom of prod.bom || []) {
            demand.set(bom.ingredientId, (demand.get(bom.ingredientId) ?? 0) + bom.quantityRequired * item.quantity);
          }
          const optMap = new Map((prod.options || []).map((o) => [o.id, o]));
          for (const cust of item.customizations || []) {
            if (cust.optionId) {
              const opt = optMap.get(cust.optionId);
              if (opt && opt.optionType === 'ADICIONAR' && opt.ingredientId) {
                demand.set(opt.ingredientId, (demand.get(opt.ingredientId) ?? 0) + item.quantity);
              }
            }
          }
        }

        for (const [ingredientId, qty] of demand.entries()) {
          const updatedIng = this.inventory.updateQuantityAndLogMovement({
            ingredientId,
            movementType: 'BAIXA_PEDIDO',
            delta: -qty,
            orderId: order.id,
            reason: `Baixa automática pedido #${order.publicOrderNumber}`,
            performedByUserId: actorId,
          });

          if (updatedIng.alertLevel !== 'NORMAL') {
            this.support.createNotification({
              targetRole: 'GERENTE',
              title: `Alerta de estoque (${updatedIng.alertLevel}): ${updatedIng.name}`,
              message: `Saldo atual: ${updatedIng.currentQuantity} ${updatedIng.unit} (mínimo ${updatedIng.minimumQuantity} ${updatedIng.unit}).`,
              eventType: 'ESTOQUE_BAIXO',
              relatedOrderId: order.id,
            });
            realtimeHub.broadcastToRoles(['GERENTE', 'FUNCIONARIO_CANTINA'], {
              type: 'inventory:alert',
              payload: updatedIng,
            });
          }
        }
      }

      this.db
        .prepare("UPDATE payments SET status = 'APROVADO', confirmed_at = datetime('now') WHERE id = ?")
        .run(payment.id);
      this.db
        .prepare(
          `INSERT INTO payment_transactions (payment_id, event_type, status, amount, gateway_reference)
           VALUES (?, 'CONFIRMED', 'APROVADO', ?, ?)`
        )
        .run(payment.id, payment.amount, `${payment.transactionCode}-CONF-${Date.now()}`);

      this.db
        .prepare(
          `UPDATE orders
           SET status = 'AGUARDANDO_PREPARO', stock_deducted = 1, updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(order.id);

      this.db
        .prepare(
          `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by_user_id, reason)
           VALUES (?, ?, 'AGUARDANDO_PREPARO', ?, 'Pagamento aprovado e liberado para produção')`
        )
        .run(order.id, order.status, actorId);

      this.support.createNotification({
        userId: order.userId,
        title: `Pedido #${order.publicOrderNumber} confirmado!`,
        message: `Pagamento aprovado. Código de retirada: ${order.pickupCode}.`,
        eventType: 'PAGAMENTO_APROVADO',
        relatedOrderId: order.id,
      });

      this.support.createNotification({
        targetRole: 'FUNCIONARIO_CANTINA',
        title: `Novo pedido na fila: #${order.publicOrderNumber}`,
        message: `${order.items.reduce((s, i) => s + i.quantity, 0)} item(ns) aguardando preparo.`,
        eventType: 'PEDIDO_CONFIRMADO',
        relatedOrderId: order.id,
      });

      return this.orders.findById(order.id)!;
    });

    realtimeHub.sendToUser(updatedOrder.userId, { type: 'order:updated', payload: updatedOrder });
    realtimeHub.broadcastToRoles(['FUNCIONARIO_CANTINA', 'GERENTE'], { type: 'order:created', payload: updatedOrder });
    realtimeHub.broadcastPublicMonitor({
      type: 'monitor:update',
      payload: this.orders.listPublicMonitor(),
    });
    recordAuditLog(actorId, 'PAYMENT_CONFIRMED', 'ORDER', updatedOrder.id, `Pagamento #${paymentId} aprovado`);
    return updatedOrder;
  }

  updateOrderItemsBeforePrep(
    orderId: number,
    actorId: number,
    actorRole: UserRole,
    items: Array<{ productId: number; quantity: number; optionIds?: number[]; notes?: string }>
  ): Order {
    const order = this.orders.findById(orderId);
    if (!order) throw new NotFoundError('Pedido não encontrado.');
    if (order.userId !== actorId && actorRole !== 'GERENTE') {
      throw new ForbiddenError('Você não pode alterar este pedido.');
    }
    if (order.status !== 'AGUARDANDO_PAGAMENTO') {
      throw new ConflictError('Alterações de itens são permitidas apenas enquanto o pedido aguarda pagamento.');
    }
    if (!items.length) throw new ValidationError('O pedido deve conter ao menos um item.');

    const updated = withTransaction(this.db, () => {
      this.db.prepare('DELETE FROM order_items WHERE order_id = ?').run(order.id);
      let subtotal = 0;

      const insItem = this.db.prepare(
        `INSERT INTO order_items
         (order_id, product_id, product_name, quantity, original_unit_price, unit_price, discount_amount, applied_promotion_id, applied_promotion_label, total_price, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insCust = this.db.prepare(
        `INSERT INTO order_item_customizations
         (order_item_id, option_id, group_name, option_type, option_name, replaces_ingredient_name, price_delta)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );

      for (const item of items) {
        const qty = Number(item.quantity);
        if (!Number.isInteger(qty) || qty <= 0) throw new ValidationError('Quantidade inválida.');
        const product = this.catalog.findProductById(item.productId);
        if (!product || !product.isActive || !product.isAvailable) {
          throw new ValidationError(`Produto #${item.productId} indisponível.`);
        }
        const allowedMap = new Map((product.options || []).map((o) => [o.id, o]));
        let optionsDelta = 0;
        const custs: Array<{
          optionId: number;
          groupName: string | null;
          optionType: string;
          optionName: string;
          replacesIngredientName: string | null;
          priceDelta: number;
        }> = [];
        for (const optId of item.optionIds || []) {
          const opt = allowedMap.get(optId);
          if (!opt || !opt.isAvailable) throw new ValidationError('Opção indisponível.');
          optionsDelta += opt.priceDelta;
          custs.push({
            optionId: opt.id,
            groupName: opt.groupName ?? null,
            optionType: opt.optionType,
            optionName: opt.name,
            replacesIngredientName: opt.replacesIngredientName ?? null,
            priceDelta: opt.priceDelta,
          });
        }
        const originalUnitPrice = Number((product.price + optionsDelta).toFixed(2));
        const unitPrice = Math.max(0.01, Number(((product.effectivePrice ?? product.price) + optionsDelta).toFixed(2)));
        const discountAmount = Number(Math.max(0, originalUnitPrice - unitPrice).toFixed(2));
        const appliedPromotionId =
          product.activePromotion?.source === 'PROMOTION' ? product.activePromotion.id : null;
        const appliedPromotionLabel = product.activePromotion
          ? `${product.activePromotion.badgeLabel}: ${product.activePromotion.title}`
          : null;
        const totalPrice = Number((unitPrice * qty).toFixed(2));
        subtotal = Number((subtotal + totalPrice).toFixed(2));

        const itemId = Number(
          insItem.run(
            order.id,
            product.id,
            product.name,
            qty,
            originalUnitPrice,
            unitPrice,
            discountAmount,
            appliedPromotionId,
            appliedPromotionLabel,
            totalPrice,
            sanitizeText(item.notes, 200) || null
          ).lastInsertRowid
        );
        for (const c of custs) {
          insCust.run(itemId, c.optionId, c.groupName, c.optionType, c.optionName, c.replacesIngredientName, c.priceDelta);
        }
      }

      this.db
        .prepare("UPDATE orders SET subtotal = ?, total_amount = ?, updated_at = datetime('now') WHERE id = ?")
        .run(subtotal, subtotal, order.id);

      this.db
        .prepare('UPDATE payments SET amount = ? WHERE order_id = ? AND status = ?')
        .run(subtotal, order.id, 'PENDENTE');

      return this.orders.findById(order.id)!;
    });

    recordAuditLog(actorId, 'ORDER_ITEMS_UPDATED', 'ORDER', updated.id);
    return updated;
  }

  cancelOrder(orderId: number, actorId: number, actorRole: UserRole, reason?: string): Order {
    const order = this.orders.findById(orderId);
    if (!order) throw new NotFoundError('Pedido não encontrado.');

    if (order.userId !== actorId && !['FUNCIONARIO_CANTINA', 'GERENTE'].includes(actorRole)) {
      throw new ForbiddenError('Você não tem permissão para cancelar este pedido.');
    }

    // RN09: Block cancellation once preparation has started
    if (['EM_PREPARO', 'PRONTO_PARA_RETIRADA', 'ENTREGUE'].includes(order.status)) {
      throw new ConflictError('Não é permitido cancelar pedidos que já iniciaram o preparo ou foram concluídos.');
    }
    if (order.status === 'CANCELADO') {
      throw new ConflictError('Este pedido já está cancelado.');
    }

    const cancelled = withTransaction(this.db, () => {
      // Restore promotional unit counters if applicable
      for (const item of order.items) {
        if (item.appliedPromotionId) {
          this.db
            .prepare("UPDATE promotions SET used_units = MAX(0, used_units - ?), updated_at = datetime('now') WHERE id = ?")
            .run(item.quantity, item.appliedPromotionId);
        }
      }

      // RN08: Restore stock if it had been deducted and not yet restored
      if (order.stockDeducted && !order.stockRestored) {
        const restoreMap = new Map<number, number>();
        for (const item of order.items) {
          const prod = this.catalog.findProductById(item.productId);
          for (const bom of prod?.bom || []) {
            restoreMap.set(bom.ingredientId, (restoreMap.get(bom.ingredientId) ?? 0) + bom.quantityRequired * item.quantity);
          }
        }
        for (const [ingredientId, qty] of restoreMap.entries()) {
          this.inventory.updateQuantityAndLogMovement({
            ingredientId,
            movementType: 'ESTORNO_PEDIDO',
            delta: qty,
            orderId: order.id,
            reason: `Estorno por cancelamento do pedido #${order.publicOrderNumber}`,
            performedByUserId: actorId,
          });
        }
      }

      if (order.payment && order.payment.status === 'APROVADO') {
        this.db
          .prepare("UPDATE payments SET status = 'ESTORNADO', refunded_at = datetime('now') WHERE id = ?")
          .run(order.payment.id);
        this.db
          .prepare(
            `INSERT INTO payment_transactions (payment_id, event_type, status, amount, gateway_reference)
             VALUES (?, 'REFUNDED', 'ESTORNADO', ?, ?)`
          )
          .run(order.payment.id, order.payment.amount, `${order.payment.transactionCode}-REF-${Date.now()}`);
      } else if (order.payment) {
        this.db.prepare("UPDATE payments SET status = 'CANCELADO' WHERE id = ?").run(order.payment.id);
      }

      this.db
        .prepare(
          `UPDATE orders
           SET status = 'CANCELADO', stock_restored = CASE WHEN stock_deducted = 1 THEN 1 ELSE 0 END, updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(order.id);

      this.db
        .prepare(
          `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by_user_id, reason)
           VALUES (?, ?, 'CANCELADO', ?, ?)`
        )
        .run(order.id, order.status, actorId, sanitizeText(reason, 200) || 'Cancelado antes do preparo');

      this.support.createNotification({
        userId: order.userId,
        title: `Pedido #${order.publicOrderNumber} cancelado`,
        message: order.payment?.status === 'APROVADO' ? 'Valor estornado automaticamente.' : 'Pedido cancelado com sucesso.',
        eventType: 'PEDIDO_CANCELADO',
        relatedOrderId: order.id,
      });

      return this.orders.findById(order.id)!;
    });

    realtimeHub.sendToUser(cancelled.userId, { type: 'order:updated', payload: cancelled });
    realtimeHub.broadcastToRoles(['FUNCIONARIO_CANTINA', 'GERENTE'], { type: 'order:updated', payload: cancelled });
    realtimeHub.broadcastPublicMonitor({
      type: 'monitor:update',
      payload: this.orders.listPublicMonitor(),
    });
    recordAuditLog(actorId, 'ORDER_CANCELLED', 'ORDER', cancelled.id, reason);
    return cancelled;
  }

  startPreparation(orderId: number, actorId: number): Order {
    const order = this.orders.findById(orderId);
    if (!order) throw new NotFoundError('Pedido não encontrado.');
    // RN07: Cannot start preparation without approved payment
    if (!order.payment || order.payment.status !== 'APROVADO') {
      throw new ConflictError('Pagamento ainda não aprovado. Não é possível liberar para preparo.');
    }
    if (order.status !== 'AGUARDANDO_PREPARO') {
      throw new ConflictError(`Não é possível iniciar preparo a partir do estado ${order.status}.`);
    }

    return this.transitionOrder(order, 'EM_PREPARO', actorId, 'Preparo iniciado na cozinha', 'PEDIDO_EM_PREPARO');
  }

  completePreparation(orderId: number, actorId: number): Order {
    const order = this.orders.findById(orderId);
    if (!order) throw new NotFoundError('Pedido não encontrado.');
    if (order.status !== 'EM_PREPARO') {
      throw new ConflictError(`Pedido deve estar EM_PREPARO para concluir o preparo (atual: ${order.status}).`);
    }

    return this.transitionOrder(
      order,
      'PRONTO_PARA_RETIRADA',
      actorId,
      'Preparo concluído e disponível no balcão',
      'PEDIDO_PRONTO'
    );
  }

  deliverOrder(orderId: number, actorId: number, pickupCode: string): Order {
    const order = this.orders.findById(orderId);
    if (!order) throw new NotFoundError('Pedido não encontrado.');
    if (order.status === 'ENTREGUE') {
      throw new ConflictError('Este pedido já foi entregue anteriormente.');
    }
    if (order.status !== 'PRONTO_PARA_RETIRADA') {
      throw new ConflictError('O pedido precisa estar PRONTO_PARA_RETIRADA para confirmar entrega.');
    }
    // RN05: Pickup code identity validation
    if (!pickupCode || pickupCode.trim() !== order.pickupCode) {
      throw new ValidationError('Código de retirada inválido. Confirme o código com o cliente.');
    }

    return this.transitionOrder(order, 'ENTREGUE', actorId, 'Retirada validada e entregue ao cliente', 'PEDIDO_ENTREGUE');
  }

  validateContingencyOrder(orderId: number, managerId: number): Order {
    const order = this.orders.findById(orderId);
    if (!order) throw new NotFoundError('Pedido não encontrado.');
    if (!order.isContingency) throw new ValidationError('Este pedido não é um registro de contingência.');

    this.db
      .prepare(
        `UPDATE orders
         SET contingency_validated = 1, contingency_validated_by = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(managerId, orderId);

    this.db
      .prepare('UPDATE incidents SET validated_by_manager = 1, is_resolved = 1, validated_by_user_id = ? WHERE order_id = ?')
      .run(managerId, orderId);

    recordAuditLog(managerId, 'CONTINGENCY_VALIDATED', 'ORDER', orderId);
    return this.orders.findById(orderId)!;
  }

  private transitionOrder(
    order: Order,
    nextStatus: OrderStatus,
    actorId: number,
    reason: string,
    eventType: string
  ): Order {
    const updated = withTransaction(this.db, () => {
      this.db
        .prepare("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?")
        .run(nextStatus, order.id);

      this.db
        .prepare(
          `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by_user_id, reason)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(order.id, order.status, nextStatus, actorId, reason);

      if (nextStatus === 'PRONTO_PARA_RETIRADA') {
        this.support.createNotification({
          userId: order.userId,
          title: `Pedido #${order.publicOrderNumber} pronto para retirada!`,
          message: `Dirija-se ao balcão e informe o código ${order.pickupCode}.`,
          eventType,
          relatedOrderId: order.id,
        });
      } else if (nextStatus === 'EM_PREPARO') {
        this.support.createNotification({
          userId: order.userId,
          title: `Pedido #${order.publicOrderNumber} em preparo`,
          message: 'A cozinha já iniciou o preparo do seu pedido.',
          eventType,
          relatedOrderId: order.id,
        });
      }

      return this.orders.findById(order.id)!;
    });

    realtimeHub.sendToUser(updated.userId, { type: 'order:updated', payload: updated });
    realtimeHub.broadcastToRoles(['FUNCIONARIO_CANTINA', 'GERENTE'], { type: 'order:updated', payload: updated });
    realtimeHub.broadcastPublicMonitor({
      type: 'monitor:update',
      payload: this.orders.listPublicMonitor(),
    });
    recordAuditLog(actorId, `ORDER_STATUS_${nextStatus}`, 'ORDER', updated.id, reason);
    return updated;
  }
}
