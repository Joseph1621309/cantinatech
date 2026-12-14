import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../../database/connection.ts';
import type { Ingredient } from '../../shared/types.ts';
import { recordAuditLog } from '../middlewares/auth.ts';
import { InventoryRepository } from '../repositories/inventoryRepository.ts';
import { SupportRepository } from '../repositories/supportRepository.ts';
import { NotFoundError, ValidationError } from '../utils/errors.ts';
import { sanitizeText } from '../utils/security.ts';
import { realtimeHub } from '../ws/realtime.ts';

export class InventoryService {
  private repo: InventoryRepository;
  private support: SupportRepository;

  constructor(private db: DatabaseSync) {
    this.repo = new InventoryRepository(db);
    this.support = new SupportRepository(db);
  }

  registerEntry(params: {
    ingredientId: number;
    quantity: number;
    supplierId?: number | null;
    unitCost?: number;
    referenceDoc?: string;
    notes?: string;
    actorId: number;
  }): Ingredient {
    const qty = Number(params.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new ValidationError('A quantidade de entrada deve ser maior que zero.');
    }
    if (params.unitCost !== undefined && (!Number.isFinite(params.unitCost) || params.unitCost < 0)) {
      throw new ValidationError('Custo unitário inválido.');
    }

    const updated = withTransaction(this.db, () =>
      this.repo.updateQuantityAndLogMovement({
        ingredientId: params.ingredientId,
        movementType: 'ENTRADA',
        delta: qty,
        unitCost: params.unitCost,
        supplierId: params.supplierId ?? null,
        referenceDoc: sanitizeText(params.referenceDoc, 80) || null,
        notes: sanitizeText(params.notes, 250) || null,
        reason: 'Entrada de estoque',
        performedByUserId: params.actorId,
      })
    );

    recordAuditLog(params.actorId, 'INVENTORY_ENTRY', 'INGREDIENT', updated.id, `+${qty} ${updated.unit}`);
    return updated;
  }

  registerExit(params: {
    ingredientId: number;
    quantity: number;
    reason: string;
    notes?: string;
    isAdjustment?: boolean;
    actorId: number;
  }): Ingredient {
    const qty = Number(params.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new ValidationError('A quantidade de saída deve ser maior que zero.');
    }
    const reason = sanitizeText(params.reason, 120);
    if (!reason) {
      throw new ValidationError('Informe o motivo da saída.');
    }

    const updated = withTransaction(this.db, () => {
      try {
        return this.repo.updateQuantityAndLogMovement({
          ingredientId: params.ingredientId,
          movementType: params.isAdjustment ? 'AJUSTE' : 'SAIDA',
          delta: -qty,
          reason,
          notes: sanitizeText(params.notes, 250) || null,
          performedByUserId: params.actorId,
        });
      } catch (err) {
        throw new ValidationError(err instanceof Error ? err.message : 'Falha na saída de estoque.');
      }
    });

    if (updated.alertLevel !== 'NORMAL') {
      this.support.createNotification({
        targetRole: 'GERENTE',
        title: `Alerta de estoque (${updated.alertLevel}): ${updated.name}`,
        message: `Saldo atual: ${updated.currentQuantity} ${updated.unit} (mínimo ${updated.minimumQuantity} ${updated.unit}).`,
        eventType: 'ESTOQUE_BAIXO',
      });
      realtimeHub.broadcastToRoles(['GERENTE'], { type: 'inventory:alert', payload: updated });
    }

    recordAuditLog(params.actorId, 'INVENTORY_EXIT', 'INGREDIENT', updated.id, `-${qty} ${updated.unit} (${reason})`);
    return updated;
  }

  updateMinimumLevel(ingredientId: number, minimumQuantity: number, actorId: number): Ingredient {
    if (!Number.isFinite(minimumQuantity) || minimumQuantity < 0) {
      throw new ValidationError('O nível mínimo não pode ser negativo.');
    }
    const existing = this.repo.findIngredientById(ingredientId);
    if (!existing) throw new NotFoundError('Insumo não encontrado.');

    const updated = this.repo.updateMinimumLevel(ingredientId, minimumQuantity)!;
    recordAuditLog(actorId, 'INVENTORY_MIN_LEVEL_UPDATED', 'INGREDIENT', ingredientId, `Mínimo: ${minimumQuantity}`);
    return updated;
  }
}
