export const ETIQUETAS_ESTADO_POSTULACION = {
  recibida: 'Recibida',
  en_revision: 'En revisión',
  aceptada: 'Aceptada',
  rechazada: 'Rechazada',
  retirada: 'Retirada'
};

export function formatearFechaPostulacion(fecha) {
  const normalizada = fecha.includes('T')
    ? fecha
    : `${fecha.replace(' ', 'T')}Z`;
  const valor = new Date(normalizada);
  return Number.isNaN(valor.getTime())
    ? fecha
    : valor.toLocaleString('es-BO', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
}
