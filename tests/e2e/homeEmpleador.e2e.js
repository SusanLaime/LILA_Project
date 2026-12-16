/* =====================================================================
 * Pruebas E2E de la página homeEmpleador.html (panel del empleador)
 * End-to-end tests that open the real pages in Chrome or Edge: page load, header and Volver button, role switching, publishing offers, filters and the employer panel.
 * Pruebas de punta a punta que abren las páginas reales en Chrome o Edge: carga de la página, encabezado y botón Volver, cambio de rol, publicar ofertas, filtros y el panel del empleador.
 * Ejecutar con: npm run test:e2e
 * Usa el Chrome (o Edge) instalado en el equipo mediante playwright-core.
 * ===================================================================== */

import { test, before, after, beforeEach, afterEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import app from '../../backend/server.js';

const RUTA_PANEL = '/frontend/website/homeEmpleador.html';
const RUTA_PUBLICAR = '/frontend/website/publicarOferta.html';
const RUTA_TRABAJADOR = '/frontend/website/homeTrabajador.html';
const RUTA_PERFIL = '/frontend/website/perfil.html';

let server;
let baseUrl;
let browser;
let context;
let page;
let erroresConsola;

async function lanzarNavegador() {
  const headless = process.env.HEADED !== '1';
  for (const channel of ['chrome', 'msedge', undefined]) {
    try {
      return await chromium.launch({ channel, headless });
    } catch {
      // probar con el siguiente navegador
    }
  }
  throw new Error('No se encontró Chrome ni Edge instalado para ejecutar las pruebas E2E.');
}

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  browser = await lanzarNavegador();
});

after(async () => {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
});

beforeEach(async () => {
  // Contexto nuevo = localStorage vacío en cada prueba.
  context = await browser.newContext();
  await context.addInitScript(() => {
    localStorage.setItem('lila_token', 'token-de-prueba');
    localStorage.setItem('lila_rol_activo', 'empleador');
  });
  page = await context.newPage();
  erroresConsola = [];
  page.on('pageerror', error => erroresConsola.push(error.message));
  page.on('console', msg => {
    // Los 404 se revisan con el evento 'response' (así se ignora el favicon.ico que pide Chrome).
    if (msg.type() === 'error' && !msg.text().startsWith('Failed to load resource')) {
      erroresConsola.push(msg.text());
    }
  });
  page.on('response', response => {
    if (response.status() >= 400) erroresConsola.push(`${response.status()} ${response.url()}`);
  });

  const ahora = Date.now();
  const ofertasMock = [
    crearOfertaMock(1, {
      titulo: 'Ayudante de cocina',
      ubicacion: 'Cochabamba',
      modalidad: 'Tiempo parcial',
      tipoEmpleo: 'formal',
      categoria: 'gastronomia',
      pago: 'Bs. 120 por día',
      descripcion: 'Apoya en la preparación de alimentos y mantén organizada el área de trabajo.'
    }, new Date(ahora - 4 * 86400000).toISOString().replace('T', ' ').slice(0, 19)),
    crearOfertaMock(2, {
      titulo: 'Diseñador/a para redes sociales',
      ubicacion: 'Remoto',
      modalidad: 'Por proyecto',
      tipoEmpleo: 'no-formal',
      categoria: 'marketing',
      pago: 'Bs. 800 por proyecto',
      descripcion: 'Crea piezas visuales para un emprendimiento local y ayuda a fortalecer su presencia digital.'
    }, new Date(ahora - 3 * 86400000).toISOString().replace('T', ' ').slice(0, 19)),
    crearOfertaMock(3, {
      titulo: 'Vendedor/a de tienda',
      ubicacion: 'Quillacollo',
      modalidad: 'Tiempo completo',
      tipoEmpleo: 'formal',
      categoria: 'ventas',
      pago: 'Bs. 2.500 al mes',
      descripcion: 'Atiende a clientes, organiza productos y registra las ventas del día.'
    }, new Date(ahora - 86400000).toISOString().replace('T', ' ').slice(0, 19))
  ];
  const postulacionesMock = [];
  const favoritasMock = new Set();

  await context.route('**/api/**', async route => {
    const request = route.request();
    const ruta = new URL(request.url()).pathname;
    const metodo = request.method();

    if (ruta === '/api/perfil') {
      return responderJson(route, 200, {
        nombre: 'Usuario de prueba',
        rol: 'empleador',
        roles: ['trabajador', 'empleador'],
        estado_verificacion: 'no_verificado',
        ciudad: 'Cochabamba',
        genero: 'femenino',
        edad: 25,
        habilidades: 'Ventas',
        experiencia: 'Dos años'
      });
    }
    if (ruta === '/api/ofertas/mias' && metodo === 'GET') {
      return responderJson(route, 200, ofertasMock);
    }
    if (ruta === '/api/ofertas/favoritas' && metodo === 'GET') {
      return responderJson(route, 200, Array.from(favoritasMock));
    }
    if (ruta === '/api/ofertas' && metodo === 'GET') {
      return responderJson(route, 200,
        ofertasMock.filter(oferta => oferta.estado === 'active'));
    }
    if (ruta === '/api/ofertas' && metodo === 'POST') {
      const datos = request.postDataJSON();
      const oferta = crearOfertaMock(
        Math.max(0, ...ofertasMock.map(item => item.id)) + 1,
        datos,
        new Date().toISOString().replace('T', ' ').slice(0, 19)
      );
      ofertasMock.unshift(oferta);
      return responderJson(route, 201, oferta);
    }
    const cambiarOferta = /^\/api\/ofertas\/(\d+)\/estado$/.exec(ruta);
    if (cambiarOferta && metodo === 'PATCH') {
      const oferta = ofertasMock.find(item => item.id === Number(cambiarOferta[1]));
      if (!oferta) return responderJson(route, 404, { error: 'Oferta no encontrada.' });
      oferta.estado = request.postDataJSON().estado;
      return responderJson(route, 200, oferta);
    }
    const favorita = /^\/api\/ofertas\/(\d+)\/favorita$/.exec(ruta);
    if (favorita) {
      const ofertaId = Number(favorita[1]);
      if (metodo === 'POST') favoritasMock.add(ofertaId);
      if (metodo === 'DELETE') favoritasMock.delete(ofertaId);
      return responderJson(route, 200, {
        ofertaId,
        guardada: favoritasMock.has(ofertaId)
      });
    }
    if (ruta === '/api/postulaciones/mias' && metodo === 'GET') {
      return responderJson(route, 200, postulacionesMock.map(postulacion => ({
        ...postulacion,
        creadaEn: postulacion.creadaEn || new Date().toISOString(),
        oferta: {
          titulo: ofertasMock.find(oferta => oferta.id === postulacion.ofertaId)?.titulo,
          ubicacion: ofertasMock.find(oferta => oferta.id === postulacion.ofertaId)?.ubicacion,
          pago: ofertasMock.find(oferta => oferta.id === postulacion.ofertaId)?.pago,
          empleador: 'Empleador de prueba'
        }
      })));
    }
    const postular = /^\/api\/ofertas\/(\d+)\/postulaciones$/.exec(ruta);
    if (postular && metodo === 'POST') {
      const ofertaId = Number(postular[1]);
      const existente = postulacionesMock.find(item => item.ofertaId === ofertaId);
      if (existente && existente.estado !== 'retirada') {
        return responderJson(route, 409, { error: 'Ya te postulaste a esta oferta.' });
      }
      const postulacion = {
        id: existente?.id || postulacionesMock.length + 1,
        ofertaId,
        trabajadorId: 100,
        estado: 'recibida',
        creadaEn: new Date().toISOString()
      };
      if (existente) Object.assign(existente, postulacion);
      else postulacionesMock.push(postulacion);
      return responderJson(route, 201, postulacion);
    }
    if (postular && metodo === 'GET') {
      return responderJson(route, 200, postulacionesMock.map(item => ({
        ...item,
        trabajador: {
          nombre: 'Trabajador de prueba',
          telefono: '70000001',
          correo: 'trabajador@example.com',
          ciudad: 'Cochabamba',
          habilidades: 'Ventas',
          experiencia: 'Dos años'
        },
        creadaEn: new Date().toISOString()
      })));
    }
    const postulacionId = /^\/api\/postulaciones\/(\d+)$/.exec(ruta);
    if (postulacionId && metodo === 'DELETE') {
      const postulacion = postulacionesMock.find(item => item.id === Number(postulacionId[1]));
      if (!postulacion) return responderJson(route, 404, { error: 'Postulación no encontrada.' });
      postulacion.estado = 'retirada';
      return responderJson(route, 200, postulacion);
    }
    const actualizarPostulacion = /^\/api\/postulaciones\/(\d+)\/estado$/.exec(ruta);
    if (actualizarPostulacion && metodo === 'PATCH') {
      const postulacion = postulacionesMock.find(item => item.id === Number(actualizarPostulacion[1]));
      if (!postulacion) return responderJson(route, 404, { error: 'Postulación no encontrada.' });
      postulacion.estado = request.postDataJSON().estado;
      return responderJson(route, 200, postulacion);
    }
    return responderJson(route, 404, { error: 'Ruta no simulada.' });
  });
});

