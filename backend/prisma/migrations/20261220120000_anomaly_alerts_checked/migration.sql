-- When the anomaly was checked against the alert rules; NULL means still to do (e.g. the worker crashed mid-sync).
ALTER TABLE "Anomaly" ADD COLUMN "alertsCheckedAt" TIMESTAMP(3);
-- Every existing anomaly was already handled by the old code.
UPDATE "Anomaly" SET "alertsCheckedAt" = "detectedAt";
CREATE INDEX "Anomaly_alertsCheckedAt_idx" ON "Anomaly"("alertsCheckedAt");
