// Shared offer labels and text normalization; persistence belongs to the backend API.
export const CATEGORIAS = {
  gastronomia: 'Gastronomía',
  marketing: 'Diseño y marketing',
  eventos: 'Eventos',
  ventas: 'Ventas y comercio',
  otros: 'Otros'
};

/** Convierte texto libre ("Santa Cruz") en un identificador ("santa-cruz"). */
export function normalizarTexto(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
