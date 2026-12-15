# App de Recompensas por Hábitos — Especificación para Claude Code

## 0. Primer paso: carpeta local del proyecto

Antes de escribir código, crear una carpeta propia para el proyecto en mi computadora y trabajar siempre ahí, de forma local:

- Crear la carpeta `app-recompensas` dentro de mi carpeta de proyectos (por ejemplo `~/Proyectos/app-recompensas`; si no existe `~/Proyectos`, crearla). Si ya existe una carpeta con ese nombre, preguntarme antes de tocar nada.
- Guardar este documento dentro de la carpeta como `SPEC.md`, y crear un `CLAUDE.md` que lo referencie y resuma las reglas clave (todo local, prefijos de almacenamiento, nada de datos personales en el repo), para que cualquier sesión futura de Claude Code las tenga presentes.
- Inicializar git en la carpeta (`git init`), con un `.gitignore` adecuado (`node_modules/`, `dist/`, `*.backup.json`, `.env`).
- Crear ahí el proyecto con Vite y hacer todo el desarrollo y las pruebas en local (`npm run dev`, y `npm run preview` para probar el build).
- Recién cuando el MVP funcione en local, crear el repositorio nuevo en GitHub, conectarlo como remoto y publicar con GitHub Pages (ver sección 3.1). Pedirme confirmación antes de crear el repo o hacer el primer push.
- Nunca escribir ni modificar archivos fuera de esta carpeta, en especial los de AppGym.

## 1. Qué es

Una app personal (un solo usuario: yo) que me paga monedas por cumplir hábitos y tareas (hacer la cama, lavar la ropa, ordenar la pieza, estudiar, ir al gimnasio, ir a la facultad, ir a trabajar) y me deja canjear esas monedas por gustos (comida chatarra, helado, salir de farra con amigos, una apuesta, etc.).

El objetivo no es el sistema de monedas en sí: es que darme un gusto requiera haberlo ganado, y que marcar una tarea como hecha sin hacerla sea incómodo.

## 2. Principios de diseño (no negociables)

1. **Todo local.** Ningún dato, foto ni ubicación sale del teléfono. No hay backend, no hay cuentas, no hay analytics, no hay llamadas a APIs externas. Las fotos especialmente no pueden filtrarse.
2. **Fricción contra la trampa, no seguridad perfecta.** Como yo controlo el dispositivo, las pruebas no son infalibles. Su función es que mentirse requiera un acto deliberado, no un solo toque.
3. **La economía tiene que doler.** Los gustos solo se pueden "comprar" con monedas. Si no hay saldo, no hay canje.
4. **Simple primero.** Primero un MVP funcional; las mejoras después.

## 3. Plataforma y stack

- **Dispositivo:** iPhone (Safari / iOS).
- **Tipo de app:** PWA (Progressive Web App) instalable en la pantalla de inicio ("Agregar a inicio" desde Safari).
- **Lenguaje:** JavaScript (ya lo manejo de mi otra app, AppGym, que es una web app con JS + backend Java). Para esta app **no** se reutiliza el backend Java: no hay servidor.
- **Stack sugerido:** Vite + JavaScript (o TypeScript si aporta), `vite-plugin-pwa` para el manifest y el service worker, y `Dexie.js` sobre IndexedDB para la persistencia. Claude Code puede proponer otra cosa si hay una razón concreta.
- **Hosting:** una PWA tiene que servirse por HTTPS para poder usar cámara y GPS. Se sube el código estático a un hosting gratuito (GitHub Pages, Netlify o Cloudflare Pages). Ese hosting **solo sirve los archivos de la app**; los datos nunca viajan ahí. Después de instalada, la app tiene que funcionar offline gracias al service worker.
- **Sin notificaciones push** (no hacen falta y obligarían a tener servidor).

### 3.1 Hosting en GitHub Pages (decidido)

