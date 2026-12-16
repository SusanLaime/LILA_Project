import { initFooter, initHeader } from './components.js';
import { pedirApi } from './api.js';
import { obtenerRolActivo, obtenerToken } from './sesion.js';

let fotoObjectUrl = null;

async function iniciar() {
  const token = obtenerToken();
  if (!token) {
    window.location.href = '/frontend/auth/login.html';
    return;
  }

  const rol = obtenerRolActivo() || 'trabajador';
  await Promise.all([
    initHeader('no_verificado', rol),
    initFooter()
  ]);

  const mensaje = document.getElementById('public-profile-message');
  const parametros = new URLSearchParams(window.location.search);
  const perfilId = parametros.get('id');
  if (!perfilId || !/^\d+$/.test(perfilId)) {
    mensaje.textContent = 'El perfil solicitado no es válido.';
    return;
  }

  const rolSolicitado = parametros.get('rol');
  const filtroRol = ['trabajador', 'empleador'].includes(rolSolicitado)
    ? `?rol=${encodeURIComponent(rolSolicitado)}`
    : '';
  const resultado = await pedirApi(
    `/api/perfil/publico/${encodeURIComponent(perfilId)}${filtroRol}`,
    { token }
  );
  if (resultado.estado === 401) {
    window.location.href = '/frontend/auth/login.html';
    return;
  }
  if (!resultado.ok) {
    mensaje.textContent = resultado.datos?.error ||
      'No se pudo cargar el perfil solicitado.';
    return;
  }

  mostrarPerfil(resultado.datos);
  mensaje.hidden = true;
  document.getElementById('public-profile').hidden = false;
  await cargarResenas(perfilId, token);
  if (resultado.datos.fotoPerfil) {
    await cargarFoto(perfilId, token, mensaje);
  }
  if (resultado.datos.cv) {
    document.getElementById('public-profile-cv').hidden = false;
    document.getElementById('public-profile-cv').addEventListener(
      'click',
      () => descargarCv(perfilId, resultado.datos.cv.nombre, token, mensaje)
    );
  } else if (resultado.datos.rol === 'trabajador') {
    document.getElementById('public-profile-no-cv').hidden = false;
  }

  window.addEventListener('pagehide', () => {
    if (fotoObjectUrl) URL.revokeObjectURL(fotoObjectUrl);
  }, { once: true });

  if (window.location.hash === '#resenas') {
    document.getElementById('resenas').scrollIntoView({ behavior: 'smooth' });
  }
}

function mostrarPerfil(perfil) {
  const esEmpleador = perfil.rol === 'empleador';
  document.getElementById('public-profile-name').textContent =
    perfil.nombre || 'Perfil profesional';
  document.getElementById('public-profile-initial').textContent =
    String(perfil.nombre || '?').trim().charAt(0).toUpperCase() || '?';
  document.getElementById('public-profile-profession').textContent =
    esEmpleador
      ? 'Perfil de empleador'
      : perfil.profesion || 'Profesión no especificada';
  document.getElementById('public-profile-age').textContent =
    Number.isInteger(perfil.edad) ? `${perfil.edad} años` : 'Edad no indicada';
  document.getElementById('public-profile-city').textContent =
    perfil.ciudad || 'Ciudad no indicada';
  document.getElementById('public-profile-about').textContent =
    perfil.sobreMi || (esEmpleador
      ? 'Este empleador aún no agregó una presentación.'
      : 'Esta persona aún no agregó una presentación.');
  document.getElementById('public-profile-verified').hidden =
    perfil.estado_verificacion !== 'verificado';

  const skillsCard = document.getElementById('public-profile-skills')
    .closest('.public-profile-card');
  skillsCard.hidden = esEmpleador;
  const habilidades = String(perfil.habilidades || '')
    .split(',')
    .map(habilidad => habilidad.trim())
    .filter(Boolean);
  const listaHabilidades = document.getElementById('public-profile-skills');
  listaHabilidades.replaceChildren();
  for (const habilidad of habilidades) {
    const etiqueta = document.createElement('li');
    etiqueta.textContent = habilidad;
    listaHabilidades.append(etiqueta);
  }
  document.getElementById('public-profile-no-skills').hidden =
    habilidades.length > 0;
}

async function cargarResenas(perfilId, token) {
  const seccion = document.getElementById('resenas');
  const mensaje = document.getElementById('public-profile-reviews-message');
  const resultado = await pedirApi(
    `/api/perfil/publico/${encodeURIComponent(perfilId)}/resenas`,
    { token }
  );
  if (resultado.estado === 401) {
    window.location.href = '/frontend/auth/login.html';
    return;
  }
  if (!resultado.ok) {
    mensaje.textContent = resultado.datos?.error ||
      'No se pudieron cargar las reseñas.';
    return;
  }

  mostrarResenas(resultado.datos);
  const formulario = document.getElementById('public-profile-review-form');
  if (resultado.datos.puedeResenar) {
    formulario.hidden = false;
    if (resultado.datos.miResena) {
      document.getElementById('public-profile-review-rating').value =
        String(resultado.datos.miResena.calificacion);
      document.getElementById('public-profile-review-comment').value =
        resultado.datos.miResena.comentario;
      document.getElementById('public-profile-review-form-title').textContent =
        'Edita tu reseña';
      document.getElementById('public-profile-review-submit').textContent =
        'Actualizar reseña';
    }
    formulario.addEventListener('submit', event =>
      guardarResena(event, perfilId, token)
    );
  } else if (resultado.datos.esPropio) {
    mensaje.textContent = 'Estas son las reseñas que otras personas dejaron en tu perfil.';
  } else {
    mensaje.textContent =
      'Verifica tu identidad desde el panel de perfil para poder publicar una reseña.';
  }
}

