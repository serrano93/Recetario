# Casa: limpieza en pareja

La quinta pestaña de Laif. Su objetivo es que **se vea todo el trabajo de la casa**,
incluido el invisible, y que el reparto sea justo. No hay marcadores enfrentados:
hay una única barra del 100 % repartida entre los dos colores, una salud de la casa
que es de los dos y un botón de dar las gracias en cada tarea hecha.

## 1. Stack y arquitectura

La pestaña usa el stack que ya tiene Laif. No hace falta montar nada nuevo:

| Pieza | Qué es | Por qué |
|---|---|---|
| Front | Vite + React 19 + TypeScript, CSS propio (`src/styles.css`) | Lo que ya usa la app, sin Tailwind ni librerías de drag & drop |
| Datos | Un documento JSON por hogar en **Neon Postgres** (`api/datos.ts`), con copia en el móvil | Sin conexión funciona igual; la fusión por id (`src/lib/merge.ts`) evita que un móvil pise al otro |
| IA | DeepSeek (API compatible con OpenAI), solo en el servidor | La clave nunca llega al navegador |
| Despliegue | Vercel Hobby | **El tope son 12 funciones** y ya están todas ocupadas, así que la IA de Casa va dentro de `api/menu.ts`, con modos `casa-*` |

```
src/
  types.ts                  TareaCasa, RegistroCasa, RecompensaCasa, CanjeCasa, CronicaCasa
  lib/casa.ts               Motor puro: puntos, semana, reparto, salud, equilibrio, radar, "hoy no llego"
  lib/casa.test.ts
  lib/casaIA.ts             Prompts, JSON Schemas y lectores defensivos de las 4 funciones de IA
  lib/casaIA.test.ts
  lib/casaCliente.ts        Llamadas del navegador a /api/menu (modos casa-*)
  lib/casaStore.ts          useCasa(): alta/edición con sellos y lápidas, más el modo ejemplo en memoria
  lib/validate.ts           Saneado de lo que llega (parseTareaCasa, parseRegistroCasa...)
  lib/merge.ts              Fusión: las gracias se unen persona a persona
  views/CasaView.tsx        Calendario semanal, barras, drag & drop, radar y crónica
  components/casa/Tarjeta.tsx   Tarjeta pendiente/hecha (sello de autoría y botón de gracias)
  components/casa/Hojas.tsx     Detalle de tarea, + Extra (con IA) y tienda
api/
  menu.ts                   + modos casa-estimar, casa-planificar, casa-entrada y casa-cronica
```

Si algún día se quiere pasar a Next.js + Supabase, el motor (`casa.ts`) y la IA
(`casaIA.ts`) son TypeScript puro y se llevan tal cual. El esquema relacional
equivalente está en el apartado siguiente.

## 2. Modelo de datos

### Cómo está guardado hoy

Dentro del documento compartido (`AppData`), seis listas con `id` y `updatedAt`:

- `tareasCasa`: el catálogo (`nombre`, `zona`, `minutos`, `pereza` 1 / 1,5 / 2, `cadencia`, `cadaDias`).
- `registrosCasa`: cada tarea **en el calendario**, ya sea planificada, movida o hecha. Copia
  minutos, pereza y título de la tarea para que editar el catálogo no reescriba el pasado.
  La autoría va en `hechoPor` y `hechoEn` (instante real). `para` es la persona propuesta
  por el planificador. `kudos` guarda `{persona: instante}`. Las extras se marcan con `extra: true`
  y no llevan `tareaId`.
- `recompensasCasa`, `canjesCasa`, `cronicasCasa`.
- `pausasCasa`: los viajes de los dos (`desde`, `hasta` incluidos y `motivo` opcional).

**Instancias virtuales.** No se guarda una fila por cada día y cada diaria: el calendario las
calcula y solo las guarda cuando alguien las toca. Por eso los ids son deterministas:
`rc_<tarea>_<fecha>` para las diarias, `rc_<tarea>_s<lunes>` para las semanales y
`rc_<tarea>_v<vence>` para las periódicas. Así, si los dos móviles completan la misma tarea,
no sale duplicada.

### Esquema relacional equivalente (Postgres / Supabase)

