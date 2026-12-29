import { OrderStatus, Prisma } from "@prisma/client";
import type { OrderItem, OrderType, PaymentMethod } from "@prisma/client";
import { AppError } from "../lib/app-error";
import { calculateBalance } from "../lib/order-balance";
import { prisma } from "../lib/prisma";

type NewOrder = {
  type: OrderType;
  table?: number | null;
  name?: string | null;
  clientId?: string | null;
};

type HistoryFilters = {
  status?: OrderStatus;
  type?: OrderType;
  limit: number;
  offset: number;
};

const orderDetails = {
  items: { include: { product: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
  payments: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
} satisfies Prisma.OrderInclude;

type OrderDetails = Prisma.OrderGetPayload<{ include: typeof orderDetails }>;

function summarize(order: OrderDetails) {
  const { total, paid, remaining } = calculateBalance(order.items, order.payments);
  return {
    ...order,
    payments: order.payments.map((payment) => ({ ...payment, amount: payment.amount.toFixed(2) })),
    total: total.toNumber(),
    paid: paid.toNumber(),
    remaining: remaining.toNumber(),
  };
}

function readOrder(db: Prisma.TransactionClient, id: string) {
  return db.order.findUniqueOrThrow({ where: { id }, include: orderDetails });
}

function withOpenOrder<T>(id: string, change: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    // Every order mutation locks the same row before checking status or balance.
    const [order] = await tx.$queryRaw<Array<{ status: OrderStatus }>>`
      SELECT "status"::text AS "status" FROM "orders" WHERE "id" = ${id} FOR UPDATE
    `;
    if (!order) throw new AppError(404, "Comanda não encontrada.");
    if (order.status !== OrderStatus.OPEN) {
      throw new AppError(409, "Somente comandas abertas podem ser alteradas.");
    }
    return change(tx);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export function createOrder({ clientId, ...data }: NewOrder) {
  return prisma.order.create({
    data: { ...data, client: clientId ? { connect: { id: clientId } } : undefined },
  });
}

export async function getOrders({ status, type, limit, offset }: HistoryFilters) {
  const orders = await prisma.$transaction((tx) => tx.order.findMany({
    where: { status, type },
    include: orderDetails,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
    skip: offset,
  }), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

  return orders.map(summarize);
}

export async function getOrderDetails(id: string) {
  const order = await prisma.$transaction((tx) => readOrder(tx, id), {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
  });
  return summarize(order);
}

export function addItem({ orderId, productId, amount }: { orderId: string; productId: string; amount: number }) {
  return withOpenOrder(orderId, async (tx) => {
    const product = await tx.product.findUnique({ where: { id: productId }, select: { price: true } });
    if (!product) throw new AppError(404, "Produto não encontrado.");
    if (!Number.isFinite(product.price) || product.price <= 0) {
      throw new AppError(409, "Corrija o preço do produto antes de adicioná-lo à comanda.");
    }

    return tx.orderItem.create({ data: { orderId, productId, amount, unitPrice: product.price } });
  });
}

async function changeItem(id: string, change: (tx: Prisma.TransactionClient) => Promise<OrderItem>) {
  const { orderId } = await prisma.orderItem.findUniqueOrThrow({ where: { id }, select: { orderId: true } });

  return withOpenOrder(orderId, async (tx) => {
    const item = await change(tx);
    const order = await readOrder(tx, orderId);
    const { paid, remaining } = calculateBalance(order.items, order.payments);
    if (paid.gt(0) && remaining.lt(0)) {
      throw new AppError(409, "A alteração deixaria a comanda com total inferior ao valor já pago.");
    }
    return item;
  });
}

export function updateItem(id: string, amount: number) {
  return changeItem(id, (tx) => tx.orderItem.update({ where: { id }, data: { amount } }));
}

export function removeItem(id: string) {
  return changeItem(id, (tx) => tx.orderItem.delete({ where: { id } }));
}

export function addPayment(id: string, data: { amount: number; method: PaymentMethod }) {
  return withOpenOrder(id, async (tx) => {
    const order = await readOrder(tx, id);
    const { remaining } = calculateBalance(order.items, order.payments);
    const amount = new Prisma.Decimal(data.amount);
    if (amount.gt(remaining)) {
      throw new AppError(409, "O pagamento excede o saldo da comanda.");
    }

    const payment = await tx.payment.create({ data: { orderId: id, method: data.method, amount } });
    return summarize({ ...order, payments: [...order.payments, payment] });
  });
}

export function finishOrder(id: string) {
  return withOpenOrder(id, async (tx) => {
    const order = await readOrder(tx, id);
    const { remaining } = calculateBalance(order.items, order.payments);
    if (!remaining.isZero()) {
      throw new AppError(409, "A comanda só pode ser fechada com saldo zero.");
    }

    const closed = await tx.order.update({
      where: { id },
      data: { status: OrderStatus.CLOSED, closedAt: new Date() },
    });
    return summarize({ ...order, ...closed });
  });
}

export function cancelOrder(id: string, cancelReason?: string) {
  return withOpenOrder(id, async (tx) => {
    const order = await tx.order.update({
      where: { id },
      data: { status: OrderStatus.CANCELED, canceledAt: new Date(), cancelReason },
      include: orderDetails,
    });
    return summarize(order);
  });
}
