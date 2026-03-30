import { Router, Request, Response } from 'express';
import { checkConnection as checkDb } from '../../shared/db';
import { checkConnection as checkServiceBus } from '../../shared/servicebus';
import type { HealthCheckResponse } from '../../shared/types';

const router = Router();

router.get('/', async (_req: Request, res: Response): Promise<void> => {
  const [dbStatus, sbStatus] = await Promise.all([
    checkDb(),
    checkServiceBus(),
  ]);

  const aiKey = process.env.APPINSIGHTS_INSTRUMENTATIONKEY;
  const healthy = dbStatus.connected;

  const response: HealthCheckResponse = {
    status: healthy ? 'healthy' : 'unhealthy',
    service: 'inventory-api',
    version: '1.0.0',
    environment: process.env.ENVIRONMENT || 'local',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    dependencies: {
      database: {
        status: dbStatus.connected ? 'connected' : 'disconnected',
        server: process.env.SQL_SERVER || 'not configured',
        ...(dbStatus.latencyMs !== undefined && { latencyMs: dbStatus.latencyMs }),
        ...(dbStatus.error && { error: dbStatus.error }),
      },
      serviceBus: {
        status: sbStatus.connected ? 'connected' : 'disconnected',
        ...(sbStatus.reason && { reason: sbStatus.reason }),
        ...(sbStatus.error && { error: sbStatus.error }),
      },
      appInsights: {
        status: aiKey ? 'configured' : 'not configured',
        ...(aiKey && { instrumentationKey: aiKey.substring(0, 8) + '***' }),
      },
    },
  };

  res.status(healthy ? 200 : 503).json(response);
});

export default router;