```sql
create type cadencia_casa as enum ('diaria', 'semanal', 'periodica');
create type zona_casa as enum ('cocina','banos','salon','dormitorio','terraza','mascotas','general');

create table users (
  id          text primary key,              -- 'javi', 'andrea'
  household   uuid not null,
  name        text not null,
  avatar_url  text,
  color       text not null check (color ~ '^#[0-9a-f]{6}$'),
  created_at  timestamptz not null default now()
);

create table tasks_catalog (
  id           text primary key,
  household    uuid not null,
  nombre       text not null,
  zona         zona_casa not null default 'general',
  minutos      int  not null check (minutos between 1 and 600),
  pereza       numeric(2,1) not null check (pereza in (1, 1.5, 2)),
  cadencia     cadencia_casa not null,
  cada_dias    int  not null check (cada_dias >= 1),
  pausada      boolean not null default false,
  created_by   text references users(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Instancias en el calendario y tareas completadas (incluye extras).
create table task_logs (
  id            text primary key,              -- determinista: rc_<tarea>_<clave>
  household     uuid not null,
  task_id       text references tasks_catalog(id) on delete set null,
  titulo        text not null,                 -- copia: el pasado no cambia si cambia el catálogo
  zona          zona_casa not null,
  fecha         date not null,                 -- día del calendario
  fecha_original date,                         -- dónde la puso el planificador (para trazar movimientos)
  minutos       int not null,
  pereza        numeric(2,1) not null,
  puntos        int generated always as (round(minutos * pereza)) stored,
  asignado_a    text references users(id),     -- propuesta del planificador
  hecho_por     text references users(id),
  hecho_en      timestamptz,                   -- instante real: de aquí arranca el siguiente ciclo
  extra         boolean not null default false,
  created_by    text references users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((hecho_por is null) = (hecho_en is null))
);
create index on task_logs (household, fecha);
create index on task_logs (task_id, hecho_en desc);   -- "Última vez"

create table kudos (
  log_id     text references task_logs(id) on delete cascade,
  from_user  text references users(id),
  created_at timestamptz not null default now(),
  primary key (log_id, from_user)
);

create table rewards (
  id         text primary key,
  household  uuid not null,
  titulo     text not null,
  coste      int not null check (coste > 0),
  emoji      text
);

create table reward_redemptions (
  id         text primary key,
  reward_id  text references rewards(id),
  user_id    text references users(id) not null,
  coste      int not null,                     -- copia del precio del momento
  usado      boolean not null default false,
  created_at timestamptz not null default now()
);

create table weekly_summaries (
  household   uuid not null,
  semana      date not null,                   -- lunes
  titulo      text not null,
  texto       text not null,
  destacados  jsonb not null default '{}',     -- {user_id: frase}
  salud       int,
  stats       jsonb,                           -- lo que se le pasó al cronista
  created_at  timestamptz not null default now(),
  primary key (household, semana)
);
```

```sql
create table house_pauses (
  id         text primary key,
  household  uuid not null,
  desde      date not null,
  hasta      date not null check (hasta >= desde),   -- incluido
  motivo     text,
  updated_at timestamptz not null default now()
);
```

Con Supabase se añadiría RLS por `household` en todas las tablas.

## 3. Reglas del motor (`src/lib/casa.ts`)

- **Puntos** = minutos × pereza (×1, ×1,5, ×2).
- **Diarias**: una por día. Si se hacen todas las de un día, hay **+10 de equipo**.
- **Semanales**: se reparten solas por la semana. Cada una cae cerca del día en que le toca (±3)
  y en el día con menos carga, empezando por las más pesadas. En la semana actual se guardan
  en cuanto se ven, para que no cambien de día cada vez que se completa otra.
- **Periódicas**: cuando les quedan 5 días o menos, aparecen en *¿Tienes 15 min extra?*.
  Se pueden arrastrar a un día o completar directamente.
- **Reseteo dinámico**: el siguiente vencimiento se cuenta desde `hechoEn`, es decir, el
  día real en que se hizo, no el planificado.
- **Hoy no llego**: lo de hoy que no es diaria ni lleva ya 3 días o más de retraso pasa al
  más ligero de los 3 días siguientes.