- Se publica igual que AppGym: un **repositorio nuevo y propio** en mi misma cuenta de GitHub, con GitHub Pages activado. Eso da un link HTTPS del tipo `https://<mi-usuario>.github.io/<nombre-repo>/`, que es lo que necesita el iPhone para la cámara y el GPS.
- Configurar el `base` de Vite como `/<nombre-repo>/` y usar un workflow de GitHub Actions que haga el build y publique en Pages.
- **Mismo origen que AppGym:** todos mis repos en GitHub Pages comparten el origen `<mi-usuario>.github.io`, así que para el navegador AppGym y esta app son el mismo sitio y comparten el almacenamiento (IndexedDB, localStorage, Cache Storage) y los permisos de cámara y ubicación. Para que nada se pise:
  - nombre de la base de IndexedDB con prefijo propio (por ejemplo `recompensas_db`);
  - cualquier clave de localStorage con prefijo `recompensas_`;
  - nombres de caché del service worker con prefijo `recompensas-`;
  - el service worker registrado con `scope` limitado a `/<nombre-repo>/`, y el `start_url` y el `scope` del manifest también restringidos a esa ruta;
  - nunca usar `localStorage.clear()`, ni borrar todas las cachés ni todas las bases: solo las propias de esta app.
- Si más adelante quiero aislamiento total, se puede usar un dominio o subdominio propio en lugar de la ruta de GitHub Pages; no hace falta para el MVP.
- **El repositorio es público** (cuenta gratuita). Nunca se commitea ningún dato personal: ni fotos, ni respaldos JSON exportados, ni coordenadas reales del gimnasio, la facultad o el trabajo. Los lugares se cargan desde la app en el teléfono, no vienen escritos en el código. Agregar al `.gitignore` los archivos de respaldo (`*.backup.json`) por si alguno queda en la carpeta del proyecto.
- El hosting solo sirve la app; las fotos y los datos siguen viviendo exclusivamente en el iPhone.

## 4. Modelo de datos (IndexedDB)

**Task (tarea / hábito)**
- `id`, `nombre`, `icono` (emoji)
- `monedas` (recompensa por completarla)
- `frecuencia`: diaria / semanal / X veces por semana
- `prueba`: `ninguna` | `foto` | `ubicacion` | `foto+ubicacion`
- `lugarId` (si la prueba usa ubicación)
- `activa` (bool)

**Place (lugar para geocerca)**
- `id`, `nombre` (ej. "Gimnasio", "Facultad", "Trabajo")
- `lat`, `lng`, `radioMetros` (por defecto 100)

**Completion (tarea completada)**
- `id`, `taskId`, `timestamp`
- `monedasOtorgadas`
- `fotoId` (opcional), `lat`/`lng`/`precisionGps` (opcional)

**Photo**
- `id`, `blob` (imagen comprimida), `creadaEn`, `expiraEn`

**Reward (gusto canjeable)**
- `id`, `nombre`, `icono`, `precioMonedas`
- `topeSemanalGs` (opcional, en guaraníes; ver sección 7)

**Redemption (canje)**
- `id`, `rewardId`, `timestamp`, `monedasGastadas`, `montoGs` (opcional)

**Ledger:** el saldo se calcula como la suma de completions menos la suma de redemptions (no guardar un saldo suelto que se pueda desincronizar).

## 5. Sistema de pruebas (verificación)

### 5.1 Foto
- La app abre la **cámara en vivo dentro de la propia app** (`getUserMedia`, cámara trasera). **No** se permite elegir una imagen de la galería, para que no se pueda reusar una foto vieja.
- La foto se captura desde un `<canvas>`, se comprime (JPEG, ~1280px de lado mayor) y se guarda como blob en IndexedDB. Al pasar por el canvas se descartan los metadatos EXIF.
- La foto **no** se guarda en la galería ni en Fotos de iOS.
- **Borrado automático:** cada foto expira a las 48 horas. Al abrir la app se borran todas las vencidas. La completion queda registrada; solo se elimina la imagen.
- Se muestra la foto junto a la completion mientras exista, para poder revisarla.

