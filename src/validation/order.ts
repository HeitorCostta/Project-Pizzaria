import { OrderStatus, OrderType, PaymentMethod } from "@prisma/client";
import { z } from "zod";
import { idSchema, moneySchema, positiveInt, requiredText } from "./common";

export const orderSchema = z.strictObject({
  type: z.enum(OrderType).default(OrderType.DINE_IN),
  table: positiveInt.nullish(),
  name: requiredText.nullish(),
  clientId: idSchema.nullish(),
}).refine(({ type, table }) => type !== OrderType.DINE_IN || table != null, {
  path: ["table"],
  message: "Informe o número da mesa para atendimento DINE_IN.",
});

export const itemSchema = z.object({
  orderId: idSchema,
  productId: idSchema,
  amount: positiveInt,
});

export const itemQuantitySchema = z.strictObject({ amount: positiveInt });

export const paymentSchema = z.strictObject({
  amount: moneySchema,
  method: z.enum(PaymentMethod),
});

export const cancelSchema = z.strictObject({ cancelReason: requiredText.optional() });

export const historySchema = z.object({
  status: z.enum(OrderStatus).optional(),
  type: z.enum(OrderType).optional(),
  limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(100)).default(50),
  offset: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(0).max(2_147_483_647)).default(0),
});
