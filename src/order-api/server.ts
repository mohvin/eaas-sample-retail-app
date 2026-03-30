import { setup } from '../shared/appinsights';
setup();

import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import path from 'path';
import { runMigrations, seedData } from '../shared/migrations';
import ordersRouter from './routes/orders';
import healthRouter from './routes/health';
import inventoryRouter from '../inventory-api/routes/inventory';

const app = express();
const PORT = parseInt(process.env.PORT || '3001', 10);

app.use(cors());
app.use(morgan('short'));
app.use(express.json());

app.use(express.static(path.join(__dirname, '..', 'order-api', 'public')));

app.use('/api/orders', ordersRouter);
app.use('/api/health', healthRouter);
app.use('/api/inventory', inventoryRouter);

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'order-api', 'public', 'index.html'));
});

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

  app.listen(PORT, () => {
    console.log(`Order API running on port ${PORT}`);
    console.log(`Environment: ${process.env.ENVIRONMENT || 'local'}`);
  });
}

start();
