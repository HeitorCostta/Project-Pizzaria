import { Prisma } from "@prisma/client";

type PricedItem = { amount: number; unitPrice: number };
type PaymentAmount = { amount: Prisma.Decimal };

export function calculateBalance(items: PricedItem[], payments: PaymentAmount[]) {
  const subtotal = items.reduce(
    (sum, item) => sum.plus(new Prisma.Decimal(item.unitPrice).times(item.amount)),
    new Prisma.Decimal(0),
  );
  const total = subtotal.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const paid = payments.reduce((sum, payment) => sum.plus(payment.amount), new Prisma.Decimal(0));
  return { total, paid, remaining: total.minus(paid) };
}
