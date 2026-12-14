import type { DatabaseSync } from 'node:sqlite';

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_relational_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS roles (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL REFERENCES roles(code),
        cpf TEXT UNIQUE,
        department TEXT,
        phone TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        lgpd_consent_at TEXT,
        deletion_requested_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

      CREATE TABLE IF NOT EXISTS user_roles (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role_code TEXT NOT NULL REFERENCES roles(code) ON DELETE CASCADE,
        assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, role_code)
      );

      CREATE TABLE IF NOT EXISTS password_resets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS lgpd_consents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL,
        granted INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        description TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category_id INTEGER NOT NULL REFERENCES categories(id),
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        price REAL NOT NULL CHECK (price >= 0),
        unit_cost REAL NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
        image_url TEXT,
        prep_time_minutes INTEGER NOT NULL DEFAULT 5 CHECK (prep_time_minutes >= 0),
        is_available INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        is_featured INTEGER NOT NULL DEFAULT 0,
        ingredients_summary TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
      CREATE INDEX IF NOT EXISTS idx_products_active ON products(is_active, is_available);

      CREATE TABLE IF NOT EXISTS product_images (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        image_url TEXT NOT NULL,
        is_primary INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS product_options (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        option_type TEXT NOT NULL CHECK (option_type IN ('REMOVER', 'ADICIONAR', 'ESCOLHA')),
        price_delta REAL NOT NULL DEFAULT 0,
        is_available INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS idx_product_options_product ON product_options(product_id);

      CREATE TABLE IF NOT EXISTS suppliers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        document TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        address TEXT,
        supplied_items_note TEXT,
        notes TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS ingredients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        description TEXT,
        unit TEXT NOT NULL,
        current_quantity REAL NOT NULL DEFAULT 0 CHECK (current_quantity >= 0),
        minimum_quantity REAL NOT NULL DEFAULT 5 CHECK (minimum_quantity >= 0),
        unit_cost REAL NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
        supplier_id INTEGER REFERENCES suppliers(id),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS supplier_ingredients (
        supplier_id INTEGER NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
        ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
        PRIMARY KEY (supplier_id, ingredient_id)
      );

      CREATE TABLE IF NOT EXISTS product_ingredients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
        quantity_required REAL NOT NULL CHECK (quantity_required > 0),
        UNIQUE(product_id, ingredient_id)
      );

      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        public_order_number INTEGER NOT NULL UNIQUE CHECK (public_order_number % 2 = 0),
        pickup_code TEXT NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id),
        status TEXT NOT NULL CHECK (status IN (
          'AGUARDANDO_PAGAMENTO',
          'AGUARDANDO_PREPARO',
          'EM_PREPARO',
          'PRONTO_PARA_RETIRADA',
          'ENTREGUE',
          'CANCELADO'
        )),
        subtotal REAL NOT NULL CHECK (subtotal >= 0),
        total_amount REAL NOT NULL CHECK (total_amount >= 0),
        notes TEXT,
        is_contingency INTEGER NOT NULL DEFAULT 0,
        contingency_validated INTEGER NOT NULL DEFAULT 0,
        contingency_validated_by INTEGER REFERENCES users(id),
        stock_deducted INTEGER NOT NULL DEFAULT 0,
        stock_restored INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
      CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
      CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);

      CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id),
        product_name TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        unit_price REAL NOT NULL CHECK (unit_price >= 0),
        total_price REAL NOT NULL CHECK (total_price >= 0),
        notes TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

      CREATE TABLE IF NOT EXISTS order_item_customizations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
        option_id INTEGER REFERENCES product_options(id),
        option_name TEXT NOT NULL,
        price_delta REAL NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS order_status_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        from_status TEXT,
        to_status TEXT NOT NULL,
        changed_by_user_id INTEGER REFERENCES users(id),
        reason TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_order_history_order ON order_status_history(order_id);

      CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
        method TEXT NOT NULL CHECK (method IN ('PIX', 'CARTAO')),
        status TEXT NOT NULL CHECK (status IN (
          'PENDENTE',
          'PROCESSANDO',
          'APROVADO',
          'RECUSADO',
          'CANCELADO',
          'ESTORNADO'
        )),
        amount REAL NOT NULL CHECK (amount >= 0),
        transaction_code TEXT NOT NULL UNIQUE,
        pix_copy_paste TEXT,
        card_brand TEXT,
        card_last4 TEXT,
        confirmed_at TEXT,
        refunded_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS payment_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        payment_id INTEGER NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL,
        status TEXT NOT NULL,
        amount REAL NOT NULL,
        gateway_reference TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS inventory_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
        movement_type TEXT NOT NULL CHECK (movement_type IN ('ENTRADA', 'SAIDA', 'AJUSTE', 'BAIXA_PEDIDO', 'ESTORNO_PEDIDO')),
        quantity REAL NOT NULL,
        previous_quantity REAL NOT NULL,
        new_quantity REAL NOT NULL,
        unit_cost REAL,
        total_cost REAL,
        supplier_id INTEGER REFERENCES suppliers(id),
        order_id INTEGER REFERENCES orders(id),
        reason TEXT,
        reference_doc TEXT,
        notes TEXT,
        performed_by_user_id INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_inv_mov_ingredient ON inventory_movements(ingredient_id);
      CREATE INDEX IF NOT EXISTS idx_inv_mov_created ON inventory_movements(created_at);

      CREATE TABLE IF NOT EXISTS inventory_adjustments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
        movement_id INTEGER NOT NULL REFERENCES inventory_movements(id),
        reason TEXT NOT NULL,
        delta REAL NOT NULL,
        performed_by_user_id INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        target_role TEXT,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        event_type TEXT NOT NULL,
        related_order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

      CREATE TABLE IF NOT EXISTS support_tickets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id),
        order_id INTEGER REFERENCES orders(id),
        subject TEXT NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ABERTO' CHECK (status IN ('ABERTO', 'EM_ANALISE', 'RESOLVIDO', 'FECHADO')),
        resolution_notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS incidents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        reported_by_user_id INTEGER NOT NULL REFERENCES users(id),
        order_id INTEGER REFERENCES orders(id),
        product_id INTEGER REFERENCES products(id),
        ingredient_id INTEGER REFERENCES ingredients(id),
        incident_type TEXT NOT NULL CHECK (incident_type IN ('INDISPONIBILIDADE', 'PROBLEMA_PEDIDO', 'CONTINGENCIA', 'OUTRO')),
        severity TEXT NOT NULL DEFAULT 'MEDIA' CHECK (severity IN ('BAIXA', 'MEDIA', 'ALTA', 'CRITICA')),
        description TEXT NOT NULL,
        is_resolved INTEGER NOT NULL DEFAULT 0,
        is_contingency INTEGER NOT NULL DEFAULT 0,
        validated_by_manager INTEGER NOT NULL DEFAULT 0,
        validated_by_user_id INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id),
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        details TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

      CREATE TABLE IF NOT EXISTS operating_hours (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        day_of_week INTEGER NOT NULL UNIQUE CHECK (day_of_week BETWEEN 0 AND 6),
        day_name TEXT NOT NULL,
        is_open INTEGER NOT NULL DEFAULT 1,
        open_time TEXT NOT NULL,
        close_time TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS business_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    version: 2,
    name: 'team_provisioning_and_first_access',
    sql: `
      ALTER TABLE users ADD COLUMN operational_function TEXT;
      ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN invited_by_user_id INTEGER REFERENCES users(id);
    `,
  },
  {
    version: 3,
    name: 'expanded_menu_customization_specials_promotions',
    sql: `
      ALTER TABLE products ADD COLUMN allergens TEXT;
      ALTER TABLE products ADD COLUMN dietary_tags TEXT;
      ALTER TABLE products ADD COLUMN allow_customization INTEGER NOT NULL DEFAULT 1;

      ALTER TABLE ingredients ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE ingredients ADD COLUMN is_allergen INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE ingredients ADD COLUMN allergen_info TEXT;

      CREATE TABLE IF NOT EXISTS product_customization_groups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        group_type TEXT NOT NULL CHECK (group_type IN ('REMOCAO', 'ACOMPANHAMENTO', 'SUBSTITUICAO', 'MOLHO', 'ADICIONAL', 'TAMANHO')),
        selection_mode TEXT NOT NULL DEFAULT 'MULTIPLE' CHECK (selection_mode IN ('SINGLE', 'MULTIPLE')),
        min_selections INTEGER NOT NULL DEFAULT 0,
        max_selections INTEGER NOT NULL DEFAULT 10,
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_pcg_product ON product_customization_groups(product_id);

      ALTER TABLE product_options ADD COLUMN group_id INTEGER REFERENCES product_customization_groups(id) ON DELETE SET NULL;
      ALTER TABLE product_options ADD COLUMN ingredient_id INTEGER REFERENCES ingredients(id) ON DELETE SET NULL;
      ALTER TABLE product_options ADD COLUMN replaces_ingredient_name TEXT;
      ALTER TABLE product_options ADD COLUMN is_default INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE product_options ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS weekly_specials (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        day_of_week INTEGER NOT NULL UNIQUE CHECK (day_of_week BETWEEN 0 AND 6),
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        title TEXT,
        custom_description TEXT,
        custom_image_url TEXT,
        special_price REAL CHECK (special_price IS NULL OR special_price >= 0),
        start_date TEXT,
        end_date TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS promotions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT,
        badge_label TEXT NOT NULL DEFAULT 'PROMOÇÃO',
        discount_type TEXT NOT NULL CHECK (discount_type IN ('PERCENTAGE', 'FIXED_AMOUNT')),
        discount_value REAL NOT NULL CHECK (discount_value > 0),
        starts_at TEXT NOT NULL,
        ends_at TEXT NOT NULL,
        max_units INTEGER CHECK (max_units IS NULL OR max_units > 0),
        used_units INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        ended_early_at TEXT,
        created_by_user_id INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_promotions_window ON promotions(is_active, starts_at, ends_at);

      CREATE TABLE IF NOT EXISTS promotion_products (
        promotion_id INTEGER NOT NULL REFERENCES promotions(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        PRIMARY KEY (promotion_id, product_id)
      );

      ALTER TABLE order_items ADD COLUMN original_unit_price REAL;
      ALTER TABLE order_items ADD COLUMN discount_amount REAL NOT NULL DEFAULT 0;
      ALTER TABLE order_items ADD COLUMN applied_promotion_id INTEGER REFERENCES promotions(id);
      ALTER TABLE order_items ADD COLUMN applied_promotion_label TEXT;

      ALTER TABLE order_item_customizations ADD COLUMN group_name TEXT;
      ALTER TABLE order_item_customizations ADD COLUMN option_type TEXT;
      ALTER TABLE order_item_customizations ADD COLUMN replaces_ingredient_name TEXT;
    `,
  },
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
  const appliedVersions = new Set(appliedRows.map((r) => r.version));

  for (const migration of MIGRATIONS) {
    if (!appliedVersions.has(migration.version)) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.exec(migration.sql);
        db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
          migration.version,
          migration.name
        );
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }
  }
}
