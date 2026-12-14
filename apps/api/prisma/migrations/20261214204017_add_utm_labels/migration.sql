-- UTM-мітки із заявок сайту (docs/crm-utm-spec.md, 14.12.2026).
-- Client — first touch (заявка, з якої створено лід), WebLead — кожна заявка.

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "fbclid" VARCHAR(500),
ADD COLUMN     "gbraid" VARCHAR(500),
ADD COLUMN     "gclid" VARCHAR(500),
ADD COLUMN     "utmCampaign" VARCHAR(500),
ADD COLUMN     "utmContent" VARCHAR(500),
ADD COLUMN     "utmMedium" VARCHAR(500),
ADD COLUMN     "utmSource" VARCHAR(500),
ADD COLUMN     "utmTerm" VARCHAR(500),
ADD COLUMN     "wbraid" VARCHAR(500);

-- AlterTable
ALTER TABLE "WebLead" ADD COLUMN     "fbclid" VARCHAR(500),
ADD COLUMN     "gbraid" VARCHAR(500),
ADD COLUMN     "gclid" VARCHAR(500),
ADD COLUMN     "utmCampaign" VARCHAR(500),
ADD COLUMN     "utmContent" VARCHAR(500),
ADD COLUMN     "utmMedium" VARCHAR(500),
ADD COLUMN     "utmSource" VARCHAR(500),
ADD COLUMN     "utmTerm" VARCHAR(500),
ADD COLUMN     "wbraid" VARCHAR(500);

-- CreateIndex
CREATE INDEX "Client_utmSource_idx" ON "Client"("utmSource");

-- CreateIndex
CREATE INDEX "Client_utmCampaign_idx" ON "Client"("utmCampaign");