afterEach(async () => {
  await context?.close();
});

// ---------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------

async function abrirPanel() {
  await page.goto(baseUrl + RUTA_PANEL);
  await page.waitForSelector('#active-posts .employer-post-card');
}

/** Títulos de las ofertas visibles, en el orden en que aparecen. */
function titulosVisibles() {
  return page.$$eval('#active-posts .employer-post-card', cards =>
    cards.filter(card => !card.hidden).map(card => card.querySelector('h3').textContent.trim()));
}

function kpiActivas() {
  return page.textContent('#kpi-active-offers').then(t => Number(t.trim()));
}

function tarjeta(titulo) {
  return page.locator('#active-posts .employer-post-card', { has: page.locator('h3', { hasText: titulo }) });
}

async function publicarOferta(datos = {}) {
  const oferta = {
    title: 'Mesero/a para fin de semana',
    location: 'Cochabamba',
    type: 'Por servicio',
    employmentType: 'formal',
    category: 'gastronomia',
    pay: 'Bs. 150 por día',
    description: 'Atención de mesas los sábados y domingos.',
    ...datos
  };
  await page.goto(baseUrl + RUTA_PUBLICAR);
  await page.fill('#offer-title', oferta.title);
  await page.fill('#offer-location', oferta.location);
  await page.selectOption('#offer-type', oferta.type);
  await page.selectOption('#offer-employment-type', oferta.employmentType);
  await page.selectOption('#offer-category', oferta.category);
  await page.fill('#offer-pay', oferta.pay);
  await page.fill('#offer-description', oferta.description);
  await Promise.all([
    page.waitForURL(`**${RUTA_PANEL}`),
    page.click('#offer-form button[type="submit"]')
  ]);
  await page.waitForSelector('#active-posts .employer-post-card');
  return oferta;
}

function responderJson(route, status, datos) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(datos)
  });
}

function crearOfertaMock(id, datos, creadaEn) {
  return {
    id,
    empleadorId: 99,
    titulo: datos.titulo,
    ubicacion: datos.ubicacion,
    modalidad: datos.modalidad,
    tipoEmpleo: datos.tipoEmpleo,
    categoria: datos.categoria,
    pago: datos.pago,
    descripcion: datos.descripcion,
    estado: 'active',
    creadaEn,
    empleador: 'Empleador de prueba',
    cantidadPostulaciones: 0
  };
}

// 1. Carga de la página

