# Laif (antes Recetario)

Web app de recetas, menús de la semana y lista de la compra para dos personas
con horarios flexibles.

- **Gastos** (portada) — quién debe a quién, apuntar un gasto y el historial: lo
  posterior a las últimas cuentas arriba y los meses anteriores plegados.
- **Cocina**, con tres partes:
  - **Semana** — calendario rodante de 7 días **desde hoy** (no de lunes a
    domingo). Cada día tiene comida y cena, y cada hueco admite una comida
    compartida o una distinta para cada uno.
  - **Comidas** — el repertorio: todo lo que se puede comer o cenar, buscable por
    nombre, etiqueta o ingrediente. Aquí se escriben y editan las recetas, y está
    el **constructor** que calcula cantidades y calorías por ti.
  - **Compra** — se calcula sola a partir de lo planificado: suma cantidades, las
    escala según cuánta gente coma y descuenta lo que ya hay en la despensa. Va
    **agrupada por sección del súper**, en orden de recorrido.
- **Ajustes** — copiar el recetario para dárselo a una IA y pegar su respuesta,
  copias de seguridad, despensa, Google Calendar y sesión.

- **Casa** — la quinta pestaña: el calendario semanal de la limpieza en pareja.
  Cada tarea hecha se tiñe del color de quien la hizo y el otro le puede dar las
  gracias; una barra única enseña el reparto de la semana (objetivo 45–55 %).
  Detalles, modelo de datos, prompts de IA y arquitectura en [`docs/casa.md`](docs/casa.md).

## Gastos (las cuentas de la casa)

Cada gasto apunta **quién puso el dinero** (Javi, Andrea o la cuenta conjunta)
y **a quién se imputa** (uno solo, o los dos). De ahí sale el balance:

- Pagado de **la conjunta** = cada uno puso su mitad, así que un gasto de los
  dos no crea deuda. Si se paga de la conjunta algo solo de uno, ese le debe la
  mitad al otro (usó su parte de la cuenta).
- Pagado **de un bolsillo** un gasto de los dos: el otro debe la mitad. El caso
  del súper: si Javi paga 100 € de su dinero, Andrea le debe 50 € (los pone en
  la conjunta o se los bizumea).
- Un gasto imputado a uno solo pagado por el otro: deuda por el importe entero.
- Cada uno pagando lo suyo no mueve el balance.

Las cuentas se hacen en céntimos y cada deuda se redondea al céntimo; las deudas
en los dos sentidos se cancelan entre sí. La aritmética vive en `src/lib/gastos.ts`
y está cubierta por tests (`gastos.test.ts`).

**Hacer cuentas.** Cuando el balance no es cero, el botón apunta la liquidación:
quien debe paga al otro el importe exacto y el balance vuelve a cero **sin
borrar el historial** (la fila queda marcada como *liquidación* y se puede
borrar si no hacía falta). Al tocar un gasto se edita o se borra. Los gastos se sincronizan y fusionan como el resto de
la app: cada uno apunta los suyos y no se pisan.

Los gastos **no se editan con una IA**: el documento que se copia en Ajustes no los
incluye, y reemplazar o reiniciar el recetario nunca los toca — viven solo en su
pestaña y se vacían únicamente borrándolos allí.

### Apuntar hablando

`POST /api/gastos` con `Authorization: Bearer $GASTOS_TOKEN` y `{ "accion", "quien", ... }`:
`apuntar` (`concepto`, `importe`, y opcionales `pagado_por`, `de`, `fecha`, `pendiente`),
`confirmar`, `corregir`, `borrar` y `balance`. Sin decir más, paga quien escribe y es de
los dos. Lo apuntado con `pendiente` (fotos de tickets) no cuenta hasta confirmarlo, en el
chat o en la app. Lo usan Lumen y n8n; la lógica está en `api/_lib/porChat.ts`.

## Los planes ("Javi come fuera", "Andrea de viaje")

En la pestaña Semana, el botón **Plan** crea cualquier evento con título libre,
rango de fechas y a quién afecta. Si marcas *comida* o *cena*, esas personas
dejan de contar: el calendario deja de pedirte que cocines para ellas y **la
lista de la compra no compra su parte**.

## Valoraciones

En la ficha de cada receta, **Javi y Andrea puntúan por separado** de 0,5 a 5
estrellas. Cada estrella tiene dos mitades: la izquierda pone media y la derecha
entera. Tocar el valor que ya está puesto lo quita.

