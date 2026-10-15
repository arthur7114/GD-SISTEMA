-- Trilha de auditoria de todas as tabelas: cada INSERT, UPDATE, DELETE e
-- TRUNCATE vira uma linha em audit_trail, com o usuário do app quando houver.
-- Por trigger e não pelo app, para pegar também SQL cru e mexida direto no banco.

-- CreateTable
CREATE TABLE "audit_trail" (
    "id" BIGSERIAL NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "table_name" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "row_id" TEXT,
    "user_id" INTEGER,
    "db_user" TEXT NOT NULL DEFAULT CURRENT_USER,
    "app_name" TEXT,
    "client_addr" INET,
    "txid" BIGINT NOT NULL DEFAULT txid_current(),
    "old_data" JSONB,
    "new_data" JSONB,
    "changed_fields" TEXT[],

    CONSTRAINT "audit_trail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "audit_trail_table_name_row_id_occurred_at_idx" ON "audit_trail"("table_name", "row_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_trail_user_id_occurred_at_idx" ON "audit_trail"("user_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_trail_occurred_at_idx" ON "audit_trail"("occurred_at");

-- Usuário do app: o client do Prisma faz set_config('app.user_id', ..., true)
-- dentro da transação. Vazio ou ausente = escrita sem sessão (script, psql).
CREATE OR REPLACE FUNCTION audit_trail_user_id() RETURNS integer
LANGUAGE sql STABLE AS $$
    SELECT CASE
        WHEN current_setting('app.user_id', true) ~ '^[0-9]+$'
        THEN current_setting('app.user_id', true)::integer
    END
$$;

CREATE OR REPLACE FUNCTION audit_trail_capture() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_old     jsonb;
    v_new     jsonb;
    v_row_id  text;
    v_changed text[];
BEGIN
    IF TG_OP <> 'INSERT' THEN v_old := to_jsonb(OLD) - 'password_hash'; END IF;
    IF TG_OP <> 'DELETE' THEN v_new := to_jsonb(NEW) - 'password_hash'; END IF;

    v_row_id := COALESCE(v_new ->> 'id', v_old ->> 'id');

    IF TG_OP = 'UPDATE' THEN
        SELECT array_agg(n.key ORDER BY n.key) INTO v_changed
        FROM jsonb_each(to_jsonb(NEW)) n
        WHERE n.value IS DISTINCT FROM to_jsonb(OLD) -> n.key
          AND n.key NOT IN ('updated_at', 'updatedAt', 'data_ultima_alteracao');

        -- Só carimbo de data mudou: nada a registrar.
        IF v_changed IS NULL THEN RETURN NULL; END IF;

        -- Guarda só os campos alterados; senha entra como alterada, sem valor.
        SELECT jsonb_object_agg(k, CASE WHEN k = 'password_hash' THEN '"***"'::jsonb ELSE to_jsonb(OLD) -> k END),
               jsonb_object_agg(k, CASE WHEN k = 'password_hash' THEN '"***"'::jsonb ELSE to_jsonb(NEW) -> k END)
          INTO v_old, v_new
        FROM unnest(v_changed) k;
    END IF;

    INSERT INTO audit_trail (table_name, operation, row_id, user_id, app_name, client_addr, old_data, new_data, changed_fields)
    VALUES (TG_TABLE_NAME, TG_OP, v_row_id, audit_trail_user_id(),
            current_setting('application_name', true), inet_client_addr(),
            v_old, v_new, v_changed);

    RETURN NULL;
END
$$;

CREATE OR REPLACE FUNCTION audit_trail_capture_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO audit_trail (table_name, operation, user_id, app_name, client_addr)
    VALUES (TG_TABLE_NAME, 'TRUNCATE', audit_trail_user_id(),
            current_setting('application_name', true), inet_client_addr());
    RETURN NULL;
END
$$;

CREATE OR REPLACE FUNCTION audit_trail_attach(p_table regclass) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE format('DROP TRIGGER IF EXISTS audit_trail_row ON %s', p_table);
    EXECUTE format('DROP TRIGGER IF EXISTS audit_trail_truncate ON %s', p_table);
    EXECUTE format('CREATE TRIGGER audit_trail_row AFTER INSERT OR UPDATE OR DELETE ON %s FOR EACH ROW EXECUTE FUNCTION audit_trail_capture()', p_table);
    EXECUTE format('CREATE TRIGGER audit_trail_truncate AFTER TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION audit_trail_capture_truncate()', p_table);
END
$$;

-- Todas as tabelas do schema public, menos as da própria auditoria e do Prisma.
CREATE OR REPLACE FUNCTION audit_trail_attach_all() RETURNS void
LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
    FOR r IN
        SELECT c.oid::regclass AS t
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind IN ('r', 'p')
          AND c.relname NOT IN ('audit_trail', 'audit_log', '_prisma_migrations')
    LOOP
        PERFORM audit_trail_attach(r.t);
    END LOOP;
END
$$;

SELECT audit_trail_attach_all();

-- Tabela criada depois (migration futura) entra na auditoria sozinha.
CREATE OR REPLACE FUNCTION audit_trail_on_create_table() RETURNS event_trigger
LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
    FOR r IN
        SELECT objid::regclass AS t, object_identity
        FROM pg_event_trigger_ddl_commands()
        WHERE command_tag = 'CREATE TABLE' AND schema_name = 'public' AND object_type = 'table'
    LOOP
        IF r.object_identity NOT IN ('public.audit_trail', 'public.audit_log', 'public._prisma_migrations') THEN
            PERFORM audit_trail_attach(r.t);
        END IF;
    END LOOP;
END
$$;

DROP EVENT TRIGGER IF EXISTS audit_trail_new_tables;
CREATE EVENT TRIGGER audit_trail_new_tables ON ddl_command_end
    WHEN TAG IN ('CREATE TABLE')
    EXECUTE FUNCTION audit_trail_on_create_table();