function mostrarResenas(datos) {
  const promedio = Number(datos.promedio) || 0;
  document.getElementById('public-profile-rating-average').textContent =
    datos.cantidad ? `${promedio.toFixed(1)} / 5` : '—';
  document.getElementById('public-profile-rating-stars').textContent =
    `${'★'.repeat(Math.round(promedio))}${'☆'.repeat(5 - Math.round(promedio))}`;
  document.getElementById('public-profile-rating-count').textContent =
    datos.cantidad === 1
      ? '1 reseña'
      : `${datos.cantidad} reseñas`;

  const lista = document.getElementById('public-profile-reviews-list');
  lista.replaceChildren();
  for (const resena of datos.resenas) {
    const tarjeta = document.createElement('article');
    tarjeta.className = 'public-profile-review';

    const encabezado = document.createElement('div');
    encabezado.className = 'public-profile-review-heading';
    const nombre = document.createElement('h3');
    nombre.textContent = resena.autorNombre || 'Usuario de LILA';
    encabezado.append(nombre);
    if (resena.autorVerificado) {
      const verificado = document.createElement('span');
      verificado.className = 'public-profile-review-verified';
      verificado.textContent = 'Verificado';
      encabezado.append(verificado);
    }
    tarjeta.append(encabezado);

    const estrellas = document.createElement('p');
    estrellas.className = 'public-profile-review-stars';
    estrellas.textContent =
      `${'★'.repeat(resena.calificacion)}${'☆'.repeat(5 - resena.calificacion)}`;
    estrellas.setAttribute(
      'aria-label',
      `${resena.calificacion} de 5 estrellas`
    );
    tarjeta.append(estrellas);

    const comentario = document.createElement('p');
    comentario.className = 'public-profile-review-comment';
    comentario.textContent = resena.comentario;
    tarjeta.append(comentario);

    const fecha = new Date(resena.creadaEn);
    if (!Number.isNaN(fecha.getTime())) {
      const fechaTexto = document.createElement('time');
      fechaTexto.dateTime = fecha.toISOString();
      fechaTexto.textContent = new Intl.DateTimeFormat('es', {
        dateStyle: 'medium'
      }).format(fecha);
      tarjeta.append(fechaTexto);
    }
    lista.append(tarjeta);
  }
}

async function guardarResena(event, perfilId, token) {
  event.preventDefault();
  const formulario = event.currentTarget;
  const boton = document.getElementById('public-profile-review-submit');
  const mensaje = document.getElementById('public-profile-reviews-message');
  boton.disabled = true;
  try {
    const resultado = await pedirApi(
      `/api/perfil/publico/${encodeURIComponent(perfilId)}/resenas`,
      {
        metodo: 'PUT',
        token,
        cuerpo: {
          calificacion: Number(
            document.getElementById('public-profile-review-rating').value
          ),
          comentario: document.getElementById(
            'public-profile-review-comment'
          ).value
        }
      }
    );
    if (resultado.estado === 401) {
      window.location.href = '/frontend/auth/login.html';
      return;
    }
    if (!resultado.ok) {
      mensaje.textContent = resultado.datos?.error ||
        'No se pudo guardar la reseña.';
      return;
    }

    mostrarResenas(resultado.datos);
    document.getElementById('public-profile-review-form-title').textContent =
      'Edita tu reseña';
    boton.textContent = 'Actualizar reseña';
    mensaje.textContent = 'Tu reseña se guardó correctamente.';
    formulario.hidden = false;
  } finally {
    boton.disabled = false;
  }
}

async function cargarFoto(perfilId, token, mensaje) {
  try {
    const respuesta = await fetch(
      `/api/perfil/publico/${encodeURIComponent(perfilId)}/foto`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (respuesta.status === 401) {
      window.location.href = '/frontend/auth/login.html';
      return;
    }
    if (!respuesta.ok) {
      throw new Error(`El servidor respondió ${respuesta.status}.`);
    }

    fotoObjectUrl = URL.createObjectURL(await respuesta.blob());
    const imagen = document.getElementById('public-profile-photo');
    imagen.src = fotoObjectUrl;
    imagen.hidden = false;
    document.getElementById('public-profile-initial').hidden = true;
  } catch (error) {
    console.error('No se pudo cargar la foto del perfil público:', error);
    mensaje.hidden = false;
    mensaje.textContent =
      'No se pudo cargar la foto de perfil; se muestra la inicial.';
  }
}

async function descargarCv(perfilId, nombre, token, mensaje) {
  const boton = document.getElementById('public-profile-cv');
  boton.disabled = true;
  try {
    const respuesta = await fetch(
      `/api/perfil/publico/${encodeURIComponent(perfilId)}/cv`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (respuesta.status === 401) {
      window.location.href = '/frontend/auth/login.html';
      return;
    }
    if (!respuesta.ok) {
      const resultado = await respuesta.json();
      throw new Error(resultado.error || 'No se pudo descargar el CV.');
    }

    const url = URL.createObjectURL(await respuesta.blob());
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre.replace(/[\\/:*?"<>|]/g, '_') || 'CV.pdf';
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    mensaje.hidden = true;
    mensaje.textContent = '';
  } catch (error) {
    console.error('No se pudo descargar el CV del perfil:', error);
    mensaje.hidden = false;
    mensaje.textContent = error.message;
  } finally {
    boton.disabled = false;
  }
}

iniciar();