describe('Carga de la página', () => {
  test('carga sin errores y muestra el contenido principal', async () => {
    await abrirPanel();
    assert.equal(await page.title(), 'LILA — Panel del empleador');
    assert.equal((await page.textContent('#employer-title')).trim(), 'Encuentra el talento que necesitas');
    assert.equal((await titulosVisibles()).length, 3);
    assert.equal(await page.isVisible('#active-empty'), false);
    assert.deepEqual(erroresConsola, []);
  });

  test('carga el encabezado con la insignia EMPLEADOR y el pie de página', async () => {
    await abrirPanel();
    await page.waitForSelector('#header-placeholder *');
    await page.waitForSelector('#footer-placeholder *');
    const badge = page.locator('#lila-role-badge');
    if (await badge.count()) {
      assert.equal((await badge.textContent()).trim(), 'EMPLEADOR');
    }
  });

  test('el perfil muestra la flecha para volver y oculta el cambio de rol', async () => {
    await page.addInitScript(() => {
      localStorage.setItem('lila_token', 'token-de-prueba');
      localStorage.setItem('lila_rol_activo', 'trabajador');
    });
    await page.route('**/api/perfil*', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        nombre: 'Ana',
        rol: 'trabajador',
        roles: ['trabajador', 'empleador'],
        estado_verificacion: 'no_verificado',
        ciudad: 'Cochabamba',
        telefono: '70000000',
        genero: '',
        edad: null,
        habilidades: '',
        experiencia: ''
      })
    }));

    await page.goto(baseUrl + RUTA_PERFIL);
    await page.waitForSelector('#header-placeholder .nav-home-back svg');

    assert.equal(await page.locator('#header-placeholder .navbar-cambio').count(), 1);
    assert.equal(await page.locator('#header-placeholder .nav-brand').count(), 1);
    assert.equal(await page.locator('.lp-sidebar .lp-logo').count(), 0);
    assert.equal(await page.locator('#header-placeholder .nav-home-back').isVisible(), true);
    assert.equal(await page.locator('#header-placeholder .nav-home-back svg').isVisible(), true);
    assert.equal(await page.locator('#header-placeholder #btn-cambiar-rol').isVisible(), false);
    assert.equal(await page.locator('#enlace-inicio').isVisible(), false);
    const tamanosNombre = await page.locator('.lp-banner h2').evaluate(elemento => [
      getComputedStyle(elemento).fontSize,
      getComputedStyle(elemento.querySelector('.profile-name')).fontSize
    ]);
    assert.equal(tamanosNombre[1], tamanosNombre[0]);
    assert.deepEqual(erroresConsola, []);
  });

  test('el enlace Inicio del menú lateral sigue visible para el perfil empleador', async () => {
    await page.route('**/api/perfil*', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        nombre: 'Empresa',
        rol: 'empleador',
        roles: ['empleador'],
        estado_verificacion: 'no_verificado',
        ciudad: 'La Paz',
        telefono: '70000000',
        genero: '',
        edad: null
      })
    }));

    await page.goto(baseUrl + RUTA_PERFIL);
    await page.waitForSelector('#header-placeholder .nav-home-back svg');

    assert.equal(await page.locator('#enlace-inicio').isVisible(), true);
  });

  test('trabajador y empleador pueden abrir su perfil público desde el panel', async () => {
    let rolActivo = 'trabajador';
    const crearPerfil = rol => ({
      id: 55,
      nombre: 'Perfil de prueba',
      rol,
      roles: [rol],
      estado_verificacion: 'no_verificado',
      ciudad: 'La Paz',
      genero: 'otro',
      edad: 30,
      profesion: rol === 'trabajador' ? 'Electricista' : null,
      habilidades: rol === 'trabajador' ? 'Instalaciones' : null,
      experiencia: rol === 'trabajador' ? 'Experiencia técnica.' : null,
      disponibilidad: null,
      cv: null,
      fotoPerfil: null
    });

    await page.route('**/api/perfil*', route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/api/perfil') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(crearPerfil(rolActivo))
        });
      }
      if (pathname === '/api/perfil/publico/55') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(crearPerfil(rolActivo))
        });
      }
      return route.fallback();
    });
    await page.route(
      url => new URL(url).pathname === '/api/perfil/publico/55',
      route => route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(crearPerfil(rolActivo))
      })
    );
    await page.route(
      url => new URL(url).pathname === '/api/perfil/publico/55/resenas',
      route => route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          promedio: 0,
          cantidad: 0,
          resenas: [],
          miResena: null,
          esPropio: true,
          puedeResenar: false
        })
      })
    );

    for (const rol of ['trabajador', 'empleador']) {
      rolActivo = rol;
      await page.goto(baseUrl + RUTA_PERFIL);
      await page.evaluate(valor => {
        localStorage.setItem('lila_rol_activo', valor);
      }, rol);
      await page.reload();
      await page.waitForSelector('#btn-ver-perfil-publico:not([hidden])');
      assert.equal(
        await page.getAttribute('#btn-ver-perfil-publico', 'href'),
        `/frontend/website/perfilPublico.html?id=55&rol=${rol}`
      );
      assert.equal(
        await page.getAttribute('#enlace-calificaciones', 'href'),
        `/frontend/website/perfilPublico.html?id=55&rol=${rol}#resenas`
      );

      await Promise.all([
        page.waitForURL(new RegExp(`perfilPublico\\.html\\?id=55&rol=${rol}$`)),
        page.click('#btn-ver-perfil-publico')
      ]);
      await page.waitForFunction(() =>
        document.getElementById('public-profile') &&
        !document.getElementById('public-profile').hidden
      );
      assert.equal(
        await page.locator('#public-profile-name').textContent(),
        'Perfil de prueba'
      );
      assert.equal(
        await page.locator('#public-profile-profession').textContent(),
        rol === 'trabajador' ? 'Electricista' : 'Perfil de empleador'
      );
    }

    assert.deepEqual(erroresConsola, []);
  });

  test('el perfil público permite publicar y editar una reseña', async () => {
    let miResena = null;
    const crearRespuesta = () => {
      const resenas = miResena ? [{
        id: 1,
        autorNombre: 'Persona verificada',
        autorVerificado: true,
        calificacion: miResena.calificacion,
        comentario: miResena.comentario,
        creadaEn: '2025-01-15T12:00:00.000Z'
      }] : [];
      return {
        promedio: miResena?.calificacion || 0,
        cantidad: resenas.length,
        resenas,
        miResena,
        esPropio: false,
        puedeResenar: true
      };
    };

    await page.route(
      url => new URL(url).pathname === '/api/perfil/publico/55',
      route => route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 55,
          nombre: 'Perfil de prueba',
          rol: 'trabajador',
          estado_verificacion: 'verificado',
          profesion: 'Electricista',
          ciudad: 'La Paz',
          edad: 30,
          habilidades: 'Instalaciones',
          sobreMi: 'Experiencia técnica.',
          fotoPerfil: null,
          cv: null
        })
      })
    );
    await page.route(
      url => new URL(url).pathname === '/api/perfil/publico/55/resenas',
      async route => {
        if (route.request().method() === 'PUT') {
          miResena = route.request().postDataJSON();
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(crearRespuesta())
        });
      }
    );

    await page.goto(
      `${baseUrl}/frontend/website/perfilPublico.html?id=55`
    );
    await page.waitForSelector('#public-profile-review-form:not([hidden])');
    assert.equal(
      await page.locator('#public-profile-rating-count').textContent(),
      '0 reseñas'
    );

    await page.selectOption('#public-profile-review-rating', '5');
    await page.fill(
      '#public-profile-review-comment',
      'Realizamos una instalación y la experiencia fue excelente.'
    );
    await page.click('#public-profile-review-submit');
    await page.waitForFunction(() =>
      document.getElementById('public-profile-rating-count').textContent ===
        '1 reseña'
    );
    assert.equal(
      await page.locator('#public-profile-review-form-title').textContent(),
      'Edita tu reseña'
    );

    await page.selectOption('#public-profile-review-rating', '4');
    await page.fill(
      '#public-profile-review-comment',
      'Actualizo: buen trabajo y comunicación clara.'
    );
    await page.click('#public-profile-review-submit');
    await page.waitForFunction(() =>
      document.getElementById('public-profile-rating-average').textContent ===
        '4.0 / 5'
    );
    assert.equal(
      await page.locator('.public-profile-review-comment').textContent(),
      'Actualizo: buen trabajo y comunicación clara.'
    );
    assert.deepEqual(erroresConsola, []);
  });

  test('el menú Postulaciones del trabajador muestra sus ofertas y estado', async () => {
    await page.addInitScript(() => {
      localStorage.setItem('lila_rol_activo', 'trabajador');
    });
    await page.route('**/api/perfil*', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        nombre: 'Ana',
        rol: 'trabajador',
        roles: ['trabajador'],
        estado_verificacion: 'no_verificado',
        ciudad: 'Cochabamba',
        telefono: '70000000',
        genero: 'femenino',
        edad: 25,
        habilidades: 'Ventas',
        experiencia: 'Dos años'
      })
    }));
    await page.route('**/api/postulaciones/mias', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{
        id: 8,
        ofertaId: 3,
        trabajadorId: 2,
        estado: 'en_revision',
        creadaEn: '2026-12-10 12:00:00',
        oferta: {
          titulo: 'Asistente de ventas',
          ubicacion: 'Cochabamba',
          modalidad: 'Tiempo completo',
          pago: 'Bs. 2500 al mes',
          empleador: 'Empresa LILA'
        }
      }])
    }));

    await page.goto(baseUrl + RUTA_PERFIL);
    await page.waitForSelector('#enlace-postulaciones:not([hidden])');
    await page.click('#enlace-postulaciones');
    await page.waitForSelector('.lp-postulacion-item');

    assert.equal(await page.locator('.lp-postulacion-item h3').textContent(), 'Asistente de ventas');
    assert.equal(await page.locator('.lp-postulacion-estado').textContent(), 'En revisión');
    assert.equal(await page.locator('.lp-postulacion-empresa').textContent(), 'Empresa LILA');
  });

  test('el perfil trabajador permite guardar una disponibilidad del desplegable', async () => {
    await page.addInitScript(() => {
      localStorage.setItem('lila_rol_activo', 'trabajador');
    });

    let datosGuardados;
    const perfil = {
      nombre: 'Ana',
      rol: 'trabajador',
      roles: ['trabajador'],
      estado_verificacion: 'no_verificado',
      ciudad: 'Cochabamba',
      telefono: '70000000',
      genero: 'femenino',
      edad: 25,
      habilidades: 'Ventas',
      experiencia: 'Dos años',
      disponibilidad: 'Tiempo completo'
    };

    await page.route('**/api/perfil*', async route => {
      if (route.request().method() === 'PUT') {
        datosGuardados = route.request().postDataJSON();
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ...perfil, ...datosGuardados })
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(perfil)
      });
    });

    await page.goto(baseUrl + RUTA_PERFIL);
    const edadY = await page.locator('#edad').evaluate(elemento =>
      elemento.closest('.perfil-campo').getBoundingClientRect().top
    );
    const disponibilidadY = await page.locator('#disponibilidad').evaluate(elemento =>
      elemento.closest('.perfil-campo').getBoundingClientRect().top
    );
    assert.equal(Math.round(disponibilidadY), Math.round(edadY));
    await page.fill('#profesion', 'Asesora de ventas');
    await page.selectOption('#disponibilidad', 'Por proyecto');
    assert.equal(await page.isEnabled('#disponibilidad'), true);
    await page.click('#btn-guardar-perfil');
    await page.waitForFunction(() => {
      const estado = document.getElementById('perfil-mensaje');
      return estado?.textContent.includes('Perfil guardado correctamente.');
    });

    assert.equal(datosGuardados.disponibilidad, 'Por proyecto');
    assert.equal(datosGuardados.profesion, 'Asesora de ventas');
  });

  test('el perfil permite subir y eliminar una foto personalizada', async () => {
    await page.addInitScript(() => {
      localStorage.setItem('lila_rol_activo', 'trabajador');
    });
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
      'base64'
    );
    await page.route('**/api/perfil/foto', async route => {
      if (route.request().method() === 'POST') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            fotoPerfil: {
              nombre: 'perfil.png',
              tipo: 'image/png',
              tamano: png.length,
              actualizado_en: new Date().toISOString()
            }
          })
        });
      }
      if (route.request().method() === 'DELETE') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ mensaje: 'Foto eliminada.' })
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: png
      });
    });
    await page.route('**/api/perfil*', route => {
      if (new URL(route.request().url()).pathname !== '/api/perfil') {
        return route.fallback();
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          nombre: 'Ana',
          rol: 'trabajador',
          roles: ['trabajador'],
          estado_verificacion: 'no_verificado',
          ciudad: 'Cochabamba',
          telefono: '70000000',
          genero: 'femenino',
          edad: 25,
          habilidades: 'Ventas',
          experiencia: 'Dos años',
          fotoPerfil: null
        })
      });
    });

    await page.goto(baseUrl + RUTA_PERFIL);
    assert.equal(await page.locator('#btn-seleccionar-foto svg').isVisible(), true);
    await page.locator('#foto-perfil-archivo').setInputFiles({
      name: 'perfil.png',
      mimeType: 'image/png',
      buffer: png
    });
    await page.waitForFunction(() =>
      !document.getElementById('foto-perfil-banner').hidden
    );
    assert.equal(await page.locator('.navbar-cambio .nav-avatar img').isVisible(), true);

    page.once('dialog', dialog => dialog.accept());
    await page.click('#btn-eliminar-foto');
    await page.waitForFunction(() =>
      document.getElementById('foto-perfil-banner').hidden
    );
    assert.equal(await page.locator('#btn-seleccionar-foto svg').isVisible(), true);
    assert.equal(await page.locator('.navbar-cambio .nav-avatar svg').isVisible(), true);
  });

  test('el perfil indica los requisitos y muestra la insignia al subir el PDF', async () => {
    await page.route('**/api/perfil/verificacion', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        estado_verificacion: 'verificado',
        documentoIdentidad: {
          nombre: 'identidad.pdf',
          tipo: 'application/pdf',
          tamano: 24,
          actualizado_en: new Date().toISOString()
        }
      })
    }));

    await page.goto(baseUrl + RUTA_PERFIL);
    const instrucciones = await page.locator(
      '.lp-verificacion-instrucciones'
    ).textContent();
    assert.match(instrucciones, /frente y reverso/i);
    assert.match(instrucciones, /sosteniendo el carnet/i);

    await page.locator('#documento-identidad').setInputFiles({
      name: 'identidad.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\nDocumento')
    });
    await page.click('#btn-subir-documento-identidad');
    await page.waitForFunction(() =>
      document.getElementById('badge-verif')?.classList.contains('verificado')
    );

    assert.equal(await page.locator('#perfil-verificado-icono').isVisible(), true);
    assert.match(
      await page.locator('#documento-identidad-estado').textContent(),
      /identidad\.pdf/
    );
    assert.deepEqual(erroresConsola, []);
  });

  test('el botón Volver navega a la página interna anterior en lugar del index', async () => {
    await page.goto(baseUrl + RUTA_PANEL);
    await page.goto(baseUrl + RUTA_TRABAJADOR);
    await page.waitForSelector('#header-placeholder .nav-home-back');

    const volver = page.locator('#header-placeholder .nav-home-back');
    assert.equal(await volver.getAttribute('href'), RUTA_PANEL);
    await Promise.all([
      page.waitForURL(`**${RUTA_PANEL}`),
      volver.click()
    ]);
  });

  test('el botón Volver del registro apunta a la página interna anterior', async () => {
    await page.goto(baseUrl + RUTA_TRABAJADOR);
    await page.goto(`${baseUrl}/frontend/auth/register.html`);
    const volver = page.locator('.auth-back-link');
    await page.waitForFunction(
      destino => document.querySelector('.auth-back-link')?.getAttribute('href') === destino,
      RUTA_TRABAJADOR
    );

    assert.equal(await volver.getAttribute('href'), RUTA_TRABAJADOR);
  });

  test('el encabezado del trabajador ofrece cambiar al perfil de empleador aunque el rol guardado esté desactualizado', async () => {
    await page.addInitScript(() => {
      localStorage.setItem('lila_token', 'token-de-prueba');
      localStorage.setItem('lila_rol_activo', 'empleador');
    });
    await page.route('**/api/perfil*', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ rol: 'trabajador', roles: ['trabajador', 'empleador'] })
    }));

    await page.goto(baseUrl + RUTA_TRABAJADOR);
    await page.waitForFunction(() =>
      document.querySelector('#texto-rol-actual')?.textContent.trim() === 'Empleador');

    assert.equal((await page.textContent('#texto-rol-actual')).trim(), 'Empleador');
    assert.equal(await page.getAttribute('#btn-cambiar-rol', 'title'), 'Cambiar a Empleador');
    assert.equal(await page.evaluate(() => localStorage.getItem('lila_rol_activo')), 'trabajador');
  });

  test('desde el panel trabajador, el cambio lleva al empleador si solo existe ese perfil', async () => {
    await page.addInitScript(() => {
      localStorage.setItem('lila_token', 'token-de-prueba');
      localStorage.setItem('lila_rol_activo', 'empleador');
    });
    await page.route('**/api/perfil*', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ rol: 'empleador', roles: ['empleador'] })
    }));

    await page.goto(baseUrl + RUTA_TRABAJADOR);
    await page.waitForFunction(() =>
      document.querySelector('#texto-rol-actual')?.textContent.trim() === 'Empleador');
    await Promise.all([
      page.waitForURL(`**${RUTA_PANEL}`),
      page.click('#btn-cambiar-rol')
    ]);

    assert.equal(page.url().endsWith(RUTA_PANEL), true);
    assert.equal(await page.locator('#lila-role-modal').count(), 0);
  });

  test('el registro agrega el perfil faltante a la cuenta actual y abre su panel', async () => {
    await page.addInitScript(() => {
      localStorage.setItem('lila_token', 'token-de-prueba');
      localStorage.setItem('lila_rol_activo', 'trabajador');
    });
    await page.route(url => new URL(url).pathname.startsWith('/api/perfil'), route => {
      if (route.request().method() === 'POST') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            mensaje: 'Perfil agregado correctamente.',
            roles: ['trabajador', 'empleador']
          })
        });
      }

      const esPanelEmpleador = page.url().endsWith(RUTA_PANEL);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          rol: esPanelEmpleador ? 'empleador' : 'trabajador',
          roles: esPanelEmpleador ? ['trabajador', 'empleador'] : ['trabajador']
        })
      });
    });

    await page.goto(baseUrl + RUTA_TRABAJADOR);
    await page.waitForFunction(() =>
      document.querySelector('#texto-rol-actual')?.textContent.trim() === 'Empleador');
    await page.click('#btn-cambiar-rol');
    assert.equal(await page.textContent('#lila-role-modal a'), 'Agregar perfil');
    await Promise.all([
      page.waitForURL(url =>
        url.pathname.endsWith('/frontend/auth/register.html') &&
        url.searchParams.get('agregarRol') === 'empleador'),
      page.click('#lila-role-modal a')
    ]);

    assert.equal(await page.textContent('#registro-titulo'), 'Agregar perfil de Empleador');
    assert.equal(await page.locator('#registroForm').isHidden(), true);
    const respuestaAgregar = page.waitForResponse(
      response => new URL(response.url()).pathname.endsWith('/api/perfil/roles'),
      { timeout: 5000 }
    );
    await page.click('#agregar-perfil-submit');
    const respuesta = await respuestaAgregar;
    assert.equal(respuesta.status(), 200);
    await page.waitForURL(url => url.pathname.endsWith(RUTA_PANEL));

    assert.equal(await page.evaluate(() => localStorage.getItem('lila_rol_activo')), 'empleador');
    assert.equal(await page.locator('#lila-role-modal').count(), 0);
  });

  test('el KPI "Ofertas activas" coincide con las ofertas activas listadas', async () => {
    await abrirPanel();
    assert.equal(await kpiActivas(), 3);
  });

  test('las ofertas aparecen por defecto ordenadas de la más reciente a la más antigua', async () => {
    await abrirPanel();
    assert.deepEqual(await titulosVisibles(), [
      'Vendedor/a de tienda',
      'Diseñador/a para redes sociales',
      'Ayudante de cocina'
    ]);
  });
});

