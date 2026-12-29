import { Prisma } from "@prisma/client";
import { z } from "zod";

export const idSchema = z.uuid();
export const requiredText = z.string().trim().min(1);
export const positiveInt = z.number().int().positive().max(2_147_483_647);
export const moneySchema = z.number().positive().max(9_999_999_999.99).refine(
  (amount) => new Prisma.Decimal(amount).decimalPlaces() <= 2,
  "Informe um valor com até duas casas decimais.",
);
