-- CreateTable
CREATE TABLE "pro_payments" (
    "id" UUID NOT NULL,
    "stripe_invoice_id" TEXT NOT NULL,
    "stripe_subscription_id" TEXT,
    "stripe_customer_id" TEXT,
    "amount_cents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "paid_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pro_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pro_payments_stripe_invoice_id_key" ON "pro_payments"("stripe_invoice_id");

-- CreateIndex
CREATE INDEX "pro_payments_paid_at_idx" ON "pro_payments"("paid_at");

-- CreateIndex
CREATE INDEX "pro_payments_stripe_subscription_id_idx" ON "pro_payments"("stripe_subscription_id");