### 5.2 Ubicación (geocerca)
- Pantalla para registrar un lugar: "estoy acá ahora, guardá estas coordenadas" + nombre + radio.
- Al marcar una tarea con prueba de ubicación, se pide `navigator.geolocation.getCurrentPosition` con alta precisión, se calcula la distancia con Haversine y solo se acepta si:
  - distancia ≤ radio del lugar, y
  - la precisión reportada del GPS es razonable (ej. ≤ 100 m); si no lo es, se pide reintentar.
- Todo el cálculo es local.

### 5.3 Reglas generales anti-trampa
- No se puede marcar la misma tarea más veces de las que permite su frecuencia (ej. una vez por día).
- No se pueden marcar tareas con fecha pasada.
- Borrar una completion es posible (por error), pero devuelve las monedas y queda registrado.

## 6. Economía

- Cada tarea otorga una cantidad de monedas configurable; cada recompensa tiene un precio configurable.
- **Criterio para fijar precios:** el precio tiene que reflejar con qué frecuencia quiero permitirme ese gusto, no con qué frecuencia lo hago hoy. Si hoy como chatarra 3 veces por semana y quiero bajar a 2, los ingresos de una semana normal tienen que alcanzar para 2, no para 5.
- **Advertencia de diseño:** no conviene premiar tareas que ya hago siempre sin esfuerzo (inflan la moneda). Que la app permita desactivar tareas fácilmente.
- Valores iniciales sugeridos (editables; los ajusto después de usarla una o dos semanas):

| Tarea | Monedas | Prueba |
|---|---|---|
| Hacer la cama | 5 | Foto |
| Ordenar la pieza | 10 | Foto |
| Lavar la ropa | 15 | Foto |
| Estudiar (bloque de ~1 h) | 15 | Ninguna (o temporizador en fase 2) |
| Ir al gimnasio | 20 | Ubicación |
| Ir a la facultad | 10 | Ubicación |
| Ir a trabajar | 10 | Ubicación |

| Recompensa | Precio |
|---|---|
| Helado | 30 |
| Comida chatarra | 50 |
| Salir de farra con amigos | 120 |
| Apuesta del día | 60 |

## 7. Tope de apuestas (regla dura)

> **Cambio (2026-12-15):** se quitó la recompensa "Apuesta" de la app; no se agrega nada relacionado con apuestas. Queda el mecanismo genérico de tope semanal opcional en Gs por recompensa (con espera de 7 días para subirlo o quitarlo), que sirve por ejemplo para "Shopping".

- Mi tope de apuestas es **150.000 Gs por mes**, aplicado como **37.500 Gs por semana**, que **no se acumulan** (lo que no uso en una semana se pierde). Así no puedo gastarme todo el mes en la primera semana.
- Al canjear "Apuesta", la app pide el monto en guaraníes y **bloquea el canje** si supera lo que queda del tope semanal, aunque tenga monedas de sobra.
- Mostrar en la pantalla de la recompensa cuánto queda del tope de la semana.
- Semana = lunes 00:00 a domingo 23:59, hora de Asunción (America/Asuncion).
- Este tope no debería poder desactivarse con un solo toque (por ejemplo: cambiarlo exige esperar 7 días para que se aplique).

## 8. Pantallas

1. **Hoy:** saldo de monedas arriba; lista de tareas del día con su estado (pendiente / hecha); al tocar una pendiente se lanza su prueba (cámara, GPS o confirmación simple).
2. **Tienda:** recompensas con precio; botón de canjear deshabilitado si no alcanza el saldo; tope semanal de apuestas visible.
3. **Historial:** lista cronológica de completions y canjes, con la foto si todavía no expiró.
4. **Configuración:** CRUD de tareas, recompensas y lugares; exportar/importar respaldo.

Diseño: mobile-first, pensado para iPhone, botones grandes, respetar el safe area (notch).

### 8.1 Estética: juego arcade retro (pixel art)

