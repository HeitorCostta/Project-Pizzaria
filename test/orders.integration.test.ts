import "dotenv/config";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { startHttpServer } from "./http";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
assert(testDatabaseUrl, "Defina TEST_DATABASE_URL para um banco PostgreSQL dedicado a testes.");

const admin = new PrismaClient({ datasourceUrl: testDatabaseUrl });
const baseTestUrl = new URL(testDatabaseUrl);
const schemaNames: string[] = [];
let http: Awaited<ReturnType<typeof startHttpServer>>;

const idResponse = z.object({ id: z.string() });
const itemResponse = z.object({ id: z.string(), amount: z.number(), unitPrice: z.number() });
const orderResponse = z.object({ id: z.string(), status: z.string(), type: z.string(), table: z.number().nullable() });
const detailsResponse = orderResponse.extend({
  createdAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
  canceledAt: z.iso.datetime().nullable(),
  cancelReason: z.string().nullable(),
  items: z.array(itemResponse),
  payments: z.array(z.object({ method: z.string(), amount: z.string() })),
  total: z.number(),
  paid: z.number(),
  remaining: z.number(),
});
const orderEnvelope = z.object({ order: orderResponse });
const detailsEnvelope = z.object({ order: detailsResponse });

async function createTestSchema() {
  const schema = `pizzaria_test_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(baseTestUrl);
  url.searchParams.set("schema", schema);
  // PostgreSQL identifiers cannot be bound as parameters. The name is generated here.
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  schemaNames.push(schema);
  return url.toString();
}

function runPrisma(databaseUrl: string, ...args: string[]) {
  execFileSync(process.execPath, [require.resolve("prisma"), ...args], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "pipe",
  });
}

before(async () => {
  process.env.DATABASE_URL = await createTestSchema();
  runPrisma(process.env.DATABASE_URL, "migrate", "deploy");
  const { app } = await import("../src/app.js");
  http = await startHttpServer(app);
});

after(async () => {
  try {
    await http?.close();
    const { prisma } = await import("../src/lib/prisma.js");
    await prisma.$disconnect();
    for (const schema of schemaNames) {
      await admin.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
    }
  } finally {
    await admin.$disconnect();
  }
});

async function createOrder(type = "DELIVERY") {
  const body = await http.request("POST", "/orders", 201, { type });
  return orderEnvelope.parse(body).order;
}

async function createProduct(price: number) {
  const newCategory = await http.request("POST", "/categories", 201, { name: randomUUID() });
  const { category } = z.object({ category: idResponse }).parse(newCategory);
  const newProduct = await http.request("POST", "/products", 201, {
    name: randomUUID(), categoryId: category.id, price,
  });
  return z.object({ product: idResponse }).parse(newProduct).product.id;
}

async function addItem(orderId: string, productId: string, amount: number) {
  const body = await http.request("POST", "/orders/item", 201, { orderId, productId, amount });
  return z.object({ item: itemResponse }).parse(body).item;
}

async function getDetails(id: string) {
  return detailsResponse.parse(await http.request("GET", `/orders/${id}/detail`, 200));
}

test("cria DELIVERY e TAKEOUT sem mesa e abre DINE_IN legado com mesa", async () => {
  for (const type of ["DELIVERY", "TAKEOUT"]) {
    const order = await createOrder(type);
    assert.equal(order.status, "OPEN");
    assert.equal(order.type, type);
    assert.equal(order.table, null);
  }

  const body = await http.request("POST", "/orders", 201, { table: 7 });
  const { order } = orderEnvelope.parse(body);
  assert.equal(order.type, "DINE_IN");
  assert.equal(order.table, 7);
});

test("retorna 404 para recursos ausentes e 409 para telefone em duplicidade", async () => {
  const id = randomUUID();
  await http.request("GET", `/orders/${id}/detail`, 404);
  await http.request("POST", "/products", 404, { name: "Pizza", price: 10, categoryId: id });
  const client = { username: "Cliente de teste", telephone: id };
  await http.request("POST", "/clients", 201, client);
  await http.request("POST", "/clients", 409, client);
});

test("mantém os preços históricos, recebe pagamentos parciais e fecha com saldo zero", async () => {
  const { id } = await createOrder();
  const productId = await createProduct(100);
  const item = await addItem(id, productId, 2);
  assert.equal(item.unitPrice, 100);
  await http.request("PUT", `/products/${productId}`, 200, { price: 120 });
  assert.equal((await getDetails(id)).total, 200);

  const paymentPath = `/orders/${id}/payments`;
  await http.request("POST", paymentPath, 201, { amount: 50, method: "PIX" });
  const secondPayment = await http.request("POST", paymentPath, 201, { amount: 80, method: "CREDIT" });
  const { order: partial } = detailsEnvelope.parse(secondPayment);
  assert.equal(partial.total, 200);
  assert.equal(partial.paid, 130);
  assert.equal(partial.remaining, 70);
  assert.equal(partial.items.length, 1);

  await http.request("PUT", `/orders/finish/${id}`, 409);
  await http.request("POST", paymentPath, 409, { amount: 70.01, method: "CASH" });
  await http.request("PATCH", `/orders/item/${item.id}`, 409, { amount: 1 });
  await http.request("DELETE", `/orders/item/${item.id}`, 409);

  await http.request("POST", paymentPath, 201, { amount: 70, method: "DEBIT" });
  const closed = detailsEnvelope.parse(await http.request("PUT", `/orders/finish/${id}`, 200)).order;
  assert.equal(closed.status, "CLOSED");
  assert.equal(closed.remaining, 0);
  assert(closed.closedAt);

  await http.request("PUT", `/orders/finish/${id}`, 409);
  await http.request("PUT", `/orders/${id}/cancel`, 409);
  await http.request("POST", "/orders/item", 409, { orderId: id, productId, amount: 1 });
  await http.request("PATCH", `/orders/item/${item.id}`, 409, { amount: 1 });
  await http.request("DELETE", `/orders/item/${item.id}`, 409);
  await http.request("POST", paymentPath, 409, { amount: 1, method: "CASH" });
  await http.request("PUT", `/products/${productId}`, 200, { price: 125 });
  await http.request("DELETE", `/products/${productId}`, 409);

  const history = await http.request("GET", "/orders?status=CLOSED&type=DELIVERY", 200);
  const { orders } = z.object({ orders: z.array(detailsResponse) }).parse(history);
  const sale = orders.find((order) => order.id === id);
  assert(sale);
  assert.equal(sale.total, 200);
  assert.equal(sale.paid, 200);
  assert.equal(sale.remaining, 0);
  assert.deepEqual(sale.items, [item]);
  assert.deepEqual(sale.payments, [
    { method: "PIX", amount: "50.00" },
    { method: "CREDIT", amount: "80.00" },
    { method: "DEBIT", amount: "70.00" },
  ]);
});

test("permite editar itens abertos e preserva itens e pagamentos ao cancelar", async () => {
  const { id } = await createOrder();
  const productId = await createProduct(19.9);
  const item = await addItem(id, productId, 1);
  const extraItem = await addItem(id, productId, 1);
  await http.request("PUT", `/products/${productId}`, 200, { price: 21 });
  await http.request("PATCH", `/orders/item/${item.id}`, 200, { amount: 2 });
  await http.request("DELETE", `/orders/item/${extraItem.id}`, 200);
  await http.request("POST", `/orders/${id}/payments`, 201, { amount: 10, method: "CASH" });
  await http.request("PUT", `/orders/${id}/cancel`, 200, { cancelReason: "Desistência" });
  const canceled = await getDetails(id);
  assert.equal(canceled.status, "CANCELED");
  assert.equal(canceled.cancelReason, "Desistência");
  assert(canceled.canceledAt);
  assert.equal(canceled.paid, 10);
  assert.equal(canceled.remaining, 29.8);
  assert.deepEqual(canceled.items, [{ ...item, amount: 2 }]);
  await http.request("POST", "/orders/item", 409, { orderId: id, productId, amount: 1 });
  await http.request("PATCH", `/orders/item/${item.id}`, 409, { amount: 1 });
  await http.request("DELETE", `/orders/item/${item.id}`, 409);
  await http.request("PUT", `/orders/finish/${id}`, 409);
  await http.request("PUT", `/orders/${id}/cancel`, 409);
  await http.request("POST", `/orders/${id}/payments`, 409, { amount: 1, method: "PIX" });
});

test("dois pagamentos concorrentes disputam o mesmo saldo", async () => {
  const { id } = await createOrder();
  await addItem(id, await createProduct(0.3), 1);
  const results = await Promise.allSettled([
    http.request("POST", `/orders/${id}/payments`, 201, { amount: 0.2, method: "PIX" }),
    http.request("POST", `/orders/${id}/payments`, 201, { amount: 0.2, method: "CREDIT" }),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result) => result.status === "rejected");
  assert(rejected?.reason instanceof assert.AssertionError);
  assert.equal(rejected.reason.actual, 409);
  assert.equal((await getDetails(id)).remaining, 0.1);
  await http.request("POST", `/orders/${id}/payments`, 201, { amount: 0.1, method: "CASH" });
  await http.request("PUT", `/orders/finish/${id}`, 200);
});

test("aplica a nova migration sobre comandas legadas e conserva o preço gravado", async () => {
  const url = await createTestSchema();
  for (const migration of ["20260616011044_estrutura_pizzaria", "20261001005442_add_unit_price_to_order_item"]) {
    const file = join("prisma", "migrations", migration, "migration.sql");
    runPrisma(url, "db", "execute", "--schema", "prisma/schema.prisma", "--file", file);
    runPrisma(url, "migrate", "resolve", "--applied", migration);
  }

  const db = new PrismaClient({ datasourceUrl: url });
  try {
    const open = randomUUID();
    const closed = randomUUID();
    const canceled = randomUUID();
    const delivered = randomUUID();
    const category = randomUUID();
    const product = randomUUID();
    await db.$executeRaw`
      INSERT INTO "orders" ("id", "table", "status", "draft", "updatedAt") VALUES
        (${open}, 1, 'DRAFT', true, now()),
        (${closed}, 2, 'concluido', false, now()),
        (${canceled}, 3, 'CANCELED', false, now()),
        (${delivered}, 4, 'DELIVERED', true, now())
    `;
    await db.$executeRaw`INSERT INTO "categories" ("id", "name") VALUES (${category}, 'Pizzas')`;
    await db.$executeRaw`
      INSERT INTO "products" ("id", "name", "price", "categoryId") VALUES (${product}, 'Pizza', 80, ${category})
    `;
    await db.$executeRaw`
      INSERT INTO "items" ("id", "amount", "unitPrice", "orderId", "productId")
      VALUES (${randomUUID()}, 2, 55.5, ${closed}, ${product})
    `;

    runPrisma(url, "migrate", "deploy");
    const orders = await db.order.findMany({
      orderBy: { table: "asc" },
      include: { items: true, payments: true },
    });
    assert.deepEqual(orders.map(({ status }) => status), ["OPEN", "CLOSED", "CANCELED", "CLOSED"]);
    assert(orders.every(({ type, payments }) => type === "DINE_IN" && payments.length === 0));
    assert.equal(orders[1]?.items[0]?.unitPrice, 55.5);
    assert.equal(orders[1]?.items[0]?.amount, 2);
  } finally {
    await db.$disconnect();
  }
});
