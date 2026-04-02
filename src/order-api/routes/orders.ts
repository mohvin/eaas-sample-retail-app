import { Router, Request, Response } from 'express';
import { getPool, sql } from '../../shared/db';
import { publishOrderEvent } from '../../shared/servicebus';
import type {
  Order,
  OrderItem,
  OrderCreateInput,
  OrderWithItems,
  OrderSummary,
  PopulatedOrderItem,
  InventoryItem,
  StatusCount,
  OrderStatus,
} from '../../shared/types';
import { VALID_ORDER_STATUSES } from '../../shared/types';

const router = Router();

function generateOrderId(): string {
  const num = Math.floor(10000 + Math.random() * 90000);
  return `ORD-${num}`;
}

// GET /api/orders — list orders with optional filters
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const pool = await getPool();
    const status = req.query.status as string | undefined;
    const limit = parseInt(req.query.limit as string || '50', 10);
    const offset = parseInt(req.query.offset as string || '0', 10);

    const countRequest = pool.request();
    if (status) {
      countRequest.input('status', sql.NVarChar, status);
    }
    const countResult = await countRequest.query(
      `SELECT COUNT(*) as total FROM orders ${status ? 'WHERE status = @status' : ''}`
    );
    const total = (countResult.recordset[0] as { total: number }).total;

    const dataRequest = pool.request();
    dataRequest.input('limit', sql.Int, limit);
    dataRequest.input('offset', sql.Int, offset);
    if (status) {
      dataRequest.input('status', sql.NVarChar, status);
    }
    const result = await dataRequest.query(
      `SELECT * FROM orders ${status ? 'WHERE status = @status' : ''}
       ORDER BY created_at DESC
       OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`
    );

    res.json({
      orders: result.recordset as Order[],
      total,
      limit,
      offset,
    });
  } catch (err) {
    const error = err as Error;
    console.error('GET /api/orders error:', error.message);
    res.status(500).json({ error: 'Failed to fetch orders', details: error.message });
  }
});

// GET /api/orders/stats/summary
router.get('/stats/summary', async (_req: Request, res: Response): Promise<void> => {
  try {
    const pool = await getPool();

    const totals = await pool.request().query(`
      SELECT
        COUNT(*) as totalOrders,
        ISNULL(SUM(total_amount), 0) as totalRevenue,
        ISNULL(AVG(total_amount), 0) as avgOrderValue
      FROM orders WHERE status != 'cancelled'
    `);

    const byStatus = await pool.request().query(`
      SELECT status, COUNT(*) as count
      FROM orders
      GROUP BY status
    `);

    const today = await pool.request().query(`
      SELECT COUNT(*) as ordersToday
      FROM orders
      WHERE CAST(created_at AS DATE) = CAST(GETDATE() AS DATE)
    `);

    const summary: OrderSummary = {
      totalOrders: (totals.recordset[0] as { totalOrders: number }).totalOrders,
      totalRevenue: (totals.recordset[0] as { totalRevenue: number }).totalRevenue,
      avgOrderValue: (totals.recordset[0] as { avgOrderValue: number }).avgOrderValue,
      ordersToday: (today.recordset[0] as { ordersToday: number }).ordersToday,
      byStatus: byStatus.recordset as StatusCount[],
    };

    res.json(summary);
  } catch (err) {
    const error = err as Error;
    console.error('GET /api/orders/stats/summary error:', error.message);
    res.status(500).json({ error: 'Failed to fetch order stats', details: error.message });
  }
});

// GET /api/orders/:id — single order with items
router.get('/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const pool = await getPool();

    const orderResult = await pool.request()
      .input('id', sql.NVarChar, req.params.id)
      .query('SELECT * FROM orders WHERE id = @id');

    if (orderResult.recordset.length === 0) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const itemsResult = await pool.request()
      .input('id', sql.NVarChar, req.params.id)
      .query('SELECT * FROM order_items WHERE order_id = @id ORDER BY created_at');

    const order: OrderWithItems = {
      ...(orderResult.recordset[0] as Order),
      items: itemsResult.recordset as OrderItem[],
    };

    res.json(order);
  } catch (err) {
    const error = err as Error;
    console.error(`GET /api/orders/${req.params.id} error:`, error.message);
    res.status(500).json({ error: 'Failed to fetch order', details: error.message });
  }
});

