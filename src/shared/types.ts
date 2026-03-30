// ── Order Types ──────────────────────────────────────────────────────────────

export type OrderStatus = 'pending' | 'processing' | 'shipped' | 'fulfilled' | 'cancelled';

export const VALID_ORDER_STATUSES: OrderStatus[] = [
  'pending', 'processing', 'shipped', 'fulfilled', 'cancelled',
];

export interface Order {
  id: string;
  customer_name: string;
  customer_email: string | null;
  store: string;
  status: OrderStatus;
  total_amount: number;
  item_count: number;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface OrderItem {
  id: number;
  order_id: string;
  sku: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  created_at: Date;
}

export interface OrderItemInput {
  sku: string;
  quantity: number;
}

export interface PopulatedOrderItem extends OrderItemInput {
  product_name: string;
  unit_price: number;
  line_total: number;
}

export interface OrderCreateInput {
  customer_name: string;
  customer_email?: string;
  store: string;
  notes?: string;
  items: OrderItemInput[];
}

export interface OrderWithItems extends Order {
  items: OrderItem[] | PopulatedOrderItem[];
}

export interface OrderSummary {
  totalOrders: number;
  totalRevenue: number;
  avgOrderValue: number;
  ordersToday: number;
  byStatus: StatusCount[];
}

export interface StatusCount {
  status: string;
  count: number;
}

// ── Inventory Types ──────────────────────────────────────────────────────────

export interface InventoryItem {
  sku: string;
  product_name: string;
  category: string;
  unit_price: number;
  stock_quantity: number;
  reorder_level: number;
  warehouse: string | null;
  last_restocked: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface InventoryItemWithEvents extends InventoryItem {
  stockEvents: StockEvent[];
}

export type StockEventType = 'order_placed' | 'stock_adjusted' | 'restocked';

export interface StockEvent {
  id: number;
  sku: string;
  event_type: StockEventType;
  quantity_change: number;
  previous_quantity: number;
  new_quantity: number;
  reference_id: string | null;
  created_at: Date;
}

export interface StockUpdateInput {
  quantity: number;
  event_type?: StockEventType;
  reference_id?: string;
}

export interface InventorySummary {
  totalItems: number;
  totalStockValue: number;
  totalUnits: number;
  lowStockCount: number;
  categories: CategorySummary[];
}

export interface CategorySummary {
  category: string;
  itemCount: number;
  totalStock: number;
}

// ── Health Check Types ───────────────────────────────────────────────────────

export interface DependencyStatus {
  status: string;
  server?: string;
  latencyMs?: number;
  error?: string;
  reason?: string;
  instrumentationKey?: string;
}

export interface HealthCheckResponse {
  status: 'healthy' | 'unhealthy';
  service: string;
  version: string;
  environment: string;
  uptime: number;
  timestamp: string;
  dependencies: {
    database: DependencyStatus;
    serviceBus: DependencyStatus;
    appInsights: DependencyStatus;
  };
}

// ── Service Bus Types ────────────────────────────────────────────────────────

export interface ServiceBusOrderEvent {
  eventType: 'order.created' | 'order.updated' | 'order.cancelled';
  orderId: string;
  items?: Array<{ sku: string; quantity: number }>;
  total?: number;
  previousStatus?: OrderStatus;
  newStatus?: OrderStatus;
  timestamp: string;
}

// ── API Response Types ───────────────────────────────────────────────────────

export interface ApiResponse<T> {
  data?: T;
  error?: string;
  details?: string;
}

export interface PaginatedResponse<T> {
  orders: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface InventoryListResponse {
  inventory: InventoryItem[];
  total: number;
}

// ── Connection Status Types ──────────────────────────────────────────────────

export interface DbConnectionStatus {
  connected: boolean;
  latencyMs?: number;
  error?: string;
}

export interface ServiceBusConnectionStatus {
  connected: boolean;
  reason?: string;
  error?: string;
}

export interface PublishResult {
  sent: boolean;
  reason?: string;
}
