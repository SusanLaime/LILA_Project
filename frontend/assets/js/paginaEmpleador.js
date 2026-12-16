import { initFooter, initHeader } from './components.js';
import { CATEGORIAS, normalizarTexto } from './ofertas.js';
import { pedirApi } from './api.js';
import { obtenerToken } from './sesion.js';

const nombresEstados = {
  active: 'Activa',
  paused: 'Pausada'
};

function fechaComoNumero(fecha) {
  return Date.parse(`${fecha.replace(' ', 'T')}Z`) || 0;
}

function aplicarEstado(card, estado) {
  const pausada = estado === 'paused';
  card.dataset.status = estado;
  const badge = card.querySelector('.post-status');
  badge.textContent = nombresEstados[estado];
  badge.className = `post-status ${estado}`;
  const boton = card.querySelector('[data-action="pause"], [data-action="reactivate"]');
  boton.textContent = pausada ? 'Reactivar' : 'Pausar';
  boton.dataset.action = pausada ? 'reactivate' : 'pause';
}

function crearTarjeta(oferta, template) {
  const card = template.content.firstElementChild.cloneNode(true);
  const ciudad = normalizarTexto(oferta.ubicacion);
  card.dataset.id = String(oferta.id);
  card.dataset.title = oferta.titulo;
  card.dataset.date = String(fechaComoNumero(oferta.creadaEn));
  card.dataset.status = oferta.estado;
  card.dataset.city = ciudad;
  card.dataset.location = oferta.ubicacion;
  card.dataset.category = oferta.categoria;
  card.dataset.description = oferta.descripcion;
  card.querySelector('h3').textContent = oferta.titulo;
  card.querySelector('.employer-post-details').textContent =
    `${oferta.ubicacion} · ${oferta.modalidad} · ${oferta.pago}`;
  card.querySelector('.post-metrics strong').textContent =
    String(oferta.cantidadPostulaciones);
  aplicarEstado(card, oferta.estado);
  return card;
}