// ---------------------------------------------------------------------
// 2. Publicar oferta
// ---------------------------------------------------------------------

describe('Publicar oferta', () => {
  test('el botón "+ Publicar oferta" lleva al formulario', async () => {
    await abrirPanel();
    await Promise.all([
      page.waitForURL(`**${RUTA_PUBLICAR}`),
      page.click('a.home-primary-button')
    ]);
    assert.ok(await page.isVisible('#offer-form'));
  });

  test('una oferta publicada aparece en homeEmpleador, primera y como Activa', async () => {
    const oferta = await publicarOferta();
    const titulos = await titulosVisibles();
    assert.equal(titulos.length, 4);
    assert.equal(titulos[0], oferta.title);

    const card = tarjeta(oferta.title);
    assert.equal((await card.locator('.post-status').textContent()).trim(), 'Activa');
    assert.equal(
      (await card.locator('.employer-post-details').textContent()).trim(),
      'Cochabamba · Por servicio · Bs. 150 por día'
    );
    assert.equal(await kpiActivas(), 4);
    assert.deepEqual(erroresConsola, []);
  });

  test('la oferta publicada sigue apareciendo después de recargar', async () => {
    const oferta = await publicarOferta();
    await page.reload();
    await page.waitForSelector('#active-posts .employer-post-card');
    assert.equal((await titulosVisibles())[0], oferta.title);
  });

  test('se pueden publicar varias ofertas y la última queda primero', async () => {
    await publicarOferta({ title: 'Primera oferta nueva' });
    await publicarOferta({ title: 'Segunda oferta nueva' });
    const titulos = await titulosVisibles();
    assert.equal(titulos.length, 5);
    assert.deepEqual(titulos.slice(0, 2), ['Segunda oferta nueva', 'Primera oferta nueva']);
  });

  test('un formulario incompleto no publica la oferta', async () => {
    await page.goto(baseUrl + RUTA_PUBLICAR);
    await page.fill('#offer-title', 'Oferta incompleta');
    await page.click('#offer-form button[type="submit"]');
    assert.ok(page.url().endsWith(RUTA_PUBLICAR), 'no debe redirigir');
    const guardadas = await page.evaluate(() => localStorage.getItem('lila_ofertas'));
    assert.equal(guardadas, null);
  });

  test('el título se muestra como texto (sin inyección de HTML)', async () => {
    const titulo = '<img src=x onerror="window.__xss=1">Oferta';
    await publicarOferta({ title: titulo });
    assert.equal((await titulosVisibles())[0], titulo);
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.equal(await page.locator('#active-posts img').count(), 0);
  });

  test('una ciudad nueva se agrega al filtro de ciudad y filtra correctamente', async () => {
    await publicarOferta({ title: 'Oferta en La Paz', location: 'La Paz' });
    const opciones = await page.$$eval('#employer-city-filter option', os => os.map(o => o.value));
    assert.ok(opciones.includes('la-paz'));
    await page.selectOption('#employer-city-filter', 'la-paz');
    assert.deepEqual(await titulosVisibles(), ['Oferta en La Paz']);
  });

  test('la categoría de la oferta publicada funciona con el filtro de categoría', async () => {
    await publicarOferta({ title: 'Oferta categoría otros', category: 'otros' });
    await page.selectOption('#employer-category-filter', 'otros');
    assert.deepEqual(await titulosVisibles(), ['Oferta categoría otros']);
  });

  test('las ofertas publicadas aparecen en el panel trabajador y admiten todos sus filtros', async () => {
    const oferta = await publicarOferta({
      title: 'Diseño de marca para La Paz',
      location: 'La Paz',
      type: 'Por proyecto',
      employmentType: 'no-formal',
      category: 'marketing',
      description: 'Diseña una nueva identidad visual para una tienda local.'
    });

    await page.goto(baseUrl + '/frontend/website/homeTrabajador.html');
    await page.waitForSelector('.offer-card h3');

    assert.equal(
      await page.locator('.offer-card:not([hidden]) h3').first().textContent(),
      oferta.title
    );
    await page.fill('#job-search', 'IDENTIDAD VISUAL');
    assert.deepEqual(
      await page.$$eval('.offer-card:not([hidden]) h3', titles => titles.map(title => title.textContent.trim())),
      [oferta.title]
    );

    await page.fill('#job-search', '');
    await page.selectOption('#area-filter', 'diseno');
    await page.selectOption('#city-filter', 'la-paz');
    await page.locator('.type-filter[value="no-formal"]').check();
    await page.locator('.modality-filter[value="por-proyecto"]').check();
    assert.deepEqual(
      await page.$$eval('.offer-card:not([hidden]) h3', titles => titles.map(title => title.textContent.trim())),
      [oferta.title]
    );

    await page.selectOption('#sort-filter', 'za');
    assert.equal(await page.locator('.offer-card:not([hidden]) h3').first().textContent(), oferta.title);
    await page.locator('.offer-card:not([hidden]) .offer-details-button').click();
    assert.equal(await page.textContent('#modal-offer-title'), oferta.title);
    assert.equal(await page.textContent('#modal-offer-area'), 'Diseño y marketing');
  });

  test('el favorito de una oferta permanece guardado después de recargar la página', async () => {
    await page.goto(baseUrl + RUTA_TRABAJADOR);
    await page.waitForSelector('.offer-card .offer-details-button');
    await page.locator('.offer-card .offer-details-button').first().click();
    await page.click('#offer-save-button');

    assert.equal(
      await page.getAttribute('#offer-save-button', 'aria-pressed'),
      'true'
    );

    await page.reload();
    await page.waitForSelector('.offer-card .offer-details-button');
    await page.locator('.offer-card .offer-details-button').first().click();

    assert.equal(
      await page.getAttribute('#offer-save-button', 'aria-pressed'),
      'true'
    );
    assert.equal(await page.textContent('#offer-save-button'), '♥ Oferta guardada');
  });

  test('la búsqueda de publicaciones del empleador también consulta ubicación y descripción', async () => {
    const oferta = await publicarOferta({
      title: 'Identidad visual',
      location: 'La Paz',
      category: 'marketing',
      description: 'Diseña una nueva marca para una tienda local.'
    });

    await page.fill('#employer-search', 'la paz');
    assert.deepEqual(await titulosVisibles(), [oferta.title]);
    await page.fill('#employer-search', 'tienda local');
    assert.deepEqual(await titulosVisibles(), [oferta.title]);
  });
});

