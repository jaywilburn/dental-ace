-- CreateEnum
CREATE TYPE "ApiCredentialMode" AS ENUM ('LIVE', 'TEST');

-- AlterEnum
ALTER TYPE "AdminAuditAction" ADD VALUE 'API_CREDENTIAL_CREATED';
ALTER TYPE "AdminAuditAction" ADD VALUE 'API_CREDENTIAL_REVOKED';

-- AlterTable
ALTER TABLE "issued_certificates" ADD COLUMN "api_credential_id" UUID,
ADD COLUMN "api_attempt_id" TEXT;

-- CreateTable
CREATE TABLE "api_credentials" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "client_id" TEXT NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "secret_last4" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "mode" "ApiCredentialMode" NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3),
    "revoked_by_id" UUID,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "api_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "api_credentials_client_id_key" ON "api_credentials"("client_id");

-- CreateIndex
CREATE INDEX "api_credentials_company_id_idx" ON "api_credentials"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "issued_certificates_company_id_api_attempt_id_key" ON "issued_certificates"("company_id", "api_attempt_id");

-- AddForeignKey
ALTER TABLE "issued_certificates" ADD CONSTRAINT "issued_certificates_api_credential_id_fkey" FOREIGN KEY ("api_credential_id") REFERENCES "api_credentials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_credentials" ADD CONSTRAINT "api_credentials_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_credentials" ADD CONSTRAINT "api_credentials_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_credentials" ADD CONSTRAINT "api_credentials_revoked_by_id_fkey" FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Access-control floor: server-only table that holds secret hashes. No policies
-- on purpose. sql-migrations/0022_api_credentials_rls.sql also revokes the grants.
ALTER TABLE "api_credentials" ENABLE ROW LEVEL SECURITY;
