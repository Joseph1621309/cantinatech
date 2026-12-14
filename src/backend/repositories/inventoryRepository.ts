import type { DatabaseSync } from 'node:sqlite';
import type { Ingredient, InventoryMovement, InventoryMovementType } from '../../shared/types.ts';

interface IngredientRow {
  id: number;
  name: string;
  description: string | null;
  unit: string;
  current_quantity: number;
  minimum_quantity: number;
  unit_cost: number;
  supplier_id: number | null;
  supplier_name: string | null;
  is_active: number | null;
  is_allergen: number | null;
  allergen_info: string | null;
  updated_at: string;
}

function computeAlertLevel(current: number, minimum: number): Ingredient['alertLevel'] {
  if (current <= 0) return 'ESGOTADO';
  if (current <= minimum * 0.5) return 'CRITICO';
  if (current <= minimum) return 'BAIXO';
  return 'NORMAL';
}

function mapIngredient(r: IngredientRow): Ingredient {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    unit: r.unit,
    currentQuantity: r.current_quantity,
    minimumQuantity: r.minimum_quantity,
    unitCost: r.unit_cost,
    supplierId: r.supplier_id,
    supplierName: r.supplier_name,
    isActive: r.is_active === null ? true : r.is_active === 1,
    isAllergen: r.is_allergen === 1,
    allergenInfo: r.allergen_info,
    alertLevel: computeAlertLevel(r.current_quantity, r.minimum_quantity),
    updatedAt: r.updated_at,
  };
}

export class InventoryRepository {
  constructor(private db: DatabaseSync) {}

  listIngredients(): Ingredient[] {
    const rows = this.db
      .prepare(
        `SELECT i.*, s.name as supplier_name
         FROM ingredients i
         LEFT JOIN suppliers s ON s.id = i.supplier_id
         ORDER BY i.name ASC`
      )
      .all() as unknown as IngredientRow[];
    return rows.map(mapIngredient);
  }

  findIngredientById(id: number): Ingredient | null {
    const row = this.db
      .prepare(
        `SELECT i.*, s.name as supplier_name
         FROM ingredients i
         LEFT JOIN suppliers s ON s.id = i.supplier_id
         WHERE i.id = ?`
      )
      .get(id) as IngredientRow | undefined;
    return row ? mapIngredient(row) : null;
  }

  createIngredient(data: {
    name: string;
    description?: string | null;
    unit: string;
    currentQuantity: number;
    minimumQuantity: number;
    unitCost: number;
    supplierId?: number | null;
    isAllergen?: boolean;
    allergenInfo?: string | null;
  }): Ingredient {
    const res = this.db
      .prepare(
        `INSERT INTO ingredients (name, description, unit, current_quantity, minimum_quantity, unit_cost, supplier_id, is_active, is_allergen, allergen_info)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      )
      .run(
        data.name,
        data.description ?? null,
        data.unit,
        data.currentQuantity,
        data.minimumQuantity,
        data.unitCost,
        data.supplierId ?? null,
        data.isAllergen ? 1 : 0,
        data.allergenInfo ?? null
      );
    return this.findIngredientById(Number(res.lastInsertRowid))!;
  }

  updateIngredient(
    id: number,
    data: Partial<{
      name: string;
      description: string | null;
      unit: string;
      minimumQuantity: number;
      unitCost: number;
      supplierId: number | null;
      isActive: boolean;
      isAllergen: boolean;
      allergenInfo: string | null;
    }>
  ): Ingredient | null {
    const current = this.findIngredientById(id);
    if (!current) return null;
    this.db
      .prepare(
        `UPDATE ingredients
         SET name = ?, description = ?, unit = ?, minimum_quantity = ?, unit_cost = ?, supplier_id = ?,
             is_active = ?, is_allergen = ?, allergen_info = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        data.name ?? current.name,
        data.description !== undefined ? data.description : current.description ?? null,
        data.unit ?? current.unit,
        data.minimumQuantity ?? current.minimumQuantity,
        data.unitCost ?? current.unitCost,
        data.supplierId !== undefined ? data.supplierId : current.supplierId ?? null,
        data.isActive !== undefined ? (data.isActive ? 1 : 0) : current.isActive !== false ? 1 : 0,
        data.isAllergen !== undefined ? (data.isAllergen ? 1 : 0) : current.isAllergen ? 1 : 0,
        data.allergenInfo !== undefined ? data.allergenInfo : current.allergenInfo ?? null,
        id
      );
    return this.findIngredientById(id);
  }