// ---------------------------------------------------------------------
// 3. Filtros, búsqueda y orden
// ---------------------------------------------------------------------

describe('Filtros y búsqueda', () => {
  test('la búsqueda por título no distingue mayúsculas', async () => {
    await abrirPanel();
    await page.fill('#employer-search', 'COCINA');
    assert.deepEqual(await titulosVisibles(), ['Ayudante de cocina']);
  });

  test('la búsqueda acepta texto con acentos y ñ', async () => {
    await abrirPanel();
    await page.fill('#employer-search', 'diseñador');
    assert.deepEqual(await titulosVisibles(), ['Diseñador/a para redes sociales']);
  });

  test('una búsqueda sin resultados muestra el mensaje vacío', async () => {
    await abrirPanel();
    await page.fill('#employer-search', 'xyz inexistente');
    assert.deepEqual(await titulosVisibles(), []);
    assert.ok(await page.isVisible('#active-empty'));
  });

  test('borrar la búsqueda vuelve a mostrar todas las ofertas', async () => {
    await abrirPanel();
    await page.fill('#employer-search', 'cocina');
    await page.fill('#employer-search', '');
    assert.equal((await titulosVisibles()).length, 3);
    assert.equal(await page.isVisible('#active-empty'), false);
  });

  test('filtro de estado: Activa / Pausada / Todos', async () => {
    await abrirPanel();
    await tarjeta('Vendedor/a de tienda').locator('[data-action="pause"]').click();

    await page.selectOption('#employer-status-filter', 'paused');
    assert.deepEqual(await titulosVisibles(), ['Vendedor/a de tienda']);

    await page.selectOption('#employer-status-filter', 'active');
    assert.deepEqual(await titulosVisibles(), ['Diseñador/a para redes sociales', 'Ayudante de cocina']);

    await page.selectOption('#employer-status-filter', 'all');
    assert.equal((await titulosVisibles()).length, 3);
  });

  test('filtro de estado "Pausada" sin ofertas pausadas muestra el mensaje vacío', async () => {
    await abrirPanel();
    await page.selectOption('#employer-status-filter', 'paused');
    assert.deepEqual(await titulosVisibles(), []);
    assert.ok(await page.isVisible('#active-empty'));
  });

  test('filtro de ciudad', async () => {
    await abrirPanel();
    const esperado = {
      cochabamba: ['Ayudante de cocina'],
      remoto: ['Diseñador/a para redes sociales'],
      quillacollo: ['Vendedor/a de tienda']
    };
    for (const [ciudad, titulos] of Object.entries(esperado)) {
      await page.selectOption('#employer-city-filter', ciudad);
      assert.deepEqual(await titulosVisibles(), titulos, `ciudad ${ciudad}`);
    }
    await page.selectOption('#employer-city-filter', 'all');
    assert.equal((await titulosVisibles()).length, 3);
  });

  test('filtro de categoría', async () => {
    await abrirPanel();
    const esperado = {
      gastronomia: ['Ayudante de cocina'],
      marketing: ['Diseñador/a para redes sociales'],
      ventas: ['Vendedor/a de tienda'],
      otros: []
    };
    for (const [categoria, titulos] of Object.entries(esperado)) {
      await page.selectOption('#employer-category-filter', categoria);
      assert.deepEqual(await titulosVisibles(), titulos, `categoría ${categoria}`);
    }
  });

  test('los filtros se combinan entre sí', async () => {
    await abrirPanel();
    await page.selectOption('#employer-city-filter', 'cochabamba');
    await page.selectOption('#employer-category-filter', 'gastronomia');
    assert.deepEqual(await titulosVisibles(), ['Ayudante de cocina']);

    await page.selectOption('#employer-category-filter', 'ventas');
    assert.deepEqual(await titulosVisibles(), []);
    assert.ok(await page.isVisible('#active-empty'));

    await page.selectOption('#employer-category-filter', 'all');
    await page.fill('#employer-search', 'ayudante');
    assert.deepEqual(await titulosVisibles(), ['Ayudante de cocina']);
  });

  test('ordenar de A - Z, de Z - A y por últimas publicadas', async () => {
    await abrirPanel();
    await page.selectOption('#employer-sort', 'az');
    assert.deepEqual(await titulosVisibles(), [
      'Ayudante de cocina', 'Diseñador/a para redes sociales', 'Vendedor/a de tienda'
    ]);
    await page.selectOption('#employer-sort', 'za');
    assert.deepEqual(await titulosVisibles(), [
      'Vendedor/a de tienda', 'Diseñador/a para redes sociales', 'Ayudante de cocina'
    ]);
    await page.selectOption('#employer-sort', 'latest');
    assert.deepEqual(await titulosVisibles(), [
      'Vendedor/a de tienda', 'Diseñador/a para redes sociales', 'Ayudante de cocina'
    ]);
  });

  test('el orden se mantiene al aplicar un filtro', async () => {
    await abrirPanel();
    await page.selectOption('#employer-sort', 'za');
    await page.fill('#employer-search', 'or/a');
    assert.deepEqual(await titulosVisibles(), [
      'Vendedor/a de tienda', 'Diseñador/a para redes sociales'
    ]);
  });
});

