// Cámara en vivo dentro de la app (getUserMedia). No hay forma de elegir una foto de la galería.
// La captura pasa por un <canvas>: se comprime a JPEG y se descartan los metadatos EXIF.
import { h, openModal } from './ui.js';
import { sfx } from './sound.js';

const MAX_SIDE = 1280;

function toBlob(canvas) {
  return new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.72));
}

/** Abre la cámara trasera y devuelve un Blob JPEG, o null si se cancela. */
export function capturePhoto(titulo = 'FOTO DE PRUEBA') {
  return new Promise((resolve) => {
    let stream = null;
    let blob = null;
    let previewURL = null;

    const video = h('video', { class: 'cam-video', autoplay: true, muted: true, playsinline: true });
    video.setAttribute('playsinline', ''); // iOS: no pasar a pantalla completa
    video.setAttribute('webkit-playsinline', '');
    const preview = h('img', { class: 'cam-video hidden', alt: 'Foto capturada' });
    const status = h('p', { class: 'cam-status' }, 'INICIANDO CÁMARA…');

    const btnShoot = h('button', { class: 'btn btn-big btn-primary', disabled: true }, 'SACAR FOTO');
    const btnRetry = h('button', { class: 'btn hidden' }, 'REPETIR');
    const btnUse = h('button', { class: 'btn btn-primary hidden' }, 'USAR FOTO');
    const btnCancel = h('button', { class: 'btn btn-ghost' }, 'CANCELAR');

    const stop = () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    };
    const finish = (val) => {
      stop();
      if (previewURL) URL.revokeObjectURL(previewURL);
      modal.close();
      resolve(val);
    };

    async function start() {
      blob = null;
      preview.classList.add('hidden');
      video.classList.remove('hidden');
      btnShoot.classList.remove('hidden');
      btnRetry.classList.add('hidden');
      btnUse.classList.add('hidden');
      btnShoot.disabled = true;
      status.textContent = 'INICIANDO CÁMARA…';
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
          audio: false,
        });
        video.srcObject = stream;
        await video.play().catch(() => {});
        btnShoot.disabled = false;
        status.textContent = 'APUNTÁ Y SACÁ LA FOTO';
      } catch (e) {
        status.textContent =
          e?.name === 'NotAllowedError'
            ? 'SIN PERMISO DE CÁMARA. HABILITALO EN AJUSTES > SAFARI > CÁMARA.'
            : 'NO SE PUDO ABRIR LA CÁMARA.';
        sfx.error();
      }
    }

    btnShoot.onclick = async () => {
      const w = video.videoWidth;
      const hgt = video.videoHeight;
      if (!w || !hgt) return;
      const k = Math.min(1, MAX_SIDE / Math.max(w, hgt));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(hgt * k);
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      blob = await toBlob(canvas);
      stop();
      sfx.shutter();
      previewURL = URL.createObjectURL(blob);
      preview.src = previewURL;
      video.classList.add('hidden');
      preview.classList.remove('hidden');
      btnShoot.classList.add('hidden');
      btnRetry.classList.remove('hidden');
      btnUse.classList.remove('hidden');
      status.textContent = '¿SIRVE COMO PRUEBA?';
    };
    btnRetry.onclick = () => {
      if (previewURL) URL.revokeObjectURL(previewURL);
      previewURL = null;
      start();
    };
    btnUse.onclick = () => finish(blob);
    btnCancel.onclick = () => finish(null);

    const modal = openModal(
      h('div', { class: 'cam' }, [
        h('h2', { class: 'dlg-title' }, titulo),
        h('div', { class: 'cam-frame' }, [video, preview]),
        status,
        h('div', { class: 'row' }, [btnShoot, btnRetry, btnUse]),
        btnCancel,
      ]),
      { onDismiss: () => finish(null), full: true },
    );

    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = 'ESTE NAVEGADOR NO PERMITE USAR LA CÁMARA (¿HTTPS?).';
      return;
    }
    start();
  });
}
