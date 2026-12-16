-- A stored balance takes the sign of a transaction from the kind of its category (ADR 0016), and
-- only changes of movements reach the triggers. So the kind of a category never changes (T5-LIB-1).
CREATE FUNCTION "refuse_change_of_category_kind"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'the kind of a category cannot change' USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER "categories_kind_fixed" BEFORE UPDATE OF "kind" ON "categories"
    FOR EACH ROW WHEN (OLD."kind" IS DISTINCT FROM NEW."kind")
    EXECUTE FUNCTION "refuse_change_of_category_kind"();
