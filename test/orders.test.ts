import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { Prisma } from "@prisma/client";
import { app } from "../src/app";
import { calculateBalance } from "../src/lib/order-balance";
import { startHttpServer } from "./http";

let http: Awaited<ReturnType<typeof startHttpServer>>;

before(async () => {
  http = await startHttpServer(app);
});

after(async () => {
  await http?.close();
});

test("DINE_IN exige mesa, inclusive quando o tipo é omitido", async () => {
  await http.request("POST", "/orders", 400, { type: "DINE_IN", table: null });
  await http.request("POST", "/orders", 400, {});
});

test("rejeita tipo inválido e campos de estado na abertura", async () => {
  await http.request("POST", "/orders", 400, { type: "PICKUP" });
  await http.request("POST", "/orders", 400, { table: 2, status: "CLOSED" });
});

test("valida UUIDs, quantidades, preços e métodos de pagamento", async () => {
  const id = randomUUID();
  await http.request("GET", "/orders/invalido/detail", 400);
  await http.request("GET", "/orders?status=DRAFT", 400);
  await http.request("POST", "/orders/item", 400, { orderId: id, productId: id, amount: 0 });
  await http.request("PATCH", `/orders/item/${id}`, 400, { amount: 1.5 });
  await http.request("POST", "/products", 400, { name: "Pizza", categoryId: id, price: -1 });
  await http.request("POST", `/orders/${id}/payments`, 400, { amount: 10, method: "BOLETO" });
  await http.request("POST", `/orders/${id}/payments`, 400, { amount: 0, method: "PIX" });
  await http.request("POST", `/orders/${id}/payments`, 400, { amount: 1.001, method: "PIX" });
});

test("retorna 400 para JSON ou rota malformada e 404 para uma rota inexistente", async () => {
  await http.request("POST", "/orders", 400, '{"type":');
  await http.request("GET", "/orders/%ZZ/detail", 400);
  await http.request("GET", "/rota-inexistente", 404);
});

test("soma os preços históricos e pagamentos com precisão em centavos", () => {
  const items = [{ unitPrice: 0.1, amount: 3 }, { unitPrice: 0.2, amount: 1 }];
  const payments = [{ amount: new Prisma.Decimal(0.2) }, { amount: new Prisma.Decimal(0.3) }];
  const { total, paid, remaining } = calculateBalance(items, payments);
  assert.equal(total.toFixed(2), "0.50");
  assert.equal(paid.toFixed(2), "0.50");
  assert(remaining.isZero());
});

test("arredonda o total legado depois de multiplicar pelo número de itens", () => {
  const { total, remaining } = calculateBalance([{ unitPrice: 0.335, amount: 3 }], []);
  assert.equal(total.toFixed(2), "1.01");
  assert.equal(remaining.toFixed(2), "1.01");
});
