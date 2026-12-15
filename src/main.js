import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource/vt323/latin-400.css';
import './styles.css';

import { db, seedIfNeeded, purgeExpiredPhotos, applyDueCapChanges } from './db.js';
import { balance } from './logic.js';
import { prefs } from './prefs.js';
import { coinSheetURL } from './sprites.js';
import { initAudioUnlock, isMuted, setMuted, sfx } from './sound.js';
import { setCoins, fadeTransition } from './ui.js';
import * as hoy from './screens/hoy.js';
import * as shop from './screens/shop.js';
import * as log from './screens/log.js';
import * as config from './screens/config.js';

const SCREENS = { hoy, shop, log, config };
const screenEl = document.getElementById('screen');
let current = null;

export const app = {
  async data() {
    const [tasks, places, rewards, completions, redemptions] = await Promise.all([
      db.tasks.toArray(),
      db.places.toArray(),
      db.rewards.toArray(),
      db.completions.toArray(),
      db.redemptions.toArray(),
    ]);
    return { tasks, places, rewards, completions, redemptions, saldo: balance(completions, redemptions) };
  },
  async refreshCoins(animate = true) {
    const [completions, redemptions] = await Promise.all([db.completions.toArray(), db.redemptions.toArray()]);
    setCoins(balance(completions, redemptions), animate);
  },
  async rerender() {
    if (!current) return;
    const scrollTop = screenEl.scrollTop;
    await renderScreen(current);
    screenEl.scrollTop = scrollTop;
  },
};

async function renderScreen(name) {
  const mod = SCREENS[name];
  const prev = screenEl.__cleanup;
  if (prev) prev();
  screenEl.__cleanup = null;
  const root = document.createElement('div');
  root.className = `screen screen-${name}`;
  const cleanup = await mod.render(root, app);
  screenEl.replaceChildren(root);
  screenEl.__cleanup = typeof cleanup === 'function' ? cleanup : null;
}

function go(name, { transition = true } = {}) {
  if (!SCREENS[name]) name = 'hoy';
  const changed = name !== current;
  current = name;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  if (changed && transition) {
    sfx.blip();
    fadeTransition(async () => {
      await renderScreen(name);
      screenEl.scrollTop = 0;
    });
  } else renderScreen(name);
}

function setupChrome() {
  document.querySelector('.coin-spin').style.backgroundImage = `url(${coinSheetURL()})`;
  document.querySelectorAll('#tabs button').forEach((b) => {
    b.addEventListener('click', () => {
      if (location.hash !== `#${b.dataset.tab}`) location.hash = b.dataset.tab;
    });
  });
  window.addEventListener('hashchange', () => go(location.hash.slice(1)));

  const mute = document.getElementById('btn-mute');
  const paintMute = () => {
    mute.textContent = isMuted() ? 'MUTE' : 'SND';
    mute.classList.toggle('off', isMuted());
  };
  mute.addEventListener('click', () => {
    setMuted(!isMuted());
    paintMute();
    sfx.blip();
  });
  paintMute();
  document.body.classList.toggle('crt', prefs.get('crt', true));
}

// Press Start 2P dibuja mal las tildes en mayúsculas a tamaños chicos ("DÍA" parece "D±A"):
// en los textos con fuente pixelada se quitan los acentos agudos (la ñ se conserva).
const PX_SELECTOR =
  '.title,.subtitle,.hint,.dlg-title,.btn,.big,.reward,.proof,.clear,.tag,.cap-label,.field-label,.section-title,.stat-label,.log-day,.cam-status,.banner,.toggle,.price,.thumb-ttl,#tabs,#hud';
const stripAccents = (s) => s.normalize('NFD').replace(/[́̀̈]/g, '').normalize('NFC');
function fixPixelText(root) {
  const els = root.matches?.(PX_SELECTOR) ? [root] : [];
  els.push(...(root.querySelectorAll?.(PX_SELECTOR) ?? []));
  for (const el of els) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const fixed = stripAccents(n.nodeValue);
      if (fixed !== n.nodeValue) n.nodeValue = fixed;
    }
  }
}
new MutationObserver((muts) => {
  for (const m of muts) {
    if (m.type === 'characterData') {
      const p = m.target.parentElement;
      if (p?.closest(PX_SELECTOR)) fixPixelText(p);
    } else m.addedNodes.forEach((n) => n.nodeType === 1 ? fixPixelText(n) : n.parentElement?.closest(PX_SELECTOR) && fixPixelText(n.parentElement));
  }
}).observe(document.body, { childList: true, subtree: true, characterData: true });

async function housekeeping() {
  await purgeExpiredPhotos();
  await applyDueCapChanges();
}

async function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    const { registerSW } = await import('virtual:pwa-register');
    registerSW({ immediate: true });
  } catch {
    /* sin SW: la app sigue funcionando online */
  }
}

async function main() {
  setupChrome();
  initAudioUnlock();
  // Pide almacenamiento persistente para reducir el riesgo de que iOS borre los datos.
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* no soportado */
  }
  await seedIfNeeded();
  await housekeeping();
  await app.refreshCoins(false);
  go(location.hash.slice(1) || 'hoy', { transition: false });

  // Limpieza periódica: fotos vencidas, topes programados y cambio de día.
  let lastDay = new Date().toDateString();
  const tick = async () => {
    const removed = await purgeExpiredPhotos();
    await applyDueCapChanges();
    const day = new Date().toDateString();
    if (removed || day !== lastDay) {
      lastDay = day;
      app.rerender();
    }
  };
  setInterval(tick, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick().then(() => app.rerender());
  });

  registerServiceWorker();
}

main();
