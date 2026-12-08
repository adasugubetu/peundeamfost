-- =============================================================================
-- PeUndeAmFost · T5 — schema bazei de date (versiunea 1)
-- Conform Documentației funcționale și tehnice, §4.2.2.
-- Rulare: Supabase → SQL Editor (după 00_setup_supabase.sql) sau scripts/aplica_sql.py.
-- Scriptul e idempotent: îl poți rula de mai multe ori.
-- =============================================================================

set search_path = app, extensions, public;

-- -----------------------------------------------------------------------------
-- Tip comun
-- -----------------------------------------------------------------------------
do $$
begin
    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                   where t.typname = 'categorie_loc' and n.nspname = 'app') then
        create type app.categorie_loc as enum
            ('oras', 'natura', 'varf', 'castel', 'monument', 'muzeu',
             'religios', 'plaja', 'restaurant', 'cazare', 'altele');
    end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. utilizatori
-- -----------------------------------------------------------------------------
create table if not exists app.utilizatori (
    id                 bigint generated always as identity primary key,
    email              citext       not null unique,
    nume_afisat        varchar(50)  not null,
    parola_hash        char(60)     not null,
    rol                varchar(10)  not null default 'user'
                       check (rol in ('user', 'admin')),
    vizibilitate_harta varchar(10)  not null default 'privat'
                       check (vizibilitate_harta in ('privat', 'prieteni', 'public')),
    harta_ascunsa      boolean      not null default false,
    blocat             boolean      not null default false,
    versiune_token     integer      not null default 0,
    creat_la           timestamptz  not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. tari  (Natural Earth Admin 0, 1:10m)
-- -----------------------------------------------------------------------------
create table if not exists app.tari (
    id        smallint generated always as identity primary key,
    cod_iso3  char(3)      not null unique,
    cod_iso2  char(2)      unique,
    nume_en   varchar(100) not null,
    nume_ro   varchar(100) not null,
    continent varchar(30)  not null,
    geom      geometry(MultiPolygon, 4326) not null
);
create index if not exists tari_geom_gix on app.tari using gist (geom);

-- -----------------------------------------------------------------------------
-- 3. judete  (geoBoundaries ROU ADM1)
-- -----------------------------------------------------------------------------
create table if not exists app.judete (
    id      smallint generated always as identity primary key,
    cod_iso varchar(5)  not null unique,      -- RO-CJ, RO-B
    nume    varchar(50) not null unique,
    regiune varchar(30) not null,             -- cele 8 regiuni de dezvoltare
    geom    geometry(MultiPolygon, 4326) not null
);
create index if not exists judete_geom_gix on app.judete using gist (geom);

-- -----------------------------------------------------------------------------
-- 4. obiective  (catalog: OSM + repere manuale)
-- -----------------------------------------------------------------------------
create table if not exists app.obiective (
    id            bigint generated always as identity primary key,
    sursa         varchar(6)   not null check (sursa in ('osm', 'manual')),
    osm_tip       char(1)      check (osm_tip in ('n', 'w', 'r')),
    osm_id        bigint,
    nume          varchar(150) not null,
    categorie     app.categorie_loc not null,
    descriere     text,
    geom          geography(Point, 4326) not null,
    tara_id       smallint references app.tari(id)        on delete set null,
    judet_id      smallint references app.judete(id)      on delete set null,
    activ         boolean      not null default true,
    creat_de      bigint   references app.utilizatori(id) on delete set null,
    actualizat_la timestamptz  not null default now(),
    constraint obiective_osm_uq unique (osm_tip, osm_id),
    constraint obiective_sursa_osm_ck check ((sursa = 'osm') = (osm_id is not null)),
    constraint obiective_osm_tip_ck   check ((osm_id is null) = (osm_tip is null))
);
create index if not exists obiective_geom_gix      on app.obiective using gist (geom);
create index if not exists obiective_categorie_idx on app.obiective (categorie) where activ;

-- -----------------------------------------------------------------------------
-- 5. calatorii
-- -----------------------------------------------------------------------------
create table if not exists app.calatorii (
    id            bigint generated always as identity primary key,
    utilizator_id bigint       not null references app.utilizatori(id) on delete cascade,
    titlu         varchar(100) not null,
    descriere     text,
    data_inceput  date,
    data_sfarsit  date,
    creat_la      timestamptz  not null default now(),
    constraint calatorii_id_utilizator_uq unique (id, utilizator_id),   -- țintă pentru FK compus
    constraint calatorii_date_ck check (data_sfarsit >= data_inceput)
);
create index if not exists calatorii_utilizator_idx on app.calatorii (utilizator_id);

-- -----------------------------------------------------------------------------
-- 6. locatii  (jurnalul de locuri vizitate)
-- -----------------------------------------------------------------------------
create table if not exists app.locatii (
    id            bigint generated always as identity primary key,
    utilizator_id bigint       not null references app.utilizatori(id) on delete cascade,
    calatorie_id  bigint,
    obiectiv_id   bigint       references app.obiective(id) on delete set null,
    nume          varchar(150) not null,
    categorie     app.categorie_loc not null,
    nota          text         check (char_length(nota) <= 2000),
    rating        smallint     check (rating between 1 and 5),
    data_vizita   date,
    ordine        smallint,
    sursa         varchar(8)   not null check (sursa in ('click', 'cautare', 'foto', 'catalog')),
    geom          geography(Point, 4326) not null,
    tara_id       smallint     references app.tari(id)   on delete set null,
    judet_id      smallint     references app.judete(id) on delete set null,
    creat_la      timestamptz  not null default now(),
    actualizat_la timestamptz  not null default now(),
    -- un loc nu poate fi pus în călătoria altui utilizator; la ștergerea călătoriei, locul rămâne
    constraint locatii_calatorie_fk foreign key (calatorie_id, utilizator_id)
        references app.calatorii (id, utilizator_id) on delete set null (calatorie_id),
    -- „Am fost” cel mult o dată per obiectiv
    constraint locatii_obiectiv_uq unique (utilizator_id, obiectiv_id)
);
create index if not exists locatii_geom_gix          on app.locatii using gist (geom);
create index if not exists locatii_utilizator_idx    on app.locatii (utilizator_id);
create index if not exists locatii_calatorie_ord_idx on app.locatii (calatorie_id, data_vizita, ordine);

-- -----------------------------------------------------------------------------
-- 7. dorinte  („Vreau să merg”)
-- -----------------------------------------------------------------------------
create table if not exists app.dorinte (
    utilizator_id bigint      not null references app.utilizatori(id) on delete cascade,
    obiectiv_id   bigint      not null references app.obiective(id)   on delete cascade,
    adaugat_la    timestamptz not null default now(),
    primary key (utilizator_id, obiectiv_id)
);

-- -----------------------------------------------------------------------------
-- 8. insigne
-- -----------------------------------------------------------------------------
create table if not exists app.insigne (
    id         smallint generated always as identity primary key,
    cod        varchar(30) not null unique,
    nume       varchar(60) not null,
    descriere  text,
    criteriu   varchar(20) not null check (criteriu in
               ('nr_tari', 'nr_judete', 'km_total', 'nr_locuri', 'nr_obiective', 'regiune_completa')),
    prag       integer     not null check (prag > 0),
    parametru  varchar(30),
    pictograma varchar(50),
    activa     boolean     not null default true,
    constraint insigne_criteriu_uq unique nulls not distinct (criteriu, prag, parametru)
);

-- -----------------------------------------------------------------------------
-- 9. insigne_utilizator
-- -----------------------------------------------------------------------------
create table if not exists app.insigne_utilizator (
    utilizator_id bigint      not null references app.utilizatori(id) on delete cascade,
    insigna_id    smallint    not null references app.insigne(id)     on delete cascade,
    obtinuta_la   timestamptz not null default now(),
    primary key (utilizator_id, insigna_id)
);

-- -----------------------------------------------------------------------------
-- 10. prietenii
-- -----------------------------------------------------------------------------
create table if not exists app.prietenii (
    id            bigint generated always as identity primary key,
    solicitant_id bigint      not null references app.utilizatori(id) on delete cascade,
    destinatar_id bigint      not null references app.utilizatori(id) on delete cascade,
    stare         varchar(12) not null default 'in_asteptare'
                  check (stare in ('in_asteptare', 'acceptata')),
    creat_la      timestamptz not null default now(),
    acceptat_la   timestamptz,
    constraint prietenii_diferiti_ck check (solicitant_id <> destinatar_id)
);
create unique index if not exists prietenii_pereche_uq
    on app.prietenii (least(solicitant_id, destinatar_id), greatest(solicitant_id, destinatar_id));
create index if not exists prietenii_destinatar_idx on app.prietenii (destinatar_id);

-- -----------------------------------------------------------------------------
-- 11. raportari
-- -----------------------------------------------------------------------------
create table if not exists app.raportari (
    id          bigint generated always as identity primary key,
    raportor_id bigint      references app.utilizatori(id) on delete set null,
    raportat_id bigint      not null references app.utilizatori(id) on delete cascade,
    motiv       varchar(20) not null check (motiv in
                ('continut_ofensator', 'date_personale', 'spam', 'altul')),
    detalii     text        check (char_length(detalii) <= 1000),
    stare       varchar(10) not null default 'deschisa'
                check (stare in ('deschisa', 'acceptata', 'respinsa')),
    rezolvat_de bigint      references app.utilizatori(id) on delete set null,
    rezolvat_la timestamptz,
    creat_la    timestamptz not null default now(),
    constraint raportari_diferiti_ck check (raportor_id <> raportat_id),
    constraint raportari_rezolvare_ck check ((stare = 'deschisa') = (rezolvat_la is null))
);
create unique index if not exists raportari_deschisa_uq
    on app.raportari (raportor_id, raportat_id) where stare = 'deschisa';
create index if not exists raportari_raportat_idx on app.raportari (raportat_id, stare);

-- -----------------------------------------------------------------------------
-- actualizat_la automat
-- -----------------------------------------------------------------------------
create or replace function app.seteaza_actualizat_la() returns trigger
language plpgsql as $$
begin
    new.actualizat_la := now();
    return new;
end $$;

drop trigger if exists trg_locatii_actualizat_la on app.locatii;
create trigger trg_locatii_actualizat_la before update on app.locatii
    for each row execute function app.seteaza_actualizat_la();

drop trigger if exists trg_obiective_actualizat_la on app.obiective;
create trigger trg_obiective_actualizat_la before update on app.obiective
    for each row execute function app.seteaza_actualizat_la();

-- -----------------------------------------------------------------------------
-- RLS activ, fără politici: nimic nu e accesibil prin Data API / cheia anon.
-- Flask se conectează ca proprietar al tabelelor (postgres), care ocolește RLS.
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
    foreach t in array array['utilizatori', 'tari', 'judete', 'obiective', 'calatorii', 'locatii',
                             'dorinte', 'insigne', 'insigne_utilizator', 'prietenii', 'raportari']
    loop
        execute format('alter table app.%I enable row level security', t);
    end loop;
end $$;

-- Funcția app.determina_tara_judet și triggerul trg_locatii_tara_judet vin în M2 (T14).
