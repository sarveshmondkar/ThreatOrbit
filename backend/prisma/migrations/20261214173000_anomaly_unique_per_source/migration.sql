-- An anomaly is unique per series, point and data source, so demo rows never block live ones.
DROP INDEX "Anomaly_seriesKey_timestamp_key";
CREATE UNIQUE INDEX "Anomaly_seriesKey_timestamp_source_key" ON "Anomaly"("seriesKey", "timestamp", "source");
