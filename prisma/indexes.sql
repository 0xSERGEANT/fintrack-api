-- Indexes on tables that already hold data (ADR 0018). `scripts/db-indexes.mjs` builds them after the
-- migrations, outside the start of the application: on a large table one can take an hour.
-- Every statement is CREATE INDEX CONCURRENTLY IF NOT EXISTS, so writes go on and a repeat is free.

-- The spending of a category in a month (budgets).
CREATE INDEX CONCURRENTLY IF NOT EXISTS "transactions_category_id_occurred_at_idx" ON "transactions"("category_id", "occurred_at");

-- The lists of all movements, newest first.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "transactions_occurred_at_id_idx" ON "transactions"("occurred_at" DESC, "id" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "transfers_occurred_at_id_idx" ON "transfers"("occurred_at" DESC, "id" DESC);
