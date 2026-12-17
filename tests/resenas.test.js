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

let siguienteUsuario = 1;

function crearUsuario(nombre, rol, estadoVerificacion) {
  const secuencia = siguienteUsuario++;
  const usuarioId = Number(db.prepare(`
    INSERT INTO usuarios (
      nombre, ci, telefono, password_hash, rol,
      estado_verificacion, consentimiento_fecha
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    nombre,
    String(1000000 + secuencia),
    String(60000000 + secuencia),
    'hash-solo-pruebas',
    rol,
    estadoVerificacion,
    new Date().toISOString()
  ).lastInsertRowid);
  db.prepare(
    'INSERT INTO usuario_roles (usuario_id, rol) VALUES (?, ?)'
  ).run(usuarioId, rol);
  db.prepare(`
    INSERT INTO ${rol === 'trabajador' ? 'perfiles_trabajador' : 'perfiles_empleador'}
      (usuario_id)
    VALUES (?)
  `).run(usuarioId);
  return usuarioId;
}

const destinatarioId = crearUsuario('Persona reseñada', 'trabajador', 'verificado');
const autorId = crearUsuario('Autora verificada', 'empleador', 'verificado');
const otroAutorId = crearUsuario('Otro autor verificado', 'trabajador', 'verificado');
const autorNoVerificadoId = crearUsuario(
  'Autor sin verificar',
  'empleador',
  'no_verificado'
);

const tokenDestinatario = crearToken({ id: destinatarioId });
const tokenAutor = crearToken({ id: autorId });
const tokenOtroAutor = crearToken({ id: otroAutorId });
const tokenNoVerificado = crearToken({ id: autorNoVerificadoId });

const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const url = `http://127.0.0.1:${server.address().port}/api/perfil/publico/${destinatarioId}/resenas`;

after(async () => {
  await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
  db.close();
});

async function pedirResenas({ token, body, method = 'GET', endpoint = url } = {}) {
  const response = await fetch(endpoint, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  return {
    response,
    body: await response.json()
  };
}

test('solo usuarios verificados pueden reseñar y cada autor puede editar su reseña', async () => {
  const anonimo = await pedirResenas();
  assert.equal(anonimo.response.status, 401);

  const escrituraAnonima = await pedirResenas({
    method: 'PUT',
    body: { calificacion: 5, comentario: 'Trabajo excelente.' }
  });
  assert.equal(escrituraAnonima.response.status, 401);

  const inicial = await pedirResenas({ token: tokenAutor });
  assert.equal(inicial.response.status, 200);
  assert.equal(inicial.body.promedio, 0);
  assert.equal(inicial.body.cantidad, 0);
  assert.equal(inicial.body.puedeResenar, true);

  const perfilPropio = await pedirResenas({ token: tokenDestinatario });
  assert.equal(perfilPropio.response.status, 200);
  assert.equal(perfilPropio.body.esPropio, true);
  assert.equal(perfilPropio.body.puedeResenar, false);

  const noVerificado = await pedirResenas({
    token: tokenNoVerificado,
    method: 'PUT',
    body: { calificacion: 5, comentario: 'Trabajo excelente.' }
  });
  assert.equal(noVerificado.response.status, 403);

  const autoResena = await pedirResenas({
    token: tokenDestinatario,
    method: 'PUT',
    body: { calificacion: 5, comentario: 'Mi propio perfil.' }
  });
  assert.equal(autoResena.response.status, 403);

  for (const body of [
    { calificacion: 0, comentario: 'Trabajo excelente.' },
    { calificacion: 6, comentario: 'Trabajo excelente.' },
    { calificacion: 5, comentario: '   ' }
  ]) {
    const invalida = await pedirResenas({
      token: tokenAutor,
      method: 'PUT',
      body
    });
    assert.equal(invalida.response.status, 400);
  }

  const creada = await pedirResenas({
    token: tokenAutor,
    method: 'PUT',
    body: {
      autorId: otroAutorId,
      calificacion: 5,
      comentario: 'Realizamos un trabajo de pintura y fue muy responsable.'
    }
  });
  assert.equal(creada.response.status, 200);
  assert.equal(creada.body.cantidad, 1);
  assert.equal(creada.body.promedio, 5);
  assert.equal(creada.body.miResena.calificacion, 5);

  const otroPerfilUsuario = await pedirResenas({ token: tokenOtroAutor });
  assert.equal(otroPerfilUsuario.body.miResena, null);

  const editada = await pedirResenas({
    token: tokenAutor,
    method: 'PUT',
    body: {
      calificacion: 4,
      comentario: 'Actualizo: buen trabajo y comunicación clara.'
    }
  });
  assert.equal(editada.response.status, 200);
  assert.equal(editada.body.cantidad, 1);
  assert.equal(editada.body.promedio, 4);
  assert.equal(editada.body.resenas[0].comentario, 'Actualizo: buen trabajo y comunicación clara.');

  const segunda = await pedirResenas({
    token: tokenOtroAutor,
    method: 'PUT',
    body: { calificacion: 2, comentario: 'La experiencia fue regular.' }
  });
  assert.equal(segunda.response.status, 200);
  assert.equal(segunda.body.cantidad, 2);
  assert.equal(segunda.body.promedio, 3);
  assert.equal(segunda.body.miResena.calificacion, 2);
  assert.equal(
    db.prepare('SELECT COUNT(*) AS cantidad FROM resenas').get().cantidad,
    2
  );
});
