# App de Recompensas por Hábitos

La especificación completa está en [SPEC.md](SPEC.md). Leela antes de cambiar algo importante.

## Reglas clave (no negociables)

- **Todo local.** Sin backend, sin cuentas, sin analytics, sin APIs externas, sin CDNs ni Google Fonts. Fuentes, sprites y sonidos van empaquetados o generados en el cliente. La CSP del `index.html` (`connect-src 'self'`) no se afloja.
- **Mismo origen que AppGym** (`<usuario>.github.io`): todo lo que se guarda lleva prefijo propio.
  - IndexedDB: `recompensas_db` (ver `src/db.js`).
  - localStorage: claves `recompensas_*` (ver `src/prefs.js`). Nunca `localStorage.clear()`.
  - Cachés del service worker: `recompensas-*` (`cacheId` de workbox en `vite.config.js`).
  - Service worker y manifest con `scope`/`start_url` = `/app-recompensas/`.
  - Nunca borrar cachés, bases ni claves que no sean las de esta app.
- **Nada de datos personales en el repo** (es público): ni fotos, ni respaldos `*.backup.json`, ni coordenadas reales. Los lugares se capturan desde el teléfono.
- **Fricción contra la trampa:** foto solo con cámara en vivo (nunca galería), geocerca con Haversine + precisión ≤ 100 m, límites por frecuencia, sin fechas pasadas, tope semanal opcional en Gs por item, cuyo aumento/eliminación tarda 7 días. **No hay apuestas en la app** (decisión del usuario: no agregar nada de apuestas).
- **Saldo = suma de completions − suma de redemptions.** No guardar un saldo suelto.
- Semana = lunes a domingo en `America/Asuncion` (ver `src/logic.js`).
- No escribir fuera de esta carpeta (en especial, nada de AppGym).

## Comandos

- `npm run dev` — desarrollo local
- `npm run build` / `npm run preview` — probar el build (con service worker)
- `npm test` — pruebas de la lógica pura (`src/logic.js`)
- `npm run icons` — regenera los íconos PNG de `public/icons/`

## Estructura

- `src/logic.js` — lógica pura (fechas Asunción, Haversine, límites, topes). Testeada en `tests/`.
- `src/db.js` — Dexie, semillas, borrado de fotos vencidas.
- `src/sprites.js` — sprites pixel art (paleta PICO-8) dibujados en canvas.
- `src/camera.js`, `src/geo.js`, `src/sound.js` — pruebas y feedback.
- `src/screens/*.js` — HOY, SHOP, LOG, CONFIG.