Se guardan por persona a propósito. Que a uno le encanten las lentejas y al otro
no es información útil, y promediarla a 3 la perdería: la media solo se usa para
enseñarla en la lista y para que las mejor valoradas suban al principio.

**Quitar una valoración guarda un 0, no borra la clave.** Al fusionar con el otro
móvil, una clave que falta se rellena con lo que tuviera el otro lado — así que
borrarla sin más haría que la valoración volviera sola en la siguiente
sincronización. Las valoraciones también se unen persona a persona al fusionar
(`src/lib/merge.ts`), para que valorar los dos a la vez no pise una de las dos.

## El constructor de recetas

El botón del gorro de cocinero (encima del **+**, en Comidas) abre un asistente:
eliges proteína, verduras e hidratos, cómo lo vas a cocinar, y te devuelve una
receta con **cantidades, pasos y macros**. Lo que sale se abre en el editor de
siempre, así que se puede retocar antes de guardar; si no guardas, no existe.

**El reparto del plato.** De partida, una comida es 50 % proteína / 25 % verdura
/ 25 % hidrato, y una cena 25 / 50 / 25. No es obligatorio: son los números que
aparecen puestos y se cambian en *Ajustar porcentajes*. No hace falta que sumen
100, se usa la proporción entre los tres.

**Las cantidades salen en crudo.** El reparto se hace sobre la comida **ya
hecha** y luego se convierte, porque el arroz casi triplica su peso al hervir y
el pollo pierde un cuarto. Repartir en crudo daría un plato que es casi todo
arroz. Cada alimento lleva su factor en `src/lib/alimentos.ts`.

Además hay **preparación** (decide los pasos y el aceite), **salsas**, **extras**
y **especias**. Salsas y extras van con ración fija: no entran en el reparto,
pero sí escalan con los comensales. Las especias van sin cantidad y marcadas
como básicas, así que **no aparecen en la lista de la compra** — igual que la
sal o el aceite.

**Las calorías no se guardan en ningún sitio.** Se deducen del nombre de cada
ingrediente contra el catálogo (`src/lib/nutricion.ts`), así que funcionan igual
en las recetas escritas a mano y en las que traiga una IA, y si mañana se corrige
un número del catálogo se corrigen todas las recetas a la vez. Cuando no se
reconocen al menos dos tercios de los ingredientes, la ficha no enseña macros:
un número a medias engaña más de lo que ayuda.

## Planes (viajes, casa, citas y metas)

La cuarta pestaña. Arriba, una tira con la semana (un punto en los días con algo)
y la agenda del día elegido; debajo, una tarjeta por plan. Cada plan es de un tipo
y trae sus propias herramientas:

- **Viaje**: fechas (con cuenta atrás), itinerario por días con enlace a Maps,
  maleta con lista básica, reservas con código y enlace, y presupuesto frente a lo
  gastado de verdad. **Al poner fechas se crea un plan que bloquea comida y cena**,
  así el planificador no pide cocinar y la lista de la compra no cuenta esos días.
- **Casa y decoración**: qué comprar (foto, precio, tienda y estado: idea →
  elegido → pedido → en casa), total previsto y ya en casa, medidas y presupuesto.
- **Citas y planes**: banco de ideas con categoría, precio y dónde; **sorteo** con
  filtros; al marcar una como hecha pasa a **recuerdo** con fecha, foto y la nota
  de cada uno.
- **Meta de ahorro**: objetivo y fecha límite, aportaciones, progreso y cuánto
  ahorrar al mes para llegar a tiempo, más hitos.
- **Otro**: tareas y presupuesto.

Todos llevan un **tablero de inspiración** con fotos y enlaces. Un enlace pegado
se completa solo (título, foto y precio) leyendo sus etiquetas Open Graph
(`api/enlace.ts`, con protección contra SSRF: solo http(s), puertos 80/443, sin
IPs privadas, comprobadas en la propia conexión). Las fotos se reducen en el móvil
(1600 px, WebP) y se suben a **Vercel Blob** (`api/subir.ts`): hay que crear un Blob
store en Vercel (Storage) y conectarlo al proyecto para que exista
`BLOB_READ_WRITE_TOKEN`; sin él los enlaces funcionan y las fotos avisan de que falta.

Un gasto puede apuntarse a un plan (selector en «Apuntar gasto»), y el plan suma lo
que se ha gastado de verdad. Hace falta la columna `gastos.proyecto`: se añade sola
al primer uso, y `npm run bd:preparar` también la crea.