// POST /api/orders — create new order
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const input = req.body as OrderCreateInput;

    if (!input.customer_name || !input.store || !input.items || !input.items.length) {
      res.status(400).json({ error: 'customer_name, store, and items are required' });
      return;
    }

    const pool = await getPool();
    const orderId = generateOrderId();
    const populatedItems: PopulatedOrderItem[] = [];

    // Validate items exist in inventory and have sufficient stock
    for (const item of input.items) {
      const inv = await pool.request()
        .input('sku', sql.NVarChar, item.sku)
        .query('SELECT sku, product_name, unit_price, stock_quantity FROM inventory WHERE sku = @sku');

      if (inv.recordset.length === 0) {
        res.status(400).json({ error: `Product not found: ${item.sku}` });
        return;
      }

      const product = inv.recordset[0] as Pick<InventoryItem, 'sku' | 'product_name' | 'unit_price' | 'stock_quantity'>;
      if (product.stock_quantity < item.quantity) {
        res.status(400).json({
          error: `Insufficient stock for ${product.product_name}: requested ${item.quantity}, available ${product.stock_quantity}`,
        });
        return;
      }

      populatedItems.push({
        sku: item.sku,
        quantity: item.quantity,
        product_name: product.product_name,
        unit_price: product.unit_price,
        line_total: product.unit_price * item.quantity,
      });
    }

    const totalAmount = populatedItems.reduce((sum, i) => sum + i.line_total, 0);
    const itemCount = populatedItems.reduce((sum, i) => sum + i.quantity, 0);

    // Create order
    await pool.request()
      .input('id', sql.NVarChar, orderId)
      .input('name', sql.NVarChar, input.customer_name)
      .input('email', sql.NVarChar, input.customer_email || null)
      .input('store', sql.NVarChar, input.store)
      .input('notes', sql.NVarChar, input.notes || null)
      .input('total', sql.Decimal(10, 2), totalAmount)
      .input('items', sql.Int, itemCount)
      .query(`INSERT INTO orders (id, customer_name, customer_email, store, notes, total_amount, item_count)
              VALUES (@id, @name, @email, @store, @notes, @total, @items)`);

    // Create order items and update inventory
    for (const item of populatedItems) {
      await pool.request()
        .input('oid', sql.NVarChar, orderId)
        .input('sku', sql.NVarChar, item.sku)
        .input('name', sql.NVarChar, item.product_name)
        .input('qty', sql.Int, item.quantity)
        .input('price', sql.Decimal(10, 2), item.unit_price)
        .input('total', sql.Decimal(10, 2), item.line_total)
        .query(`INSERT INTO order_items (order_id, sku, product_name, quantity, unit_price, line_total)
                VALUES (@oid, @sku, @name, @qty, @price, @total)`);

      // Decrement stock
      const stockResult = await pool.request()
        .input('sku', sql.NVarChar, item.sku)
        .query('SELECT stock_quantity FROM inventory WHERE sku = @sku');

      const previousQty = (stockResult.recordset[0] as { stock_quantity: number }).stock_quantity;
      const newQty = previousQty - item.quantity;

      await pool.request()
        .input('sku', sql.NVarChar, item.sku)
        .input('qty', sql.Int, newQty)
        .query('UPDATE inventory SET stock_quantity = @qty, updated_at = GETDATE() WHERE sku = @sku');

      // Record stock event
      await pool.request()
        .input('sku', sql.NVarChar, item.sku)
        .input('type', sql.NVarChar, 'order_placed')
        .input('change', sql.Int, -item.quantity)
        .input('prev', sql.Int, previousQty)
        .input('new', sql.Int, newQty)
        .input('ref', sql.NVarChar, orderId)
        .query(`INSERT INTO stock_events (sku, event_type, quantity_change, previous_quantity, new_quantity, reference_id)
                VALUES (@sku, @type, @change, @prev, @new, @ref)`);
    }

    // Publish to Service Bus
    await publishOrderEvent({
      eventType: 'order.created',
      orderId,
      items: populatedItems.map(i => ({ sku: i.sku, quantity: i.quantity })),
      total: totalAmount,
      timestamp: new Date().toISOString(),
    });

    // Return created order
    const created = await pool.request()
      .input('id', sql.NVarChar, orderId)
      .query('SELECT * FROM orders WHERE id = @id');

    const response: OrderWithItems = {
      ...(created.recordset[0] as Order),
      items: populatedItems,
    };

    res.status(201).json(response);
  } catch (err) {
    const error = err as Error;
    console.error('POST /api/orders error:', error.message);
    res.status(500).json({ error: 'Failed to create order', details: error.message });
  }
});

