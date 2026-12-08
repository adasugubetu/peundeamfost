-- =============================================================================
-- PeUndeAmFost · T4 — configurarea proiectului Supabase
-- Rulează o singură dată, în Supabase → SQL Editor, înainte de 01_schema.sql.
-- =============================================================================

-- PostgreSQL >= 15 (ON DELETE SET NULL (coloană), UNIQUE NULLS NOT DISTINCT)
do $$
begin
    if current_setting('server_version_num')::int < 150000 then
        raise exception 'PeUndeAmFost necesită PostgreSQL >= 15 (versiune curentă: %)',
            current_setting('server_version');
    end if;
end $$;

-- Extensii (în Supabase stau în schema „extensions”, care e în search_path implicit)
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
create extension if not exists citext  with schema extensions;

-- Schema aplicației: NU se adaugă la „Exposed schemas” din Data API.
-- Accesul se face exclusiv din Flask, prin connection string.
create schema if not exists app;

do $$
begin
    -- rolurile Data API există doar în Supabase; local le sărim
    if exists (select 1 from pg_roles where rolname = 'anon') then
        revoke all on schema app from anon, authenticated;
        alter default privileges in schema app revoke all on tables    from anon, authenticated;
        alter default privileges in schema app revoke all on sequences from anon, authenticated;
        alter default privileges in schema app revoke all on functions from anon, authenticated;
    end if;
end $$;

-- Verificare
select current_setting('server_version') as postgres,
       extensions.postgis_full_version()  as postgis,
       (select extversion from pg_extension where extname = 'citext') as citext;