En el documento, los planes son `proyectos` y lo que contienen son `piezas`
(una fila por parada, compra, idea…), para que lo que añade cada uno al mismo plan
se fusione sin pisarse.

## Planificar el menú con IA

En **Cocina → Semana → Planificar menú con IA** (o desde la portada, si no hay
menú) se abre un asistente en cuatro pasos:

1. **Días**: cuántos (1 a 7), desde cuándo y si comidas, cenas o las dos. Avisa de
   los huecos que ya tienen algo y de los que no se cocinan en casa (viajes,
   comidas fuera); lo ya planificado se respeta salvo que pidas sustituirlo.
2. **Objetivos**: calorías y macros al día **de cada uno**. Con eso se ajusta la
   ración: a quien le toca más come más del mismo plato, y la lista de la compra
   suma raciones, no personas.
3. **Ingredientes**: *hay que gastar* (restos de la nevera, la IA los usa sí o sí),
   *estrella* (salen en varios platos) y *evitar*; tiempo máximo y estilo.
4. **Menú**: una propuesta por hueco. Cada plato se puede **fijar**, cambiar por
   **otro** o quitar, y se regenera lo que no está fijo.

Al guardar, la IA escribe la receta de cada plato nuevo (ingredientes en crudo y
en singular, para que el catálogo calcule los macros) y todo entra al calendario.
Se guarda una copia antes, así que en **Ajustes → Copia de seguridad** siempre hay
**Deshacer**. Si una receta no se puede escribir, el plato entra igualmente con su
nombre para completarlo a mano.

La IA es **DeepSeek** (`deepseek-chat`) y se llama solo desde el servidor
(`api/menu.ts`): la clave `DEEPSEEK_API_KEY` no llega nunca al móvil. Una semana
de menú cuesta menos de un céntimo. Va en dos tiempos (primero un plato por hueco
y luego la receta de cada uno, de cuatro en cuatro) para no pasarse del tiempo de
la función. Sin la clave, el asistente avisa de que falta.

## Copia de seguridad

**Ajustes → Copia de seguridad** copia o descarga todo el recetario como JSON, y
permite restaurarlo pegándolo (**Fusionar** añade y actualiza sin tocar el resto;
**Reemplazar** lo sustituye entero). Antes de cualquiera de las dos se guarda una
copia local. El JSON se valida: lo que no se entiende se descarta y te avisa, en
vez de romper la app. Los gastos no entran: viven solo en su pestaña.

## Puesta en marcha

```bash
npm install
npm run dev
npm test     # tests de la fusión y del mapeo de calendario
npm run verify   # build + tests + comprobar que no se filtran secretos
```

Con `npm run dev` la app funciona guardando solo en el navegador. Para probarla
entera, con acceso y sincronización, `npm run local`: levanta las funciones de
`api/` sobre un Postgres en memoria (usuarios `javier` y `andrea`, contraseña
`prueba-local`).

## En producción

- **App:** https://recetitasamorosas.vercel.app
- **Base de datos:** Neon (Postgres). El esquema está en [`db/schema.sql`](db/schema.sql).

La rama de producción es `claude/hola-8ryaj0`: cada push despliega solo.
En el móvil, *Compartir → Añadir a pantalla de inicio* la instala como app
(el manifest y los iconos ya están puestos).

## Cómo funciona el acceso

Se entra con **nombre y contraseña**, sin email. Las cuentas viven en la tabla
`usuarios` (contraseña cifrada con scrypt) y la sesión es un texto firmado con
`SESSION_SECRET` que dura 180 días. Cinco fallos seguidos bloquean la cuenta 15
minutos. No hay registro: solo existen las cuentas creadas a mano.

El navegador **nunca habla con la base de datos**: todo pasa por `api/`, que
comprueba la sesión.

### Crear o cambiar una cuenta

Con `DATABASE_URL` en `.env.local`:

```bash
npm run usuario -- javier
npm run usuario -- andrea
```

Pide la contraseña sin enseñarla. Repetirlo la cambia.

## Montarlo de cero en otra cuenta

