-- Indexes that the budgets of a month and the lists of all movements need (docs/#2/spec.md, T2-AC-3-rev2).

-- CreateIndex
CREATE INDEX "transactions_category_id_occurred_at_idx" ON "transactions"("category_id", "occurred_at");

-- CreateIndex
CREATE INDEX "transactions_occurred_at_id_idx" ON "transactions"("occurred_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "transfers_occurred_at_id_idx" ON "transfers"("occurred_at" DESC, "id" DESC);
