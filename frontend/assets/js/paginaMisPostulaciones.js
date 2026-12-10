import { initFooter, initHeader } from './components.js';
import { pedirApi } from './api.js';
import { obtenerToken } from './sesion.js';
import {
  ETIQUETAS_ESTADO_POSTULACION,
  formatearFechaPostulacion
} from './nucleo/estadoPostulacion.js';

async function iniciar() {
  const token = obtenerToken();
  if (!token) {
    window.location.href = '/frontend/auth/login.html';
    return;
  }

  await initHeader('', 'trabajador');
  initFooter();

  const lista = document.getElementById('applications-list');
  const mensaje = document.getElementById('applications-message');
  const vacio = document.getElementById('applications-empty');
  const resultado = await pedirApi('/api/postulaciones/mias', { token });

  if (!resultado.ok || !Array.isArray(resultado.datos)) {
    mensaje.textContent = resultado.datos?.error ||
      'No se pudieron cargar tus postulaciones.';
    return;
  }

  if (resultado.datos.length === 0) {
    vacio.hidden = false;
    return;
  }

  for (const postulacion of resultado.datos) {
    const item = document.createElement('li');
    item.className = 'application-item';

    const contenido = document.createElement('div');
    const titulo = document.createElement('h2');
    titulo.textContent = postulacion.oferta.titulo;
    const detalle = document.createElement('p');
    detalle.textContent =
      `${postulacion.oferta.empleador} · ${postulacion.oferta.ubicacion} · ${postulacion.oferta.pago}`;
    const fecha = document.createElement('time');
    fecha.dateTime = postulacion.creadaEn;
    fecha.textContent = `Postulación enviada: ${formatearFechaPostulacion(postulacion.creadaEn)}`;
    contenido.append(titulo, detalle, fecha);

    const acciones = document.createElement('div');
    acciones.className = 'application-item-actions';
    const estado = document.createElement('span');
    estado.className = `application-status status-${postulacion.estado}`;
    estado.textContent = ETIQUETAS_ESTADO_POSTULACION[postulacion.estado] ||
      postulacion.estado;
    acciones.append(estado);

    if (postulacion.estado !== 'retirada') {
      const retirar = document.createElement('button');
      retirar.className = 'application-withdraw-button';
      retirar.type = 'button';
      retirar.textContent = 'Retirar postulación';
      retirar.addEventListener('click', async () => {
        retirar.disabled = true;
        const retirada = await pedirApi(
          `/api/postulaciones/${postulacion.id}`,
          { metodo: 'DELETE', token }
        );
        if (!retirada.ok) {
          retirar.disabled = false;
          mensaje.textContent = retirada.datos?.error ||
            'No se pudo retirar la postulación.';
          return;
        }
        estado.className = 'application-status status-retirada';
        estado.textContent = ETIQUETAS_ESTADO_POSTULACION.retirada;
        retirar.remove();
      });
      acciones.append(retirar);
    }

    item.append(contenido, acciones);
    lista.append(item);
  }
}

iniciar();
