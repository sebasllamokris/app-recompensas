// localStorage con prefijo propio (origen compartido con AppGym). Nunca usar localStorage.clear().
const PREFIX = 'recompensas_';

export const prefs = {
  get(key, fallback = null) {
    try {
      const v = localStorage.getItem(PREFIX + key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      /* modo privado o sin espacio: no es crítico */
    }
  },
};
