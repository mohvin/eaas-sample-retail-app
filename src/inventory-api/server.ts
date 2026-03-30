import { setup } from '../shared/appinsights';
setup();

import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import { runMigrations, seedData } from '../shared/migrations';
import { startOrderConsumer } from '../shared/servicebus';
import { getPool, sql } from '../shared/db';
import inventoryRouter from './routes/inventory';
import healthRouter from './routes/health';
import type { ServiceBusOrderEvent } from '../shared/types';

const app = express();
const PORT = parseInt(process.env.PORT || '3002', 10);

app.use(cors());
app.use(morgan('short'));
app.use(express.json());

app.use('/api/inventory', inventoryRouter);
app.use('/api/health', healthRouter);

async function handleOrderEvent(event: ServiceBusOrderEvent): Promise<void> {
  try {
    if (event.eventType === 'order.created') {
      console.log(`Processing order event: ${event.orderId}`);
      const pool = await getPool();

      for (const item of event.items || []) {
        const stockResult = await pool.request()
          .input('sku', sql.NVarChar, item.sku)
          .query('SELECT stock_quantity FROM inventory WHERE sku = @sku');

        if (stockResult.recordset.length > 0) {
          const currentQty = (stockResult.recordset[0] as { stock_quantity: number }).stock_quantity;
          await pool.request()
            .input('sku', sql.NVarChar, item.sku)
            .input('type', sql.NVarChar, 'order_placed')
            .input('change', sql.Int, -item.quantity)
            .input('prev', sql.Int, currentQty + item.quantity)
            .input('new', sql.Int, currentQty)
            .input('ref', sql.NVarChar, event.orderId)
            .query(`INSERT INTO stock_events (sku, event_type, quantity_change, previous_quantity, new_quantity, reference_id)
                    VALUES (@sku, @type, @change, @prev, @new, @ref)`);
        }
      }
      console.log(`Order event processed: ${event.orderId}`);
    }
  } catch (err) {
    const error = err as Error;
    console.error('Error processing order event:', error.message);
  }
}

async function start(): Promise<void> {
  try {
    await runMigrations();
    await seedData();
    console.log('Database ready');
  } catch (err) {
    const error = err as Error;
    console.error('Database initialization failed:', error.message);
    console.log('App will start but DB features may not work until connection is available');
  }

  try {
    await startOrderConsumer(handleOrderEvent);
  } catch (err) {
    const error = err as Error;
    console.error('Service Bus consumer failed to start:', error.message);
  }

  app.listen(PORT, () => {
    console.log(`Inventory API running on port ${PORT}`);
    console.log(`Environment: ${process.env.ENVIRONMENT || 'local'}`);
  });
}

start();