// ---------------------------------------------------------------------
// 4. Pausar / reactivar (persistente)
// ---------------------------------------------------------------------

describe('Pausar y reactivar ofertas', () => {
  test('pausar cambia la etiqueta, el botón y el KPI', async () => {
    await abrirPanel();
    const card = tarjeta('Ayudante de cocina');
    await card.locator('[data-action="pause"]').click();

    assert.equal((await card.locator('.post-status').textContent()).trim(), 'Pausada');
    assert.ok(await card.locator('.post-status.paused').count());
    assert.equal((await card.locator('[data-action="reactivate"]').textContent()).trim(), 'Reactivar');
    assert.equal(await card.getAttribute('data-status'), 'paused');
    assert.equal(await kpiActivas(), 2);
  });

  test('la oferta pausada sigue pausada al recargar la página', async () => {
    await abrirPanel();
    await tarjeta('Ayudante de cocina').locator('[data-action="pause"]').click();
    await page.reload();
    await page.waitForSelector('#active-posts .employer-post-card');

    const card = tarjeta('Ayudante de cocina');
    assert.equal((await card.locator('.post-status').textContent()).trim(), 'Pausada');
    assert.equal((await card.locator('[data-action="reactivate"]').textContent()).trim(), 'Reactivar');
    assert.equal(await kpiActivas(), 2);

    // Las demás ofertas no se ven afectadas.
    assert.equal((await tarjeta('Vendedor/a de tienda').locator('.post-status').textContent()).trim(), 'Activa');
  });

  test('la pausa persiste al cerrar y volver a abrir la página', async () => {
    await abrirPanel();
    await tarjeta('Vendedor/a de tienda').locator('[data-action="pause"]').click();
    await page.close();

    page = await context.newPage();
    await abrirPanel();
    assert.equal((await tarjeta('Vendedor/a de tienda').locator('.post-status').textContent()).trim(), 'Pausada');
  });

  test('reactivar una oferta también es persistente', async () => {
    await abrirPanel();
    await tarjeta('Ayudante de cocina').locator('[data-action="pause"]').click();
    await page.reload();
    await page.waitForSelector('#active-posts .employer-post-card');
    await tarjeta('Ayudante de cocina').locator('[data-action="reactivate"]').click();
    await page.reload();
    await page.waitForSelector('#active-posts .employer-post-card');

    const card = tarjeta('Ayudante de cocina');
    assert.equal((await card.locator('.post-status').textContent()).trim(), 'Activa');
    assert.equal((await card.locator('[data-action="pause"]').textContent()).trim(), 'Pausar');
    assert.equal(await kpiActivas(), 3);
  });

  test('el filtro "Pausada" respeta el estado restaurado tras recargar', async () => {
    await abrirPanel();
    await tarjeta('Diseñador/a para redes sociales').locator('[data-action="pause"]').click();
    await page.reload();
    await page.waitForSelector('#active-posts .employer-post-card');
    await page.selectOption('#employer-status-filter', 'paused');
    assert.deepEqual(await titulosVisibles(), ['Diseñador/a para redes sociales']);
  });

  test('pausar una oferta recién publicada también persiste', async () => {
    const oferta = await publicarOferta({ title: 'Oferta nueva para pausar' });
    await tarjeta(oferta.title).locator('[data-action="pause"]').click();
    await page.reload();
    await page.waitForSelector('#active-posts .employer-post-card');
    assert.equal((await tarjeta(oferta.title).locator('.post-status').textContent()).trim(), 'Pausada');
    assert.equal(await kpiActivas(), 3);
  });
});

