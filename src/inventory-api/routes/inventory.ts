import { Router, Request, Response } from 'express';
import { getPool, sql } from '../../shared/db';
import type {
  InventoryItem,
  InventoryItemWithEvents,
  InventorySummary,
  StockEvent,
  StockUpdateInput,
  CategorySummary,
} from '../../shared/types';

const router = Router();

// GET /api/inventory — list all inventory
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const pool = await getPool();
    const category = req.query.category as string | undefined;
    const lowStock = req.query.lowStock as string | undefined;

    const request = pool.request();
    const where: string[] = [];

    if (category) {
      where.push('category = @category');
      request.input('category', sql.NVarChar, category);
    }
    if (lowStock === 'true') {
      where.push('stock_quantity < reorder_level');
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const result = await request.query(`SELECT * FROM inventory ${whereClause} ORDER BY product_name`);

    res.json({
      inventory: result.recordset as InventoryItem[],
      total: result.recordset.length,
    });
  } catch (err) {
    const error = err as Error;
    console.error('GET /api/inventory error:', error.message);
    res.status(500).json({ error: 'Failed to fetch inventory', details: error.message });
  }
});

// GET /api/inventory/stats/summary
router.get('/stats/summary', async (_req: Request, res: Response): Promise<void> => {
  try {
    const pool = await getPool();

    const totals = await pool.request().query(`
      SELECT
        COUNT(*) as totalItems,
        ISNULL(SUM(stock_quantity * unit_price), 0) as totalStockValue,
        ISNULL(SUM(stock_quantity), 0) as totalUnits
      FROM inventory
    `);

    const lowStock = await pool.request().query(`
      SELECT COUNT(*) as lowStockCount
      FROM inventory
      WHERE stock_quantity < reorder_level
    `);

    const categories = await pool.request().query(`
      SELECT category, COUNT(*) as itemCount, SUM(stock_quantity) as totalStock
      FROM inventory
      GROUP BY category
      ORDER BY category
    `);

    const summary: InventorySummary = {
      totalItems: (totals.recordset[0] as { totalItems: number }).totalItems,
      totalStockValue: (totals.recordset[0] as { totalStockValue: number }).totalStockValue,
      totalUnits: (totals.recordset[0] as { totalUnits: number }).totalUnits,
      lowStockCount: (lowStock.recordset[0] as { lowStockCount: number }).lowStockCount,
      categories: categories.recordset as CategorySummary[],
    };

    res.json(summary);
  } catch (err) {
    const error = err as Error;
    console.error('GET /api/inventory/stats/summary error:', error.message);
    res.status(500).json({ error: 'Failed to fetch inventory stats', details: error.message });
  }
});

// GET /api/inventory/low-stock — items below reorder level
router.get('/low-stock', async (_req: Request, res: Response): Promise<void> => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT * FROM inventory
      WHERE stock_quantity < reorder_level
      ORDER BY (CAST(stock_quantity AS FLOAT) / CAST(reorder_level AS FLOAT)) ASC
    `);

    res.json({
      inventory: result.recordset as InventoryItem[],
      total: result.recordset.length,
    });
  } catch (err) {
    const error = err as Error;
    console.error('GET /api/inventory/low-stock error:', error.message);
    res.status(500).json({ error: 'Failed to fetch low stock items', details: error.message });
  }
});

// GET /api/inventory/:sku — single item with stock events
router.get('/:sku', async (req: Request, res: Response): Promise<void> => {
  try {
    const pool = await getPool();

    const itemResult = await pool.request()
      .input('sku', sql.NVarChar, req.params.sku)
      .query('SELECT * FROM inventory WHERE sku = @sku');

    if (itemResult.recordset.length === 0) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const events = await pool.request()
      .input('sku', sql.NVarChar, req.params.sku)
      .query('SELECT TOP 20 * FROM stock_events WHERE sku = @sku ORDER BY created_at DESC');

    const response: InventoryItemWithEvents = {
      ...(itemResult.recordset[0] as InventoryItem),
      stockEvents: events.recordset as StockEvent[],
    };

    res.json(response);
  } catch (err) {
    const error = err as Error;
    console.error(`GET /api/inventory/${req.params.sku} error:`, error.message);
    res.status(500).json({ error: 'Failed to fetch product', details: error.message });
  }
});

// PUT /api/inventory/:sku/stock — update stock quantity
router.put('/:sku/stock', async (req: Request, res: Response): Promise<void> => {
  try {
    const input = req.body as StockUpdateInput;

    if (input.quantity === undefined || typeof input.quantity !== 'number') {
      res.status(400).json({ error: 'quantity (number) is required' });
      return;
    }

    const pool = await getPool();

    const current = await pool.request()
      .input('sku', sql.NVarChar, req.params.sku)
      .query('SELECT * FROM inventory WHERE sku = @sku');

    if (current.recordset.length === 0) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const previousQty = (current.recordset[0] as InventoryItem).stock_quantity;
    const newQty = input.quantity;
    const change = newQty - previousQty;
    const eventType = input.event_type || 'stock_adjusted';

    await pool.request()
      .input('sku', sql.NVarChar, req.params.sku)
      .input('qty', sql.Int, newQty)
      .query('UPDATE inventory SET stock_quantity = @qty, updated_at = GETDATE(), last_restocked = GETDATE() WHERE sku = @sku');

    await pool.request()
      .input('sku', sql.NVarChar, req.params.sku)
      .input('type', sql.NVarChar, eventType)
      .input('change', sql.Int, change)
      .input('prev', sql.Int, previousQty)
      .input('new', sql.Int, newQty)
      .input('ref', sql.NVarChar, input.reference_id || null)
      .query(`INSERT INTO stock_events (sku, event_type, quantity_change, previous_quantity, new_quantity, reference_id)
              VALUES (@sku, @type, @change, @prev, @new, @ref)`);

    const updated = await pool.request()
      .input('sku', sql.NVarChar, req.params.sku)
      .query('SELECT * FROM inventory WHERE sku = @sku');

    res.json(updated.recordset[0] as InventoryItem);
  } catch (err) {
    const error = err as Error;
    console.error(`PUT /api/inventory/${req.params.sku}/stock error:`, error.message);
    res.status(500).json({ error: 'Failed to update stock', details: error.message });
  }
});

export default router;
