import { initFooter, initHeader } from './components.js';
import { pedirApi } from './api.js';
import { obtenerToken } from './sesion.js';
import {
  ETIQUETAS_ESTADO_POSTULACION,
  formatearFechaPostulacion
} from './nucleo/estadoPostulacion.js';

const ESTADOS_EDITABLES = ['recibida', 'en_revision', 'aceptada', 'rechazada'];

async function iniciar() {
  const token = obtenerToken();
  if (!token) {
    window.location.href = '/frontend/auth/login.html';
    return;
  }

  await initHeader('', 'empleador');
  initFooter();

  const mensaje = document.getElementById('applicants-message');
  const lista = document.getElementById('applicants-list');
  const vacio = document.getElementById('applicants-empty');
  const titulo = document.getElementById('offer-title');
  const ofertaId = new URLSearchParams(window.location.search).get('ofertaId');
  if (!ofertaId || !/^\d+$/.test(ofertaId)) {
    mensaje.textContent = 'La oferta solicitada no es válida.';
    return;
  }

  const propias = await pedirApi('/api/ofertas/mias', { token });
  if (!propias.ok || !Array.isArray(propias.datos)) {
    mensaje.textContent = propias.datos?.error ||
      'No se pudo verificar la propiedad de la oferta.';
    return;
  }
  const oferta = propias.datos.find(item => String(item.id) === ofertaId);
  if (!oferta) {
    mensaje.textContent = 'Oferta no encontrada.';
    return;
  }
  titulo.textContent = `Postulantes: ${oferta.titulo}`;

  const resultado = await pedirApi(
    `/api/ofertas/${encodeURIComponent(ofertaId)}/postulaciones`,
    { token }
  );
  if (!resultado.ok || !Array.isArray(resultado.datos)) {
    mensaje.textContent = resultado.datos?.error ||
      'No se pudieron cargar las postulaciones.';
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
    const nombre = document.createElement('h2');
    nombre.textContent = postulacion.trabajador.nombre;
    const perfil = document.createElement('p');
    perfil.textContent = [
      postulacion.trabajador.ciudad,
      postulacion.trabajador.habilidades,
      postulacion.trabajador.experiencia
    ].filter(Boolean).join(' · ');
    const verPerfil = document.createElement('a');
    verPerfil.className = 'application-profile-link';
    verPerfil.href =
      `/frontend/website/perfilPublico.html?id=${encodeURIComponent(postulacion.trabajadorId)}`;
    verPerfil.textContent = 'Ver perfil profesional';
    const fecha = document.createElement('time');
    fecha.dateTime = postulacion.creadaEn;
    fecha.textContent = `Postuló: ${formatearFechaPostulacion(postulacion.creadaEn)}`;
    contenido.append(nombre, perfil, verPerfil, fecha);

    const acciones = document.createElement('div');
    acciones.className = 'application-item-actions';
    const contacto = document.createElement('div');
    contacto.className = 'application-contact-actions';
    const telefono = String(postulacion.trabajador.telefono || '')
      .replace(/\D/g, '');
    if (telefono) {
      const llamar = document.createElement('a');
      llamar.href = `tel:${telefono.length === 8 ? '+591' : '+'}${telefono}`;
      llamar.textContent = 'Llamar';
      contacto.append(llamar);
    }
    if (postulacion.trabajador.correo) {
      const correo = document.createElement('a');
      correo.href = `mailto:${postulacion.trabajador.correo}`;
      correo.textContent = 'Enviar correo';
      contacto.append(correo);
    } else {
      const sinCorreo = document.createElement('span');
      sinCorreo.textContent = 'No indicó correo';
      contacto.append(sinCorreo);
    }
    acciones.append(contacto);
    if (postulacion.estado === 'retirada') {
      const retirada = document.createElement('span');
      retirada.className = 'application-status status-retirada';
      retirada.textContent = ETIQUETAS_ESTADO_POSTULACION.retirada;
      acciones.append(retirada);
    } else {
      const select = document.createElement('select');
      select.setAttribute('aria-label', `Estado de la postulación de ${postulacion.trabajador.nombre}`);
      ESTADOS_EDITABLES.forEach(estado => {
        const option = new Option(
          ETIQUETAS_ESTADO_POSTULACION[estado],
          estado
        );
        option.selected = estado === postulacion.estado;
        select.add(option);
      });
      const guardar = document.createElement('button');
      guardar.className = 'application-withdraw-button';
      guardar.type = 'button';
      guardar.textContent = 'Actualizar estado';
      guardar.addEventListener('click', async () => {
        guardar.disabled = true;
        const actualizada = await pedirApi(
          `/api/postulaciones/${postulacion.id}/estado`,
          { metodo: 'PATCH', cuerpo: { estado: select.value }, token }
        );
        guardar.disabled = false;
        if (!actualizada.ok) {
          mensaje.textContent = actualizada.datos?.error ||
            'No se pudo actualizar el estado.';
          return;
        }
        mensaje.textContent = `Estado actualizado: ${ETIQUETAS_ESTADO_POSTULACION[select.value]}.`;
      });
      acciones.append(select, guardar);
    }
    item.append(contenido, acciones);
    lista.append(item);
  }
}

iniciar();
