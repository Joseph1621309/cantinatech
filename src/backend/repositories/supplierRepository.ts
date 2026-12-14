import type { DatabaseSync } from 'node:sqlite';
import type { Supplier } from '../../shared/types.ts';

interface SupplierRow {
  id: number;
  name: string;
  document: string;
  email: string;
  phone: string;
  address: string | null;
  supplied_items_note: string | null;
  notes: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

function mapSupplier(r: SupplierRow): Supplier {
  return {
    id: r.id,
    name: r.name,
    document: r.document,
    email: r.email,
    phone: r.phone,
    address: r.address,
    suppliedItemsNote: r.supplied_items_note,
    notes: r.notes,
    isActive: r.is_active === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class SupplierRepository {
  constructor(private db: DatabaseSync) {}

  list(includeInactive = true): Supplier[] {
    const sql = includeInactive
      ? 'SELECT * FROM suppliers ORDER BY name ASC'
      : 'SELECT * FROM suppliers WHERE is_active = 1 ORDER BY name ASC';
    const rows = this.db.prepare(sql).all() as unknown as SupplierRow[];
    return rows.map(mapSupplier);
  }

  findById(id: number): Supplier | null {
    const row = this.db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) as SupplierRow | undefined;
    return row ? mapSupplier(row) : null;
  }

  create(data: {
    name: string;
    document: string;
    email: string;
    phone: string;
    address?: string | null;
    suppliedItemsNote?: string | null;
    notes?: string | null;
  }): Supplier {
    const res = this.db
      .prepare(
        `INSERT INTO suppliers (name, document, email, phone, address, supplied_items_note, notes, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        data.name,
        data.document,
        data.email,
        data.phone,
        data.address ?? null,
        data.suppliedItemsNote ?? null,
        data.notes ?? null
      );
    return this.findById(Number(res.lastInsertRowid))!;
  }

  update(
    id: number,
    data: Partial<{
      name: string;
      document: string;
      email: string;
      phone: string;
      address: string | null;
      suppliedItemsNote: string | null;
      notes: string | null;
      isActive: boolean;
    }>
  ): Supplier | null {
    const current = this.findById(id);
    if (!current) return null;
    this.db
      .prepare(
        `UPDATE suppliers
         SET name = ?, document = ?, email = ?, phone = ?, address = ?, supplied_items_note = ?, notes = ?, is_active = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        data.name ?? current.name,
        data.document ?? current.document,
        data.email ?? current.email,
        data.phone ?? current.phone,
        data.address !== undefined ? data.address : current.address ?? null,
        data.suppliedItemsNote !== undefined ? data.suppliedItemsNote : current.suppliedItemsNote ?? null,
        data.notes !== undefined ? data.notes : current.notes ?? null,
        data.isActive !== undefined ? (data.isActive ? 1 : 0) : current.isActive ? 1 : 0,
        id
      );
    return this.findById(id);
  }

  deactivate(id: number): Supplier | null {
    this.db
      .prepare("UPDATE suppliers SET is_active = 0, updated_at = datetime('now') WHERE id = ?")
      .run(id);
    return this.findById(id);
  }
}