La app tiene que sentirse como un **juego de verdad**, no como una app de productividad moderna. Referencia: arcades y consolas de 8/16 bits.

- **Tipografía pixelada** empaquetada localmente (por ejemplo "Press Start 2P" o "VT323", con licencia libre OFL, servida desde la propia app y no desde Google Fonts, para respetar el principio de "cero red").
- **Gráficos pixel art:** íconos de tareas y recompensas como sprites pixelados (16×16 o 32×32, escalados con `image-rendering: pixelated`), no emojis ni íconos vectoriales modernos. Monedas como sprite animado girando.
- **Paleta limitada** estilo consola retro (por ejemplo la paleta PICO-8 o una similar de 16 colores), fondo oscuro, sin degradados suaves, sin sombras difusas ni bordes redondeados: bordes duros de 2–4 px tipo caja de diálogo de RPG.
- **Lenguaje de juego en la interfaz:** el saldo es un contador de "COINS" estilo arcade; la tienda es una "SHOP" tipo tienda de RPG; completar una tarea es "QUEST COMPLETE!"; el historial puede ser un "LOG" o "HIGH SCORES". Textos en mayúsculas pixeladas.
- **Feedback de juego:** animación de monedas sumándose al contador, pequeño "+20" que sube y se desvanece, parpadeo tipo "INSERT COIN" en estados vacíos, transición de pantalla estilo fade a negro o barrido.
- **Sonido chiptune opcional:** efectos cortos de 8 bits (moneda, compra, error) generados con Web Audio API (sin archivos externos ni red), con un botón para silenciar. Respetar que en iOS el audio solo arranca después de un toque del usuario.
- **Detalle opcional:** un efecto sutil de líneas de escaneo CRT, desactivable, que no afecte la legibilidad.
- La estética nunca debe comprometer la usabilidad: textos legibles en el tamaño del iPhone, contraste suficiente y zonas táctiles de al menos 44×44 px.

## 9. Privacidad y almacenamiento en iOS

- Pedir `navigator.storage.persist()` al iniciar para reducir el riesgo de que iOS borre los datos.
- Ojo: Safari puede borrar los datos de sitios **no instalados** que no se usan por un tiempo; instalada en la pantalla de inicio el riesgo es mucho menor, pero no nulo.
- **Respaldo manual:** botón "Exportar" que descarga un JSON con tareas, recompensas, lugares, completions y canjes, **sin fotos**. Botón "Importar" para restaurarlo. El archivo lo guardo yo donde quiera.
- Cero dependencias que hagan llamadas de red en runtime (nada de fuentes o CDNs externos; todo empaquetado). Agregar una Content Security Policy que bloquee conexiones salientes (`connect-src 'self'`).

## 10. Fases

**Fase 1 (MVP):** PWA instalable y offline, CRUD de tareas y recompensas, completar tareas con prueba por foto y por ubicación, saldo, canjes, tope semanal de apuestas, historial, borrado automático de fotos, exportar/importar.

**Fase 2 (después de usarla):** rachas (bonus por días seguidos), temporizador de estudio que otorga monedas al terminar, estadísticas semanales, ajuste de precios según lo que muestren los datos.

**Fase 3 (opcional):** que AppGym registre la asistencia al gimnasio y la marque sola acá. Ojo: AppGym tiene servidor, así que esta integración tendría que diseñarse sin romper el principio de "todo local" (por ejemplo, importando un archivo o un código manualmente).

## 11. Criterios de aceptación del MVP

- Instalo la app desde Safari en el iPhone, activo modo avión y sigue funcionando.
- No puedo completar "Hacer la cama" sin sacar una foto en el momento desde la app.
- No puedo completar "Ir al gimnasio" estando a más de 100 m del lugar guardado.
- No puedo canjear algo sin saldo suficiente.
- No puedo apostar más de 37.500 Gs en una semana.
- Una foto de hace más de 48 h ya no existe en la app.
- En las herramientas de desarrollador no aparece ninguna petición de red salvo la carga de los propios archivos de la app.
