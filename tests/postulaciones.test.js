// Tests of persistent offers, worker applications, withdrawal and employer ownership.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'solo-para-pruebas-de-integracion';
delete process.env.DB_SERVER;

const [
  { default: app },
  { default: db },
  { crearToken }
] = await Promise.all([
  import('../backend/server.js'),
  import('../backend/db.js'),
  import('../backend/seguridad.js')
]);

function crearUsuario({ nombre, ci, telefono, correo = null, roles, completo = true }) {
  const id = Number(db.prepare(`
    INSERT INTO usuarios (
      nombre, ci, telefono, correo, password_hash, rol, consentimiento_fecha
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    nombre,
    ci,
    telefono,
    correo,
    'hash-solo-pruebas',
    roles[0],
    new Date().toISOString()
  ).lastInsertRowid);

  for (const rol of roles) {
    db.prepare(
      'INSERT INTO usuario_roles (usuario_id, rol) VALUES (?, ?)'
    ).run(id, rol);
    if (rol === 'trabajador') {
      db.prepare(`
        INSERT INTO perfiles_trabajador (
          usuario_id, ciudad, habilidades, experiencia, genero, edad
        )
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        id,
        completo ? 'Cochabamba' : '',
        completo ? 'Atención al cliente' : '',
        completo ? 'Dos años' : '',
        completo ? 'femenino' : '',
        completo ? 25 : null
      );
    }
    if (rol === 'empleador') {
      db.prepare(
        'INSERT INTO perfiles_empleador (usuario_id) VALUES (?)'
      ).run(id);
    }
  }
  return id;
}

const empleadorId = crearUsuario({
  nombre: 'Empresa Prueba',
  ci: '1234501',
  telefono: '70000001',
  roles: ['empleador']
});
const otroEmpleadorId = crearUsuario({
  nombre: 'Otra Empresa',
  ci: '1234502',
  telefono: '70000002',
  roles: ['empleador']
});
const trabajadorId = crearUsuario({
  nombre: 'Ana Trabajadora',
  ci: '1234503',
  telefono: '70000003',
  correo: 'ana@example.com',
  roles: ['trabajador']
});
const otroTrabajadorId = crearUsuario({
  nombre: 'Otra Trabajadora',
  ci: '1234505',
  telefono: '70000005',
  roles: ['trabajador']
});
const cuentaMixtaId = crearUsuario({
  nombre: 'Cuenta Mixta',
  ci: '1234506',
  telefono: '70000006',
  roles: ['trabajador', 'empleador']
});
const incompletoId = crearUsuario({
  nombre: 'Perfil Incompleto',
  ci: '1234504',
  telefono: '70000004',
  roles: ['trabajador'],
  completo: false
});
const tokens = new Map(
  [
    empleadorId,
    otroEmpleadorId,
    trabajadorId,
    otroTrabajadorId,
    cuentaMixtaId,
    incompletoId
  ]
    .map(id => [id, crearToken({ id })])
);

const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

after(async () => {
  await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
  db.close();
});

