import type { DatabaseSync } from 'node:sqlite';
import { hashPassword } from '../backend/utils/security.ts';
import { DAY_NAMES_PT } from '../shared/constants.ts';
import { MENU_ITEM_IMAGES } from '../shared/menuImages.ts';

export function seedDatabase(db: DatabaseSync): void {
  const existingRoles = db.prepare('SELECT COUNT(*) as cnt FROM roles').get() as { cnt: number };
  if (existingRoles.cnt === 0) {
    const insertRole = db.prepare('INSERT INTO roles (code, name, description) VALUES (?, ?, ?)');
    insertRole.run('CLIENTE_INTERNO', 'Colaborador Interno', 'Funcionário da empresa com acesso a pedidos antecipados');
    insertRole.run('CLIENTE_EXTERNO', 'Cliente Externo', 'Visitante ou prestador cadastrado com CPF');
    insertRole.run('FUNCIONARIO_CANTINA', 'Funcionário da Cantina', 'Operação de cozinha, fila e retirada');
    insertRole.run('GERENTE', 'Gerente', 'Administração de cardápio, estoque, fornecedores e usuários');
    insertRole.run('PROPRIETARIO', 'Proprietário', 'Visão estratégica e indicadores financeiros');
  }

  const existingHours = db.prepare('SELECT COUNT(*) as cnt FROM operating_hours').get() as { cnt: number };
  if (existingHours.cnt === 0) {
    const insertHour = db.prepare(
      'INSERT INTO operating_hours (day_of_week, day_name, is_open, open_time, close_time) VALUES (?, ?, ?, ?, ?)'
    );
    for (let d = 0; d < 7; d++) {
      insertHour.run(d, DAY_NAMES_PT[d], 1, '06:00', '23:00');
    }
  }

  const existingSettings = db.prepare('SELECT COUNT(*) as cnt FROM business_settings').get() as { cnt: number };
  if (existingSettings.cnt === 0) {
    const insertSetting = db.prepare('INSERT INTO business_settings (key, value) VALUES (?, ?)');
    insertSetting.run('canteenName', 'CantinaTech Corporativa');
    insertSetting.run('maxOrdersPerEmployeePerDay', '5');
    insertSetting.run('preorderCutoffTime', '22:30');
    insertSetting.run('enforceOperatingHours', 'true');
    insertSetting.run('allowDemoCheckoutInstant', 'true');
    insertSetting.run('teamAccessToken', '5121295');
  }
  db.prepare(
    "INSERT OR IGNORE INTO business_settings (key, value) VALUES ('teamAccessToken', '5121295')"
  ).run();

  const existingUsers = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (existingUsers.cnt > 0) {
    seedExpandedMealsSpecialsPromotions(db);
    seedDessertsExpansion(db);
    applyMenuItemImages(db);
    return;
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const demoPassHash = hashPassword('Cantina@2026');
    const insertUser = db.prepare(
      `INSERT INTO users (name, email, password_hash, role, cpf, department, phone, is_active, lgpd_consent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))`
    );

    const internoId = Number(
      insertUser.run(
        'Mariana Silva',
        'interno@cantinatech.demo',
        demoPassHash,
        'CLIENTE_INTERNO',
        null,
        'Engenharia de Produto',
        '(11) 98765-1001'
      ).lastInsertRowid
    );
    const externoId = Number(
      insertUser.run(
        'Rafael Mendes',
        'externo@cantinatech.demo',
        demoPassHash,
        'CLIENTE_EXTERNO',
        '52998224725',
        'Visitante',
        '(11) 98765-1002'
      ).lastInsertRowid
    );
    const staffId = Number(
      db
        .prepare(
          `INSERT INTO users (name, email, password_hash, role, cpf, department, operational_function, phone, is_active, must_change_password, lgpd_consent_at)
           VALUES (?, ?, ?, 'FUNCIONARIO_CANTINA', NULL, 'Operação Cantina', 'Cozinha e Balcão', '(11) 98765-1003', 1, 0, datetime('now'))`
        )
        .run('Carla Souza', 'cozinha@cantinatech.demo', demoPassHash)
        .lastInsertRowid
    );
    const managerId = Number(
      insertUser.run(
        'Henrique Almeida',
        'gerente@cantinatech.demo',
        demoPassHash,
        'GERENTE',
        null,
        'Administração',
        '(11) 98765-1004'
      ).lastInsertRowid
    );

    const ownerEmail = process.env.INITIAL_OWNER_EMAIL?.trim().toLowerCase() || 'proprietario@cantinatech.demo';
    const ownerName = process.env.INITIAL_OWNER_NAME?.trim() || 'Beatriz Nogueira';
    const ownerPassHash = process.env.INITIAL_OWNER_PASSWORD?.trim()
      ? hashPassword(process.env.INITIAL_OWNER_PASSWORD.trim())
      : demoPassHash;

    insertUser.run(
      ownerName,
      ownerEmail,
      ownerPassHash,
      'PROPRIETARIO',
      null,
      'Diretoria',
      '(11) 98765-1005'
    );

    // Categories
    const insertCategory = db.prepare(
      'INSERT INTO categories (name, description, sort_order, is_active) VALUES (?, ?, ?, 1)'
    );
    const catLanches = Number(insertCategory.run('Lanches', 'Hambúrgueres e sanduíches preparados na hora', 1).lastInsertRowid);
    const catSalgados = Number(insertCategory.run('Salgados', 'Salgados assados e fritos tradicionais', 2).lastInsertRowid);
    const catBebidas = Number(insertCategory.run('Bebidas', 'Sucos naturais, refrigerantes e águas', 3).lastInsertRowid);
    const catCafeDoces = Number(insertCategory.run('Café & Doces', 'Cafés especiais e sobremesas artesanais', 4).lastInsertRowid);

    // Suppliers
    const insertSupplier = db.prepare(
      `INSERT INTO suppliers (name, document, email, phone, address, supplied_items_note, notes, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    );
    const supPadaria = Number(
      insertSupplier.run(
        'Padaria & Brioche Paulista Ltda',
        '12.345.678/0001-90',
        'pedidos@briochepaulista.demo',
        '(11) 3344-5501',
        'Av. das Nações, 450 - São Paulo/SP',
        'Pães brioche, pão de forma, salgados congelados',
        'Entrega diária às 06h30'
      ).lastInsertRowid
    );
    const supHortifruti = Number(
      insertSupplier.run(
        'Distribuidora Frescor & Carnes',
        '23.456.789/0001-12',
        'comercial@frescorcarnes.demo',
        '(11) 3344-5502',
        'Rua dos Sabores, 120 - São Paulo/SP',
        'Hambúrguer bovino, queijos, presuntos, alface, tomate e laranjas',
        'Fornecedor homologado'
      ).lastInsertRowid
    );
    const supBebidas = Number(
      insertSupplier.run(
        'Bebidas & Café Serra Azul',
        '34.567.890/0001-44',
        'vendas@serraazul.demo',
        '(11) 3344-5503',
        'Rod. Anhanguera km 18 - Osasco/SP',
        'Refrigerantes, águas, café em grãos e chocolate',
        'Reposição semanal às segundas e quintas'
      ).lastInsertRowid
    );

    // Ingredients
    const insertIng = db.prepare(
      `INSERT INTO ingredients (name, description, unit, current_quantity, minimum_quantity, unit_cost, supplier_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const ingPao = Number(insertIng.run('Pão Brioche', 'Pão de hambúrguer macio', 'un', 85, 20, 1.4, supPadaria).lastInsertRowid);
    const ingHamb = Number(insertIng.run('Hambúrguer Bovino 120g', 'Blend artesanal', 'un', 72, 20, 4.2, supHortifruti).lastInsertRowid);
    const ingQueijo = Number(insertIng.run('Queijo Cheddar/Prato', 'Fatia 20g', 'fatia', 120, 30, 0.9, supHortifruti).lastInsertRowid);
    const ingMolho = Number(insertIng.run('Molho da Casa', 'Porção 25ml', 'porcao', 95, 20, 0.5, supHortifruti).lastInsertRowid);
    const ingAlface = Number(insertIng.run('Alface Americana', 'Folha higienizada', 'porcao', 60, 15, 0.4, supHortifruti).lastInsertRowid);
    const ingTomate = Number(insertIng.run('Tomate Italiano', 'Duas rodelas', 'porcao', 58, 15, 0.45, supHortifruti).lastInsertRowid);
    const ingPaoForma = Number(insertIng.run('Pão de Forma', 'Par de fatias', 'par', 50, 15, 1.1, supPadaria).lastInsertRowid);
    const ingPresunto = Number(insertIng.run('Presunto Cozido', 'Fatia 20g', 'fatia', 64, 20, 0.8, supHortifruti).lastInsertRowid);
    const ingCoxinha = Number(insertIng.run('Coxinha de Frango', 'Salgado pronto para fritura/estufa', 'un', 45, 15, 2.8, supPadaria).lastInsertRowid);
    const ingPaoQueijo = Number(insertIng.run('Pão de Queijo Mineiro', 'Unidade assada', 'un', 68, 20, 1.3, supPadaria).lastInsertRowid);
    const ingRefri = Number(insertIng.run('Refrigerante Lata 350ml', 'Bebida gelada', 'lata', 80, 24, 3.1, supBebidas).lastInsertRowid);
    const ingLaranja = Number(insertIng.run('Laranja Pera', 'Fruta fresca para suco', 'un', 110, 30, 0.75, supHortifruti).lastInsertRowid);
    const ingAgua = Number(insertIng.run('Água Mineral 500ml', 'Garrafa sem gás/com gás', 'un', 90, 24, 1.2, supBebidas).lastInsertRowid);
    const ingCafe = Number(insertIng.run('Café Espresso Dose', 'Grão arábica 18g', 'dose', 140, 30, 1.1, supBebidas).lastInsertRowid);
    const ingBrownie = Number(insertIng.run('Brownie Artesanal', 'Quadrado 80g', 'un', 12, 15, 3.5, supPadaria).lastInsertRowid); // Deliberately below minimum (12 < 15) to demonstrate low-stock alert!

    // Link supplier_ingredients
    const linkSupIng = db.prepare('INSERT INTO supplier_ingredients (supplier_id, ingredient_id) VALUES (?, ?)');
    [
      [supPadaria, ingPao],
      [supPadaria, ingPaoForma],
      [supPadaria, ingCoxinha],
      [supPadaria, ingPaoQueijo],
      [supPadaria, ingBrownie],
      [supHortifruti, ingHamb],
      [supHortifruti, ingQueijo],
      [supHortifruti, ingMolho],
      [supHortifruti, ingAlface],
      [supHortifruti, ingTomate],
      [supHortifruti, ingPresunto],
      [supHortifruti, ingLaranja],
      [supBebidas, ingRefri],
      [supBebidas, ingAgua],
      [supBebidas, ingCafe],
    ].forEach(([s, i]) => linkSupIng.run(s, i));

    // Products (all 10 required items)
    const insertProd = db.prepare(
      `INSERT INTO products (category_id, name, description, price, unit_cost, image_url, prep_time_minutes, is_available, is_active, is_featured, ingredients_summary)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`
    );

    const pXBurger = Number(
      insertProd.run(
        catLanches,
        'X-Burger',
        'Hambúrguer bovino 120g grelhado na chapa com cheddar derretido e molho especial da casa no pão brioche selado.',
        24.9,
        7.0,
        '/src/assets/images/prod_xburger_artesanal_1797183191411.jpg',
        10,
        1,
        'Pão brioche, hambúrguer bovino 120g, queijo cheddar e molho da casa.'
      ).lastInsertRowid
    );

    const pXSalada = Number(
      insertProd.run(
        catLanches,
        'X-Salada',
        'Hambúrguer bovino 120g com queijo prato derretido, alface americana crocante e tomate italiano fresco.',
        26.9,
        7.85,
        '/src/assets/images/prod_xsalada_fresco_1797183191458.jpg',
        12,
        1,
        'Pão brioche, hambúrguer 120g, queijo, alface americana e tomate.'
      ).lastInsertRowid
    );

    const pMisto = Number(
      insertProd.run(
        catLanches,
        'Misto Quente',
        'Clássico sanduíche tostado na chapa com duas fatias de queijo e presunto cozido no pão de forma artesanal.',
        13.5,
        3.6,
        null,
        6,
        0,
        'Pão de forma artesanal, queijo prato e presunto cozido.'
      ).lastInsertRowid
    );

    const pCoxinha = Number(
      insertProd.run(
        catSalgados,
        'Coxinha',
        'Massa leve de batata recheada com frango desfiado temperado e empanamento dourado crocante.',
        9.5,
        2.8,
        '/src/assets/images/prod_coxinha_salgado_1797183191373.jpg',
        3,
        1,
        'Massa de batata, frango desfiado, cheiro-verde e temperos naturais.'
      ).lastInsertRowid
    );

    const pPaoQueijo = Number(
      insertProd.run(
        catSalgados,
        'Pão de Queijo',
        'Receita mineira tradicional assada de hora em hora com queijo meia cura e casquinha crocante.',
        6.5,
        1.3,
        null,
        2,
        0,
        'Polvilho azedo e doce, ovos, leite e queijo minas meia cura.'
      ).lastInsertRowid
    );

    const pRefri = Number(
      insertProd.run(
        catBebidas,
        'Refrigerante',
        'Lata 350ml servida bem gelada. Escolha o sabor na personalização.',
        7.5,
        3.1,
        null,
        1,
        0,
        'Refrigerante em lata 350ml refrigerado.'
      ).lastInsertRowid
    );

    const pSuco = Number(
      insertProd.run(
        catBebidas,
        'Suco Natural',
        'Suco de laranja espremido na hora (350ml), sem adição de conservantes.',
        11.9,
        2.25,
        '/src/assets/images/prod_suco_natural_1797183192011.jpg',
        4,
        1,
        'Laranjas frescas selecionadas e hortelã opcional.'
      ).lastInsertRowid
    );

    const pAgua = Number(
      insertProd.run(
        catBebidas,
        'Água Mineral',
        'Garrafa de água mineral 500ml refrigerada ou em temperatura ambiente.',
        4.5,
        1.2,
        null,
        1,
        0,
        'Água mineral natural 500ml.'
      ).lastInsertRowid
    );

    const pCafe = Number(
      insertProd.run(
        catCafeDoces,
        'Café',
        'Espresso 100% arábica moído na hora com crema aveludada e aroma intenso.',
        7.0,
        1.1,
        '/src/assets/images/prod_cafe_brownie_1797183191929.jpg',
        3,
        0,
        'Grãos 100% arábica torra média.'
      ).lastInsertRowid
    );

    const pBrownie = Number(
      insertProd.run(
        catCafeDoces,
        'Brownie',
        'Brownie de chocolate meio amargo 70% cacau com nozes tostadas e toque de flor de sal.',
        12.5,
        3.5,
        '/src/assets/images/prod_cafe_brownie_1797183191929.jpg',
        2,
        1,
        'Chocolate meio amargo, manteiga, ovos, cacau e nozes.'
      ).lastInsertRowid
    );

    // Product Options (customizations)
    const insertOpt = db.prepare(
      'INSERT INTO product_options (product_id, name, option_type, price_delta, is_available) VALUES (?, ?, ?, ?, 1)'
    );
    insertOpt.run(pXBurger, 'Sem molho da casa', 'REMOVER', 0);
    insertOpt.run(pXBurger, 'Queijo cheddar extra', 'ADICIONAR', 3.5);
    insertOpt.run(pXSalada, 'Sem tomate', 'REMOVER', 0);
    insertOpt.run(pXSalada, 'Sem alface', 'REMOVER', 0);
    insertOpt.run(pXSalada, 'Queijo extra', 'ADICIONAR', 3.5);
    insertOpt.run(pMisto, 'Pão bem tostado', 'ESCOLHA', 0);
    insertOpt.run(pRefri, 'Cola Traditional', 'ESCOLHA', 0);
    insertOpt.run(pRefri, 'Guaraná', 'ESCOLHA', 0);
    insertOpt.run(pRefri, 'Cola Zero Açúcar', 'ESCOLHA', 0);
    insertOpt.run(pSuco, 'Sem gelo', 'REMOVER', 0);
    insertOpt.run(pSuco, 'Com folha de hortelã', 'ADICIONAR', 0);
    insertOpt.run(pAgua, 'Sem gás', 'ESCOLHA', 0);
    insertOpt.run(pAgua, 'Com gás', 'ESCOLHA', 0);
    insertOpt.run(pCafe, 'Sem açúcar', 'ESCOLHA', 0);
    insertOpt.run(pCafe, 'Com leite vaporizado', 'ADICIONAR', 1.5);

    // BOM (Ficha Técnica - product_ingredients)
    const insertBOM = db.prepare(
      'INSERT INTO product_ingredients (product_id, ingredient_id, quantity_required) VALUES (?, ?, ?)'
    );
    // X-Burger
    insertBOM.run(pXBurger, ingPao, 1);
    insertBOM.run(pXBurger, ingHamb, 1);
    insertBOM.run(pXBurger, ingQueijo, 1);
    insertBOM.run(pXBurger, ingMolho, 1);
    // X-Salada
    insertBOM.run(pXSalada, ingPao, 1);
    insertBOM.run(pXSalada, ingHamb, 1);
    insertBOM.run(pXSalada, ingQueijo, 1);
    insertBOM.run(pXSalada, ingAlface, 1);
    insertBOM.run(pXSalada, ingTomate, 1);
    // Misto
    insertBOM.run(pMisto, ingPaoForma, 1);
    insertBOM.run(pMisto, ingQueijo, 2);
    insertBOM.run(pMisto, ingPresunto, 1);
    // Others
    insertBOM.run(pCoxinha, ingCoxinha, 1);
    insertBOM.run(pPaoQueijo, ingPaoQueijo, 1);
    insertBOM.run(pRefri, ingRefri, 1);
    insertBOM.run(pSuco, ingLaranja, 3);
    insertBOM.run(pAgua, ingAgua, 1);
    insertBOM.run(pCafe, ingCafe, 1);
    insertBOM.run(pBrownie, ingBrownie, 1);

    // Seed initial inventory entries for movement traceability
    const insertMov = db.prepare(
      `INSERT INTO inventory_movements
       (ingredient_id, movement_type, quantity, previous_quantity, new_quantity, unit_cost, total_cost, supplier_id, reason, reference_doc, notes, performed_by_user_id, created_at)
       VALUES (?, 'ENTRADA', ?, 0, ?, ?, ?, ?, 'Carga inicial de estoque', 'NF-0001', 'Estoque inicial validado', ?, datetime('now', '-6 days'))`
    );
    insertMov.run(ingPao, 85, 85, 1.4, 119.0, supPadaria, managerId);
    insertMov.run(ingHamb, 72, 72, 4.2, 302.4, supHortifruti, managerId);
    insertMov.run(ingBrownie, 12, 12, 3.5, 42.0, supPadaria, managerId);

    // Demo orders across recent days and today (strictly EVEN public_order_number: 1002, 1004, 1006, 1008, 1010, 1012, 1014)
    const insertOrder = db.prepare(
      `INSERT INTO orders (public_order_number, pickup_code, user_id, status, subtotal, total_amount, notes, is_contingency, contingency_validated, stock_deducted, stock_restored, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`
    );
    const insertOrderItem = db.prepare(
      `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, total_price, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const insertPayment = db.prepare(
      `INSERT INTO payments (order_id, method, status, amount, transaction_code, pix_copy_paste, card_brand, card_last4, confirmed_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertHistory = db.prepare(
      `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by_user_id, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    const demoOrders = [
      {
        pubNum: 1002,
        code: '4821',
        uid: internoId,
        status: 'ENTREGUE',
        offset: '-5 days',
        items: [
          { pid: pXBurger, name: 'X-Burger', qty: 1, price: 24.9 },
          { pid: pSuco, name: 'Suco Natural', qty: 1, price: 11.9 },
        ],
        method: 'PIX',
        payStatus: 'APROVADO',
      },
      {
        pubNum: 1004,
        code: '7390',
        uid: externoId,
        status: 'ENTREGUE',
        offset: '-3 days',
        items: [
          { pid: pXSalada, name: 'X-Salada', qty: 2, price: 26.9 },
          { pid: pRefri, name: 'Refrigerante', qty: 2, price: 7.5 },
        ],
        method: 'CARTAO',
        payStatus: 'APROVADO',
      },
      {
        pubNum: 1006,
        code: '1954',
        uid: internoId,
        status: 'ENTREGUE',
        offset: '-1 days',
        items: [
          { pid: pCoxinha, name: 'Coxinha', qty: 2, price: 9.5 },
          { pid: pCafe, name: 'Café', qty: 2, price: 7.0 },
          { pid: pBrownie, name: 'Brownie', qty: 1, price: 12.5 },
        ],
        method: 'PIX',
        payStatus: 'APROVADO',
      },
      {
        pubNum: 1008,
        code: '6208',
        uid: externoId,
        status: 'CANCELADO',
        offset: '-1 days',
        items: [{ pid: pMisto, name: 'Misto Quente', qty: 1, price: 13.5 }],
        method: 'PIX',
        payStatus: 'ESTORNADO',
      },
      {
        pubNum: 1010,
        code: '3147',
        uid: internoId,
        status: 'PRONTO_PARA_RETIRADA',
        offset: '-25 minutes',
        items: [
          { pid: pXBurger, name: 'X-Burger', qty: 1, price: 24.9 },
          { pid: pAgua, name: 'Água Mineral', qty: 1, price: 4.5 },
        ],
        method: 'CARTAO',
        payStatus: 'APROVADO',
      },
      {
        pubNum: 1012,
        code: '8592',
        uid: externoId,
        status: 'EM_PREPARO',
        offset: '-10 minutes',
        items: [
          { pid: pXSalada, name: 'X-Salada', qty: 1, price: 26.9 },
          { pid: pSuco, name: 'Suco Natural', qty: 1, price: 11.9 },
        ],
        method: 'PIX',
        payStatus: 'APROVADO',
      },
      {
        pubNum: 1014,
        code: '5036',
        uid: internoId,
        status: 'AGUARDANDO_PREPARO',
        offset: '-3 minutes',
        items: [
          { pid: pPaoQueijo, name: 'Pão de Queijo', qty: 2, price: 6.5 },
          { pid: pCafe, name: 'Café', qty: 1, price: 7.0 },
        ],
        method: 'PIX',
        payStatus: 'APROVADO',
      },
    ];

    for (const d of demoOrders) {
      const subtotal = d.items.reduce((acc, item) => acc + item.qty * item.price, 0);
      const tsExpr = db.prepare(`SELECT datetime('now', ?) as ts`).get(d.offset) as { ts: string };
      const ts = tsExpr.ts;
      const deducted = d.status !== 'CANCELADO' ? 1 : 0;
      const restored = d.status === 'CANCELADO' ? 1 : 0;
      const oid = Number(
        insertOrder.run(d.pubNum, d.code, d.uid, d.status, subtotal, subtotal, null, deducted, restored, ts, ts)
          .lastInsertRowid
      );

      for (const item of d.items) {
        insertOrderItem.run(oid, item.pid, item.name, item.qty, item.price, item.qty * item.price, null);
      }

      insertPayment.run(
        oid,
        d.method,
        d.payStatus,
        subtotal,
        `TX-${d.pubNum}-${d.code}`,
        d.method === 'PIX' ? `00020126580014BR.GOV.BCB.PIX0136cantinatech-demo-${d.pubNum}` : null,
        d.method === 'CARTAO' ? 'Visa Corporate Demo' : null,
        d.method === 'CARTAO' ? '4242' : null,
        d.payStatus === 'APROVADO' ? ts : null,
        ts
      );

      insertHistory.run(oid, null, 'AGUARDANDO_PAGAMENTO', d.uid, 'Pedido registrado', ts);
      if (d.status !== 'AGUARDANDO_PAGAMENTO') {
        insertHistory.run(oid, 'AGUARDANDO_PAGAMENTO', d.status, staffId, 'Atualização operacional demonstrativa', ts);
      }
    }

    // Notifications
    const insertNotif = db.prepare(
      `INSERT INTO notifications (user_id, target_role, title, message, event_type, related_order_id, is_read)
       VALUES (?, ?, ?, ?, ?, ?, 0)`
    );
    insertNotif.run(
      internoId,
      'CLIENTE_INTERNO',
      'Pedido #1010 pronto para retirada!',
      'Apresente o código 3147 no balcão da cantina.',
      'PEDIDO_PRONTO',
      5
    );
    insertNotif.run(
      managerId,
      'GERENTE',
      'Estoque abaixo do mínimo: Brownie Artesanal',
      'Quantidade atual (12 un) está abaixo do nível mínimo configurado (15 un).',
      'ESTOQUE_BAIXO',
      null
    );

    // Support ticket & Incident
    db.prepare(
      `INSERT INTO support_tickets (user_id, order_id, subject, description, status)
       VALUES (?, 1, 'Dúvida sobre comprovante corporativo', 'Gostaria de confirmar se o comprovante fica disponível no histórico mensal.', 'RESOLVIDO')`
    ).run(internoId);

    db.prepare(
      `INSERT INTO incidents (reported_by_user_id, product_id, incident_type, severity, description, is_resolved, is_contingency, validated_by_manager)
       VALUES (?, ?, 'INDISPONIBILIDADE', 'MEDIA', 'Lote de brownie artesanal em reposição pelo fornecedor até as 15h.', 0, 0, 0)`
    ).run(staffId, pBrownie);

    db.prepare(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details)
       VALUES (?, 'SEED_INITIALIZED', 'SYSTEM', '1', 'Base demonstrativa inicializada com sucesso')`
    ).run(managerId);

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  seedExpandedMealsSpecialsPromotions(db);
  seedDessertsExpansion(db);
  applyMenuItemImages(db);
}

/**
 * Aplica as imagens oficiais do cardápio (src/shared/menuImages.ts) a cada produto pelo nome exato.
 * Roda em todo startup para atualizar também bancos já existentes, mas só substitui imagens vazias
 * ou as fotos genéricas antigas de /src/assets/images/ — imagens personalizadas pelo gerente são mantidas.
 */
function applyMenuItemImages(db: DatabaseSync): void {
  const isReplaceable = (url: string | null) =>
    !url || (url.startsWith('/src/assets/images/') && !url.startsWith('/src/assets/images/menu/'));
  const findProducts = db.prepare('SELECT id, image_url FROM products WHERE name = ?');
  const updateProduct = db.prepare("UPDATE products SET image_url = ?, updated_at = datetime('now') WHERE id = ?");
  const findSpecials = db.prepare('SELECT id, custom_image_url FROM weekly_specials WHERE product_id = ?');
  const updateSpecial = db.prepare('UPDATE weekly_specials SET custom_image_url = ? WHERE id = ?');

  for (const [name, url] of Object.entries(MENU_ITEM_IMAGES)) {
    const products = findProducts.all(name) as { id: number; image_url: string | null }[];
    for (const p of products) {
      if (p.image_url !== url && isReplaceable(p.image_url)) updateProduct.run(url, p.id);
      // Destaques da semana usavam a mesma foto genérica; passam a exibir a foto do próprio prato.
      for (const s of findSpecials.all(p.id) as { id: number; custom_image_url: string | null }[]) {
        if (s.custom_image_url && s.custom_image_url !== url && isReplaceable(s.custom_image_url)) {
          updateSpecial.run(url, s.id);
        }
      }
    }
  }
}

function seedExpandedMealsSpecialsPromotions(db: DatabaseSync): void {
  const alreadySeeded = db
    .prepare("SELECT id FROM categories WHERE name = 'Pratos Feitos (PF)'")
    .get() as { id: number } | undefined;
  if (alreadySeeded) return;

  const managerRow = db
    .prepare("SELECT id FROM users WHERE role IN ('GERENTE', 'PROPRIETARIO') ORDER BY id ASC LIMIT 1")
    .get() as { id: number } | undefined;
  const managerId = managerRow?.id ?? null;

  const supplierRow = db.prepare('SELECT id FROM suppliers ORDER BY id ASC LIMIT 1').get() as { id: number } | undefined;
  const defaultSupplierId = supplierRow?.id ?? null;

  db.exec('BEGIN IMMEDIATE;');
  try {
    // Reorder existing snack/drink categories after full meals
    db.prepare("UPDATE categories SET sort_order = 7 WHERE name = 'Lanches'").run();
    db.prepare("UPDATE categories SET sort_order = 8 WHERE name = 'Salgados'").run();
    db.prepare("UPDATE categories SET sort_order = 9 WHERE name = 'Bebidas'").run();
    db.prepare("UPDATE categories SET sort_order = 10 WHERE name = 'Café & Doces'").run();

    const insertCat = db.prepare(
      'INSERT INTO categories (name, description, sort_order, is_active) VALUES (?, ?, ?, 1)'
    );
    const catPF = Number(
      insertCat.run('Pratos Feitos (PF)', 'Refeições completas do dia a dia com arroz, feijão, proteína e acompanhamentos', 1)
        .lastInsertRowid
    );
    const catMassas = Number(
      insertCat.run('Massas', 'Lasanhas gratinadas, nhoques e massas frescas artesanais', 2).lastInsertRowid
    );
    const catBrasileiras = Number(
      insertCat.run('Comidas Brasileiras', 'Clássicos da culinária nacional preparados diariamente na cantina', 3)
        .lastInsertRowid
    );
    const catLeves = Number(
      insertCat.run('Refeições Leves', 'Bowls equilibrados, saladas completas e grelhados leves', 4).lastInsertRowid
    );
    const catVeg = Number(
      insertCat.run('Opções Vegetarianas', 'Pratos completos sem carne com vegetais assados, ovos e grãos', 5)
        .lastInsertRowid
    );
    const catOutras = Number(
      insertCat.run('Outras Refeições', 'Peixes grelhados ou empanados, purês especiais e sopas artesanais', 6)
        .lastInsertRowid
    );

    // Kitchen ingredients for meals & customizations
    const ensureIngredient = (
      name: string,
      description: string,
      unit: string,
      qty: number,
      minQty: number,
      cost: number,
      isAllergen = false,
      allergenInfo: string | null = null
    ): number => {
      const existing = db.prepare('SELECT id FROM ingredients WHERE name = ?').get(name) as { id: number } | undefined;
      if (existing) return existing.id;
      const res = db
        .prepare(
          `INSERT INTO ingredients (name, description, unit, current_quantity, minimum_quantity, unit_cost, supplier_id, is_active, is_allergen, allergen_info)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
        )
        .run(name, description, unit, qty, minQty, cost, defaultSupplierId, isAllergen ? 1 : 0, allergenInfo);
      return Number(res.lastInsertRowid);
    };

    const ingArroz = ensureIngredient('Arroz Branco', 'Porção de arroz branco soltinho 150g', 'porcao', 180, 30, 1.2);
    const ingArrozInt = ensureIngredient('Arroz Integral', 'Porção de arroz integral 150g', 'porcao', 95, 20, 1.5);
    const ingFeijao = ensureIngredient('Feijão Carioca', 'Concha de feijão carioca temperado', 'porcao', 160, 30, 1.3);
    const ingFeijaoPreto = ensureIngredient('Feijão Preto', 'Concha de feijão preto selecionado', 'porcao', 110, 20, 1.6);
    const ingFrango = ensureIngredient('Filé de Peito de Frango', 'Filé 150g temperado com ervas', 'un', 130, 25, 4.8);
    const ingBife = ensureIngredient('Contra-Filé Bovino', 'Bife grelhado 160g', 'un', 90, 20, 7.2);
    const ingCarnePanela = ensureIngredient('Carne Bovina Cozida', 'Porção 160g cozida lentamente', 'porcao', 80, 18, 6.5);
    const ingAlmondega = ensureIngredient('Almôndegas Bovinas', 'Porção com 4 almôndegas artesanais', 'porcao', 75, 18, 5.4, true, 'Glúten');
    const ingMassaLasanha = ensureIngredient('Massa Fresca de Lasanha', 'Porção montada para gratinar', 'porcao', 90, 20, 3.2, true, 'Glúten, Ovos');
    const ingEspaguete = ensureIngredient('Massa Espaguete/Penne', 'Porção 200g al dente', 'porcao', 120, 25, 2.2, true, 'Glúten');
    const ingNhoque = ensureIngredient('Nhoque de Batata', 'Porção 240g artesanal', 'porcao', 70, 15, 3.8, true, 'Glúten, Ovos');
    const ingPure = ensureIngredient('Purê de Batatas', 'Porção cremosa 150g', 'porcao', 110, 20, 1.9, true, 'Lactose');
    const ingBatataFrita = ensureIngredient('Batata Frita Porção', 'Porção individual 120g', 'porcao', 130, 25, 2.1);
    const ingBatataPalha = ensureIngredient('Batata Palha Crocante', 'Porção 50g', 'porcao', 140, 25, 1.4);
    const ingMolhoTomate = ensureIngredient('Molho de Tomate Italiano', 'Porção 100ml artesanal', 'porcao', 150, 30, 1.3);
    const ingMolhoBranco = ensureIngredient('Molho Branco Bechamel', 'Porção 100ml cremoso', 'porcao', 110, 20, 1.8, true, 'Lactose, Glúten');
    const ingChampignon = ensureIngredient('Champignon Fatiado', 'Porção 40g', 'porcao', 85, 15, 1.7);
    const ingLegumes = ensureIngredient('Legumes Salteados/Grelhados', 'Mix abobrinha, cenoura e brócolis', 'porcao', 105, 20, 2.4);
    const ingOvo = ensureIngredient('Ovo Fresco', 'Unidade para omelete ou frito', 'un', 140, 30, 0.9, true, 'Ovos');
    const ingBacon = ensureIngredient('Bacon Crocante em Cubos', 'Porção 35g dourada', 'porcao', 75, 15, 2.2);
    const ingMussarela = ensureIngredient('Queijo Muçarela Gratinado', 'Porção 45g', 'porcao', 120, 25, 2.0, true, 'Lactose');
    const ingTilapia = ensureIngredient('Filé de Tilápia', 'Filé 160g selecionado', 'un', 65, 15, 6.8, true, 'Peixe');
    const ingQuinoa = ensureIngredient('Quinoa & Mix de Folhas', 'Base bowl 140g fresca', 'porcao', 95, 20, 2.9);
    const ingCarneSeca = ensureIngredient('Carne Seca Desfiada', 'Porção 140g dessalgada', 'porcao', 60, 12, 6.9);

    const imgPF = '/src/assets/images/meal_prato_feito_1797187100902.jpg';
    const imgMassa = '/src/assets/images/meal_massa_lasanha_1797187101470.jpg';
    const imgStrog = '/src/assets/images/meal_strogonoff_brasileiro_1797187101717.jpg';
    const imgParm = '/src/assets/images/meal_parmegiana_brasileira_1797187102535.jpg';
    const imgBowl = '/src/assets/images/meal_bowl_leve_1797187101408.jpg';
    const imgVeg = '/src/assets/images/meal_vegetariano_legumes_1797187102425.jpg';

    const insertProd = db.prepare(
      `INSERT INTO products
       (category_id, name, description, price, unit_cost, image_url, prep_time_minutes, is_available, is_active, is_featured, ingredients_summary, allergens, dietary_tags, allow_customization)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, 1)`
    );
    const insertBOM = db.prepare(
      'INSERT OR IGNORE INTO product_ingredients (product_id, ingredient_id, quantity_required) VALUES (?, ?, ?)'
    );
    const insertGroup = db.prepare(
      `INSERT INTO product_customization_groups (product_id, name, group_type, selection_mode, min_selections, max_selections, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const insertOpt = db.prepare(
      `INSERT INTO product_options (product_id, group_id, name, option_type, price_delta, is_available, ingredient_id, replaces_ingredient_name, is_default, sort_order)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
    );

    const addFullMealCustomizations = (
      productId: number,
      config: {
        removals?: string[];
        substitutions?: Array<{ name: string; replaces: string; priceDelta?: number; ingredientId?: number | null }>;
        sides?: Array<{ name: string; priceDelta?: number; isDefault?: boolean }>;
        addons?: Array<{ name: string; priceDelta: number; ingredientId?: number | null }>;
        sauces?: Array<{ name: string; priceDelta?: number }>;
        sizes?: Array<{ name: string; priceDelta: number; isDefault?: boolean }>;
      }
    ) => {
      let sortGroup = 1;
      if (config.sizes?.length) {
        const gid = Number(
          insertGroup.run(productId, 'Tamanho da porção', 'TAMANHO', 'SINGLE', 1, 1, sortGroup++).lastInsertRowid
        );
        config.sizes.forEach((s, i) => {
          insertOpt.run(productId, gid, s.name, 'ESCOLHA', s.priceDelta, null, null, s.isDefault ? 1 : 0, i + 1);
        });
      }
      if (config.sides?.length) {
        const gid = Number(
          insertGroup.run(productId, 'Acompanhamentos', 'ACOMPANHAMENTO', 'MULTIPLE', 0, config.sides.length, sortGroup++).lastInsertRowid
        );
        config.sides.forEach((s, i) => {
          insertOpt.run(productId, gid, s.name, 'ESCOLHA', s.priceDelta ?? 0, null, null, s.isDefault ? 1 : 0, i + 1);
        });
      }
      if (config.substitutions?.length) {
        const gid = Number(
          insertGroup.run(productId, 'Substituições', 'SUBSTITUICAO', 'MULTIPLE', 0, 2, sortGroup++).lastInsertRowid
        );
        config.substitutions.forEach((s, i) => {
          insertOpt.run(
            productId,
            gid,
            s.name,
            'ESCOLHA',
            s.priceDelta ?? 0,
            s.ingredientId ?? null,
            s.replaces,
            0,
            i + 1
          );
        });
      }
      if (config.removals?.length) {
        const gid = Number(
          insertGroup.run(productId, 'Remover ingredientes', 'REMOCAO', 'MULTIPLE', 0, config.removals.length, sortGroup++).lastInsertRowid
        );
        config.removals.forEach((r, i) => {
          insertOpt.run(productId, gid, r, 'REMOVER', 0, null, null, 0, i + 1);
        });
      }
      if (config.addons?.length) {
        const gid = Number(
          insertGroup.run(productId, 'Adicionais disponíveis', 'ADICIONAL', 'MULTIPLE', 0, config.addons.length, sortGroup++).lastInsertRowid
        );
        config.addons.forEach((a, i) => {
          insertOpt.run(productId, gid, a.name, 'ADICIONAR', a.priceDelta, a.ingredientId ?? null, null, 0, i + 1);
        });
      }
      if (config.sauces?.length) {
        const gid = Number(
          insertGroup.run(productId, 'Molhos e temperos', 'MOLHO', 'MULTIPLE', 0, 2, sortGroup++).lastInsertRowid
        );
        config.sauces.forEach((s, i) => {
          insertOpt.run(productId, gid, s.name, 'ESCOLHA', s.priceDelta ?? 0, null, null, 0, i + 1);
        });
      }
    };

    // 1. Pratos Feitos (PF)
    const pPfFrango = Number(
      insertProd.run(
        catPF,
        'PF Clássico de Frango Grelhado',
        'Peito de frango grelhado com ervas finas, arroz branco soltinho, feijão carioca temperado, batata frita crocante e salada fresca de alface e tomate.',
        26.9,
        9.5,
        imgPF,
        15,
        1,
        'Arroz branco, feijão carioca, filé de frango grelhado, batata frita e salada mista.',
        null,
        'Sem Glúten,Proteico'
      ).lastInsertRowid
    );
    [[ingArroz, 1], [ingFeijao, 1], [ingFrango, 1], [ingBatataFrita, 1]].forEach(([ing, q]) =>
      insertBOM.run(pPfFrango, ing, q)
    );
    addFullMealCustomizations(pPfFrango, {
      sizes: [
        { name: 'Porção Tradicional (450g)', priceDelta: 0, isDefault: true },
        { name: 'Porção Executiva (600g)', priceDelta: 6.0 },
      ],
      removals: ['Sem feijão', 'Sem salada', 'Sem arroz', 'Sem batata frita'],
      substitutions: [
        { name: 'Trocar batata frita por purê de batatas', replaces: 'Batata Frita', ingredientId: ingPure },
        { name: 'Trocar arroz branco por arroz integral', replaces: 'Arroz Branco', ingredientId: ingArrozInt },
        { name: 'Trocar batata frita por legumes salteados', replaces: 'Batata Frita', ingredientId: ingLegumes },
      ],
      addons: [
        { name: 'Queijo muçarela derretido', priceDelta: 3.5, ingredientId: ingMussarela },
        { name: 'Ovo frito na chapa', priceDelta: 3.0, ingredientId: ingOvo },
        { name: 'Bacon crocante', priceDelta: 4.0, ingredientId: ingBacon },
        { name: 'Filé de frango extra (100g)', priceDelta: 7.5, ingredientId: ingFrango },
      ],
      sauces: [
        { name: 'Molho de ervas finas' },
        { name: 'Vinagrete da casa' },
        { name: 'Molho barbecue', priceDelta: 1.5 },
      ],
    });

    const pPfBife = Number(
      insertProd.run(
        catPF,
        'PF Bife Acebolado da Casa',
        'Contra-filé grelhado na chapa com cebola dourada, arroz branco, feijão carioca, batata frita e salada fresca.',
        29.9,
        11.8,
        imgPF,
        16,
        1,
        'Contra-filé bovino, cebola caramelizada, arroz, feijão carioca, batata frita e salada.',
        null,
        'Proteico,Sem Glúten'
      ).lastInsertRowid
    );
    [[ingArroz, 1], [ingFeijao, 1], [ingBife, 1], [ingBatataFrita, 1]].forEach(([ing, q]) =>
      insertBOM.run(pPfBife, ing, q)
    );
    addFullMealCustomizations(pPfBife, {
      sizes: [
        { name: 'Porção Tradicional (450g)', priceDelta: 0, isDefault: true },
        { name: 'Porção Dupla Carne', priceDelta: 9.0 },
      ],
      removals: ['Sem cebola', 'Sem feijão', 'Sem salada', 'Sem batata frita'],
      substitutions: [
        { name: 'Trocar batata frita por purê de batatas', replaces: 'Batata Frita', ingredientId: ingPure },
        { name: 'Trocar arroz branco por arroz integral', replaces: 'Arroz Branco', ingredientId: ingArrozInt },
      ],
      addons: [
        { name: 'Ovo frito na chapa', priceDelta: 3.0, ingredientId: ingOvo },
        { name: 'Queijo muçarela', priceDelta: 3.5, ingredientId: ingMussarela },
        { name: 'Farofa crocante extra', priceDelta: 2.0 },
      ],
      sauces: [{ name: 'Molho chimichurri' }, { name: 'Molho madeira', priceDelta: 2.0 }],
    });

    const pPfEmpanado = Number(
      insertProd.run(
        catPF,
        'PF Filé de Frango Empanado',
        'Filé de frango crocante empanado na farinha panko, arroz branco, feijão carioca, purê de batatas e salada.',
        27.5,
        9.9,
        imgPF,
        15,
        0,
        'Filé de frango empanado, arroz, feijão, purê de batatas e salada verde.',
        'Glúten, Ovos, Lactose',
        'Clássico'
      ).lastInsertRowid
    );
    [[ingArroz, 1], [ingFeijao, 1], [ingFrango, 1], [ingPure, 1]].forEach(([ing, q]) =>
      insertBOM.run(pPfEmpanado, ing, q)
    );
    addFullMealCustomizations(pPfEmpanado, {
      removals: ['Sem feijão', 'Sem salada', 'Sem purê'],
      substitutions: [
        { name: 'Trocar purê por batata frita', replaces: 'Purê de Batatas', ingredientId: ingBatataFrita },
      ],
      addons: [
        { name: 'Cobertura de queijo gratinado', priceDelta: 3.5, ingredientId: ingMussarela },
        { name: 'Molho de tomate extra', priceDelta: 2.0, ingredientId: ingMolhoTomate },
      ],
    });

    const pPfCarnePanela = Number(
      insertProd.run(
        catPF,
        'PF Carne de Panela com Legumes',
        'Carne cozida lentamente com molho escuro caseiro, cenoura e batatas, acompanhada de arroz branco e feijão preto.',
        28.9,
        10.5,
        imgPF,
        14,
        0,
        'Carne cozida, cenoura, batata, arroz branco e feijão preto.',
        null,
        'Sem Glúten,Caseiro'
      ).lastInsertRowid
    );
    [[ingArroz, 1], [ingFeijaoPreto, 1], [ingCarnePanela, 1]].forEach(([ing, q]) =>
      insertBOM.run(pPfCarnePanela, ing, q)
    );
    addFullMealCustomizations(pPfCarnePanela, {
      removals: ['Sem feijão preto', 'Sem cenoura'],
      substitutions: [{ name: 'Trocar arroz branco por arroz integral', replaces: 'Arroz Branco', ingredientId: ingArrozInt }],
      addons: [
        { name: 'Purê de batatas extra', priceDelta: 4.5, ingredientId: ingPure },
        { name: 'Ovo cozido/frito', priceDelta: 3.0, ingredientId: ingOvo },
      ],
    });

    const pAlmondegas = Number(
      insertProd.run(
        catPF,
        'Almôndegas ao Sugo com Purê e Arroz',
        'Quatro almôndegas bovinas artesanais cozidas em molho italiano de tomates frescos, arroz branco e purê cremoso.',
        26.5,
        9.0,
        imgPF,
        14,
        0,
        'Almôndegas bovinas, molho de tomate, arroz branco e purê de batatas.',
        'Glúten, Lactose',
        'Caseiro'
      ).lastInsertRowid
    );
    [[ingAlmondega, 1], [ingMolhoTomate, 1], [ingArroz, 1], [ingPure, 1]].forEach(([ing, q]) =>
      insertBOM.run(pAlmondegas, ing, q)
    );
    addFullMealCustomizations(pAlmondegas, {
      removals: ['Sem purê', 'Sem arroz'],
      addons: [
        { name: 'Queijo muçarela gratinado', priceDelta: 3.5, ingredientId: ingMussarela },
        { name: '2 almôndegas extras', priceDelta: 6.0, ingredientId: ingAlmondega },
      ],
    });

    // 2. Massas
    const pLasanhaBol = Number(
      insertProd.run(
        catMassas,
        'Lasanha à Bolonhesa Gratinada',
        'Camadas generosas de massa fresca artesanal, molho à bolonhesa cozido lentamente, presunto, muçarela e crosta dourada de parmesão.',
        28.9,
        10.2,
        imgMassa,
        15,
        1,
        'Massa fresca de lasanha, carne moída ao sugo, queijo muçarela, molho branco e manjericão.',
        'Glúten, Lactose, Ovos',
        'Clássico'
      ).lastInsertRowid
    );
    [[ingMassaLasanha, 1], [ingMolhoTomate, 1], [ingMussarela, 1]].forEach(([ing, q]) =>
      insertBOM.run(pLasanhaBol, ing, q)
    );
    addFullMealCustomizations(pLasanhaBol, {
      sizes: [
        { name: 'Porção Individual (450g)', priceDelta: 0, isDefault: true },
        { name: 'Porção Grande (650g)', priceDelta: 7.0 },
      ],
      removals: ['Sem manjericão', 'Sem parmesão ralado'],
      addons: [
        { name: 'Queijo muçarela extra gratinado', priceDelta: 4.0, ingredientId: ingMussarela },
        { name: 'Bacon crocante', priceDelta: 4.0, ingredientId: ingBacon },
      ],
      sauces: [
        { name: 'Molho branco extra', priceDelta: 2.5, },
        { name: 'Molho ao sugo extra', priceDelta: 2.0 },
      ],
    });

    const pLasanhaFrango = Number(
      insertProd.run(
        catMassas,
        'Lasanha de Frango ao Molho Branco',
        'Massa artesanal recheada com frango desfiado temperado, milho verde, molho bechamel cremoso e queijo gratinado.',
        27.9,
        9.4,
        imgMassa,
        15,
        0,
        'Massa fresca, peito de frango desfiado, molho branco bechamel e queijo muçarela.',
        'Glúten, Lactose, Ovos',
        'Caseiro'
      ).lastInsertRowid
    );
    [[ingMassaLasanha, 1], [ingFrango, 1], [ingMolhoBranco, 1], [ingMussarela, 1]].forEach(([ing, q]) =>
      insertBOM.run(pLasanhaFrango, ing, q)
    );
    addFullMealCustomizations(pLasanhaFrango, {
      addons: [
        { name: 'Queijo muçarela extra', priceDelta: 4.0, ingredientId: ingMussarela },
        { name: 'Batata palha crocante', priceDelta: 2.5, ingredientId: ingBatataPalha },
      ],
      sauces: [{ name: 'Molho branco adicional', priceDelta: 2.5 }],
    });

    const pMacBol = Number(
      insertProd.run(
        catMassas,
        'Macarrão à Bolonhesa',
        'Espaguete al dente envolvido em molho bolonhesa tradicional com ervas italianas e toque de manjericão fresco.',
        24.5,
        7.5,
        imgMassa,
        12,
        0,
        'Espaguete, molho de tomate italiano, carne bovina moída e manjericão.',
        'Glúten',
        'Clássico'
      ).lastInsertRowid
    );
    [[ingEspaguete, 1], [ingMolhoTomate, 1]].forEach(([ing, q]) => insertBOM.run(pMacBol, ing, q));
    addFullMealCustomizations(pMacBol, {
      substitutions: [
        { name: 'Trocar molho bolonhesa por molho branco', replaces: 'Molho Bolonhesa', ingredientId: ingMolhoBranco },
      ],
      addons: [
        { name: 'Queijo ralado/muçarela extra', priceDelta: 3.0, ingredientId: ingMussarela },
        { name: 'Almôndegas bovinas (2 un)', priceDelta: 5.5, ingredientId: ingAlmondega },
        { name: 'Bacon em cubos', priceDelta: 4.0, ingredientId: ingBacon },
      ],
    });

    const pMacBranco = Number(
      insertProd.run(
        catMassas,
        'Macarrão ao Molho Branco com Brócolis',
        'Penne ao molho bechamel aveludado com noz-moscada, floretes de brócolis salteados no alho e queijo muçarela.',
        24.9,
        7.8,
        imgMassa,
        12,
        0,
        'Massa penne, molho branco bechamel, brócolis e queijo muçarela.',
        'Glúten, Lactose',
        'Vegetariano'
      ).lastInsertRowid
    );
    [[ingEspaguete, 1], [ingMolhoBranco, 1], [ingLegumes, 1]].forEach(([ing, q]) =>
      insertBOM.run(pMacBranco, ing, q)
    );
    addFullMealCustomizations(pMacBranco, {
      removals: ['Sem brócolis', 'Sem queijo'],
      addons: [
        { name: 'Filé de frango em tiras', priceDelta: 7.0, ingredientId: ingFrango },
        { name: 'Champignon fatiado', priceDelta: 3.5, ingredientId: ingChampignon },
        { name: 'Bacon crocante', priceDelta: 4.0, ingredientId: ingBacon },
      ],
    });

    const pNhoque = Number(
      insertProd.run(
        catMassas,
        'Nhoque de Batata ao Sugo',
        'Nhoque macio de batata asterix servido com molho de tomate rústico e folhas frescas de manjericão.',
        26.9,
        8.6,
        imgMassa,
        12,
        0,
        'Nhoque de batata, molho de tomate italiano e manjericão.',
        'Glúten, Ovos',
        'Vegetariano'
      ).lastInsertRowid
    );
    [[ingNhoque, 1], [ingMolhoTomate, 1]].forEach(([ing, q]) => insertBOM.run(pNhoque, ing, q));
    addFullMealCustomizations(pNhoque, {
      substitutions: [
        { name: 'Trocar molho ao sugo por molho branco', replaces: 'Molho ao Sugo', ingredientId: ingMolhoBranco },
      ],
      addons: [
        { name: 'Queijo muçarela gratinado', priceDelta: 4.0, ingredientId: ingMussarela },
        { name: 'Almôndegas ao sugo', priceDelta: 6.0, ingredientId: ingAlmondega },
      ],
    });

    // 3. Comidas Brasileiras
    const pStrogFrango = Number(
      insertProd.run(
        catBrasileiras,
        'Strogonoff de Frango',
        'Cubos suculentos de peito de frango em molho cremoso com champignon, arroz branco soltinho e batata palha crocante.',
        25.0,
        8.9,
        imgStrog,
        12,
        1,
        'Peito de frango, creme de leite, molho de tomate, champignon, arroz branco e batata palha.',
        'Lactose',
        'Sem Glúten,Clássico'
      ).lastInsertRowid
    );
    [[ingFrango, 1], [ingArroz, 1], [ingBatataPalha, 1], [ingChampignon, 1]].forEach(([ing, q]) =>
      insertBOM.run(pStrogFrango, ing, q)
    );
    addFullMealCustomizations(pStrogFrango, {
      sizes: [
        { name: 'Porção Tradicional', priceDelta: 0, isDefault: true },
        { name: 'Porção Grande', priceDelta: 6.5 },
      ],
      removals: ['Sem champignon', 'Sem batata palha', 'Sem arroz'],
      substitutions: [
        { name: 'Trocar arroz branco por arroz integral', replaces: 'Arroz Branco', ingredientId: ingArrozInt },
        { name: 'Trocar batata palha por purê de batatas', replaces: 'Batata Palha', ingredientId: ingPure },
        { name: 'Trocar batata palha por batata frita', replaces: 'Batata Palha', ingredientId: ingBatataFrita },
      ],
      addons: [
        { name: 'Batata palha extra', priceDelta: 2.5, ingredientId: ingBatataPalha },
        { name: 'Queijo muçarela gratinado', priceDelta: 3.5, ingredientId: ingMussarela },
      ],
    });

    const pStrogCarne = Number(
      insertProd.run(
        catBrasileiras,
        'Strogonoff de Carne',
        'Iscas de carne bovina macia ao molho cremoso tradicional com champignon, arroz branco e batata palha.',
        29.5,
        11.5,
        imgStrog,
        14,
        0,
        'Contra-filé em tiras, creme de leite, champignon, arroz branco e batata palha.',
        'Lactose',
        'Sem Glúten,Proteico'
      ).lastInsertRowid
    );
    [[ingBife, 1], [ingArroz, 1], [ingBatataPalha, 1], [ingChampignon, 1]].forEach(([ing, q]) =>
      insertBOM.run(pStrogCarne, ing, q)
    );
    addFullMealCustomizations(pStrogCarne, {
      removals: ['Sem champignon', 'Sem batata palha'],
      substitutions: [{ name: 'Trocar arroz branco por arroz integral', replaces: 'Arroz Branco', ingredientId: ingArrozInt }],
      addons: [{ name: 'Champignon extra', priceDelta: 3.5, ingredientId: ingChampignon }],
    });

    const pParmegiana = Number(
      insertProd.run(
        catBrasileiras,
        'Bife à Parmegiana com Arroz e Purê',
        'Bife empanado crocante coberto com molho de tomate rústico e muçarela derretida, acompanhado de arroz branco e purê cremoso.',
        32.9,
        12.4,
        imgParm,
        16,
        1,
        'Contra-filé empanado, molho de tomate caseiro, queijo muçarela, arroz branco e purê de batatas.',
        'Glúten, Lactose, Ovos',
        'Clássico'
      ).lastInsertRowid
    );
    [[ingBife, 1], [ingMolhoTomate, 1], [ingMussarela, 1], [ingArroz, 1], [ingPure, 1]].forEach(([ing, q]) =>
      insertBOM.run(pParmegiana, ing, q)
    );
    addFullMealCustomizations(pParmegiana, {
      removals: ['Sem purê', 'Sem arroz'],
      substitutions: [
        { name: 'Trocar purê por batata frita', replaces: 'Purê de Batatas', ingredientId: ingBatataFrita },
      ],
      addons: [
        { name: 'Queijo muçarela extra', priceDelta: 4.0, ingredientId: ingMussarela },
        { name: 'Bacon crocante', priceDelta: 4.0, ingredientId: ingBacon },
      ],
    });

    const pFeijoada = Number(
      insertProd.run(
        catBrasileiras,
        'Feijoada Executiva da Casa',
        'Feijão preto encorpado com carnes selecionadas, arroz branco soltinho, couve refogada, farofa temperada e laranja.',
        31.9,
        11.9,
        imgParm,
        15,
        1,
        'Feijão preto, carnes selecionadas, arroz branco, couve, farofa e laranja.',
        null,
        'Sem Glúten,Tradicional'
      ).lastInsertRowid
    );
    [[ingFeijaoPreto, 1], [ingArroz, 1], [ingCarneSeca, 1]].forEach(([ing, q]) => insertBOM.run(pFeijoada, ing, q));
    addFullMealCustomizations(pFeijoada, {
      removals: ['Sem couve', 'Sem farofa', 'Sem laranja'],
      addons: [{ name: 'Torresmo / Bacon crocante', priceDelta: 4.5, ingredientId: ingBacon }],
    });

    const pEscondidinho = Number(
      insertProd.run(
        catBrasileiras,
        'Escondidinho de Carne Seca',
        'Purê cremoso de mandioca recheado com carne seca desfiada na manteiga de garrafa e queijo gratinado.',
        28.5,
        10.6,
        imgStrog,
        14,
        0,
        'Mandioca, carne seca desfiada, cebola roxa, requeijão e queijo muçarela.',
        'Lactose',
        'Sem Glúten'
      ).lastInsertRowid
    );
    [[ingCarneSeca, 1], [ingPure, 1], [ingMussarela, 1]].forEach(([ing, q]) => insertBOM.run(pEscondidinho, ing, q));
    addFullMealCustomizations(pEscondidinho, {
      addons: [
        { name: 'Porção de arroz branco', priceDelta: 4.0, ingredientId: ingArroz },
        { name: 'Queijo extra gratinado', priceDelta: 3.5, ingredientId: ingMussarela },
      ],
    });

    const pBaiao = Number(
      insertProd.run(
        catBrasileiras,
        'Frango com Creme de Milho e Baião de Dois',
        'Filé de frango grelhado servido com creme de milho aveludado e baião de dois temperado com queijo coalho.',
        27.5,
        9.2,
        imgStrog,
        14,
        0,
        'Peito de frango, creme de milho, arroz, feijão de corda e queijo coalho.',
        'Lactose',
        'Regional'
      ).lastInsertRowid
    );
    [[ingFrango, 1], [ingArroz, 1], [ingFeijao, 1]].forEach(([ing, q]) => insertBOM.run(pBaiao, ing, q));
    addFullMealCustomizations(pBaiao, {
      removals: ['Sem creme de milho'],
      addons: [{ name: 'Bacon crocante', priceDelta: 4.0, ingredientId: ingBacon }],
    });

    // 4. Refeições Leves
    const pBowl = Number(
      insertProd.run(
        catLeves,
        'Bowl Proteico de Frango e Quinoa',
        'Tiras de frango grelhado com ervas, quinoa cozida, mix de folhas frescas, cenoura assada, tomate cereja e molho leve de iogurte.',
        26.9,
        8.9,
        imgBowl,
        10,
        1,
        'Peito de frango, quinoa, mix de folhas, cenoura assada, tomate cereja e molho de iogurte.',
        'Lactose',
        'Leve,Sem Glúten,Proteico'
      ).lastInsertRowid
    );
    [[ingFrango, 1], [ingQuinoa, 1], [ingLegumes, 1]].forEach(([ing, q]) => insertBOM.run(pBowl, ing, q));
    addFullMealCustomizations(pBowl, {
      removals: ['Sem tomate cereja', 'Sem cenoura assada', 'Sem molho de iogurte'],
      substitutions: [
        { name: 'Trocar quinoa por arroz integral', replaces: 'Quinoa', ingredientId: ingArrozInt },
      ],
      addons: [
        { name: 'Ovo cozido', priceDelta: 3.0, ingredientId: ingOvo },
        { name: 'Queijo branco / muçarela', priceDelta: 3.5, ingredientId: ingMussarela },
      ],
      sauces: [{ name: 'Azeite extra virgem e limão' }, { name: 'Molho mostarda e mel' }],
    });

    const pSaladaCaesar = Number(
      insertProd.run(
        catLeves,
        'Salada Completa Caesar da Cantina',
        'Folhas americanas crocantes, tiras de frango grelhado, lascas de queijo, croutons integrais e molho leve da casa.',
        23.9,
        7.5,
        imgBowl,
        8,
        0,
        'Alface americana, frango grelhado, queijo, croutons integrais e molho caesar.',
        'Glúten, Lactose',
        'Leve'
      ).lastInsertRowid
    );
    [[ingFrango, 1], [ingMussarela, 1]].forEach(([ing, q]) => insertBOM.run(pSaladaCaesar, ing, q));
    addFullMealCustomizations(pSaladaCaesar, {
      removals: ['Sem croutons', 'Sem queijo'],
      addons: [{ name: 'Frango grelhado extra', priceDelta: 7.0, ingredientId: ingFrango }],
    });

    const pFrangoLegumes = Number(
      insertProd.run(
        catLeves,
        'Frango Grelhado com Legumes e Purê Leve',
        'Filé de frango grelhado no azeite de ervas, legumes salteados al dente e purê de batatas leve.',
        25.9,
        8.4,
        imgBowl,
        12,
        0,
        'Filé de frango, abobrinha, cenoura, brócolis e purê de batatas.',
        'Lactose',
        'Leve,Sem Glúten'
      ).lastInsertRowid
    );
    [[ingFrango, 1], [ingLegumes, 1], [ingPure, 1]].forEach(([ing, q]) => insertBOM.run(pFrangoLegumes, ing, q));
    addFullMealCustomizations(pFrangoLegumes, {
      substitutions: [{ name: 'Trocar purê por arroz integral', replaces: 'Purê de Batatas', ingredientId: ingArrozInt }],
      addons: [{ name: 'Ovo grelhado', priceDelta: 3.0, ingredientId: ingOvo }],
    });

    // 5. Opções Vegetarianas
    const pLasanhaVeg = Number(
      insertProd.run(
        catVeg,
        'Lasanha de Legumes Grelhados',
        'Abobrinha, berinjela e espinafre grelhados em camadas com massa artesanal, molho sugo caseiro e muçarela gratinada.',
        26.9,
        8.6,
        imgVeg,
        14,
        1,
        'Massa de lasanha, abobrinha, berinjela, espinafre, molho de tomate e queijo muçarela.',
        'Glúten, Lactose, Ovos',
        'Vegetariano'
      ).lastInsertRowid
    );
    [[ingMassaLasanha, 1], [ingLegumes, 1], [ingMolhoTomate, 1], [ingMussarela, 1]].forEach(([ing, q]) =>
      insertBOM.run(pLasanhaVeg, ing, q)
    );
    addFullMealCustomizations(pLasanhaVeg, {
      addons: [{ name: 'Queijo gratinado extra', priceDelta: 4.0, ingredientId: ingMussarela }],
      sauces: [{ name: 'Molho sugo extra', priceDelta: 2.0 }, { name: 'Molho pesto suave', priceDelta: 2.5 }],
    });

    const pOmelete = Number(
      insertProd.run(
        catVeg,
        'Omelete Especial de Ervas e Queijo',
        'Omelete fofinho com três ovos, espinafre, tomate, queijo muçarela, arroz integral e salada verde refrescante.',
        21.9,
        6.5,
        imgVeg,
        10,
        0,
        'Ovos frescos, queijo muçarela, espinafre, tomate, arroz integral e mix de folhas.',
        'Ovos, Lactose',
        'Vegetariano,Sem Glúten,Leve'
      ).lastInsertRowid
    );
    [[ingOvo, 3], [ingMussarela, 1], [ingArrozInt, 1]].forEach(([ing, q]) => insertBOM.run(pOmelete, ing, q));
    addFullMealCustomizations(pOmelete, {
      removals: ['Sem queijo', 'Sem tomate', 'Sem arroz integral'],
      addons: [
        { name: 'Champignon salteado', priceDelta: 3.5, ingredientId: ingChampignon },
        { name: 'Legumes grelhados extras', priceDelta: 4.0, ingredientId: ingLegumes },
      ],
    });

    const pEscondidinhoVeg = Number(
      insertProd.run(
        catVeg,
        'Escondidinho Vegetariano de Legumes',
        'Purê cremoso gratinado recheado com legumes assados, grão-de-bico temperado, tomate e ervas finas.',
        25.5,
        7.9,
        imgVeg,
        14,
        0,
        'Purê de batatas, legumes salteados, grão-de-bico, molho de tomate e queijo.',
        'Lactose',
        'Vegetariano,Sem Glúten'
      ).lastInsertRowid
    );
    [[ingPure, 1], [ingLegumes, 1], [ingMussarela, 1]].forEach(([ing, q]) => insertBOM.run(pEscondidinhoVeg, ing, q));
    addFullMealCustomizations(pEscondidinhoVeg, {
      addons: [{ name: 'Porção de arroz integral', priceDelta: 4.0, ingredientId: ingArrozInt }],
    });

    // 6. Outras Refeições
    const pPeixeGrelhado = Number(
      insertProd.run(
        catOutras,
        'Filé de Peixe Grelhado com Purê e Arroz',
        'Filé de tilápia grelhado no azeite de limão e ervas, servido com arroz branco, purê de batatas e legumes salteados.',
        29.9,
        10.5,
        imgBowl,
        15,
        1,
        'Filé de tilápia, arroz branco, purê de batatas, legumes e limão.',
        'Peixe, Lactose',
        'Leve,Sem Glúten'
      ).lastInsertRowid
    );
    [[ingTilapia, 1], [ingArroz, 1], [ingPure, 1], [ingLegumes, 1]].forEach(([ing, q]) =>
      insertBOM.run(pPeixeGrelhado, ing, q)
    );
    addFullMealCustomizations(pPeixeGrelhado, {
      removals: ['Sem purê', 'Sem legumes'],
      substitutions: [{ name: 'Trocar arroz branco por arroz integral', replaces: 'Arroz Branco', ingredientId: ingArrozInt }],
      sauces: [{ name: 'Molho de alcaparras e limão' }, { name: 'Molho tártaro da casa', priceDelta: 1.5 }],
    });

    const pPeixeEmpanado = Number(
      insertProd.run(
        catOutras,
        'Filé de Peixe Empanado com Molho Tártaro',
        'Filé de tilápia empanado crocante, arroz branco soltinho, batata frita e molho tártaro artesanal.',
        28.9,
        10.0,
        imgPF,
        15,
        0,
        'Filé de tilápia empanado, arroz branco, batata frita, salada e molho tártaro.',
        'Peixe, Glúten, Ovos',
        'Clássico'
      ).lastInsertRowid
    );
    [[ingTilapia, 1], [ingArroz, 1], [ingBatataFrita, 1]].forEach(([ing, q]) =>
      insertBOM.run(pPeixeEmpanado, ing, q)
    );
    addFullMealCustomizations(pPeixeEmpanado, {
      removals: ['Sem molho tártaro'],
      substitutions: [{ name: 'Trocar batata frita por purê de batatas', replaces: 'Batata Frita', ingredientId: ingPure }],
    });

    const pSopa = Number(
      insertProd.run(
        catOutras,
        'Sopa Cremosa de Legumes com Ervas',
        'Caldo artesanal aveludado de batata, cenoura, abobrinha e temperos naturais, servido bem quente.',
        18.9,
        5.2,
        imgVeg,
        8,
        0,
        'Batata, cenoura, abobrinha, cebola, alho e cheiro-verde.',
        null,
        'Vegetariano,Leve,Sem Glúten'
      ).lastInsertRowid
    );
    [[ingLegumes, 1], [ingPure, 1]].forEach(([ing, q]) => insertBOM.run(pSopa, ing, q));
    addFullMealCustomizations(pSopa, {
      addons: [
        { name: 'Queijo muçarela ralado', priceDelta: 3.0, ingredientId: ingMussarela },
        { name: 'Bacon crocante', priceDelta: 3.5, ingredientId: ingBacon },
        { name: 'Frango desfiado (80g)', priceDelta: 5.5, ingredientId: ingFrango },
      ],
    });

    // Need ingAlface reference if existing
    const ingAlfaceRow = db.prepare("SELECT id FROM ingredients WHERE name = 'Alface Americana'").get() as
      | { id: number }
      | undefined;
    if (ingAlfaceRow) {
      insertBOM.run(pSaladaCaesar, ingAlfaceRow.id, 2);
    }

    // 7-day Weekly Specials (0=Domingo .. 6=Sábado)
    const insSpecial = db.prepare(
      `INSERT OR IGNORE INTO weekly_specials
       (day_of_week, product_id, title, custom_description, custom_image_url, special_price, start_date, end_date, is_active)
       VALUES (?, ?, ?, ?, ?, ?, date('now', '-7 days'), date('now', '+60 days'), 1)`
    );
    insSpecial.run(
      0,
      pBowl,
      'Especial Leve de Domingo',
      'Combinação refrescante e proteica preparada na hora para fechar o fim de semana com leveza.',
      imgBowl,
      23.5
    );
    insSpecial.run(
      1,
      pPfFrango,
      'Segunda Clássica da Cantina',
      'Nosso PF campeão de pedidos com preço especial toda segunda-feira.',
      imgPF,
      22.9
    );
    insSpecial.run(
      2,
      pStrogFrango,
      'Terça do Strogonoff',
      'Strogonoff cremoso de frango com arroz e batata palha crocante em valor promocional.',
      imgStrog,
      21.9
    );
    insSpecial.run(
      3,
      pFeijoada,
      'Quarta da Feijoada Completa',
      'Feijoada executiva tradicional com couve, farofa e laranja fresca.',
      imgParm,
      27.9
    );
    insSpecial.run(
      4,
      pLasanhaBol,
      'Quinta da Massa Artesanal',
      'Lasanha à bolonhesa gratinada na travessa saindo do forno a cada hora.',
      imgMassa,
      24.9
    );
    insSpecial.run(
      5,
      pPeixeGrelhado,
      'Sexta do Peixe Fresco',
      'Tilápia grelhada com ervas, purê cremoso e legumes salteados.',
      imgBowl,
      25.9
    );
    insSpecial.run(
      6,
      pParmegiana,
      'Sábado à Parmegiana',
      'Bife à parmegiana dourado com muçarela derretida e purê de batatas.',
      imgParm,
      28.9
    );

    // Promotions (Active + Expired sample)
    const insPromo = db.prepare(
      `INSERT INTO promotions
       (title, description, badge_label, discount_type, discount_value, starts_at, ends_at, max_units, used_units, is_active, created_by_user_id)
       VALUES (?, ?, ?, ?, ?, datetime('now', ?), datetime('now', ?), ?, 0, ?, ?)`
    );
    const linkPromoProd = db.prepare('INSERT OR IGNORE INTO promotion_products (promotion_id, product_id) VALUES (?, ?)');

    // Promo 1: 20% OFF on Strogonoff de Frango (R$ 25,00 -> R$ 20,00)
    const promo1 = Number(
      insPromo.run(
        'Festival do Strogonoff — 20% OFF',
        'Desconto especial de 20% no Strogonoff de Frango tradicional.',
        'PROMOÇÃO',
        'PERCENTAGE',
        20,
        '-1 day',
        '+14 days',
        50,
        1,
        managerId
      ).lastInsertRowid
    );
    linkPromoProd.run(promo1, pStrogFrango);

    // Promo 2: R$ 5,00 OFF on Lasanha Bolonhesa & Parmegiana
    const promo2 = Number(
      insPromo.run(
        'R$ 5,00 OFF em Massas & Parmegiana',
        'Economize R$ 5,00 em pratos selecionados para o almoço.',
        'OFERTA',
        'FIXED_AMOUNT',
        5,
        '-1 day',
        '+10 days',
        40,
        1,
        managerId
      ).lastInsertRowid
    );
    linkPromoProd.run(promo2, pLasanhaBol);
    linkPromoProd.run(promo2, pParmegiana);

    // Promo 3: 15% OFF on Vegetarian meals
    const promo3 = Number(
      insPromo.run(
        'Semana Vegetariana — 15% OFF',
        'Incentivo a escolhas vegetarianas leves com 15% de desconto.',
        'PREÇO ESPECIAL',
        'PERCENTAGE',
        15,
        '-1 day',
        '+7 days',
        null,
        1,
        managerId
      ).lastInsertRowid
    );
    linkPromoProd.run(promo3, pLasanhaVeg);
    linkPromoProd.run(promo3, pOmelete);

    // Promo 4: Expired promotion (must never apply!)
    const promoExpired = Number(
      insPromo.run(
        'Campanha Encerrada Mês Anterior',
        'Promoção expirada mantida apenas para histórico.',
        'OFERTA',
        'PERCENTAGE',
        30,
        '-20 days',
        '-5 days',
        20,
        1,
        managerId
      ).lastInsertRowid
    );
    linkPromoProd.run(promoExpired, pPfBife);

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

function seedDessertsExpansion(db: DatabaseSync): void {
  const alreadySeeded = db
    .prepare("SELECT id FROM categories WHERE name = 'Sobremesas'")
    .get() as { id: number } | undefined;
  if (alreadySeeded) return;

  const supplierRow = db.prepare('SELECT id FROM suppliers ORDER BY id ASC LIMIT 1').get() as { id: number } | undefined;
  const defaultSupplierId = supplierRow?.id ?? null;

  db.exec('BEGIN IMMEDIATE;');
  try {
    const catSobremesas = Number(
      db
        .prepare(
          'INSERT INTO categories (name, description, sort_order, is_active) VALUES (?, ?, ?, 1)'
        )
        .run('Sobremesas', 'Pudins, mousses, tortas, bolos caseiros e frutas frescas', 11).lastInsertRowid
    );

    const insertIng = db.prepare(
      `INSERT INTO ingredients (name, description, unit, current_quantity, minimum_quantity, unit_cost, supplier_id, is_active, is_allergen, allergen_info)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    );
    const linkSupIng = db.prepare('INSERT OR IGNORE INTO supplier_ingredients (supplier_id, ingredient_id) VALUES (?, ?)');
    const addIng = (
      name: string,
      desc: string,
      unit: string,
      qty: number,
      min: number,
      cost: number,
      isAllergen = false,
      allergenInfo: string | null = null
    ): number => {
      const existing = db.prepare('SELECT id FROM ingredients WHERE name = ?').get(name) as { id: number } | undefined;
      if (existing) return existing.id;
      const id = Number(
        insertIng.run(name, desc, unit, qty, min, cost, defaultSupplierId, isAllergen ? 1 : 0, allergenInfo).lastInsertRowid
      );
      if (defaultSupplierId) linkSupIng.run(defaultSupplierId, id);
      return id;
    };

    const ingLeiteCond = addIng('Leite Condensado & Creme', 'Base láctea para sobremesas', 'porcao', 60, 15, 2.2, true, 'Lactose');
    const ingMaracuja = addIng('Polpa de Maracujá Fresco', 'Polpa natural com sementes', 'porcao', 45, 10, 1.8);
    const ingChocCobertura = addIng('Ganache de Chocolate Meio Amargo', 'Cobertura cremosa de chocolate', 'porcao', 50, 12, 2.0, true, 'Lactose');
    const ingFrutas = addIng('Mix de Frutas Frescas da Estação', 'Mamão, manga, morango, banana e uva higienizados', 'porcao', 55, 15, 2.9);
    const ingBoloCenoura = addIng('Fatia de Bolo de Cenoura', 'Bolo caseiro fofinho 120g', 'un', 40, 10, 2.4, true, 'Glúten e Ovos');
    const ingGranola = addIng('Granola Crocante', 'Porção de aveia e castanhas', 'porcao', 45, 10, 1.1, true, 'Glúten e Castanhas');

    const insertProd = db.prepare(
      `INSERT INTO products (category_id, name, description, price, unit_cost, image_url, prep_time_minutes, is_available, is_active, is_featured, ingredients_summary, allergens, dietary_tags, allow_customization)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, 1)`
    );
    const insertBOM = db.prepare(
      'INSERT INTO product_ingredients (product_id, ingredient_id, quantity_required) VALUES (?, ?, ?)'
    );
    const insGroup = db.prepare(
      `INSERT INTO product_customization_groups
       (product_id, name, group_type, selection_mode, min_selections, max_selections, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const insOpt = db.prepare(
      `INSERT INTO product_options
       (product_id, group_id, name, option_type, price_delta, is_available, ingredient_id, replaces_ingredient_name, is_default, sort_order)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
    );

    const imgCafeBrownie = '/src/assets/images/prod_cafe_brownie_1797183191929.jpg';
    const imgSucoFrutas = '/src/assets/images/prod_suco_natural_1797183192011.jpg';

    // 1. Pudim de Leite Condensado
    const pPudim = Number(
      insertProd.run(
        catSobremesas,
        'Pudim de Leite Condensado',
        'Clássico pudim cremoso sem furinhos preparado com leite condensado e calda artesanal de caramelo dourado.',
        9.9,
        3.2,
        imgCafeBrownie,
        3,
        1,
        'Leite condensado, leite integral, ovos e calda de caramelo.',
        'Lactose, Ovos',
        'Sem Glúten,Clássico'
      ).lastInsertRowid
    );
    insertBOM.run(pPudim, ingLeiteCond, 1);
    const gPudim = Number(insGroup.run(pPudim, 'Calda e Acabamento', 'MOLHO', 'SINGLE', 0, 1, 1).lastInsertRowid);
    insOpt.run(pPudim, gPudim, 'Calda tradicional de caramelo', 'ESCOLHA', 0, null, null, 1, 1);
    insOpt.run(pPudim, gPudim, 'Calda extra de caramelo', 'ADICIONAR', 1.5, null, null, 0, 2);

    // 2. Mousse de Maracujá
    const pMousse = Number(
      insertProd.run(
        catSobremesas,
        'Mousse Cremoso de Maracujá',
        'Mousse aerado de maracujá fresco equilibrado com calda natural de sementes crocantes.',
        9.5,
        3.1,
        imgCafeBrownie,
        3,
        0,
        'Polpa de maracujá fresco, creme de leite, leite condensado e calda da fruta.',
        'Lactose',
        'Sem Glúten,Leve'
      ).lastInsertRowid
    );
    [[ingMaracuja, 1], [ingLeiteCond, 1]].forEach(([ing, q]) => insertBOM.run(pMousse, ing, q));
    const gMousse = Number(insGroup.run(pMousse, 'Cobertura', 'REMOCAO', 'MULTIPLE', 0, 2, 1).lastInsertRowid);
    insOpt.run(pMousse, gMousse, 'Sem calda com sementes', 'REMOVER', 0, null, null, 0, 1);
    insOpt.run(pMousse, gMousse, 'Ganache de chocolate meio amargo', 'ADICIONAR', 2.5, ingChocCobertura, null, 0, 2);

    // 3. Torta Holandesa
    const pTortaHolandesa = Number(
      insertProd.run(
        catSobremesas,
        'Torta Holandesa',
        'Base crocante de biscoito amanteigado, creme holandês leve e cobertura brilhante de ganache de chocolate.',
        12.9,
        4.6,
        imgCafeBrownie,
        3,
        1,
        'Biscoito amanteigado, creme leve de baunilha e ganache de chocolate meio amargo.',
        'Glúten, Lactose, Ovos',
        'Clássico'
      ).lastInsertRowid
    );
    [[ingLeiteCond, 1], [ingChocCobertura, 1]].forEach(([ing, q]) => insertBOM.run(pTortaHolandesa, ing, q));
    const gTorta = Number(insGroup.run(pTortaHolandesa, 'Adicionais', 'ADICIONAL', 'MULTIPLE', 0, 2, 1).lastInsertRowid);
    insOpt.run(pTortaHolandesa, gTorta, 'Calda extra de chocolate', 'ADICIONAR', 2.0, ingChocCobertura, null, 0, 1);

    // 4. Salada de Frutas Fresca
    const pSaladaFrutas = Number(
      insertProd.run(
        catSobremesas,
        'Salada de Frutas Fresca',
        'Seleção diária de frutas da estação picadas na hora, refrescante e naturalmente doce.',
        10.5,
        3.5,
        imgSucoFrutas,
        4,
        1,
        'Mamão, manga, morango, banana e uva fresca.',
        null,
        'Vegetariano,Sem Glúten,Leve'
      ).lastInsertRowid
    );
    insertBOM.run(pSaladaFrutas, ingFrutas, 1);
    const gFrutas = Number(insGroup.run(pSaladaFrutas, 'Acompanhamentos Opcionais', 'ADICIONAL', 'MULTIPLE', 0, 3, 1).lastInsertRowid);
    insOpt.run(pSaladaFrutas, gFrutas, 'Granola crocante', 'ADICIONAR', 2.0, ingGranola, null, 0, 1);
    insOpt.run(pSaladaFrutas, gFrutas, 'Leite condensado', 'ADICIONAR', 2.0, ingLeiteCond, null, 0, 2);
    insOpt.run(pSaladaFrutas, gFrutas, 'Mel puro de abelhas', 'ADICIONAR', 2.0, null, null, 0, 3);

    // 5. Bolo de Cenoura com Cobertura de Chocolate
    const pBoloCenoura = Number(
      insertProd.run(
        catSobremesas,
        'Bolo de Cenoura com Cobertura de Chocolate',
        'Fatia generosa de bolo caseiro de cenoura fofinho coberto com ganache cremosa de chocolate.',
        9.0,
        2.9,
        imgCafeBrownie,
        3,
        0,
        'Farinha de trigo, cenoura fresca, ovos e cobertura cremosa de chocolate.',
        'Glúten, Lactose, Ovos',
        'Caseiro'
      ).lastInsertRowid
    );
    [[ingBoloCenoura, 1], [ingChocCobertura, 1]].forEach(([ing, q]) => insertBOM.run(pBoloCenoura, ing, q));
    const gBolo = Number(insGroup.run(pBoloCenoura, 'Aquecimento e Calda', 'ADICIONAL', 'MULTIPLE', 0, 2, 1).lastInsertRowid);
    insOpt.run(pBoloCenoura, gBolo, 'Servir aquecido', 'ESCOLHA', 0, null, null, 0, 1);
    insOpt.run(pBoloCenoura, gBolo, 'Cobertura extra de chocolate', 'ADICIONAR', 2.5, ingChocCobertura, null, 0, 2);

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}