1. Crea un proyecto en [neon.tech](https://neon.tech) y copia la cadena de conexión.
2. En Vercel, **Settings → Environment Variables**:

   ```
   DATABASE_URL=postgresql://...
   SESSION_SECRET=<texto aleatorio de 32 caracteres o más>
   ```

3. En local, los mismos valores en `.env.local`.
4. `npm run bd:preparar` y crea las cuentas.
5. Despliega.

## Backend

Las funciones serverless viven en `api/` y las despliega Vercel sola: acceso,
sincronización, Google Calendar y Alexa.

El `rewrites` de `vercel.json` lleva una negación (`/((?!api/).*)`) a propósito:
sin ella, el catch-all de la SPA se traga las rutas de API y `/api/loquesea`
devuelve el `index.html` con un 200 tan tranquilo.

El plan Hobby admite como mucho 12 funciones: cada `.ts` de `api/` (fuera de
`_lib/`) cuenta, y ahora mismo hay justo 12. Los tests quedan fuera con
`.vercelignore`.

Para el asistente de menús hace falta `DEEPSEEK_API_KEY` (de platform.deepseek.com)
en las variables de Vercel. `npm run local` también sirve `/api/menu`; con
`DEEPSEEK_BASE_URL` se puede apuntar a un servidor de pruebas.

Los secretos de servidor van en variables **sin** el prefijo `VITE_`, que es lo
que las dejaría dentro del bundle público.

## Google Calendar

Sincroniza en las dos direcciones, y cada persona conecta su propia cuenta
porque "quién no come en casa" es individual.

**Leer.** Los eventos que afectan a una comida entran como planes marcados
*calendario*. Se combinan dos señales: que el evento pise la franja de comer
(13:00–16:00) o la de cenar (20:30–23:00), y palabras clave configurables. Lo
demás se ignora a propósito: una reunión de las 10 o un cumpleaños no tienen
nada que ver con si esa noche hay que cocinar.

Si un plan importado sobra, el botón de borrar lo apunta como **ignorado** y no
vuelve. Si lo editas a mano deja de ser de Google y ya no se refresca.

> Cuidado al añadir palabras clave vagas. `fuera` parece buena idea hasta que
> "comer fuera" te borra también la cena — pasó durante el desarrollo y lo pilló
> un test.

**Escribir.** Las comidas se publican como eventos en el calendario principal de
cada cuenta de Google. No se guarda el id de cada evento: en cada sincronización
se compara el calendario con el plan y se crea, actualiza o borra lo que haga
falta. Así no hay estado que se descuadre, y si alguien borra un evento a mano,
la siguiente sincronización lo repone.

**Sin bucles.** Cada evento que crea la app lleva una marca en
`extendedProperties`; al leer, esos eventos se reconocen y se descartan, así que
publicar y leer del mismo calendario no entra en bucle. Los calendarios que aún
se llamen "Recetario" (de la versión anterior) se excluyen al leer por
compatibilidad.

Sincroniza al abrir la app (como mucho cada 30 min) y una vez al día por cron.

### Conectarlo (Google Cloud Console)

El panel de Google movió estos ajustes: ya **no** están en "APIs y servicios →
Credenciales", sino en una sección aparte llamada **Google Auth Platform**. Los
enlaces directos van más rápido que buscarlos por el menú.

**1. Proyecto y API.** Crea un proyecto (selector arriba a la izquierda) y activa
la API de Calendar:
<https://console.cloud.google.com/apis/library/calendar-json.googleapis.com> →
**Habilitar**.

**2. Configura la pantalla de consentimiento.**
<https://console.cloud.google.com/auth/overview> → **Comenzar**. Te pedirá:

- *Nombre de la app*: Laif. *Correo de asistencia*: el tuyo.
- *Público*: **Externo**. (Interno solo existe con Google Workspace; con cuentas
  de Gmail normales no aparece.)
- *Datos de contacto*: tu correo.

**3. Estado de publicación.** <https://console.cloud.google.com/auth/audience>

Aquí hay que elegir, y las dos opciones son válidas:

- **Prueba** (lo que usamos). Añade los dos correos en *Usuarios de prueba*.
  Funciona todo, pero Google caduca el permiso **cada 7 días** y hay que volver
  a conectar. La app avisa con un aviso y un botón de reconectar en cuanto pasa,
  así que son dos toques por semana.
- **En producción**. El permiso ya no caduca, pero Google exige un **dominio
  autorizado verificado en Search Console**, y `vercel.app` no sirve porque el
  dominio no es tuyo. Hace falta un dominio propio (~10 €/año) o uno gratuito de
  <https://nic.eu.org> (gratis de verdad, pero la aprobación tarda días).

Publicar **no** obliga a pasar la verificación de Google para uso personal con
menos de 100 usuarios; lo único que hace falta es el dominio.

**4. Crea las credenciales.**
<https://console.cloud.google.com/auth/clients> → **Crear cliente**:

- *Tipo de aplicación*: **Aplicación web**.
- *Nombre*: el que quieras, solo lo ves tú.
- *URIs de redirección autorizados* → **Añadir URI**:
  ```
  https://recetitasamorosas.vercel.app/api/google/callback
  ```
  Tiene que coincidir **exactamente**: sin barra final y con https.
- **Crear**. Copia el *ID de cliente* y el *secreto* — el secreto solo se enseña
  una vez.

Luego, en Vercel → *Settings → Environment Variables*:

```
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
```

y vuelve a desplegar.

**5. Al conectar por primera vez** saldrá un aviso de *"Google no ha verificado
esta aplicación"*. Es lo normal en una app privada sin verificar: pulsa
**Configuración avanzada → Ir a Recetario (no seguro)**. Solo la primera vez, y
solo para las personas que conectáis vosotros.

Hasta que esas dos variables estén puestas, la sección dice "sin configurar" y el
resto de la app funciona igual.

## Alexa

Skill privada, en modo desarrollo: solo funciona en vuestras cuentas de Amazon,
así que no pasa certificación ni necesita *account linking*.

Qué entiende:

| Dices | Hace |
|---|---|
| *«Alexa, pregunta a colibrí lunar qué cenamos hoy»* | Lee el plan de ese día |
| *«Alexa, dile a colibrí lunar que apunte tomates»* | Lo añade a la compra |
| *«Alexa, pregunta a colibrí lunar qué lleva las lentejas»* | Enumera los ingredientes |
| *«Alexa, pregunta a colibrí lunar cómo se hacen las lentejas»* | Los pasos, uno a uno; di «siguiente» |
| *«Alexa, dile a colibrí lunar que Andrea come fuera mañana»* | Crea el plan y recalcula la compra |

Si no dices si es comida o cena, se deduce de la hora: antes de las cuatro,
comida; después, cena. Preguntar «¿comida o cena?» a las nueve de la noche sería
de robot.

### Seguridad del endpoint

`/api/alexa` está abierto a internet, así que:

- **Se verifica la firma de Amazon** contra el cuerpo **crudo** de la petición.
  Por eso el endpoint desactiva el parseo automático (`bodyParser: false`):
  parsear y volver a serializar cambia algún byte y la firma dejaría de cuadrar.
- **Se comprueba el id de la skill.** Que una petición venga firmada por Amazon
  solo prueba que viene de Alexa, no de *vuestra* Alexa. Sin `ALEXA_SKILL_ID`
  configurado el endpoint **no atiende a nadie**: falla cerrado a propósito.
- **Se rechazan las peticiones de más de 150 segundos**, que es lo que frena
  reenviar una capturada.

### Montarla (Amazon Developer Console)

1. [developer.amazon.com/alexa/console/ask](https://developer.amazon.com/alexa/console/ask)
   → **Crear Skill**. Nombre: Recetitas Amorosas. Idioma: **Español (ES)**.
   Modelo: **Custom**. Alojamiento: **Provision your own**.
> El nombre de invocación es **colibrí lunar**, y no significa nada a
> propósito. Alexa+ resuelve el nombre por lo que SIGNIFICA, y cualquier
> palabra que ella asocie a una función suya se la queda antes de llegar a la
> skill. Comprobado tres veces: «recetario» → «tu biblioteca de cocina está
> vacía»; «recetitas amorosas» → se puso a buscar recetas románticas en
> internet; «libreta violeta» → se fue a las listas y notas.
>
> Al elegir nombre, evita todo lo que Alexa ya hace: receta, cocina, menú,
> plato, comida, lista, libreta, nota, compra, música, luz, casa, calendario,
> alarma. Dos palabras que no describan nada.

2. En **Build → JSON Editor**, pega el contenido de
   [`alexa/modelo-interaccion.json`](alexa/modelo-interaccion.json) y guarda.
   Luego **Build Model**.
3. En **Build → Endpoint**, elige **HTTPS** y pon:
   ```
   https://recetitasamorosas.vercel.app/api/alexa
   ```
   En el desplegable del certificado: *«Mi punto de enlace es un subdominio de
   un dominio que tiene un certificado comodín de una autoridad certificadora»*.
4. Copia el **Skill ID** (arriba, junto al nombre) y añádelo en Vercel como
   `ALEXA_SKILL_ID`. Vuelve a desplegar.
5. Pruébala desde la pestaña **Test** de la consola, poniendo el desplegable en
   **Development**. Al estar tu cuenta de Amazon vinculada, también funcionará
   en tus Echo.

Si cambias los nombres de las personas en la app, actualiza también el tipo
`Persona` del modelo de interacción y vuelve a hacer **Build Model**.

## Cómo está montado

Todo el estado es un único objeto JSON (`AppData` en `src/types.ts`). Es una
decisión deliberada: los datos son pequeños, siempre se leen enteros, y así
"exportar para la IA" es exactamente lo mismo que hay en la base de datos.
En Neon vive en la tabla `documento`, salvo los gastos, que van fila a fila en `gastos`.

```
src/
  types.ts        modelo de datos (el contrato con la IA)
  store.tsx       estado, guardado local y sincronización
  lib/
    dates.ts        fechas en local, sin librerías
    ingredients.ts  parseo, escalado y suma de la compra
    alimentos.ts    catalogo de alimentos con macros y rendimiento al cocinar
    nutricion.ts    calorias de una receta, deducidas del nombre (+ tests)
    constructor.ts  reparto del plato, preparaciones y pasos (+ tests)
    plan.ts         quién come en casa cada día
    validate.ts     saneado de JSON de fuera; nunca lanza
    menuIA.ts       asistente de menús: mensajes, lectura de la respuesta y raciones
    menuCliente.ts  llamadas a /api/menu y reparto en paralelo
    planes.ts       agenda, ahorro, sorteo y viaje → plan que bloquea comidas
    imagen.ts       reducir y subir fotos, vista previa de enlaces
    servidor.ts     acceso y llamadas a api/
    sincronizador.ts reglas de la sincronización (+ tests)
    merge.ts        fusión sin perder lo que hizo el otro (+ merge.test.ts)
    valoracion.ts   estrellas por persona y media (+ tests)
    secciones.ts    en qué parte del súper está cada cosa (+ tests)
    snapshots.ts    copias locales para poder deshacer
    calendar.ts     evento de Google -> plan (+ calendar.test.ts)
    alexa.ts        lo que la skill entiende y contesta (+ tests)
    googleClient.ts llamadas a api/google desde el navegador
api/
  ping.ts         comprueba que las funciones responden
  login.ts        entrar con nombre y contraseña
  datos.ts        sincronización de la app
  _lib/           base de datos (+ tests), sesiones y cliente de Google
  google/         auth, callback, sync, estado, desconectar
  alexa.ts        endpoint de la skill, con verificacion de firma
scripts/
  verificar-secretos.mjs   que nada secreto acabe en dist/
  views/          Gastos, Cocina (semana, comidas, compra) y Ajustes
  components/     modales y piezas compartidas
```

Notas de implementación:

- **Escritura local primero.** Cada cambio se guarda en `localStorage` al
  instante y se sube al servidor agrupado (600 ms), así la app responde igual sin
  cobertura y no se pierde nada al cerrar la pestaña.
- **Versiones.** El servidor numera cada cambio. Un móvil al día manda tal cual;
  uno atrasado se fusiona. Los demás cambios llegan al volver a la app o, con
  ella abierta, en unos 15 segundos.
- **Conflictos.** Se fusiona elemento a elemento (`src/lib/merge.ts`), no
  documento entero: si Andrea tacha la compra en el súper mientras Javi edita una
  receta, se conservan las dos cosas. Cada receta, comida y plan lleva su propio
  `updatedAt`, y lo borrado deja lápida para que no resucite al sincronizar.
  Los ajustes globales (tachados de la compra, despensa, nombres) sí son de quien
  guardó el último, porque fusionarlos por unión impediría desmarcar nada.
  Cubierto por tests: `npm test`.
- **Sobras y batch cooking.** Media olla de lentejas no existe. Al planificar una
  receta que da más raciones que comensales se puede elegir **tanda entera**: la
  compra pide los ingredientes completos y las sobras se planifican solas en los
  siguientes huecos libres, sin volver a contar en la lista.
- **Funciona sin cobertura.** `public/sw.js` precachea el HTML y los ficheros que
  este declara, así que la app abre en el súper sin señal. El HTML va
  *network-first*, para que una versión nueva entre siempre que haya red.
- **Tipografías auto-alojadas** en fontsource (Fraunces y Manrope): sin peticiones a terceros y
  legibles aunque no haya red en el supermercado.
