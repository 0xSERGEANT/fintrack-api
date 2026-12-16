-- One stored balance per account (ADR 0016): the triggers below change it in the transaction of the
-- movement, so it always equals the sum over the movements and reading it does not read them.
BEGIN;

-- CreateTable
CREATE TABLE "account_balances" (
    "account_id" UUID NOT NULL,
    "balance_minor" BIGINT NOT NULL,

    CONSTRAINT "account_balances_pkey" PRIMARY KEY ("account_id")
);

-- AddForeignKey
ALTER TABLE "account_balances" ADD CONSTRAINT "account_balances_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The triggers run once for a statement, over all its rows, so a bulk load updates a balance once.
-- The rows are applied in account order, so two statements cannot deadlock on them.
CREATE FUNCTION "apply_transaction_balances"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        INSERT INTO account_balances AS b (account_id, balance_minor)
        SELECT t.account_id,
               -SUM(CASE c.kind WHEN 'income' THEN t.amount_minor ELSE -t.amount_minor END)::bigint
        FROM removed t JOIN categories c ON c.id = t.category_id
        GROUP BY t.account_id
        ORDER BY t.account_id
        ON CONFLICT (account_id) DO UPDATE SET balance_minor = b.balance_minor + EXCLUDED.balance_minor;
    END IF;
    IF TG_OP <> 'DELETE' THEN
        INSERT INTO account_balances AS b (account_id, balance_minor)
        SELECT t.account_id,
               SUM(CASE c.kind WHEN 'income' THEN t.amount_minor ELSE -t.amount_minor END)::bigint
        FROM added t JOIN categories c ON c.id = t.category_id
        GROUP BY t.account_id
        ORDER BY t.account_id
        ON CONFLICT (account_id) DO UPDATE SET balance_minor = b.balance_minor + EXCLUDED.balance_minor;
    END IF;
    RETURN NULL;
END;
$$;

CREATE FUNCTION "apply_transfer_balances"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        INSERT INTO account_balances AS b (account_id, balance_minor)
        SELECT m.account_id, SUM(m.delta)::bigint
        FROM (
            SELECT from_account_id AS account_id, amount_minor AS delta FROM removed
            UNION ALL
            SELECT to_account_id, -amount_minor FROM removed
        ) m
        GROUP BY m.account_id
        ORDER BY m.account_id
        ON CONFLICT (account_id) DO UPDATE SET balance_minor = b.balance_minor + EXCLUDED.balance_minor;
    END IF;
    IF TG_OP <> 'DELETE' THEN
        INSERT INTO account_balances AS b (account_id, balance_minor)
        SELECT m.account_id, SUM(m.delta)::bigint
        FROM (
            SELECT to_account_id AS account_id, amount_minor AS delta FROM added
            UNION ALL
            SELECT from_account_id, -amount_minor FROM added
        ) m
        GROUP BY m.account_id
        ORDER BY m.account_id
        ON CONFLICT (account_id) DO UPDATE SET balance_minor = b.balance_minor + EXCLUDED.balance_minor;
    END IF;
    RETURN NULL;
END;
$$;

-- A trigger with transition tables takes one event, so each table has three.
CREATE TRIGGER "transactions_balance_insert" AFTER INSERT ON "transactions"
    REFERENCING NEW TABLE AS added
    FOR EACH STATEMENT EXECUTE FUNCTION "apply_transaction_balances"();
CREATE TRIGGER "transactions_balance_update" AFTER UPDATE ON "transactions"
    REFERENCING OLD TABLE AS removed NEW TABLE AS added
    FOR EACH STATEMENT EXECUTE FUNCTION "apply_transaction_balances"();
CREATE TRIGGER "transactions_balance_delete" AFTER DELETE ON "transactions"
    REFERENCING OLD TABLE AS removed
    FOR EACH STATEMENT EXECUTE FUNCTION "apply_transaction_balances"();

CREATE TRIGGER "transfers_balance_insert" AFTER INSERT ON "transfers"
    REFERENCING NEW TABLE AS added
    FOR EACH STATEMENT EXECUTE FUNCTION "apply_transfer_balances"();
CREATE TRIGGER "transfers_balance_update" AFTER UPDATE ON "transfers"
    REFERENCING OLD TABLE AS removed NEW TABLE AS added
    FOR EACH STATEMENT EXECUTE FUNCTION "apply_transfer_balances"();
CREATE TRIGGER "transfers_balance_delete" AFTER DELETE ON "transfers"
    REFERENCING OLD TABLE AS removed
    FOR EACH STATEMENT EXECUTE FUNCTION "apply_transfer_balances"();

-- The balances of the movements that are already there. Creating the triggers locked both tables
-- against writes until the commit, so no movement is missed or counted twice.
INSERT INTO "account_balances" ("account_id", "balance_minor")
SELECT m.account_id, SUM(m.delta)::bigint
FROM (
    SELECT t.account_id, CASE c.kind WHEN 'income' THEN t.amount_minor ELSE -t.amount_minor END AS delta
    FROM "transactions" t JOIN "categories" c ON c.id = t.category_id
    UNION ALL
    SELECT to_account_id, amount_minor FROM "transfers"
    UNION ALL
    SELECT from_account_id, -amount_minor FROM "transfers"
) m
GROUP BY m.account_id;

COMMIT;