- **No aplica**: una tarea que ese día no toca (cenáis fuera y no hay que cocinar) se marca
  desde su ficha. Queda tachada en gris con quién la marcó, no suma puntos a nadie, no resta
  salud, no cuenta para el bonus de las diarias ni para la carga del día, y no se puede mover
  ni repartir. Sale en la bitácora y se deshace con *Sí aplica*.
- **Viajes (casa en pausa)**: en los días de un viaje de los dos no hay diarias ni se
  reparten semanales, y la IA tampoco puede poner nada en ellos. Lo pendiente que ya estaba
  guardado en esos días se oculta y, si es una semanal, se vuelve a repartir en los días que
  sí estáis (lo hecho y las extras se quedan). El reloj de las periódicas se para: los días
  de viaje no cuentan para `cadaDias`, y una que vence durante el viaje pasa al primer día de
  vuelta. Esos días no restan salud, *Hoy no llego* se los salta y no se puede arrastrar nada
  a ellos.
- **Salud de la casa**: empieza en 100. Resta 2 por cada diaria olvidada; 4, 6 u 8 por cada
  semanal pasada de su día, según la pereza; y 2 por cada día de retraso de una periódica,
  con un máximo de 10 por tarea.
- **Equilibrio**: es una barra con los puntos **acumulados desde el principio**; no se
  reinicia el lunes. La zona 45–55 % se marca en el centro. Al lado van los minutos, las
  micro-tareas (diarias, ligeras y extras), las gracias recibidas y, debajo, lo sumado esta
  semana. El reparto (con o sin IA) compensa con ese acumulado: quien va por detrás recibe
  más. La crónica del domingo sigue hablando solo de su semana, y la salud de la casa
  también es semanal.
- **Tienda**: el saldo de cada uno es lo que ha hecho, en puntos, menos lo que ha canjeado.

## 4. Prompts de IA (`src/lib/casaIA.ts`)

Los cuatro prompts del sistema completos están en el código. Cada uno lleva su JSON Schema
(`SCHEMA_ESTIMADOR`, `SCHEMA_PLANIFICADOR`, `SCHEMA_ENTRADA`, `SCHEMA_CRONISTA`) incrustado
en el texto, porque el modo json de DeepSeek no acepta un schema como parámetro. Detrás de
cada prompt hay un lector que **no se fía de la respuesta**: descarta ids que no se le dieron,
fechas que no están en la lista y personas que están de viaje ese día, y redondea la pereza
al escalón más cercano.

| Modo | Entrada | Salida (schema) | Temperatura |
|---|---|---|---|
| `casa-estimar` | texto libre | `{nombre, minutos_estimados, multiplicador_pereza, frecuencia_dias, zona_casa}` | 0,2 |
| `casa-planificar` | días libres, personas con días fuera, tareas con vencimiento, carga fija, puntos que ya llevan | `{asignaciones:[{tarea_id, fecha, persona_id}], resumen}` | 0,3 |
| `casa-entrada` | frase + pendientes de hoy y ayer | `{completadas:[id], extras:[{titulo, minutos, pereza, zona}]}` | 0,1 |
| `casa-cronica` | puntos, minutos, micro-tareas, gracias, lo más pesado, la constancia y los extras de cada uno | `{titulo, texto, destacados:{persona: frase}}` | 0,8 |

Estas son las reglas de cada prompt, por orden de prioridad:

- **Planificador**: cada tarea va exactamente una vez; nunca a alguien que esté fuera; el reparto
  queda al 50 % (y siempre dentro de 45–55 %); los días se igualan contando la carga fija;
  cada tarea queda cerca de su vencimiento; y las odiosas se alternan. Los días fuera salen
  de los planes de la app que bloquean comida y cena, es decir, de un viaje.
- **Cronista**: es imparcial, con el mismo espacio y el mismo calor para los dos. Valora igual
  el esfuerzo pesado y la constancia silenciosa, usa datos concretos sin inventar, no dice
  quién "ganó" y, si hay desequilibrio, lo sugiere en positivo.

## 5. La interfaz

Arriba están siempre la salud de la casa y la barra de equilibrio, y debajo cuatro secciones:

