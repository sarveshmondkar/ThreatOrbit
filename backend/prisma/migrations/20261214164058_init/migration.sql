-- CreateEnum
CREATE TYPE "Layer" AS ENUM ('L3', 'L7');

-- CreateEnum
CREATE TYPE "DataSource" AS ENUM ('CLOUDFLARE', 'DEMO');

-- CreateEnum
CREATE TYPE "MetricKind" AS ENUM ('TOP_ORIGIN', 'TOP_TARGET', 'DISTRIBUTION');

-- CreateEnum
CREATE TYPE "SyncStatus" AS ENUM ('RUNNING', 'SUCCESS', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "AlertType" AS ENUM ('ANOMALY', 'SYSTEM');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "AlertScope" AS ENUM ('GLOBAL', 'COUNTRY');

-- CreateTable
CREATE TABLE "Country" (
    "code" CHAR(2) NOT NULL,
    "name" TEXT NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "region" TEXT,

    CONSTRAINT "Country_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "AttackSnapshot" (
    "id" TEXT NOT NULL,
    "layer" "Layer" NOT NULL,
    "source" "DataSource" NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "windowEnd" TIMESTAMP(3) NOT NULL,
    "upstreamUpdatedAt" TIMESTAMP(3),
    "normalization" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "syncLogId" TEXT,

    CONSTRAINT "AttackSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttackConnection" (
    "id" TEXT NOT NULL,
    "snapshotId" TEXT NOT NULL,
    "originCode" CHAR(2) NOT NULL,
    "targetCode" CHAR(2) NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "AttackConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttackMetric" (
    "id" TEXT NOT NULL,
    "snapshotId" TEXT NOT NULL,
    "kind" "MetricKind" NOT NULL,
    "dimension" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "rank" INTEGER,
    "unit" TEXT NOT NULL DEFAULT 'percent',

    CONSTRAINT "AttackMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttackTimeSeries" (
    "id" TEXT NOT NULL,
    "seriesKey" TEXT NOT NULL,
    "layer" "Layer" NOT NULL,
    "countryCode" CHAR(2),
    "direction" TEXT,
    "source" "DataSource" NOT NULL,
    "normalization" TEXT NOT NULL,
    "aggInterval" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "windowEnd" TIMESTAMP(3) NOT NULL,
    "timestamps" TIMESTAMP(3)[],
    "values" DOUBLE PRECISION[],
    "contentHash" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttackTimeSeries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Anomaly" (
    "id" TEXT NOT NULL,
    "seriesKey" TEXT NOT NULL,
    "layer" "Layer" NOT NULL,
    "countryCode" CHAR(2),
    "timestamp" TIMESTAMP(3) NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "baselineMean" DOUBLE PRECISION NOT NULL,
    "baselineStd" DOUBLE PRECISION NOT NULL,
    "zScore" DOUBLE PRECISION NOT NULL,
    "threshold" DOUBLE PRECISION NOT NULL,
    "window" INTEGER NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'rolling-zscore',
    "normalization" TEXT NOT NULL,
    "source" "DataSource" NOT NULL,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Anomaly_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertRule" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scope" "AlertScope" NOT NULL,
    "layer" "Layer",
    "countryCode" CHAR(2),
    "zThreshold" DOUBLE PRECISION NOT NULL DEFAULT 3,
    "cooldownMinutes" INTEGER NOT NULL DEFAULT 60,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AlertRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" TEXT NOT NULL,
    "type" "AlertType" NOT NULL,
    "severity" "AlertSeverity" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "ruleId" TEXT,
    "anomalyId" TEXT,
    "countryCode" CHAR(2),
    "layer" "Layer",
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SynchronizationLog" (
    "id" TEXT NOT NULL,
    "status" "SyncStatus" NOT NULL DEFAULT 'RUNNING',
    "source" "DataSource" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "requestCount" INTEGER NOT NULL DEFAULT 0,
    "failedRequests" INTEGER NOT NULL DEFAULT 0,
    "avgLatencyMs" INTEGER,
    "snapshotsCreated" INTEGER NOT NULL DEFAULT 0,
    "seriesCreated" INTEGER NOT NULL DEFAULT 0,
    "anomaliesFound" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "SynchronizationLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AttackSnapshot_layer_fetchedAt_idx" ON "AttackSnapshot"("layer", "fetchedAt");

-- CreateIndex
CREATE INDEX "AttackSnapshot_fetchedAt_idx" ON "AttackSnapshot"("fetchedAt");

-- CreateIndex
CREATE INDEX "AttackConnection_originCode_idx" ON "AttackConnection"("originCode");

-- CreateIndex
CREATE INDEX "AttackConnection_targetCode_idx" ON "AttackConnection"("targetCode");

-- CreateIndex
CREATE UNIQUE INDEX "AttackConnection_snapshotId_originCode_targetCode_key" ON "AttackConnection"("snapshotId", "originCode", "targetCode");

-- CreateIndex
CREATE INDEX "AttackMetric_kind_dimension_idx" ON "AttackMetric"("kind", "dimension");

-- CreateIndex
CREATE UNIQUE INDEX "AttackMetric_snapshotId_kind_dimension_key_key" ON "AttackMetric"("snapshotId", "kind", "dimension", "key");

-- CreateIndex
CREATE INDEX "AttackTimeSeries_seriesKey_fetchedAt_idx" ON "AttackTimeSeries"("seriesKey", "fetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AttackTimeSeries_seriesKey_contentHash_key" ON "AttackTimeSeries"("seriesKey", "contentHash");

-- CreateIndex
CREATE INDEX "Anomaly_detectedAt_idx" ON "Anomaly"("detectedAt");

-- CreateIndex
CREATE INDEX "Anomaly_countryCode_idx" ON "Anomaly"("countryCode");

-- CreateIndex
CREATE UNIQUE INDEX "Anomaly_seriesKey_timestamp_key" ON "Anomaly"("seriesKey", "timestamp");

-- CreateIndex
CREATE INDEX "Alert_dedupeKey_createdAt_idx" ON "Alert"("dedupeKey", "createdAt");

-- CreateIndex
CREATE INDEX "Alert_read_createdAt_idx" ON "Alert"("read", "createdAt");

-- CreateIndex
CREATE INDEX "SynchronizationLog_startedAt_idx" ON "SynchronizationLog"("startedAt");

-- AddForeignKey
ALTER TABLE "AttackSnapshot" ADD CONSTRAINT "AttackSnapshot_syncLogId_fkey" FOREIGN KEY ("syncLogId") REFERENCES "SynchronizationLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttackConnection" ADD CONSTRAINT "AttackConnection_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "AttackSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttackConnection" ADD CONSTRAINT "AttackConnection_originCode_fkey" FOREIGN KEY ("originCode") REFERENCES "Country"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttackConnection" ADD CONSTRAINT "AttackConnection_targetCode_fkey" FOREIGN KEY ("targetCode") REFERENCES "Country"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttackMetric" ADD CONSTRAINT "AttackMetric_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "AttackSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "AlertRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_anomalyId_fkey" FOREIGN KEY ("anomalyId") REFERENCES "Anomaly"("id") ON DELETE SET NULL ON UPDATE CASCADE;
