// GPS local. Las coordenadas nunca salen del teléfono.

/** Posición actual con alta precisión: { lat, lng, accuracy }. */
export function getPosition({ timeout = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(Object.assign(new Error('sin-gps'), { code: 'sin-gps' }));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject(Object.assign(new Error(e.message), { code: e.code })),
      { enableHighAccuracy: true, maximumAge: 0, timeout },
    );
  });
}

export function geoErrorText(e) {
  if (e?.code === 1) return 'SIN PERMISO DE UBICACIÓN. HABILITALO EN AJUSTES > PRIVACIDAD > LOCALIZACIÓN.';
  if (e?.code === 3) return 'EL GPS TARDÓ DEMASIADO. PROBÁ DE NUEVO.';
  if (e?.code === 'sin-gps') return 'ESTE NAVEGADOR NO TIENE GPS.';
  return 'NO SE PUDO OBTENER LA UBICACIÓN.';
}
