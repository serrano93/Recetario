-- Esquema del Recetario en Neon (Postgres). Se aplica con `npm run bd:preparar`
-- y se puede repetir sin romper nada.
--
-- El navegador nunca habla con la base de datos: solo las funciones de `api/`,
-- que comprueban la sesión antes de tocar nada.

-- Recetas, semana, compra y ajustes: un único documento compartido. `version`
-- sube en cada cambio (también cuando entra un gasto) y es lo que permite saber
-- si un móvil está al día sin descargarlo todo.
create table if not exists documento (
  id         text primary key,
  data       jsonb   not null,
  version    integer not null default 1,
  updated_at text    not null
);

-- Los gastos van fila a fila: con dinero, que un móvil con datos viejos no
-- pueda pisar lo que ha apuntado el otro (o WhatsApp).
-- Las fechas son texto ISO, igual que en la app, y se comparan como tal.
create table if not exists gastos (
  id          text primary key,
  fecha       text    not null,
  concepto    text    not null,
  centimos    integer not null check (centimos > 0),
  pagado_por  text    not null,
  imputado_a  text[]  not null,
  ajuste      boolean not null default false,
  estado      text    not null default 'confirmado' check (estado in ('confirmado', 'pendiente')),
  origen      text    not null default 'app',
  wa_id       text unique,
  creado      text    not null,
  actualizado text    not null,
  borrado     text
);

-- Plan al que pertenece un gasto (un viaje, la reforma...). Se anadio despues:
-- el alter permite repetir bd:preparar sobre una base que ya existia.
alter table gastos add column if not exists proyecto text;

create table if not exists usuarios (
  nombre          text primary key,
  clave           text    not null,
  fallos          integer not null default 0,
  bloqueado_hasta text
);

-- Permisos de Google Calendar. Nunca salen hacia el navegador.
create table if not exists integraciones (
  person_id     text primary key,
  proveedor     text not null default 'google',
  refresh_token text not null,
  calendar_id   text,
  actualizado   text not null
);