// ---------------------------------------------------------------------
// 5. Otros elementos interactivos
// ---------------------------------------------------------------------

describe('Otros elementos interactivos', () => {
  test('el botón del historial oculta y muestra las publicaciones anteriores', async () => {
    await abrirPanel();
    const toggle = page.locator('#past-posts-toggle');
    assert.ok(await page.isVisible('#past-posts-content'));

    await toggle.click();
    assert.equal(await page.isVisible('#past-posts-content'), false);
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(await toggle.getAttribute('aria-label'), 'Mostrar publicaciones anteriores');

    await toggle.click();
    assert.ok(await page.isVisible('#past-posts-content'));
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  });

  test('"Ver postulantes" abre la lista asociada a la oferta', async () => {
    await abrirPanel();
    const card = tarjeta('Ayudante de cocina');
    await Promise.all([
      page.waitForURL(/postulantesOferta\.html\?ofertaId=1$/),
      card.locator('[data-action="applicants"]').click()
    ]);
    assert.match(await page.textContent('#offer-title'), /Ayudante de cocina/);
  });

  test('el botón "Volver arriba" no se muestra en escritorio', async () => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await abrirPanel();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    assert.equal(await page.isVisible('.back-to-top'), false);
  });

  test('en móvil, "Volver arriba" aparece al hacer scroll y regresa al inicio', async () => {
    await page.setViewportSize({ width: 390, height: 700 });
    await abrirPanel();
    const boton = page.locator('.back-to-top');
    assert.doesNotMatch(await boton.getAttribute('class'), /is-visible/);

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForFunction(() => document.querySelector('.back-to-top').classList.contains('is-visible'));
    await boton.click();
    await page.waitForFunction(() => window.scrollY === 0);
  });

  test('los enlaces "Publica una nueva oferta" y "Ver ofertas" apuntan a destinos válidos', async () => {
    await abrirPanel();
    const href = await page.getAttribute('#active-empty a', 'href');
    const respuesta = await page.request.get(baseUrl + href);
    assert.equal(respuesta.status(), 200);
    assert.equal(await page.getAttribute('.employer-side-heading a', 'href'), '#recent-posts-title');
  });
});

