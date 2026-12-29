BEGIN;

CREATE TYPE "OrderStatus" AS ENUM ('OPEN', 'CLOSED', 'CANCELED');
CREATE TYPE "OrderType" AS ENUM ('DINE_IN', 'DELIVERY', 'TAKEOUT');
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'PIX', 'DEBIT', 'CREDIT');

ALTER TABLE "orders" ALTER COLUMN "status" DROP DEFAULT;

-- Preserve terminal states first, then use the legacy draft flag as fallback.
ALTER TABLE "orders" ALTER COLUMN "status" TYPE "OrderStatus" USING (
    CASE
        WHEN lower(btrim("status")) IN ('canceled', 'cancelled', 'cancelado') THEN 'CANCELED'
        WHEN lower(btrim("status")) IN ('closed', 'concluido', 'concluído', 'delivered') OR NOT "draft" THEN 'CLOSED'
        ELSE 'OPEN'
    END
)::"OrderStatus";

-- Old rows all have a table number and no recorded service type.
ALTER TABLE "orders"
    ALTER COLUMN "status" SET DEFAULT 'OPEN',
    ALTER COLUMN "table" DROP NOT NULL,
    ADD COLUMN "type" "OrderType" NOT NULL DEFAULT 'DINE_IN',
    ADD COLUMN "closedAt" TIMESTAMP(3),
    ADD COLUMN "canceledAt" TIMESTAMP(3),
    ADD COLUMN "cancelReason" TEXT,
    DROP COLUMN "draft",
    ADD CONSTRAINT "orders_dine_in_requires_table" CHECK ("type" <> 'DINE_IN' OR "table" IS NOT NULL);

CREATE TABLE "payments" (
    "id" TEXT NOT NULL,
    "amount" DECIMAL(12, 2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderId" TEXT NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payments_amount_positive" CHECK ("amount" > 0 AND "amount" <> 'NaN'::numeric),
    CONSTRAINT "payments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "orders_createdAt_id_idx" ON "orders"("createdAt", "id");
CREATE INDEX "items_orderId_idx" ON "items"("orderId");
CREATE INDEX "payments_orderId_idx" ON "payments"("orderId");

COMMIT;