- **Hoy** (la portada de la pestaña): *Rutina diaria* (con el contador para el bonus de
  equipo), *Toca hoy* (con *Hoy no llego*), *Se quedó atrás* (lo que no se hizo en días
  anteriores de la semana), *¿Tienes 15 min extra?* y *Extras de hoy*. Arriba, cuántos
  minutos quedan y los puntos de hoy de cada uno.
- **Semana**: el calendario de lunes a domingo, en columnas en escritorio y día a día en
  el móvil. Tiene la tira fija de 7 días (carga y progreso, y destino al arrastrar), los
  comodines, arrastrar y soltar con ratón o dedo (Escape cancela), *Repartir con IA*, el
  radar por zonas y la crónica. Las diarias, las hechas y los días pasados no admiten
  movimientos. *Mover a…* en la ficha de cada tarea es la alternativa accesible.
- **Bitácora**: la actividad de los últimos 14 días (se pueden cargar más), agrupada por
  día con los puntos de cada uno. Recoge quién hizo qué y a qué hora, las gracias dadas y
  los canjes de la tienda. Encima, las crónicas de semanas anteriores. Cada entrada tiene
  una papelera para lo apuntado por error, que pide confirmación en la misma línea: una
  extra se borra, una tarea del catálogo vuelve a pendiente (y pierde sus gracias), unas
  gracias se retiran, un *no aplica* vuelve a pendiente y un canje se anula devolviendo
  los puntos.
- **Catálogo**: las tareas agrupadas en diarias, semanales y mantenimiento, con la última
  vez que se hizo cada una. Cada tarea se puede editar (con *Estimar* por IA), pausar o
  borrar. Editar una tarea actualiza también lo pendiente de hoy en adelante, y borrarla
  quita lo pendiente pero deja lo hecho en la bitácora. Debajo está la tienda, también
  editable.

**✈️ Viajes** abre la lista de viajes para añadir, editar o borrar periodos. Cuando hay uno
en curso o empieza en 7 días o menos, sale un aviso encima. En *Semana* los días de viaje
salen rayados con el motivo, y en *Hoy* se ve *Casa en pausa*.

**+ Extra** sirve para apuntar algo con tus palabras ("ya he puesto el lavavajillas y…")
o a mano. Desde ahí también se puede añadir la tarea al catálogo para que se repita.

Con sesión iniciada, "yo" es quien ha entrado. Sin sesión, o con los datos de ejemplo, se
elige con *Soy*.

### Avisos de gracias

- **Dentro de la app**: cuando el otro te da las gracias, aparece un punto en la pestaña
  Casa y un aviso arriba ("Andrea te da las gracias · Limpiar los baños"). Se quitan con
  *Visto*. Lo visto se guarda en cada móvil y para cada persona.
- **Del sistema**: el botón *🔔 Avisarme* pide permiso. A partir de ahí, las gracias que
  llegan con la sincronización (cada 15 s con la app abierta) generan una notificación,
  también en el móvil Android (a través del service worker). Al abrir la app no se
  notifica lo que ya había: eso se ve en el aviso de dentro.
- **Límite**: con la app cerrada del todo no llegan. Para eso haría falta push desde el
  servidor (Web Push con claves VAPID), y el plan Hobby ya no admite más funciones.

## 6. El domingo automático

El cron diario de Vercel (`/api/google/sync`, 06:00 UTC) también hace el trabajo de la casa
(`api/_lib/casaCron.ts` → `src/lib/casaDominical.ts`). Corre aunque Google no esté
configurado, y si falla, la sincronización con Google sigue igual.

- **Domingo**: reparte la semana que empieza al día siguiente. Las semanales y las
  periódicas que vencen esa semana reciben día y persona propuesta (`para`), equilibrando
  al 50 %. No asigna nada a quien tenga un viaje apuntado en Planes. Si la IA no está o
  falla, reparte sin ella con un algoritmo propio (`asignarPersonas`).
- **Lunes**: escribe la crónica de la semana que acaba de terminar (necesita IA).
- **Es idempotente**: si la semana ya tiene reparto o la crónica ya existe, no hace nada ni
  gasta IA. Guarda con la misma fusión que los móviles, así que no pisa lo que estén
  haciendo.

Desde la app se puede repetir a mano: *Repartir con IA* (que reparte sin IA si esta falla)
y *Escribirla ya*.