  updateMinimumLevel(id: number, minimumQuantity: number): Ingredient | null {
    this.db
      .prepare("UPDATE ingredients SET minimum_quantity = ?, updated_at = datetime('now') WHERE id = ?")
      .run(minimumQuantity, id);
    return this.findIngredientById(id);
  }

  updateQuantityAndLogMovement(params: {
    ingredientId: number;
    movementType: InventoryMovementType;
    delta: number;
    unitCost?: number | null;
    supplierId?: number | null;
    orderId?: number | null;
    reason?: string | null;
    referenceDoc?: string | null;
    notes?: string | null;
    performedByUserId?: number | null;
  }): Ingredient {
    const ing = this.findIngredientById(params.ingredientId);
    if (!ing) {
      throw new Error(`Insumo #${params.ingredientId} não encontrado.`);
    }
    const previousQuantity = ing.currentQuantity;
    const newQuantity = Number((previousQuantity + params.delta).toFixed(4));
    if (newQuantity < 0) {
      throw new Error(
        `Estoque insuficiente de "${ing.name}". Disponível: ${previousQuantity} ${ing.unit}, necessário: ${Math.abs(params.delta)} ${ing.unit}.`
      );
    }

    const absQty = Math.abs(params.delta);
    const effectiveUnitCost = params.unitCost ?? ing.unitCost;
    const totalCost =
      params.movementType === 'ENTRADA' ? Number((absQty * effectiveUnitCost).toFixed(2)) : null;

    this.db
      .prepare(
        `UPDATE ingredients
         SET current_quantity = ?, unit_cost = COALESCE(?, unit_cost), updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(newQuantity, params.movementType === 'ENTRADA' && params.unitCost ? params.unitCost : null, ing.id);

    const movRes = this.db
      .prepare(
        `INSERT INTO inventory_movements
         (ingredient_id, movement_type, quantity, previous_quantity, new_quantity, unit_cost, total_cost, supplier_id, order_id, reason, reference_doc, notes, performed_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        ing.id,
        params.movementType,
        absQty,
        previousQuantity,
        newQuantity,
        effectiveUnitCost,
        totalCost,
        params.supplierId ?? ing.supplierId ?? null,
        params.orderId ?? null,
        params.reason ?? null,
        params.referenceDoc ?? null,
        params.notes ?? null,
        params.performedByUserId ?? null
      );

    if (params.movementType === 'AJUSTE') {
      this.db
        .prepare(
          `INSERT INTO inventory_adjustments (ingredient_id, movement_id, reason, delta, performed_by_user_id)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          ing.id,
          Number(movRes.lastInsertRowid),
          params.reason || 'Ajuste operacional',
          params.delta,
          params.performedByUserId ?? null
        );
    }

    return this.findIngredientById(ing.id)!;
  }

  listMovements(limit = 100): InventoryMovement[] {
    const rows = this.db
      .prepare(
        `SELECT m.*, i.name as ingredient_name, i.unit, s.name as supplier_name, u.name as performed_by_name
         FROM inventory_movements m
         JOIN ingredients i ON i.id = m.ingredient_id
         LEFT JOIN suppliers s ON s.id = m.supplier_id
         LEFT JOIN users u ON u.id = m.performed_by_user_id
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT ?`
      )
      .all(limit) as Array<{
      id: number;
      ingredient_id: number;
      ingredient_name: string;
      unit: string;
      movement_type: InventoryMovementType;
      quantity: number;
      previous_quantity: number;
      new_quantity: number;
      unit_cost: number | null;
      total_cost: number | null;
      supplier_id: number | null;
      supplier_name: string | null;
      order_id: number | null;
      reason: string | null;
      reference_doc: string | null;
      notes: string | null;
      performed_by_user_id: number | null;
      performed_by_name: string | null;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      ingredientId: r.ingredient_id,
      ingredientName: r.ingredient_name,
      unit: r.unit,
      movementType: r.movement_type,
      quantity: r.quantity,
      previousQuantity: r.previous_quantity,
      newQuantity: r.new_quantity,
      unitCost: r.unit_cost,
      totalCost: r.total_cost,
      supplierId: r.supplier_id,
      supplierName: r.supplier_name,
      orderId: r.order_id,
      reason: r.reason,
      referenceDoc: r.reference_doc,
      notes: r.notes,
      performedByUserId: r.performed_by_user_id,
      performedByName: r.performed_by_name,
      createdAt: r.created_at,
    }));
  }
}
