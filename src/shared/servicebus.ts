import { ServiceBusClient, ServiceBusSender, ServiceBusReceiver } from '@azure/service-bus';
import type { ServiceBusOrderEvent, ServiceBusConnectionStatus, PublishResult } from './types';

let sbClient: ServiceBusClient | null = null;
let sender: ServiceBusSender | null = null;

function getClient(): ServiceBusClient | null {
  if (!sbClient) {
    const connectionString = process.env.SERVICEBUS_CONNECTION_STRING;
    if (!connectionString) {
      console.warn('SERVICEBUS_CONNECTION_STRING not set — Service Bus disabled');
      return null;
    }
    sbClient = new ServiceBusClient(connectionString);
  }
  return sbClient;
}

export async function publishOrderEvent(orderEvent: ServiceBusOrderEvent): Promise<PublishResult> {
  const client = getClient();
  if (!client) return { sent: false, reason: 'Service Bus not configured' };

  if (!sender) {
    sender = client.createSender('orders-queue');
  }

  await sender.sendMessages({
    body: orderEvent,
    contentType: 'application/json',
    subject: orderEvent.eventType,
    applicationProperties: {
      orderId: orderEvent.orderId,
      eventType: orderEvent.eventType,
    },
  });

  console.log(`Published event: ${orderEvent.eventType} for order ${orderEvent.orderId}`);
  return { sent: true };
}

export type OrderEventHandler = (event: ServiceBusOrderEvent) => Promise<void>;

export async function startOrderConsumer(onMessage: OrderEventHandler): Promise<ServiceBusReceiver | null> {
  const client = getClient();
  if (!client) {
    console.warn('Service Bus not configured — consumer not started');
    return null;
  }

  const receiver = client.createReceiver('orders-queue');

  receiver.subscribe({
    processMessage: async (message) => {
      console.log(`Received event: ${message.subject} for order ${(message.body as ServiceBusOrderEvent)?.orderId}`);
      await onMessage(message.body as ServiceBusOrderEvent);
    },
    processError: async (args) => {
      console.error(`Service Bus error: ${args.error.message}`);
    },
  });

  console.log('Order event consumer started on queue: orders-queue');
  return receiver;
}

export async function checkConnection(): Promise<ServiceBusConnectionStatus> {
  try {
    const client = getClient();
    if (!client) return { connected: false, reason: 'Not configured' };
    const receiver = client.createReceiver('orders-queue');
    await receiver.close();
    return { connected: true };
  } catch (error) {
    const err = error as Error;
    return { connected: false, error: err.message };
  }
}
