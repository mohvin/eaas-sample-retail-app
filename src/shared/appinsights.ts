import appInsights from 'applicationinsights';

export function setup(): void {
  const key = process.env.APPINSIGHTS_INSTRUMENTATIONKEY;
  if (!key) {
    console.warn('APPINSIGHTS_INSTRUMENTATIONKEY not set — telemetry disabled');
    return;
  }

  appInsights.setup(key)
    .setAutoCollectRequests(true)
    .setAutoCollectPerformance(true, true)
    .setAutoCollectExceptions(true)
    .setAutoCollectDependencies(true)
    .start();

  console.log('Application Insights initialized');
}
