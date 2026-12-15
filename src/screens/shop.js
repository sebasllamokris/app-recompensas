import { db } from '../db.js';
import { balance, effectiveCap, capUsedThisWeek, validateRedemption, formatGs } from '../logic.js';
import { spriteImg } from '../sprites.js';
import { sfx } from '../sound.js';
import { h, alertDialog, confirmDialog, openModal, floatText, banner, fmtFecha } from '../ui.js';

let busy = false;

export async function render(root, app) {
  const { rewards, redemptions, saldo } = await app.data();
  const now = Date.now();

  root.append(
    h('div', { class: 'screen-head' }, [h('h1', { class: 'title' }, 'SHOP'), h('span', { class: 'subtitle' }, `TENÉS ${saldo} COINS`)]),
    h('p', { class: 'shopkeeper' }, '«¡Bienvenido, aventurero! Todo se paga con COINS ganadas.»'),
  );

  if (!rewards.length) {
    root.append(h('div', { class: 'empty' }, [h('p', { class: 'blink big' }, 'SOLD OUT'), h('p', {}, 'Agregá recompensas en CONFIG.')]));
    return;
  }

  const list = h('div', { class: 'list' });
  for (const r of [...rewards].sort((a, b) => a.precioMonedas - b.precioMonedas)) {
    const cap = effectiveCap(r, now);
    const usado = cap != null ? capUsedThisWeek(r.id, redemptions, now) : 0;
    const restante = cap != null ? Math.max(0, cap - usado) : null;
    const alcanza = saldo >= r.precioMonedas;
    const bloqueadoTope = cap != null && restante <= 0;

    const capInfo =
      cap != null
        ? h('div', { class: 'cap' }, [
            h('div', { class: 'cap-label' }, `TOPE SEMANAL: ${formatGs(restante)} / ${formatGs(cap)}`),
            h('div', { class: 'cap-bar' }, h('div', { class: 'cap-fill', style: { width: `${Math.round((restante / cap) * 100)}%` } })),
            r.topePendiente
              ? h('div', { class: 'cap-note' }, `CAMBIO PROGRAMADO: ${r.topePendiente.valor == null ? 'SIN TOPE' : formatGs(r.topePendiente.valor)} desde ${fmtFecha(r.topePendiente.aplicaDesde)}`)
              : h('div', { class: 'cap-note' }, 'SE REINICIA EL LUNES 00:00 · NO SE ACUMULA'),
          ])
        : null;

    const btnLabel = bloqueadoTope ? 'TOPE LLENO' : alcanza ? 'CANJEAR' : `FALTAN ${r.precioMonedas - saldo}`;
    list.append(
      h('div', { class: `card item ${alcanza && !bloqueadoTope ? '' : 'locked'}` }, [
        h('div', { class: 'item-top' }, [
          spriteImg(r.icono, 40),
          h('div', { class: 'card-body' }, [
            h('div', { class: 'card-title' }, r.nombre),
            h('div', { class: 'price' }, [spriteImg('coin', 16), ` ${r.precioMonedas}`]),
          ]),
          h(
            'button',
            { class: 'btn btn-buy', disabled: !alcanza || bloqueadoTope, onclick: () => redeem(r, app) },
            btnLabel,
          ),
        ]),
        capInfo,
      ]),
    );
  }
  root.append(list);
}

function askAmount(reward, restante) {
  return new Promise((resolve) => {
    const input = h('input', { class: 'input', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', placeholder: 'Monto en Gs', autocomplete: 'off' });
    const err = h('p', { class: 'form-error' });
    const done = (v) => (m.close(), resolve(v));
    const submit = () => {
      const val = parseInt(input.value.replace(/\D/g, ''), 10);
      if (!(val > 0)) return (err.textContent = 'Ingresá un monto.'), sfx.error();
      if (val > restante) return (err.textContent = `Supera el tope: quedan ${formatGs(restante)} esta semana.`), sfx.error();
      done(val);
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
    const m = openModal(
      [
        h('h2', { class: 'dlg-title' }, reward.nombre.toUpperCase()),
        h('p', { class: 'dlg-text' }, `¿Cuánto vas a apostar? Quedan ${formatGs(restante)} del tope de esta semana.`),
        input,
        err,
        h('div', { class: 'row' }, [
          h('button', { class: 'btn btn-ghost', onclick: () => done(null) }, 'CANCELAR'),
          h('button', { class: 'btn btn-primary', onclick: submit }, 'SEGUIR'),
        ]),
      ],
      { onDismiss: () => done(null) },
    );
    setTimeout(() => input.focus(), 50);
  });
}

const ERR = {
  saldo: ['SIN COINS', 'No te alcanza. Completá quests para ganar más.'],
  tope: ['TOPE SEMANAL', 'Ese monto supera lo que queda del tope de apuestas de esta semana.'],
  monto: ['MONTO INVÁLIDO', 'Ingresá un monto mayor a cero.'],
};

async function redeem(reward, app) {
  if (busy) return;
  busy = true;
  try {
    const now = Date.now();
    const redemptions = await db.redemptions.toArray();
    const cap = effectiveCap(reward, now);
    let montoGs = null;
    if (cap != null) {
      montoGs = await askAmount(reward, Math.max(0, cap - capUsedThisWeek(reward.id, redemptions, now)));
      if (montoGs == null) return;
    }
    const extra = montoGs != null ? ` (${formatGs(montoGs)})` : '';
    if (!(await confirmDialog('¿COMPRAR?', `${reward.nombre}${extra} por ${reward.precioMonedas} COINS.`, { ok: 'COMPRAR', cancel: 'VOLVER' }))) return;

    // Se revalida todo dentro de la transacción, con datos frescos.
    const error = await db.transaction('rw', db.completions, db.redemptions, db.rewards, async () => {
      const fresh = await db.rewards.get(reward.id);
      if (!fresh) return 'saldo';
      const [comps, reds] = await Promise.all([db.completions.toArray(), db.redemptions.toArray()]);
      const e = validateRedemption(fresh, balance(comps, reds), reds, montoGs, Date.now());
      if (e) return e;
      await db.redemptions.add({
        rewardId: fresh.id,
        rewardNombre: fresh.nombre,
        timestamp: Date.now(),
        monedasGastadas: fresh.precioMonedas,
        montoGs,
      });
      return null;
    });
    if (error) {
      await alertDialog(ERR[error][0], ERR[error][1], { error: true });
      return;
    }
    sfx.buy();
    banner('ITEM GET!', reward.nombre.toUpperCase(), 'banner-shop');
    floatText(`-${reward.precioMonedas}`, 'float-minus');
    await app.refreshCoins(true);
    await app.rerender();
  } finally {
    busy = false;
  }
}

