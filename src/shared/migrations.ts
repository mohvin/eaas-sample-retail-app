import { getPool, sql } from './db';

export async function runMigrations(): Promise<void> {
  console.log('Running database migrations...');
  const pool = await getPool();

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='orders' AND xtype='U')
    CREATE TABLE orders (
      id NVARCHAR(20) PRIMARY KEY,
      customer_name NVARCHAR(100) NOT NULL,
      customer_email NVARCHAR(100),
      store NVARCHAR(100) NOT NULL,
      status NVARCHAR(20) NOT NULL DEFAULT 'pending',
      total_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
      item_count INT NOT NULL DEFAULT 0,
      notes NVARCHAR(500),
      created_at DATETIME2 DEFAULT GETDATE(),
      updated_at DATETIME2 DEFAULT GETDATE()
    );
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='order_items' AND xtype='U')
    CREATE TABLE order_items (
      id INT IDENTITY(1,1) PRIMARY KEY,
      order_id NVARCHAR(20) NOT NULL,
      sku NVARCHAR(50) NOT NULL,
      product_name NVARCHAR(200) NOT NULL,
      quantity INT NOT NULL DEFAULT 1,
      unit_price DECIMAL(10,2) NOT NULL,
      line_total DECIMAL(10,2) NOT NULL,
      created_at DATETIME2 DEFAULT GETDATE(),
      FOREIGN KEY (order_id) REFERENCES orders(id)
    );
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='inventory' AND xtype='U')
    CREATE TABLE inventory (
      sku NVARCHAR(50) PRIMARY KEY,
      product_name NVARCHAR(200) NOT NULL,
      category NVARCHAR(50) NOT NULL,
      unit_price DECIMAL(10,2) NOT NULL,
      stock_quantity INT NOT NULL DEFAULT 0,
      reorder_level INT NOT NULL DEFAULT 10,
      warehouse NVARCHAR(100),
      last_restocked DATETIME2,
      created_at DATETIME2 DEFAULT GETDATE(),
      updated_at DATETIME2 DEFAULT GETDATE()
    );
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='stock_events' AND xtype='U')
    CREATE TABLE stock_events (
      id INT IDENTITY(1,1) PRIMARY KEY,
      sku NVARCHAR(50) NOT NULL,
      event_type NVARCHAR(20) NOT NULL,
      quantity_change INT NOT NULL,
      previous_quantity INT NOT NULL,
      new_quantity INT NOT NULL,
      reference_id NVARCHAR(50),
      created_at DATETIME2 DEFAULT GETDATE(),
      FOREIGN KEY (sku) REFERENCES inventory(sku)
    );
  `);

  console.log('Migrations complete — 4 tables created');
}

type InventorySeed = [string, string, string, number, number, number, string, string];
type OrderSeed = [string, string, string, string, string, number, number];
type OrderItemSeed = [string, string, string, number, number, number];

export async function seedData(): Promise<void> {
  console.log('Seeding sample data...');
  const pool = await getPool();

  const result = await pool.request().query('SELECT COUNT(*) as count FROM inventory');
  const count = (result.recordset[0] as { count: number }).count;
  if (count > 0) {
    console.log('Data already seeded — skipping');
    return;
  }

  const inventory: InventorySeed[] = [
    ['PM-TEE-BLK-M', 'Primark Essential Tee - Black (M)', 'Tops', 4.00, 1250, 50, 'Birmingham DC', '2026-03-25'],
    ['PM-TEE-WHT-M', 'Primark Essential Tee - White (M)', 'Tops', 4.00, 980, 50, 'Birmingham DC', '2026-03-25'],
    ['PM-JNS-BLU-32', 'Primark Slim Fit Jeans - Blue (32)', 'Bottoms', 15.00, 340, 30, 'London DC', '2026-03-20'],
    ['PM-JNS-BLK-32', 'Primark Slim Fit Jeans - Black (32)', 'Bottoms', 15.00, 290, 30, 'London DC', '2026-03-20'],
    ['PM-BLT-BRN-M', 'Leather Belt - Brown (M)', 'Accessories', 6.00, 89, 20, 'London DC', '2026-03-22'],
    ['PM-DRS-FLR-S', 'Floral Summer Dress (S)', 'Dresses', 18.00, 5, 10, 'Manchester DC', '2026-03-15'],
    ['PM-SNK-WHT-42', 'White Canvas Sneakers (42)', 'Footwear', 10.00, 720, 40, 'Dublin DC', '2026-03-26'],
    ['PM-SCK-MIX-5', 'Sock Multi-Pack (5)', 'Accessories', 3.50, 3200, 100, 'Birmingham DC', '2026-03-28'],
    ['PM-BAG-TTE-BLK', 'Canvas Tote Bag - Black', 'Bags', 5.00, 1800, 50, 'Leeds DC', '2026-03-27'],
    ['PM-COS-LIP-RED', 'PS... Matte Lipstick - Red', 'Beauty', 3.00, 2, 10, 'London DC', '2026-03-10'],
    ['PM-HDY-GRY-L', 'Primark Essentials Hoodie - Grey (L)', 'Tops', 12.00, 650, 40, 'Birmingham DC', '2026-03-24'],
    ['PM-JKT-DNM-M', 'Denim Jacket - Medium Wash (M)', 'Outerwear', 22.00, 180, 20, 'Manchester DC', '2026-03-18'],
  ];

  for (const item of inventory) {
    await pool.request()
      .input('sku', sql.NVarChar, item[0])
      .input('name', sql.NVarChar, item[1])
      .input('cat', sql.NVarChar, item[2])
      .input('price', sql.Decimal(10, 2), item[3])
      .input('stock', sql.Int, item[4])
      .input('reorder', sql.Int, item[5])
      .input('wh', sql.NVarChar, item[6])
      .input('restocked', sql.DateTime2, new Date(item[7]))
      .query(`INSERT INTO inventory (sku, product_name, category, unit_price, stock_quantity, reorder_level, warehouse, last_restocked)
              VALUES (@sku, @name, @cat, @price, @stock, @reorder, @wh, @restocked)`);
  }

  const orders: OrderSeed[] = [
    ['ORD-10001', 'Sarah Mitchell', 'sarah.m@email.com', 'Primark Birmingham', 'fulfilled', 12.00, 1],
    ['ORD-10002', 'James Wilson', 'james.w@email.com', 'Primark London Oxford St', 'processing', 21.00, 2],
    ['ORD-10003', 'Emma Thompson', 'emma.t@email.com', 'Primark Manchester', 'shipped', 18.00, 1],
    ['ORD-10004', "Daniel O'Brien", 'daniel.o@email.com', 'Primark Dublin', 'pending', 17.00, 2],
    ['ORD-10005', 'Lisa Chen', 'lisa.c@email.com', 'Primark Leeds', 'fulfilled', 8.00, 2],
  ];

  for (const o of orders) {
    await pool.request()
      .input('id', sql.NVarChar, o[0])
      .input('name', sql.NVarChar, o[1])
      .input('email', sql.NVarChar, o[2])
      .input('store', sql.NVarChar, o[3])
      .input('status', sql.NVarChar, o[4])
      .input('total', sql.Decimal(10, 2), o[5])
      .input('items', sql.Int, o[6])
      .query(`INSERT INTO orders (id, customer_name, customer_email, store, status, total_amount, item_count)
              VALUES (@id, @name, @email, @store, @status, @total, @items)`);
  }

  const orderItems: OrderItemSeed[] = [
    ['ORD-10001', 'PM-TEE-BLK-M', 'Primark Essential Tee - Black (M)', 3, 4.00, 12.00],
    ['ORD-10002', 'PM-JNS-BLU-32', 'Primark Slim Fit Jeans - Blue (32)', 1, 15.00, 15.00],
    ['ORD-10002', 'PM-BLT-BRN-M', 'Leather Belt - Brown (M)', 1, 6.00, 6.00],
    ['ORD-10003', 'PM-DRS-FLR-S', 'Floral Summer Dress (S)', 1, 18.00, 18.00],
    ['ORD-10004', 'PM-SNK-WHT-42', 'White Canvas Sneakers (42)', 1, 10.00, 10.00],
    ['ORD-10004', 'PM-SCK-MIX-5', 'Sock Multi-Pack (5)', 2, 3.50, 7.00],
    ['ORD-10005', 'PM-BAG-TTE-BLK', 'Canvas Tote Bag - Black', 1, 5.00, 5.00],
    ['ORD-10005', 'PM-COS-LIP-RED', 'PS... Matte Lipstick - Red', 1, 3.00, 3.00],
  ];

  for (const item of orderItems) {
    await pool.request()
      .input('oid', sql.NVarChar, item[0])
      .input('sku', sql.NVarChar, item[1])
      .input('name', sql.NVarChar, item[2])
      .input('qty', sql.Int, item[3])
      .input('price', sql.Decimal(10, 2), item[4])
      .input('total', sql.Decimal(10, 2), item[5])
      .query(`INSERT INTO order_items (order_id, sku, product_name, quantity, unit_price, line_total)
              VALUES (@oid, @sku, @name, @qty, @price, @total)`);
  }

  console.log('Seeded: 12 inventory items, 5 orders, 8 order items');
}