async function pedir(ruta, { usuarioId, method = 'GET', body } = {}) {
  const response = await fetch(`${baseUrl}${ruta}`, {
    method,
    headers: {
      ...(usuarioId ? { Authorization: `Bearer ${tokens.get(usuarioId)}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  return {
    response,
    body: response.status === 204 ? null : await response.json()
  };
}

const datosOferta = {
  titulo: 'Asistente de ventas',
  ubicacion: 'Cochabamba',
  modalidad: 'Tiempo completo',
  tipoEmpleo: 'formal',
  categoria: 'ventas',
  pago: 'Bs. 2500 al mes',
  descripcion: 'Atención al cliente y organización de productos.'
};

test('ofertas y postulaciones aplican roles, perfil completo y propiedad', async () => {
  const anonimo = await pedir('/ofertas', {
    method: 'POST',
    body: datosOferta
  });
  assert.equal(anonimo.response.status, 401);

  const rolIncorrecto = await pedir('/ofertas', {
    usuarioId: trabajadorId,
    method: 'POST',
    body: datosOferta
  });
  assert.equal(rolIncorrecto.response.status, 403);

  const creada = await pedir('/ofertas', {
    usuarioId: empleadorId,
    method: 'POST',
    body: datosOferta
  });
  assert.equal(creada.response.status, 201, creada.body.error);
  const ofertaId = creada.body.id;
  assert.equal(creada.body.empleadorId, empleadorId);

  const publicas = await pedir('/ofertas');
  assert.equal(publicas.response.status, 200);
  assert.equal(publicas.body.length, 1);
  assert.equal(publicas.body[0].titulo, datosOferta.titulo);

  const favoritasAnonimo = await pedir('/ofertas/favoritas');
  assert.equal(favoritasAnonimo.response.status, 401);

  const favoritasEmpleador = await pedir('/ofertas/favoritas', {
    usuarioId: empleadorId
  });
  assert.equal(favoritasEmpleador.response.status, 403);

  const favoritasIniciales = await pedir('/ofertas/favoritas', {
    usuarioId: trabajadorId
  });
  assert.deepEqual(favoritasIniciales.body, []);

  const guardada = await pedir(`/ofertas/${ofertaId}/favorita`, {
    usuarioId: trabajadorId,
    method: 'POST'
  });
  assert.equal(guardada.response.status, 200);
  assert.equal(guardada.body.guardada, true);

  const duplicadaFavorita = await pedir(`/ofertas/${ofertaId}/favorita`, {
    usuarioId: trabajadorId,
    method: 'POST'
  });
  assert.equal(duplicadaFavorita.response.status, 200);
  const favoritaTrasRecargar = await pedir('/ofertas/favoritas', {
    usuarioId: trabajadorId
  });
  assert.deepEqual(favoritaTrasRecargar.body, [ofertaId]);

  const eliminadaFavorita = await pedir(`/ofertas/${ofertaId}/favorita`, {
    usuarioId: trabajadorId,
    method: 'DELETE'
  });
  assert.equal(eliminadaFavorita.response.status, 200);
  const favoritasEliminadas = await pedir('/ofertas/favoritas', {
    usuarioId: trabajadorId
  });
  assert.deepEqual(favoritasEliminadas.body, []);

  const anonimoPostula = await pedir(`/ofertas/${ofertaId}/postulaciones`, {
    method: 'POST'
  });
  assert.equal(anonimoPostula.response.status, 401);

  const soloEmpleadorPostula = await pedir(`/ofertas/${ofertaId}/postulaciones`, {
    usuarioId: empleadorId,
    method: 'POST'
  });
  assert.equal(soloEmpleadorPostula.response.status, 403);

  const ofertaPropia = await pedir('/ofertas', {
    usuarioId: cuentaMixtaId,
    method: 'POST',
    body: { ...datosOferta, titulo: 'Oferta de la cuenta mixta' }
  });
  assert.equal(ofertaPropia.response.status, 201);
  const noPuedePostularse = await pedir(
    `/ofertas/${ofertaPropia.body.id}/postulaciones`,
    { usuarioId: cuentaMixtaId, method: 'POST' }
  );
  assert.equal(noPuedePostularse.response.status, 403);

  const perfilIncompleto = await pedir(`/ofertas/${ofertaId}/postulaciones`, {
    usuarioId: incompletoId,
    method: 'POST'
  });
  assert.equal(perfilIncompleto.response.status, 409);

  const postulada = await pedir(`/ofertas/${ofertaId}/postulaciones`, {
    usuarioId: trabajadorId,
    method: 'POST'
  });
  assert.equal(postulada.response.status, 201, postulada.body.error);
  assert.equal(postulada.body.estado, 'recibida');
  const postulacionId = postulada.body.id;
  const postulacionSinCorreo = await pedir(`/ofertas/${ofertaId}/postulaciones`, {
    usuarioId: otroTrabajadorId,
    method: 'POST'
  });
  assert.equal(postulacionSinCorreo.response.status, 201);

  const duplicada = await pedir(`/ofertas/${ofertaId}/postulaciones`, {
    usuarioId: trabajadorId,
    method: 'POST'
  });
  assert.equal(duplicada.response.status, 409);

  const postulacionesPropias = await pedir('/postulaciones/mias', {
    usuarioId: trabajadorId
  });
  assert.equal(postulacionesPropias.body.length, 1);
  assert.equal(postulacionesPropias.body[0].oferta.titulo, datosOferta.titulo);

  const postulantes = await pedir(`/ofertas/${ofertaId}/postulaciones`, {
    usuarioId: empleadorId
  });
  assert.equal(postulantes.response.status, 200);
  const postulanteConCorreo = postulantes.body.find(
    item => item.trabajadorId === trabajadorId
  );
  const postulanteSinCorreo = postulantes.body.find(
    item => item.trabajadorId === otroTrabajadorId
  );
  assert.equal(postulanteConCorreo.trabajador.nombre, 'Ana Trabajadora');
  assert.equal(postulanteConCorreo.trabajador.telefono, '70000003');
  assert.equal(postulanteConCorreo.trabajador.correo, 'ana@example.com');
  assert.equal(postulanteSinCorreo.trabajador.correo, null);

  const otraEmpresa = await pedir(`/ofertas/${ofertaId}/postulaciones`, {
    usuarioId: otroEmpleadorId
  });
  assert.equal(otraEmpresa.response.status, 404);

  const estadoActualizado = await pedir(`/postulaciones/${postulacionId}/estado`, {
    usuarioId: empleadorId,
    method: 'PATCH',
    body: { estado: 'en_revision' }
  });
  assert.equal(estadoActualizado.response.status, 200);
  assert.equal(estadoActualizado.body.estado, 'en_revision');

  const estadoInvalido = await pedir(`/postulaciones/${postulacionId}/estado`, {
    usuarioId: empleadorId,
    method: 'PATCH',
    body: { estado: 'eliminada' }
  });
  assert.equal(estadoInvalido.response.status, 400);

  const estadoDesdeOtraCuenta = await pedir(`/postulaciones/${postulacionId}/estado`, {
    usuarioId: otroEmpleadorId,
    method: 'PATCH',
    body: { estado: 'aceptada' }
  });
  assert.equal(estadoDesdeOtraCuenta.response.status, 404);

  const retiradaAjena = await pedir(`/postulaciones/${postulacionId}`, {
    usuarioId: otroTrabajadorId,
    method: 'DELETE'
  });
  assert.equal(retiradaAjena.response.status, 404);

  const retirada = await pedir(`/postulaciones/${postulacionId}`, {
    usuarioId: trabajadorId,
    method: 'DELETE'
  });
  assert.equal(retirada.response.status, 200);
  assert.equal(retirada.body.estado, 'retirada');

  const vuelveAPostular = await pedir(`/ofertas/${ofertaId}/postulaciones`, {
    usuarioId: trabajadorId,
    method: 'POST'
  });
  assert.equal(vuelveAPostular.response.status, 201);
  assert.equal(vuelveAPostular.body.estado, 'recibida');

  const pausada = await pedir(`/ofertas/${ofertaId}/estado`, {
    usuarioId: empleadorId,
    method: 'PATCH',
    body: { estado: 'paused' }
  });
  assert.equal(pausada.response.status, 200);

  const ofertasPublicas = await pedir('/ofertas');
  assert.equal(
    ofertasPublicas.body.some(oferta => oferta.id === ofertaId),
    false
  );
  const intentarPostularOfertaPausada = await pedir(
    `/ofertas/${ofertaId}/postulaciones`,
    { usuarioId: trabajadorId, method: 'POST' }
  );
  assert.equal(intentarPostularOfertaPausada.response.status, 409);
});
