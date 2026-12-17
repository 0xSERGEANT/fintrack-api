-- Writes on different accounts must not conflict under SERIALIZABLE (ADR 0019). They did when one
-- of them added an entry to the index of account_balances that the others had just read. So the row
-- of a balance is there from the start of its account, and a page keeps room for new versions of
-- its rows: an update that stays on its page adds nothing to the index.
ALTER TABLE "account_balances" SET (fillfactor = 50);

CREATE FUNCTION "open_account_balances"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO account_balances (account_id, balance_minor)
    SELECT id, 0 FROM added
    ON CONFLICT (account_id) DO NOTHING;
    RETURN NULL;
END;
$$;

CREATE TRIGGER "accounts_balance_insert" AFTER INSERT ON "accounts"
    REFERENCING NEW TABLE AS added
    FOR EACH STATEMENT EXECUTE FUNCTION "open_account_balances"();