// PUT /api/orders/:id/status — update order status
router.put('/:id/status', async (req: Request, res: Response): Promise<void> => {
  try {
    const { status } = req.body as { status: string };

    if (!status || !VALID_ORDER_STATUSES.includes(status as OrderStatus)) {
      res.status(400).json({ error: `Invalid status. Must be one of: ${VALID_ORDER_STATUSES.join(', ')}` });
      return;
    }

    const newStatus = status as OrderStatus;
    const pool = await getPool();

    const existing = await pool.request()
      .input('id', sql.NVarChar, req.params.id)
      .query('SELECT * FROM orders WHERE id = @id');

    if (existing.recordset.length === 0) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const previousStatus = (existing.recordset[0] as Order).status;

    await pool.request()
      .input('id', sql.NVarChar, req.params.id)
      .input('status', sql.NVarChar, newStatus)
      .query('UPDATE orders SET status = @status, updated_at = GETDATE() WHERE id = @id');

    // If cancelling, restore inventory
    if (newStatus === 'cancelled' && previousStatus !== 'cancelled') {
      const items = await pool.request()
        .input('id', sql.NVarChar, req.params.id)
        .query('SELECT * FROM order_items WHERE order_id = @id');

      for (const item of items.recordset as OrderItem[]) {
        const stockResult = await pool.request()
          .input('sku', sql.NVarChar, item.sku)
          .query('SELECT stock_quantity FROM inventory WHERE sku = @sku');

        if (stockResult.recordset.length > 0) {
          const previousQty = (stockResult.recordset[0] as { stock_quantity: number }).stock_quantity;
          const restoredQty = previousQty + item.quantity;

          await pool.request()
            .input('sku', sql.NVarChar, item.sku)
            .input('qty', sql.Int, restoredQty)
            .query('UPDATE inventory SET stock_quantity = @qty, updated_at = GETDATE() WHERE sku = @sku');

          await pool.request()
            .input('sku', sql.NVarChar, item.sku)
            .input('type', sql.NVarChar, 'stock_adjusted')
            .input('change', sql.Int, item.quantity)
            .input('prev', sql.Int, previousQty)
            .input('new', sql.Int, restoredQty)
            .input('ref', sql.NVarChar, req.params.id)
            .query(`INSERT INTO stock_events (sku, event_type, quantity_change, previous_quantity, new_quantity, reference_id)
                    VALUES (@sku, @type, @change, @prev, @new, @ref)`);
        }
      }
    }

    const paramId = req.params.id as string;
    await publishOrderEvent({
      eventType: newStatus === 'cancelled' ? 'order.cancelled' : 'order.updated',
      orderId: paramId,
      previousStatus,
      newStatus,
      timestamp: new Date().toISOString(),
    });

    const updated = await pool.request()
      .input('id', sql.NVarChar, req.params.id)
      .query('SELECT * FROM orders WHERE id = @id');

    res.json(updated.recordset[0] as Order);
  } catch (err) {
    const error = err as Error;
    console.error(`PUT /api/orders/${req.params.id}/status error:`, error.message);
    res.status(500).json({ error: 'Failed to update order status', details: error.message });
  }
});

// DELETE /api/orders/:id — soft delete (cancel)
router.delete('/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const pool = await getPool();

    const existing = await pool.request()
      .input('id', sql.NVarChar, req.params.id)
      .query('SELECT * FROM orders WHERE id = @id');

    if (existing.recordset.length === 0) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if ((existing.recordset[0] as Order).status === 'cancelled') {
      res.status(400).json({ error: 'Order is already cancelled' });
      return;
    }

    // Restore inventory
    const items = await pool.request()
      .input('id', sql.NVarChar, req.params.id)
      .query('SELECT * FROM order_items WHERE order_id = @id');

    for (const item of items.recordset as OrderItem[]) {
      const stockResult = await pool.request()
        .input('sku', sql.NVarChar, item.sku)
        .query('SELECT stock_quantity FROM inventory WHERE sku = @sku');

      if (stockResult.recordset.length > 0) {
        const previousQty = (stockResult.recordset[0] as { stock_quantity: number }).stock_quantity;
        const restoredQty = previousQty + item.quantity;

        await pool.request()
          .input('sku', sql.NVarChar, item.sku)
          .input('qty', sql.Int, restoredQty)
          .query('UPDATE inventory SET stock_quantity = @qty, updated_at = GETDATE() WHERE sku = @sku');

        await pool.request()
          .input('sku', sql.NVarChar, item.sku)
          .input('type', sql.NVarChar, 'stock_adjusted')
          .input('change', sql.Int, item.quantity)
          .input('prev', sql.Int, previousQty)
          .input('new', sql.Int, restoredQty)
          .input('ref', sql.NVarChar, req.params.id)
          .query(`INSERT INTO stock_events (sku, event_type, quantity_change, previous_quantity, new_quantity, reference_id)
                  VALUES (@sku, @type, @change, @prev, @new, @ref)`);
      }
    }

    await pool.request()
      .input('id', sql.NVarChar, req.params.id)
      .query("UPDATE orders SET status = 'cancelled', updated_at = GETDATE() WHERE id = @id");

    const deleteParamId = req.params.id as string;
    await publishOrderEvent({
      eventType: 'order.cancelled',
      orderId: deleteParamId,
      timestamp: new Date().toISOString(),
    });

    res.json({ message: 'Order cancelled', orderId: deleteParamId });
  } catch (err) {
    const error = err as Error;
    console.error(`DELETE /api/orders/${req.params.id} error:`, error.message);
    res.status(500).json({ error: 'Failed to cancel order', details: error.message });
  }
});

// GET /api/orders/stats/top-products — returns top selling products
router.get('/stats/top-products', async (_req: Request, res: Response): Promise<void> => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT TOP 5
        oi.sku, oi.product_name,
        SUM(oi.quantity) as total_sold,
        SUM(oi.line_total) as total_revenue
      FROM order_items oi
      INNER JOIN orders o ON o.id = oi.order_id
      WHERE o.status != 'cancelled'
      GROUP BY oi.sku, oi.product_name
      ORDER BY total_sold DESC
    `);
    res.json({ success: true, data: result.recordset });
  } catch (err) {
    const error = err as Error;
    console.error('GET /api/orders/stats/top-products error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