async function iniciar() {
  await initHeader('', 'empleador');
  initFooter();

  const token = obtenerToken();
  if (!token) {
    window.location.href = '/frontend/auth/login.html';
    return;
  }

  const activePosts = document.getElementById('active-posts');
  const template = document.getElementById('employer-post-template');
  const activeEmpty = document.getElementById('active-empty');
  const sortSelect = document.getElementById('employer-sort');
  const searchInput = document.getElementById('employer-search');
  const statusFilter = document.getElementById('employer-status-filter');
  const cityFilter = document.getElementById('employer-city-filter');
  const categoryFilter = document.getElementById('employer-category-filter');
  const backToTop = document.querySelector('.back-to-top');

  activePosts.replaceChildren();
  const pastPosts = document.querySelector('.past-posts');
  pastPosts?.replaceChildren();
  const historialVacio = document.createElement('p');
  historialVacio.textContent = 'Todavía no tienes ofertas cerradas.';
  pastPosts?.append(historialVacio);
  document.getElementById('latest-applicants').replaceChildren();

  const resultado = await pedirApi('/api/ofertas/mias', { token });
  if (!resultado.ok || !Array.isArray(resultado.datos)) {
    activeEmpty.textContent =
      resultado.datos?.error || 'No se pudieron cargar tus ofertas.';
    activeEmpty.hidden = false;
    return;
  }

  const ofertas = resultado.datos;
  const cards = ofertas.map(oferta => crearTarjeta(oferta, template));
  cards.forEach(card => activePosts.append(card));
  activePosts.hidden = cards.length === 0;

  const ciudades = new Map();
  ofertas.forEach(oferta => {
    const ciudad = normalizarTexto(oferta.ubicacion);
    if (ciudad && !ciudades.has(ciudad)) {
      ciudades.set(ciudad, oferta.ubicacion);
    }
  });
  cityFilter.replaceChildren(new Option('Todas', 'all'));
  Array.from(ciudades.entries())
    .sort((primera, segunda) => primera[1].localeCompare(segunda[1], 'es'))
    .forEach(([valor, etiqueta]) =>
      cityFilter.add(new Option(etiqueta, valor)));

  function actualizarOfertas() {
    const busqueda = normalizarTexto(searchInput.value);
    const ordenadas = [...cards].sort((first, second) => {
      if (sortSelect.value === 'az') {
        return first.dataset.title.localeCompare(second.dataset.title, 'es');
      }
      if (sortSelect.value === 'za') {
        return second.dataset.title.localeCompare(first.dataset.title, 'es');
      }
      return Number(second.dataset.date) - Number(first.dataset.date);
    });
    let visibles = 0;

    ordenadas.forEach(card => {
      const texto = normalizarTexto([
        card.dataset.title,
        card.dataset.location,
        card.dataset.description,
        CATEGORIAS[card.dataset.category]
      ].filter(Boolean).join(' '));
      const coincide = (!busqueda || texto.includes(busqueda)) &&
        (statusFilter.value === 'all' || card.dataset.status === statusFilter.value) &&
        (cityFilter.value === 'all' || card.dataset.city === cityFilter.value) &&
        (categoryFilter.value === 'all' || card.dataset.category === categoryFilter.value);
      card.hidden = !coincide;
      if (coincide) visibles += 1;
      activePosts.append(card);
    });

    activeEmpty.hidden = visibles > 0;
    if (ofertas.length === 0) {
      activeEmpty.innerHTML =
        'Todavía no tienes ofertas. <a href="/frontend/website/publicarOferta.html">Publica una nueva oferta.</a>';
    } else {
      activeEmpty.innerHTML =
        'No hay ofertas que coincidan con los filtros. <a href="/frontend/website/publicarOferta.html">Publica una nueva oferta.</a>';
    }
    document.getElementById('kpi-active-offers').textContent =
      String(ofertas.filter(oferta => oferta.estado === 'active').length);
    document.getElementById('kpi-applications').textContent =
      String(ofertas.reduce((total, oferta) => total + oferta.cantidadPostulaciones, 0));
  }

  [sortSelect, statusFilter, cityFilter, categoryFilter].forEach(filter =>
    filter.addEventListener('change', actualizarOfertas));
  searchInput.addEventListener('input', actualizarOfertas);

  activePosts.addEventListener('click', async event => {
    const boton = event.target.closest('button[data-action]');
    if (!boton) return;
    const card = boton.closest('.employer-post-card');

    if (boton.dataset.action === 'applicants') {
      window.location.href =
        `/frontend/website/postulantesOferta.html?ofertaId=${encodeURIComponent(card.dataset.id)}`;
      return;
    }

    const nuevoEstado = boton.dataset.action === 'pause' ? 'paused' : 'active';
    boton.disabled = true;
    const actualizacion = await pedirApi(
      `/api/ofertas/${encodeURIComponent(card.dataset.id)}/estado`,
      { metodo: 'PATCH', cuerpo: { estado: nuevoEstado }, token }
    );
    boton.disabled = false;
    if (!actualizacion.ok) {
      window.alert(actualizacion.datos?.error || 'No se pudo actualizar la oferta.');
      return;
    }
    aplicarEstado(card, nuevoEstado);
    const oferta = ofertas.find(item => String(item.id) === card.dataset.id);
    if (oferta) oferta.estado = nuevoEstado;
    actualizarOfertas();
  });

  document.getElementById('past-posts-toggle')?.addEventListener('click', event => {
    const boton = event.currentTarget;
    const contenido = document.getElementById('past-posts-content');
    const expandido = boton.getAttribute('aria-expanded') === 'true';
    boton.setAttribute('aria-expanded', String(!expandido));
    boton.setAttribute(
      'aria-label',
      expandido ? 'Mostrar publicaciones anteriores' : 'Ocultar publicaciones anteriores'
    );
    boton.title = expandido
      ? 'Mostrar publicaciones anteriores'
      : 'Ocultar publicaciones anteriores';
    contenido.hidden = expandido;
  });

  function actualizarVisibilidadBoton() {
    backToTop.classList.toggle('is-visible', window.scrollY > 320);
  }
  window.addEventListener('scroll', actualizarVisibilidadBoton, { passive: true });
  backToTop.addEventListener('click', () =>
    window.scrollTo({ top: 0, behavior: 'smooth' }));
  actualizarOfertas();
  actualizarVisibilidadBoton();
}

iniciar();
