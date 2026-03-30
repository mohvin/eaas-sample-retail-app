# Primark Retail Application — EaaS Sample

A production-quality sample retail application built in **TypeScript** for deployment by the EaaS Platform into Azure environments. Connects to real Azure resources provisioned by Terraform.

## Architecture

```
  ┌─────────────┐     ┌──────────────┐     ┌──────────────┐
  │   Retail UI  │────▶│  Order API   │────▶│ Azure SQL DB │
  │  (Browser)   │     │  (Express)   │     │  (Terraform) │
  └─────────────┘     └──────┬───────┘     └──────────────┘
                             │
                     ┌───────▼────────┐
                     │ Azure Service  │
                     │   Bus Queue    │
                     └───────┬────────┘
                             │
                     ┌───────▼────────┐     ┌──────────────┐
                     │ Inventory API  │────▶│ Azure SQL DB │
                     │  (Express)     │     │  (same DB)   │
                     └────────────────┘     └──────────────┘
```

## Tech Stack

- **Runtime**: Node.js with TypeScript (strict mode, zero `any` types)
- **Framework**: Express 4
- **Database**: Azure SQL Database via `mssql`
- **Messaging**: Azure Service Bus via `@azure/service-bus`
- **Telemetry**: Azure Application Insights
- **Testing**: Playwright
- **Build**: `tsx` for development, `tsc` for production builds

## Azure Resources (provisioned by Terraform)

| Resource | Purpose |
|----------|---------|
| Azure SQL Database | Persistent order and inventory data |
| Azure Service Bus | Event-driven order processing |
| Application Insights | Telemetry and monitoring |
| App Service (x2) | Hosting Order API and Inventory API |

## Quick Start

### Prerequisites

- Node.js 18+
- Azure SQL Database (or local SQL Server)
- Azure Service Bus namespace (optional for local dev)

### Local Development

```bash
# Install dependencies
npm install

# Copy environment template
cp .env.example .env
# Edit .env with your database credentials

# Run database migrations and seed data
npm run migrate
npm run seed

# Start both services
npm start

# Or start individually
npm run start:order      # Port 3001
npm run start:inventory  # Port 3002
```

### Build

```bash
npm run build   # Compiles TypeScript to dist/
```

### Run Tests

```bash
# Install Playwright browsers
npx playwright install

# Run all tests against deployed URLs
ORDER_API_URL=https://app-{env}-order-api.azurewebsites.net \
INVENTORY_API_URL=https://app-{env}-inventory-api.azurewebsites.net \
npm test

# Run specific test suites
npm run test:api    # 12 API endpoint tests
npm run test:ui     # 8 UI rendering tests
npm run test:flow   # 6 end-to-end business flow tests
```

## API Reference

### Order API (port 3001)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check with dependency status |
| GET | `/api/orders` | List orders (?status=, ?limit=, ?offset=) |
| GET | `/api/orders/:id` | Get order with items |
| POST | `/api/orders` | Create order (validates stock, decrements inventory) |
| PUT | `/api/orders/:id/status` | Update order status |
| DELETE | `/api/orders/:id` | Cancel order (restores inventory) |
| GET | `/api/orders/stats/summary` | Order statistics |

### Inventory API (port 3002)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check with dependency status |
| GET | `/api/inventory` | List inventory (?category=, ?lowStock=true) |
| GET | `/api/inventory/:sku` | Get item with stock events |
| PUT | `/api/inventory/:sku/stock` | Update stock quantity |
| GET | `/api/inventory/low-stock` | Items below reorder level |
| GET | `/api/inventory/stats/summary` | Inventory statistics |

## Environment Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `SQL_SERVER` | Azure SQL server hostname | `sql-dev.database.windows.net` |
| `SQL_DATABASE` | Database name | `db-dev-retail` |
| `SQL_USER` | Database username | `eaasadmin` |
| `SQL_PASSWORD` | Database password | from Terraform |
| `SERVICEBUS_CONNECTION_STRING` | Service Bus connection | from Terraform |
| `APPINSIGHTS_INSTRUMENTATIONKEY` | App Insights key | from Terraform |
| `ENVIRONMENT` | Environment name | `dev`, `staging`, `prod` |
| `PORT` | Server port | `3001` |

## Database Schema

Four tables: `orders`, `order_items`, `inventory`, `stock_events`. Migrations run automatically on startup with `IF NOT EXISTS` checks. Seed data includes 12 Primark products, 5 sample orders, and 8 order items.

## EaaS Platform Deployment

This application is deployed by the EaaS Platform which:
1. Provisions Azure infrastructure via Terraform (SQL, Service Bus, App Insights, App Service)
2. Sets environment variables from Terraform outputs on the App Service
3. Deploys application code to App Service
4. Runs Playwright tests against deployed URLs to verify the deployment

Connection strings and credentials are injected as App Service environment variables — never stored in code.