describe('Gestión de postulaciones', () => {
  test('el trabajador postula, consulta sus postulaciones y puede retirar una', async () => {
    await page.goto(baseUrl + RUTA_TRABAJADOR);
    await page.waitForSelector('.offer-card h3');
    await page.locator('.offer-card', { hasText: 'Ayudante de cocina' })
      .locator('.offer-details-button').click();
    await page.click('#apply-button');
    await page.waitForFunction(() =>
      document.getElementById('apply-button')?.textContent === 'Ya postulaste');

    await page.goto(baseUrl + '/frontend/website/misPostulaciones.html');
    await page.waitForSelector('.application-item');
    assert.equal(
      (await page.locator('.application-item h2').textContent()).trim(),
      'Ayudante de cocina'
    );
    assert.equal(
      (await page.locator('.application-status').textContent()).trim(),
      'Recibida'
    );

    await page.click('.application-withdraw-button');
    assert.equal(
      (await page.locator('.application-status').textContent()).trim(),
      'Retirada'
    );
    assert.equal(await page.locator('.application-withdraw-button').count(), 0);
    assert.deepEqual(erroresConsola, []);
  });

  test('el empleador puede revisar y actualizar una postulación de su oferta', async () => {
    await page.goto(baseUrl + RUTA_TRABAJADOR);
    await page.waitForSelector('.offer-card h3');
    await page.locator('.offer-card', { hasText: 'Ayudante de cocina' })
      .locator('.offer-details-button').click();
    await page.click('#apply-button');
    await page.waitForFunction(() =>
      document.getElementById('apply-button')?.textContent === 'Ya postulaste');

    await abrirPanel();
    await Promise.all([
      page.waitForURL(/postulantesOferta\.html\?ofertaId=1$/),
      tarjeta('Ayudante de cocina').locator('[data-action="applicants"]').click()
    ]);
    await page.waitForSelector('.application-item');
    assert.equal(
      (await page.locator('.application-item h2').textContent()).trim(),
      'Trabajador de prueba'
    );
    assert.equal(
      await page.getAttribute('.application-contact-actions a[href^="tel:"]', 'href'),
      'tel:+59170000001'
    );
    assert.equal(
      await page.getAttribute('.application-contact-actions a[href^="mailto:"]', 'href'),
      'mailto:trabajador@example.com'
    );

    await page.selectOption('.application-item select', 'en_revision');
    await page.click('.application-item button');
    assert.match(await page.textContent('#applicants-message'), /Estado actualizado/);
    assert.deepEqual(erroresConsola, []);
  });

  test('el empleador abre el perfil profesional y descarga su CV desde postulantes', async () => {
    await page.route('**/api/ofertas/1/postulaciones', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{
        id: 12,
        ofertaId: 1,
        trabajadorId: 100,
        estado: 'recibida',
        creadaEn: new Date().toISOString(),
        trabajador: {
          nombre: 'Ana Trabajadora',
          telefono: '70000001',
          correo: 'ana@example.com',
          ciudad: 'La Paz',
          habilidades: 'Ventas, Atención al cliente',
          experiencia: 'Experiencia en atención al cliente.'
        }
      }])
    }));
    await page.route('**/api/perfil/publico/100', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 100,
        nombre: 'Ana Trabajadora',
        estado_verificacion: 'verificado',
        profesion: 'Asesora de ventas',
        ciudad: 'La Paz',
        edad: 25,
        habilidades: 'Ventas, Atención al cliente',
        sobreMi: 'Experiencia en atención al cliente.',
        fotoPerfil: { tipo: 'image/png' },
        cv: { nombre: 'ana-cv.pdf' }
      })
    }));
    await page.route('**/api/perfil/publico/100/foto', route =>
      route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
          'base64'
        )
      }));
    await page.route('**/api/perfil/publico/100/cv', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/pdf',
        body: Buffer.from('%PDF-1.4\nCV de prueba')
      }));
    await page.route('**/api/perfil/publico/100/resenas', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          promedio: 0,
          cantidad: 0,
          resenas: [],
          miResena: null,
          esPropio: false,
          puedeResenar: false
        })
      }));

    await page.goto(
      `${baseUrl}/frontend/website/postulantesOferta.html?ofertaId=1`
    );
    await page.waitForSelector('.application-profile-link');
    await Promise.all([
      page.waitForURL(/perfilPublico\.html\?id=100$/),
      page.click('.application-profile-link')
    ]);
    await page.waitForFunction(() =>
      document.getElementById('public-profile') &&
      !document.getElementById('public-profile').hidden
    );

    assert.equal(
      await page.locator('#public-profile-name').textContent(),
      'Ana Trabajadora'
    );
    assert.equal(await page.locator('#public-profile-verified').isVisible(), true);
    assert.equal(await page.locator('#public-profile-photo').isVisible(), true);
    assert.match(
      await page.locator('#public-profile-about').textContent(),
      /atención al cliente/i
    );

    const descarga = page.waitForEvent('download');
    await page.click('#public-profile-cv');
    assert.equal((await descarga).suggestedFilename(), 'ana-cv.pdf');
    assert.deepEqual(erroresConsola, []);
  });
});

// ---------------------------------------------------------------------
// 6. Robustez y diseño responsive
// ---------------------------------------------------------------------

describe('Robustez y responsive', () => {
  test('datos corruptos en localStorage no rompen la página', async () => {
    await abrirPanel();
    await page.evaluate(() => {
      localStorage.setItem('lila_ofertas', '{no es json');
      localStorage.setItem('lila_estados_ofertas', '[1,2,3]');
    });
    await page.reload();
    await page.waitForSelector('#active-posts .employer-post-card');
    assert.equal((await titulosVisibles()).length, 3);
    assert.deepEqual(erroresConsola, []);
  });

  test('en un celular (375px) no hay scroll horizontal', async () => {
    await page.setViewportSize({ width: 375, height: 812 });
    await abrirPanel();
    const desborde = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(desborde <= 1, `la página desborda ${desborde}px en horizontal`);
  });
});
