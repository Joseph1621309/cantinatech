import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../../database/connection.ts';
import type {
  ActivePromotionSummary,
  Category,
  CustomizationGroupType,
  DiscountType,
  Product,
  ProductCustomizationGroup,
  ProductIngredientBOM,
  ProductOption,
  Promotion,
  WeeklySpecial,
} from '../../shared/types.ts';
import { NotFoundError, ValidationError } from '../utils/errors.ts';

const DAY_NAMES = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

function parseUtcDate(value: string): Date {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T00:00:00.000Z`);
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(trimmed)) {
    return new Date(`${trimmed.replace(' ', 'T')}Z`);
  }
  return new Date(trimmed);
}

interface CategoryRow {
  id: number;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: number;
  created_at: string;
}

interface ProductRow {
  id: number;
  category_id: number;
  category_name: string;
  category_active: number;
  name: string;
  description: string;
  price: number;
  unit_cost: number;
  image_url: string | null;
  prep_time_minutes: number;
  is_available: number;
  is_active: number;
  is_featured: number;
  ingredients_summary: string | null;
  allergens: string | null;
  dietary_tags: string | null;
  allow_customization: number | null;
  created_at: string;
  updated_at: string;
}

interface PromotionRow {
  id: number;
  title: string;
  description: string | null;
  badge_label: string;
  discount_type: DiscountType;
  discount_value: number;
  starts_at: string;
  ends_at: string;
  max_units: number | null;
  used_units: number;
  is_active: number;
  ended_early_at: string | null;
  created_at: string;
  updated_at: string;
}

interface WeeklySpecialRow {
  id: number;
  day_of_week: number;
  product_id: number;
  title: string | null;
  custom_description: string | null;
  custom_image_url: string | null;
  special_price: number | null;
  start_date: string | null;
  end_date: string | null;
  is_active: number;
  updated_at: string;
}

export interface CustomizationGroupInput {
  name: string;
  groupType: CustomizationGroupType;
  selectionMode?: 'SINGLE' | 'MULTIPLE';
  minSelections?: number;
  maxSelections?: number;
  sortOrder?: number;
  options: Array<{
    name: string;
    optionType: 'REMOVER' | 'ADICIONAR' | 'ESCOLHA';
    priceDelta: number;
    isAvailable?: boolean;
    ingredientId?: number | null;
    replacesIngredientName?: string | null;
    isDefault?: boolean;
    sortOrder?: number;
  }>;
}

export class CatalogRepository {
  constructor(private db: DatabaseSync) {}

  listCategories(includeInactive = false): Category[] {
    const sql = includeInactive
      ? 'SELECT * FROM categories ORDER BY sort_order ASC, name ASC'
      : 'SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC, name ASC';
    const rows = this.db.prepare(sql).all() as unknown as CategoryRow[];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      sortOrder: r.sort_order,
      isActive: r.is_active === 1,
      createdAt: r.created_at,
    }));
  }

  findCategoryById(id: number): Category | null {
    const r = this.db.prepare('SELECT * FROM categories WHERE id = ?').get(id) as CategoryRow | undefined;
    if (!r) return null;
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      sortOrder: r.sort_order,
      isActive: r.is_active === 1,
      createdAt: r.created_at,
    };
  }

  createCategory(data: { name: string; description?: string; sortOrder?: number }): Category {
    const res = this.db
      .prepare('INSERT INTO categories (name, description, sort_order, is_active) VALUES (?, ?, ?, 1)')
      .run(data.name, data.description ?? null, data.sortOrder ?? 0);
    return this.findCategoryById(Number(res.lastInsertRowid))!;
  }

  updateCategory(
    id: number,
    data: { name?: string; description?: string | null; sortOrder?: number; isActive?: boolean }
  ): Category | null {
    const current = this.findCategoryById(id);
    if (!current) return null;
    this.db
      .prepare(
        `UPDATE categories
         SET name = ?, description = ?, sort_order = ?, is_active = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        data.name ?? current.name,
        data.description !== undefined ? data.description : current.description ?? null,
        data.sortOrder ?? current.sortOrder,
        data.isActive !== undefined ? (data.isActive ? 1 : 0) : current.isActive ? 1 : 0,
        id
      );
    return this.findCategoryById(id);
  }

  listProducts(filters?: {
    search?: string;
    categoryId?: number;
    includeInactive?: boolean;
    onlyAvailable?: boolean;
    dietaryTag?: string;
    excludeAllergen?: string;
    minPrice?: number;
    maxPrice?: number;
    onlyPromotions?: boolean;
    sort?: 'price_asc' | 'price_desc' | 'name';
    now?: Date;
  }): Product[] {
    let sql = `
      SELECT p.*, c.name as category_name, c.is_active as category_active
      FROM products p
      JOIN categories c ON c.id = p.category_id
      WHERE 1=1
    `;
    const params: (string | number)[] = [];

    if (!filters?.includeInactive) {
      sql += ' AND p.is_active = 1 AND c.is_active = 1';
    }
    if (filters?.onlyAvailable) {
      sql += ' AND p.is_available = 1';
    }
    if (filters?.categoryId) {
      sql += ' AND p.category_id = ?';
      params.push(filters.categoryId);
    }
    if (filters?.search) {
      sql += ' AND (p.name LIKE ? OR p.description LIKE ? OR COALESCE(p.ingredients_summary, "") LIKE ?)';
      const like = `%${filters.search}%`;
      params.push(like, like, like);
    }

    sql += ' ORDER BY c.sort_order ASC, p.is_featured DESC, p.name ASC';

    const rows = this.db.prepare(sql).all(...params) as unknown as ProductRow[];
    const now = filters?.now ?? new Date();
    let products = rows.map((r) => this.hydrateProduct(r, now));

    if (filters?.onlyAvailable) {
      products = products.filter((p) => p.isAvailable);
    }
    if (filters?.dietaryTag) {
      const tagLower = filters.dietaryTag.toLowerCase();
      products = products.filter((p) => (p.dietaryTags || []).some((t) => t.toLowerCase() === tagLower));
    }
    if (filters?.excludeAllergen) {
      const allergenLower = filters.excludeAllergen.toLowerCase();
      products = products.filter((p) => !(p.allergens || '').toLowerCase().includes(allergenLower));
    }
    if (filters?.onlyPromotions) {
      products = products.filter((p) => Boolean(p.activePromotion) || p.isDailySpecial);
    }
    if (filters?.minPrice !== undefined && Number.isFinite(filters.minPrice)) {
      products = products.filter((p) => p.effectivePrice >= filters.minPrice!);
    }
    if (filters?.maxPrice !== undefined && Number.isFinite(filters.maxPrice)) {
      products = products.filter((p) => p.effectivePrice <= filters.maxPrice!);
    }

    if (filters?.sort === 'price_asc') {
      products.sort((a, b) => a.effectivePrice - b.effectivePrice);
    } else if (filters?.sort === 'price_desc') {
      products.sort((a, b) => b.effectivePrice - a.effectivePrice);
    } else if (filters?.sort === 'name') {
      products.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }

    return products;
  }

  findProductById(id: number, now = new Date()): Product | null {
    const row = this.db
      .prepare(
        `SELECT p.*, c.name as category_name, c.is_active as category_active
         FROM products p
         JOIN categories c ON c.id = p.category_id
         WHERE p.id = ?`
      )
      .get(id) as ProductRow | undefined;
    return row ? this.hydrateProduct(row, now) : null;
  }

  private resolvePricingForProduct(
    productId: number,
    basePrice: number,
    now: Date
  ): {
    effectivePrice: number;
    activePromotion: ActivePromotionSummary | null;
    isDailySpecial: boolean;
    dailySpecial: WeeklySpecial | null;
  } {
    const candidates: ActivePromotionSummary[] = [];

    // 1. Linked promotions
    const promoRows = this.db
      .prepare(
        `SELECT pr.*
         FROM promotions pr
         JOIN promotion_products pp ON pp.promotion_id = pr.id
         WHERE pp.product_id = ? AND pr.is_active = 1 AND pr.ended_early_at IS NULL`
      )
      .all(productId) as unknown as PromotionRow[];

    for (const pr of promoRows) {
      const startsAt = parseUtcDate(pr.starts_at);
      const endsAt = parseUtcDate(pr.ends_at);
      if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) continue;
      if (now < startsAt || now > endsAt) continue;
      if (pr.max_units !== null && pr.used_units >= pr.max_units) continue;

      let promotionalPrice =
        pr.discount_type === 'PERCENTAGE'
          ? Number((basePrice * (1 - pr.discount_value / 100)).toFixed(2))
          : Number((basePrice - pr.discount_value).toFixed(2));
      promotionalPrice = Math.max(0.01, promotionalPrice);

      if (promotionalPrice < basePrice) {
        candidates.push({
          id: pr.id,
          title: pr.title,
          description: pr.description,
          badgeLabel: pr.badge_label || 'PROMOÇÃO',
          discountType: pr.discount_type,
          discountValue: pr.discount_value,
          discountAmount: Number((basePrice - promotionalPrice).toFixed(2)),
          originalPrice: basePrice,
          promotionalPrice,
          startsAt: pr.starts_at,
          endsAt: pr.ends_at,
          source: 'PROMOTION',
        });
      }
    }

    // 2. Today's weekly special
    const dayOfWeek = now.getDay();
    const todayDate = now.toISOString().slice(0, 10);
    const wsRow = this.db
      .prepare(
        `SELECT * FROM weekly_specials
         WHERE day_of_week = ? AND product_id = ? AND is_active = 1`
      )
      .get(dayOfWeek, productId) as WeeklySpecialRow | undefined;

    let dailySpecial: WeeklySpecial | null = null;
    if (wsRow) {
      const validWindow =
        (!wsRow.start_date || todayDate >= wsRow.start_date) && (!wsRow.end_date || todayDate <= wsRow.end_date);
      if (validWindow) {
        dailySpecial = {
          id: wsRow.id,
          dayOfWeek: wsRow.day_of_week,
          dayName: DAY_NAMES[wsRow.day_of_week] || '',
          productId: wsRow.product_id,
          title: wsRow.title,
          customDescription: wsRow.custom_description,
          customImageUrl: wsRow.custom_image_url,
          specialPrice: wsRow.special_price,
          startDate: wsRow.start_date,
          endDate: wsRow.end_date,
          isActive: wsRow.is_active === 1,
          updatedAt: wsRow.updated_at,
        };

        if (wsRow.special_price !== null && wsRow.special_price >= 0.01 && wsRow.special_price < basePrice) {
          candidates.push({
            id: wsRow.id,
            title: wsRow.title || `Especial de ${DAY_NAMES[wsRow.day_of_week]}`,
            description: wsRow.custom_description,
            badgeLabel: 'PREÇO ESPECIAL',
            discountType: 'FIXED_AMOUNT',
            discountValue: Number((basePrice - wsRow.special_price).toFixed(2)),
            discountAmount: Number((basePrice - wsRow.special_price).toFixed(2)),
            originalPrice: basePrice,
            promotionalPrice: wsRow.special_price,
            startsAt: wsRow.start_date || todayDate,
            endsAt: wsRow.end_date || todayDate,
            source: 'DAILY_SPECIAL',
          });
        }
      }
    }

    if (candidates.length === 0) {
      return {
        effectivePrice: basePrice,
        activePromotion: null,
        isDailySpecial: Boolean(dailySpecial),
        dailySpecial,
      };
    }

    // No stacking: apply the single lowest promotional price
    candidates.sort((a, b) => a.promotionalPrice - b.promotionalPrice);
    const best = candidates[0];
    return {
      effectivePrice: best.promotionalPrice,
      activePromotion: best,
      isDailySpecial: Boolean(dailySpecial),
      dailySpecial,
    };
  }

  private hydrateProduct(r: ProductRow, now = new Date()): Product {
    const groupRows = this.db
      .prepare('SELECT * FROM product_customization_groups WHERE product_id = ? ORDER BY sort_order ASC, id ASC')
      .all(r.id) as Array<{
      id: number;
      product_id: number;
      name: string;
      group_type: CustomizationGroupType;
      selection_mode: 'SINGLE' | 'MULTIPLE';
      min_selections: number;
      max_selections: number;
      sort_order: number;
    }>;

    const optionsRows = this.db
      .prepare(
        `SELECT o.*, g.name as group_name, g.group_type as group_type,
                i.name as ingredient_name, i.is_active as ingredient_active, i.current_quantity as ingredient_qty
         FROM product_options o
         LEFT JOIN product_customization_groups g ON g.id = o.group_id
         LEFT JOIN ingredients i ON i.id = o.ingredient_id
         WHERE o.product_id = ?
         ORDER BY COALESCE(g.sort_order, 999) ASC, o.sort_order ASC, o.id ASC`
      )
      .all(r.id) as Array<{
      id: number;
      product_id: number;
      group_id: number | null;
      group_name: string | null;
      group_type: CustomizationGroupType | null;
      name: string;
      option_type: 'REMOVER' | 'ADICIONAR' | 'ESCOLHA';
      price_delta: number;
      is_available: number;
      ingredient_id: number | null;
      ingredient_name: string | null;
      ingredient_active: number | null;
      ingredient_qty: number | null;
      replaces_ingredient_name: string | null;
      is_default: number | null;
      sort_order: number | null;
    }>;

    const bomRows = this.db
      .prepare(
        `SELECT pi.*, i.name as ingredient_name, i.unit, i.current_quantity, i.is_active as ingredient_active
         FROM product_ingredients pi
         JOIN ingredients i ON i.id = pi.ingredient_id
         WHERE pi.product_id = ?`
      )
      .all(r.id) as Array<{
      id: number;
      product_id: number;
      ingredient_id: number;
      ingredient_name: string;
      unit: string;
      quantity_required: number;
      current_quantity: number;
      ingredient_active: number | null;
    }>;

    const stockAvailable =
      bomRows.length === 0 ||
      bomRows.every(
        (b) => (b.ingredient_active === null || b.ingredient_active === 1) && b.current_quantity >= b.quantity_required
      );

    const options: ProductOption[] = optionsRows.map((o) => {
      const ingredientOk =
        o.ingredient_id === null ||
        ((o.ingredient_active === null || o.ingredient_active === 1) && (o.ingredient_qty ?? 0) > 0);
      return {
        id: o.id,
        productId: o.product_id,
        groupId: o.group_id,
        groupName: o.group_name,
        groupType: o.group_type,
        name: o.name,
        optionType: o.option_type,
        priceDelta: o.price_delta,
        isAvailable: o.is_available === 1 && ingredientOk,
        ingredientId: o.ingredient_id,
        ingredientName: o.ingredient_name,
        replacesIngredientName: o.replaces_ingredient_name,
        isDefault: o.is_default === 1,
        sortOrder: o.sort_order ?? 0,
      };
    });

    const customizationGroups: ProductCustomizationGroup[] = groupRows.map((g) => ({
      id: g.id,
      productId: g.product_id,
      name: g.name,
      groupType: g.group_type,
      selectionMode: g.selection_mode,
      minSelections: g.min_selections,
      maxSelections: g.max_selections,
      sortOrder: g.sort_order,
      options: options.filter((o) => o.groupId === g.id),
    }));

    const bom: ProductIngredientBOM[] = bomRows.map((b) => ({
      id: b.id,
      productId: b.product_id,
      ingredientId: b.ingredient_id,
      ingredientName: b.ingredient_name,
      unit: b.unit,
      quantityRequired: b.quantity_required,
    }));

    const pricing = this.resolvePricingForProduct(r.id, r.price, now);
    const dietaryTags = r.dietary_tags
      ? r.dietary_tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    const manualAvailable = r.is_available === 1;
    const isAvailable = manualAvailable && stockAvailable && r.is_active === 1 && r.category_active === 1;

    return {
      id: r.id,
      categoryId: r.category_id,
      categoryName: r.category_name,
      name: r.name,
      description: r.description,
      price: r.price,
      effectivePrice: pricing.effectivePrice,
      unitCost: r.unit_cost,
      imageUrl: r.image_url,
      prepTimeMinutes: r.prep_time_minutes,
      isAvailable,
      manualAvailable,
      isActive: r.is_active === 1,
      isFeatured: r.is_featured === 1,
      ingredientsSummary: r.ingredients_summary,
      allergens: r.allergens,
      dietaryTags,
      allowCustomization: r.allow_customization !== 0,
      customizationGroups,
      options,
      bom,
      stockAvailable,
      activePromotion: pricing.activePromotion,
      isDailySpecial: pricing.isDailySpecial,
      dailySpecial: pricing.dailySpecial,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  createProduct(data: {
    categoryId: number;
    name: string;
    description: string;
    price: number;
    unitCost: number;
    imageUrl?: string | null;
    prepTimeMinutes?: number;
    isAvailable?: boolean;
    isFeatured?: boolean;
    ingredientsSummary?: string | null;
    allergens?: string | null;
    dietaryTags?: string[];
    allowCustomization?: boolean;
    customizationGroups?: CustomizationGroupInput[];
    options?: Array<{
      name: string;
      optionType: 'REMOVER' | 'ADICIONAR' | 'ESCOLHA';
      priceDelta: number;
      ingredientId?: number | null;
      replacesIngredientName?: string | null;
    }>;
    bom?: Array<{ ingredientId: number; quantityRequired: number }>;
  }): Product {
    const productId = withTransaction(this.db, () => {
      const tagsStr = data.dietaryTags?.length ? data.dietaryTags.join(',') : null;
      const res = this.db
        .prepare(
          `INSERT INTO products
           (category_id, name, description, price, unit_cost, image_url, prep_time_minutes, is_available, is_active, is_featured, ingredients_summary, allergens, dietary_tags, allow_customization)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
        )
        .run(
          data.categoryId,
          data.name,
          data.description,
          data.price,
          data.unitCost,
          data.imageUrl ?? null,
          data.prepTimeMinutes ?? 10,
          data.isAvailable === false ? 0 : 1,
          data.isFeatured ? 1 : 0,
          data.ingredientsSummary ?? null,
          data.allergens ?? null,
          tagsStr,
          data.allowCustomization === false ? 0 : 1
        );

      const newId = Number(res.lastInsertRowid);

      if (data.customizationGroups?.length) {
        this.insertCustomizationGroupsInternal(newId, data.customizationGroups);
      } else if (data.options?.length) {
        const insOpt = this.db.prepare(
          `INSERT INTO product_options (product_id, name, option_type, price_delta, is_available, ingredient_id, replaces_ingredient_name)
           VALUES (?, ?, ?, ?, 1, ?, ?)`
        );
        for (const opt of data.options) {
          insOpt.run(
            newId,
            opt.name,
            opt.optionType,
            opt.priceDelta,
            opt.ingredientId ?? null,
            opt.replacesIngredientName ?? null
          );
        }
      }

      if (data.bom?.length) {
        const insBom = this.db.prepare(
          'INSERT INTO product_ingredients (product_id, ingredient_id, quantity_required) VALUES (?, ?, ?)'
        );
        for (const b of data.bom) {
          insBom.run(newId, b.ingredientId, b.quantityRequired);
        }
      }
      return newId;
    });

    return this.findProductById(productId)!;
  }

  private insertCustomizationGroupsInternal(productId: number, groups: CustomizationGroupInput[]): void {
    const insGroup = this.db.prepare(
      `INSERT INTO product_customization_groups
       (product_id, name, group_type, selection_mode, min_selections, max_selections, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const insOpt = this.db.prepare(
      `INSERT INTO product_options
       (product_id, group_id, name, option_type, price_delta, is_available, ingredient_id, replaces_ingredient_name, is_default, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    groups.forEach((g, gi) => {
      const mode = g.selectionMode || (g.groupType === 'TAMANHO' ? 'SINGLE' : 'MULTIPLE');
      const minSel = g.minSelections ?? 0;
      const maxSel = mode === 'SINGLE' ? 1 : Math.max(1, g.maxSelections ?? (g.options.length || 5));
      const gid = Number(
        insGroup.run(productId, g.name, g.groupType, mode, minSel, maxSel, g.sortOrder ?? gi + 1).lastInsertRowid
      );

      (g.options || []).forEach((o, oi) => {
        insOpt.run(
          productId,
          gid,
          o.name,
          o.optionType || (g.groupType === 'REMOCAO' ? 'REMOVER' : g.groupType === 'ADICIONAL' ? 'ADICIONAR' : 'ESCOLHA'),
          Number(o.priceDelta ?? 0),
          o.isAvailable === false ? 0 : 1,
          o.ingredientId ?? null,
          o.replacesIngredientName ?? null,
          o.isDefault ? 1 : 0,
          o.sortOrder ?? oi + 1
        );
      });
    });
  }

  replaceCustomizationGroupsAndOptions(productId: number, groups: CustomizationGroupInput[]): Product {
    const existing = this.findProductById(productId);
    if (!existing) throw new NotFoundError('Produto não encontrado.');

    withTransaction(this.db, () => {
      this.db.prepare('DELETE FROM product_options WHERE product_id = ?').run(productId);
      this.db.prepare('DELETE FROM product_customization_groups WHERE product_id = ?').run(productId);
      if (groups.length > 0) {
        this.insertCustomizationGroupsInternal(productId, groups);
      }
      this.db.prepare("UPDATE products SET updated_at = datetime('now') WHERE id = ?").run(productId);
    });

    return this.findProductById(productId)!;
  }

  updateProduct(
    id: number,
    data: Partial<{
      categoryId: number;
      name: string;
      description: string;
      price: number;
      unitCost: number;
      imageUrl: string | null;
      prepTimeMinutes: number;
      isAvailable: boolean;
      isActive: boolean;
      isFeatured: boolean;
      ingredientsSummary: string | null;
      allergens: string | null;
      dietaryTags: string[];
      allowCustomization: boolean;
      customizationGroups: CustomizationGroupInput[];
      bom: Array<{ ingredientId: number; quantityRequired: number }>;
    }>
  ): Product | null {
    const current = this.findProductById(id);
    if (!current) return null;

    withTransaction(this.db, () => {
      const tagsStr =
        data.dietaryTags !== undefined
          ? data.dietaryTags.length
            ? data.dietaryTags.join(',')
            : null
          : current.dietaryTags?.length
            ? current.dietaryTags.join(',')
            : null;

      this.db
        .prepare(
          `UPDATE products
           SET category_id = ?, name = ?, description = ?, price = ?, unit_cost = ?, image_url = ?,
               prep_time_minutes = ?, is_available = ?, is_active = ?, is_featured = ?,
               ingredients_summary = ?, allergens = ?, dietary_tags = ?, allow_customization = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(
          data.categoryId ?? current.categoryId,
          data.name ?? current.name,
          data.description ?? current.description,
          data.price ?? current.price,
          data.unitCost ?? current.unitCost,
          data.imageUrl !== undefined ? data.imageUrl : current.imageUrl ?? null,
          data.prepTimeMinutes ?? current.prepTimeMinutes,
          data.isAvailable !== undefined ? (data.isAvailable ? 1 : 0) : current.manualAvailable ? 1 : 0,
          data.isActive !== undefined ? (data.isActive ? 1 : 0) : current.isActive ? 1 : 0,
          data.isFeatured !== undefined ? (data.isFeatured ? 1 : 0) : current.isFeatured ? 1 : 0,
          data.ingredientsSummary !== undefined ? data.ingredientsSummary : current.ingredientsSummary ?? null,
          data.allergens !== undefined ? data.allergens : current.allergens ?? null,
          tagsStr,
          data.allowCustomization !== undefined
            ? data.allowCustomization
              ? 1
              : 0
            : current.allowCustomization !== false
              ? 1
              : 0,
          id
        );

      if (data.bom) {
        this.db.prepare('DELETE FROM product_ingredients WHERE product_id = ?').run(id);
        const insBom = this.db.prepare(
          'INSERT INTO product_ingredients (product_id, ingredient_id, quantity_required) VALUES (?, ?, ?)'
        );
        for (const b of data.bom) {
          insBom.run(id, b.ingredientId, b.quantityRequired);
        }
      }

      if (data.customizationGroups) {
        this.db.prepare('DELETE FROM product_options WHERE product_id = ?').run(id);
        this.db.prepare('DELETE FROM product_customization_groups WHERE product_id = ?').run(id);
        this.insertCustomizationGroupsInternal(id, data.customizationGroups);
      }
    });

    return this.findProductById(id);
  }

  hasOrderReferences(productId: number): boolean {
    const row = this.db
      .prepare('SELECT COUNT(*) as cnt FROM order_items WHERE product_id = ?')
      .get(productId) as { cnt: number };
    return row.cnt > 0;
  }

  softDeactivateProduct(productId: number): void {
    this.db
      .prepare("UPDATE products SET is_active = 0, is_available = 0, updated_at = datetime('now') WHERE id = ?")
      .run(productId);
  }

  hardDeleteProduct(productId: number): void {
    this.db.prepare('DELETE FROM products WHERE id = ?').run(productId);
  }

  setProductAvailability(productId: number, isAvailable: boolean): Product | null {
    this.db
      .prepare("UPDATE products SET is_available = ?, updated_at = datetime('now') WHERE id = ?")
      .run(isAvailable ? 1 : 0, productId);
    return this.findProductById(productId);
  }

  listProductsUsingIngredient(ingredientId: number): Array<{ id: number; name: string; usageType: 'BOM' | 'OPCAO' }> {
    const bomRows = this.db
      .prepare(
        `SELECT DISTINCT p.id, p.name
         FROM product_ingredients pi
         JOIN products p ON p.id = pi.product_id
         WHERE pi.ingredient_id = ? AND p.is_active = 1`
      )
      .all(ingredientId) as Array<{ id: number; name: string }>;

    const optRows = this.db
      .prepare(
        `SELECT DISTINCT p.id, p.name
         FROM product_options po
         JOIN products p ON p.id = po.product_id
         WHERE po.ingredient_id = ? AND p.is_active = 1`
      )
      .all(ingredientId) as Array<{ id: number; name: string }>;

    const map = new Map<number, { id: number; name: string; usageType: 'BOM' | 'OPCAO' }>();
    for (const r of bomRows) map.set(r.id, { ...r, usageType: 'BOM' });
    for (const r of optRows) {
      if (!map.has(r.id)) map.set(r.id, { ...r, usageType: 'OPCAO' });
    }
    return Array.from(map.values());
  }

  // ==================== WEEKLY SPECIALS ====================
  listWeeklySpecials(includeInactive = false, now = new Date()): WeeklySpecial[] {
    const sql = includeInactive
      ? 'SELECT * FROM weekly_specials ORDER BY day_of_week ASC'
      : 'SELECT * FROM weekly_specials WHERE is_active = 1 ORDER BY day_of_week ASC';
    const rows = this.db.prepare(sql).all() as unknown as WeeklySpecialRow[];
    const todayDate = now.toISOString().slice(0, 10);

    const results: WeeklySpecial[] = [];
    for (const r of rows) {
      const prod = this.findProductById(r.product_id, now);
      if (!includeInactive) {
        if (!prod || !prod.isActive || !prod.isAvailable) continue;
        if (r.start_date && todayDate < r.start_date) continue;
        if (r.end_date && todayDate > r.end_date) continue;
      }
      results.push({
        id: r.id,
        dayOfWeek: r.day_of_week,
        dayName: DAY_NAMES[r.day_of_week] || '',
        productId: r.product_id,
        title: r.title,
        customDescription: r.custom_description,
        customImageUrl: r.custom_image_url,
        specialPrice: r.special_price,
        startDate: r.start_date,
        endDate: r.end_date,
        isActive: r.is_active === 1,
        updatedAt: r.updated_at,
        product: prod,
      });
    }
    return results;
  }

  getTodaySpecial(now = new Date()): WeeklySpecial | null {
    const row = this.db
      .prepare('SELECT * FROM weekly_specials WHERE day_of_week = ? AND is_active = 1')
      .get(now.getDay()) as WeeklySpecialRow | undefined;
    if (!row) return null;

    const todayDate = now.toISOString().slice(0, 10);
    if (row.start_date && todayDate < row.start_date) return null;
    if (row.end_date && todayDate > row.end_date) return null;

    const prod = this.findProductById(row.product_id, now);
    if (!prod || !prod.isActive || !prod.isAvailable) return null;

    return {
      id: row.id,
      dayOfWeek: row.day_of_week,
      dayName: DAY_NAMES[row.day_of_week] || '',
      productId: row.product_id,
      title: row.title,
      customDescription: row.custom_description,
      customImageUrl: row.custom_image_url,
      specialPrice: row.special_price,
      startDate: row.start_date,
      endDate: row.end_date,
      isActive: row.is_active === 1,
      updatedAt: row.updated_at,
      product: prod,
    };
  }

  upsertWeeklySpecial(
    dayOfWeek: number,
    data: {
      productId: number;
      title?: string | null;
      customDescription?: string | null;
      customImageUrl?: string | null;
      specialPrice?: number | null;
      startDate?: string | null;
      endDate?: string | null;
      isActive?: boolean;
    }
  ): WeeklySpecial {
    if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
      throw new ValidationError('Dia da semana inválido (utilize 0 = Domingo até 6 = Sábado).');
    }
    const prod = this.findProductById(data.productId);
    if (!prod || !prod.isActive) {
      throw new NotFoundError('Prato selecionado não encontrado.');
    }
    if (data.specialPrice !== undefined && data.specialPrice !== null) {
      if (!Number.isFinite(data.specialPrice) || data.specialPrice <= 0) {
        throw new ValidationError('Preço promocional do prato especial deve ser maior que zero.');
      }
      if (data.specialPrice > prod.price) {
        throw new ValidationError('O preço especial do dia não pode ultrapassar o preço original do prato.');
      }
    }

    this.db
      .prepare(
        `INSERT INTO weekly_specials (day_of_week, product_id, title, custom_description, custom_image_url, special_price, start_date, end_date, is_active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(day_of_week) DO UPDATE SET
           product_id = excluded.product_id,
           title = excluded.title,
           custom_description = excluded.custom_description,
           custom_image_url = excluded.custom_image_url,
           special_price = excluded.special_price,
           start_date = excluded.start_date,
           end_date = excluded.end_date,
           is_active = excluded.is_active,
           updated_at = datetime('now')`
      )
      .run(
        dayOfWeek,
        data.productId,
        data.title ?? null,
        data.customDescription ?? null,
        data.customImageUrl ?? null,
        data.specialPrice ?? null,
        data.startDate || null,
        data.endDate || null,
        data.isActive === false ? 0 : 1
      );

    return this.listWeeklySpecials(true).find((s) => s.dayOfWeek === dayOfWeek)!;
  }

  // ==================== PROMOTIONS ====================
  private computePromotionStatus(r: PromotionRow, now: Date): Promotion['statusLabel'] {
    if (r.ended_early_at || r.is_active !== 1) return 'ENCERRADA';
    if (r.max_units !== null && r.used_units >= r.max_units) return 'ESGOTADA';
    const starts = parseUtcDate(r.starts_at);
    const ends = parseUtcDate(r.ends_at);
    if (now > ends) return 'EXPIRADA';
    if (now < starts) return 'AGENDADA';
    return 'ATIVA';
  }

  private hydratePromotion(r: PromotionRow, now = new Date()): Promotion {
    const prodRows = this.db
      .prepare(
        `SELECT p.id, p.name, p.price, p.is_available, p.is_active
         FROM promotion_products pp
         JOIN products p ON p.id = pp.product_id
         WHERE pp.promotion_id = ?
         ORDER BY p.name ASC`
      )
      .all(r.id) as Array<{
      id: number;
      name: string;
      price: number;
      is_available: number;
      is_active: number;
    }>;

    return {
      id: r.id,
      title: r.title,
      description: r.description,
      badgeLabel: r.badge_label,
      discountType: r.discount_type,
      discountValue: r.discount_value,
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      maxUnits: r.max_units,
      usedUnits: r.used_units,
      isActive: r.is_active === 1 && !r.ended_early_at,
      endedEarlyAt: r.ended_early_at,
      statusLabel: this.computePromotionStatus(r, now),
      productIds: prodRows.map((p) => p.id),
      products: prodRows.map((p) => {
        const promoPrice =
          r.discount_type === 'PERCENTAGE'
            ? Math.max(0.01, Number((p.price * (1 - r.discount_value / 100)).toFixed(2)))
            : Math.max(0.01, Number((p.price - r.discount_value).toFixed(2)));
        return {
          id: p.id,
          name: p.name,
          price: p.price,
          promotionalPrice: promoPrice,
          isAvailable: p.is_available === 1 && p.is_active === 1,
        };
      }),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  listPromotions(includeAll = false, now = new Date()): Promotion[] {
    const rows = this.db
      .prepare('SELECT * FROM promotions ORDER BY created_at DESC, id DESC')
      .all() as unknown as PromotionRow[];
    const mapped = rows.map((r) => this.hydratePromotion(r, now));
    if (includeAll) return mapped;
    return mapped.filter((p) => p.statusLabel === 'ATIVA');
  }

  findPromotionById(id: number, now = new Date()): Promotion | null {
    const row = this.db.prepare('SELECT * FROM promotions WHERE id = ?').get(id) as PromotionRow | undefined;
    return row ? this.hydratePromotion(row, now) : null;
  }

  private validatePromotionPayload(data: {
    title: string;
    discountType: DiscountType;
    discountValue: number;
    startsAt: string;
    endsAt: string;
    maxUnits?: number | null;
    productIds: number[];
  }): void {
    if (!data.title || !data.title.trim()) {
      throw new ValidationError('Título da promoção é obrigatório.');
    }
    if (data.discountType !== 'PERCENTAGE' && data.discountType !== 'FIXED_AMOUNT') {
      throw new ValidationError('Tipo de desconto inválido. Utilize PERCENTAGE ou FIXED_AMOUNT.');
    }
    if (!Number.isFinite(data.discountValue) || data.discountValue <= 0) {
      throw new ValidationError('O valor de desconto deve ser maior que zero.');
    }
    if (data.discountType === 'PERCENTAGE' && data.discountValue >= 100) {
      throw new ValidationError('Desconto percentual deve ser menor que 100% para evitar preço nulo ou negativo.');
    }

    const starts = parseUtcDate(data.startsAt);
    const ends = parseUtcDate(data.endsAt);
    if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime()) || ends <= starts) {
      throw new ValidationError('Período promocional inválido: a data/hora final deve ser posterior à inicial.');
    }

    if (data.maxUnits !== undefined && data.maxUnits !== null && (!Number.isInteger(data.maxUnits) || data.maxUnits <= 0)) {
      throw new ValidationError('Quantidade máxima promocional deve ser um número inteiro positivo.');
    }

    if (!data.productIds?.length) {
      throw new ValidationError('Selecione ao menos um produto participante da promoção.');
    }

    for (const pid of data.productIds) {
      const prod = this.findProductById(pid);
      if (!prod || !prod.isActive) {
        throw new NotFoundError(`Produto #${pid} não encontrado para vincular à promoção.`);
      }
      const resultingPrice =
        data.discountType === 'PERCENTAGE'
          ? prod.price * (1 - data.discountValue / 100)
          : prod.price - data.discountValue;
      if (resultingPrice <= 0) {
        throw new ValidationError(
          `Desconto inválido para "${prod.name}" (R$ ${prod.price.toFixed(2)}): o preço promocional não pode ser zero ou negativo.`
        );
      }
    }
  }

  createPromotion(data: {
    title: string;
    description?: string | null;
    badgeLabel?: string;
    discountType: DiscountType;
    discountValue: number;
    startsAt: string;
    endsAt: string;
    maxUnits?: number | null;
    productIds: number[];
    createdByUserId?: number | null;
  }): Promotion {
    this.validatePromotionPayload(data);

    const promoId = withTransaction(this.db, () => {
      const res = this.db
        .prepare(
          `INSERT INTO promotions
           (title, description, badge_label, discount_type, discount_value, starts_at, ends_at, max_units, used_units, is_active, created_by_user_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`
        )
        .run(
          data.title.trim(),
          data.description ?? null,
          data.badgeLabel || 'PROMOÇÃO',
          data.discountType,
          data.discountValue,
          data.startsAt,
          data.endsAt,
          data.maxUnits ?? null,
          data.createdByUserId ?? null
        );
      const id = Number(res.lastInsertRowid);
      const link = this.db.prepare('INSERT OR IGNORE INTO promotion_products (promotion_id, product_id) VALUES (?, ?)');
      for (const pid of data.productIds) {
        link.run(id, pid);
      }
      return id;
    });

    return this.findPromotionById(promoId)!;
  }

  updatePromotion(
    id: number,
    data: Partial<{
      title: string;
      description: string | null;
      badgeLabel: string;
      discountType: DiscountType;
      discountValue: number;
      startsAt: string;
      endsAt: string;
      maxUnits: number | null;
      isActive: boolean;
      productIds: number[];
    }>
  ): Promotion {
    const current = this.findPromotionById(id);
    if (!current) throw new NotFoundError('Promoção não encontrada.');

    const merged = {
      title: data.title ?? current.title,
      discountType: data.discountType ?? current.discountType,
      discountValue: data.discountValue ?? current.discountValue,
      startsAt: data.startsAt ?? current.startsAt,
      endsAt: data.endsAt ?? current.endsAt,
      maxUnits: data.maxUnits !== undefined ? data.maxUnits : current.maxUnits ?? null,
      productIds: data.productIds ?? current.productIds,
    };

    this.validatePromotionPayload(merged);

    withTransaction(this.db, () => {
      this.db
        .prepare(
          `UPDATE promotions
           SET title = ?, description = ?, badge_label = ?, discount_type = ?, discount_value = ?,
               starts_at = ?, ends_at = ?, max_units = ?, is_active = ?,
               ended_early_at = CASE WHEN ? = 1 THEN NULL ELSE ended_early_at END,
               updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(
          merged.title.trim(),
          data.description !== undefined ? data.description : current.description ?? null,
          data.badgeLabel ?? current.badgeLabel,
          merged.discountType,
          merged.discountValue,
          merged.startsAt,
          merged.endsAt,
          merged.maxUnits,
          data.isActive !== undefined ? (data.isActive ? 1 : 0) : current.isActive ? 1 : 0,
          data.isActive === true ? 1 : 0,
          id
        );

      if (data.productIds) {
        this.db.prepare('DELETE FROM promotion_products WHERE promotion_id = ?').run(id);
        const link = this.db.prepare('INSERT OR IGNORE INTO promotion_products (promotion_id, product_id) VALUES (?, ?)');
        for (const pid of data.productIds) {
          link.run(id, pid);
        }
      }
    });

    return this.findPromotionById(id)!;
  }

  endPromotionEarly(id: number): Promotion {
    const current = this.findPromotionById(id);
    if (!current) throw new NotFoundError('Promoção não encontrada.');
    this.db
      .prepare(
        `UPDATE promotions
         SET is_active = 0, ended_early_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(id);
    return this.findPromotionById(id)!;
  }
}
