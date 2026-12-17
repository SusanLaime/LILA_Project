// Tests /api/perfil: it requires a session, returns the roles and active profile, adds a missing role, blocks editing roles the user does not have, and keeps worker and employer data separate.
// Prueba /api/perfil: exige sesión, devuelve los roles y el perfil activo, agrega un rol faltante, impide editar roles que el usuario no tiene y mantiene separados los datos de trabajador y empleador.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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

const usuarioId = Number(db.prepare(`
  INSERT INTO usuarios (
    nombre, ci, telefono, password_hash, rol, consentimiento_fecha
  )
  VALUES (?, ?, ?, ?, ?, ?)
`).run(
  'Ana Prueba',
  '1234567',
  '70000001',
  'hash-solo-pruebas',
  'trabajador',
  new Date().toISOString()
).lastInsertRowid);

db.prepare(
  'INSERT INTO usuario_roles (usuario_id, rol) VALUES (?, ?)'
).run(usuarioId, 'trabajador');
db.prepare(`
  INSERT INTO perfiles_trabajador (
    usuario_id, ciudad, habilidades, experiencia, genero, edad
  )
  VALUES (?, ?, ?, ?, ?, ?)
`).run(usuarioId, 'La Paz', 'Ventas', 'Un año', 'femenino', 25);

const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const url = `http://127.0.0.1:${server.address().port}/api/perfil`;
const token = crearToken({ id: usuarioId });
const raizProyecto = fileURLToPath(new URL('../', import.meta.url));
const archivosIdentidad = [];

after(async () => {
  for (const ruta of archivosIdentidad) {
    try {
      unlinkSync(ruta);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
  db.close();
});

async function pedirPerfil({ method = 'GET', body, authorization = `Bearer ${token}`, rol } = {}) {
  const response = await fetch(
    rol ? `${url}?rol=${encodeURIComponent(rol)}` : url,
    {
      method,
      headers: {
        ...(authorization ? { Authorization: authorization } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    }
  );
  return { response, body: await response.json() };
}

test('GET perfil requiere sesión y devuelve roles y perfil activo', async () => {
  const anonimo = await pedirPerfil({ authorization: '' });
  assert.equal(anonimo.response.status, 401);

  const resultado = await pedirPerfil();
  assert.equal(resultado.response.status, 200);
  assert.equal(resultado.response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(resultado.body.roles, ['trabajador']);
  assert.equal(resultado.body.rol, 'trabajador');
  assert.equal(resultado.body.ciudad, 'La Paz');
  assert.equal(resultado.body.correo, null);
  assert.equal(resultado.body.fotoPerfil, null);
  assert.equal(resultado.body.perfiles.trabajador.experiencia, 'Un año');
  assert.equal('ci' in resultado.body, false);
  assert.equal('password_hash' in resultado.body, false);
});

test('POST perfil roles requiere sesión y agrega el rol faltante a la misma cuenta', async () => {
  const anonimo = await fetch(`${url}/roles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rol: 'empleador' })
  });
  assert.equal(anonimo.status, 401);
  const rolInvalido = await fetch(`${url}/roles`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ rol: 'admin' })
  });
  assert.equal(rolInvalido.status, 400);

  const nuevoUsuarioId = Number(db.prepare(`
    INSERT INTO usuarios (
      nombre, ci, telefono, password_hash, rol, consentimiento_fecha
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    'Luis Prueba',
    '1234568',
    '70000002',
    'hash-solo-pruebas',
    'trabajador',
    new Date().toISOString()
  ).lastInsertRowid);
  db.prepare(
    'INSERT INTO usuario_roles (usuario_id, rol) VALUES (?, ?)'
  ).run(nuevoUsuarioId, 'trabajador');
  db.prepare(
    'INSERT INTO perfiles_trabajador (usuario_id) VALUES (?)'
  ).run(nuevoUsuarioId);

  const tokenUsuario = crearToken({ id: nuevoUsuarioId });
  const pedirAgregarRol = () => fetch(`${url}/roles`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + tokenUsuario,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ rol: 'empleador' })
  });
  const agregado = await pedirAgregarRol();
  const cuerpoAgregado = await agregado.json();
  assert.equal(agregado.status, 200, cuerpoAgregado.error);
  assert.deepEqual(cuerpoAgregado.roles, ['trabajador', 'empleador']);
  assert.ok(db.prepare(
    'SELECT usuario_id FROM perfiles_empleador WHERE usuario_id = ?'
  ).get(nuevoUsuarioId));
  assert.equal(db.prepare(
    'SELECT COUNT(*) AS total FROM usuarios WHERE id = ?'
  ).get(nuevoUsuarioId).total, 1);

  const repetido = await pedirAgregarRol();
  const cuerpoRepetido = await repetido.json();
  assert.equal(repetido.status, 200);
  assert.deepEqual(cuerpoRepetido.roles, ['trabajador', 'empleador']);
  assert.equal(db.prepare(
    'SELECT COUNT(*) AS total FROM usuario_roles WHERE usuario_id = ? AND rol = ?'
  ).get(nuevoUsuarioId, 'empleador').total, 1);
});

test('PUT perfil no permite modificar roles no asignados', async () => {
  const resultado = await pedirPerfil({
    method: 'PUT',
    body: {
      rol: 'empleador',
      ciudad: 'Cochabamba',
      habilidades: '',
      experiencia: '',
      genero: 'femenino',
      edad: 30
    }
  });

  assert.equal(resultado.response.status, 403);
  assert.equal(resultado.body.error, 'No tienes activo ese perfil.');
});

test('PUT perfil guarda los datos del perfil trabajador', async () => {
  const resultado = await pedirPerfil({
    method: 'PUT',
    body: {
      rol: 'trabajador',
      ciudad: 'Cochabamba',
      habilidades: 'Atención al cliente',
      experiencia: 'Dos años',
      genero: 'femenino',
      edad: 30,
      disponibilidad: 'Por proyecto',
      correo: '  ana@example.com  '
    }
  });

  assert.equal(resultado.response.status, 200);
  assert.equal(resultado.body.ciudad, 'Cochabamba');
  assert.equal(resultado.body.habilidades, 'Atención al cliente');
  assert.equal(resultado.body.disponibilidad, 'Por proyecto');
  assert.equal(resultado.body.correo, 'ana@example.com');
  assert.equal(resultado.body.perfiles.trabajador.edad, 30);
  assert.equal(
    db.prepare(
      'SELECT disponibilidad FROM perfiles_trabajador WHERE usuario_id = ?'
    ).get(usuarioId).disponibilidad,
    'Por proyecto'
  );

  const perfilGuardado = await pedirPerfil();
  assert.equal(perfilGuardado.body.correo, 'ana@example.com');
  assert.equal(perfilGuardado.body.disponibilidad, 'Por proyecto');
});

test('PUT perfil rechaza una disponibilidad no permitida', async () => {
  const resultado = await pedirPerfil({
    method: 'PUT',
    body: {
      rol: 'trabajador',
      ciudad: 'Cochabamba',
      habilidades: 'Atención al cliente',
      experiencia: 'Dos años',
      genero: 'femenino',
      edad: 30,
      disponibilidad: 'Flexible'
    }
  });

  assert.equal(resultado.response.status, 400);
  assert.match(resultado.body.error, /disponibilidad válida/i);
});

test('PUT perfil permite borrar el correo y rechaza direcciones inválidas', async () => {
  const correoInvalido = await pedirPerfil({
    method: 'PUT',
    body: {
      rol: 'trabajador',
      ciudad: 'Cochabamba',
      habilidades: 'Atención al cliente',
      experiencia: 'Dos años',
      genero: 'femenino',
      edad: 30,
      correo: 'no-es-un-correo'
    }
  });
  assert.equal(correoInvalido.response.status, 400);

  const borrado = await pedirPerfil({
    method: 'PUT',
    body: {
      rol: 'trabajador',
      ciudad: 'Cochabamba',
      habilidades: 'Atención al cliente',
      experiencia: 'Dos años',
      genero: 'femenino',
      edad: 30,
      correo: ''
    }
  });
  assert.equal(borrado.response.status, 200);
  assert.equal(borrado.body.correo, null);
});

test('una cuenta con ambos roles mantiene separados sus perfiles', async () => {
  db.prepare(
    'INSERT INTO usuario_roles (usuario_id, rol) VALUES (?, ?)'
  ).run(usuarioId, 'empleador');
  db.prepare(
    'INSERT INTO perfiles_empleador (usuario_id, ciudad) VALUES (?, ?)'
  ).run(usuarioId, 'Santa Cruz');

  const actualizacion = await pedirPerfil({
    method: 'PUT',
    body: {
      rol: 'empleador',
      ciudad: 'Sucre',
      habilidades: '',
      experiencia: '',
      genero: 'otro',
      edad: 40
    }
  });
  assert.equal(actualizacion.response.status, 200);
  assert.equal(actualizacion.body.rol, 'empleador');
  assert.deepEqual(actualizacion.body.roles, ['trabajador', 'empleador']);
  assert.equal(actualizacion.body.ciudad, 'Sucre');

  const trabajador = await pedirPerfil({ rol: 'trabajador' });
  assert.equal(trabajador.body.ciudad, 'Cochabamba');
  assert.equal(trabajador.body.habilidades, 'Atención al cliente');

  const empleador = await pedirPerfil({ rol: 'empleador' });
  assert.equal(empleador.body.ciudad, 'Sucre');
  assert.equal(empleador.body.habilidades, null);
});

test('el perfil trabajador puede subir, consultar y eliminar un CV PDF', async () => {
  const formData = new FormData();
  formData.append(
    'cv',
    new Blob(['%PDF-1.4\nPrueba de CV'], { type: 'application/pdf' }),
    'curriculum.pdf'
  );

  const subida = await fetch(`${url}/cv`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData
  });
  const cuerpoSubida = await subida.json();
  assert.equal(subida.status, 200, cuerpoSubida.error);
  assert.equal(cuerpoSubida.cv.tipo, 'application/pdf');
  assert.match(cuerpoSubida.cv.ruta, /^uploads\/curriculums\/cv-/);

  const perfil = await pedirPerfil();
  assert.equal(perfil.body.cv?.nombre, 'curriculum.pdf');

  const descarga = await fetch(`${url}/cv`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(descarga.status, 200);
  assert.equal(descarga.headers.get('content-type'), 'application/pdf');

  const eliminacion = await fetch(`${url}/cv`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(eliminacion.status, 200);

  const perfilSinCv = await pedirPerfil();
  assert.equal(perfilSinCv.body.cv, null);
});

test('el perfil profesional solo se comparte con sesión y permite descargar CV y foto', async () => {
  const actualizacion = await pedirPerfil({
    method: 'PUT',
    body: {
      rol: 'trabajador',
      ciudad: 'La Paz',
      profesion: 'Electricista',
      habilidades: 'Instalaciones, mantenimiento',
      experiencia: 'Experiencia en mantenimiento residencial.',
      genero: 'femenino',
      edad: 25
    }
  });
  assert.equal(actualizacion.response.status, 200);

  const cvForm = new FormData();
  cvForm.append(
    'cv',
    new Blob(['%PDF-1.4\nCV de prueba'], { type: 'application/pdf' }),
    'cv-publico.pdf'
  );
  const subidaCv = await fetch(`${url}/cv`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: cvForm
  });
  assert.equal(subidaCv.status, 200);

  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
    'base64'
  );
  const fotoForm = new FormData();
  fotoForm.append(
    'foto',
    new Blob([png], { type: 'image/png' }),
    'perfil-publico.png'
  );
  const subidaFoto = await fetch(`${url}/foto`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: fotoForm
  });
  assert.equal(subidaFoto.status, 200);

  const empleadorId = Number(db.prepare(`
    INSERT INTO usuarios (
      nombre, ci, telefono, password_hash, rol, consentimiento_fecha
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    'Empleador que revisa',
    '1234577',
    '70000077',
    'hash-solo-pruebas',
    'empleador',
    new Date().toISOString()
  ).lastInsertRowid);
  db.prepare(
    'INSERT INTO usuario_roles (usuario_id, rol) VALUES (?, ?)'
  ).run(empleadorId, 'empleador');
  const tokenEmpleador = crearToken({ id: empleadorId });
  const rutaPublica = `${url}/publico/${usuarioId}`;

  try {
    const anonimo = await fetch(rutaPublica);
    assert.equal(anonimo.status, 401);

    const perfil = await fetch(rutaPublica, {
      headers: { Authorization: `Bearer ${tokenEmpleador}` }
    });
    const datos = await perfil.json();
    assert.equal(perfil.status, 200, datos.error);
    assert.equal(datos.profesion, 'Electricista');
    assert.equal(datos.habilidades, 'Instalaciones, mantenimiento');
    assert.equal(datos.sobreMi, 'Experiencia en mantenimiento residencial.');
    assert.equal(datos.estado_verificacion, 'no_verificado');
    assert.equal(datos.cv.nombre, 'cv-publico.pdf');
    assert.equal(datos.fotoPerfil.tipo, 'image/png');
    assert.equal('telefono' in datos, false);
    assert.equal('correo' in datos, false);
    assert.equal('ci' in datos, false);
    assert.equal('documentoIdentidad' in datos, false);

    const perfilEmpleadorActivo = await fetch(
      `${rutaPublica}?rol=empleador`,
      { headers: { Authorization: `Bearer ${tokenEmpleador}` } }
    );
    const datosEmpleadorActivo = await perfilEmpleadorActivo.json();
    assert.equal(perfilEmpleadorActivo.status, 200);
    assert.equal(datosEmpleadorActivo.rol, 'empleador');
    assert.equal(datosEmpleadorActivo.ciudad, 'Sucre');
    assert.equal(datosEmpleadorActivo.cv, null);

    const foto = await fetch(`${rutaPublica}/foto`, {
      headers: { Authorization: `Bearer ${tokenEmpleador}` }
    });
    assert.equal(foto.status, 200);
    assert.equal(foto.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await foto.arrayBuffer()), png);

    const cvAnonimo = await fetch(`${rutaPublica}/cv`);
    assert.equal(cvAnonimo.status, 401);
    const cv = await fetch(`${rutaPublica}/cv`, {
      headers: { Authorization: `Bearer ${tokenEmpleador}` }
    });
    assert.equal(cv.status, 200);
    assert.equal(cv.headers.get('content-type'), 'application/pdf');
    assert.match(await cv.text(), /^%PDF-1\.4/);

    const perfilEmpleador = await fetch(`${url}/publico/${empleadorId}`, {
      headers: { Authorization: `Bearer ${tokenEmpleador}` }
    });
    const datosEmpleador = await perfilEmpleador.json();
    assert.equal(perfilEmpleador.status, 200);
    assert.equal(datosEmpleador.rol, 'empleador');
    assert.equal(datosEmpleador.cv, null);
  } finally {
    await fetch(`${url}/cv`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    await fetch(`${url}/foto`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
  }
});

test('la foto de perfil se guarda para trabajador y empleador y se puede reemplazar o eliminar', async () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
    'base64'
  );
  const crearFormularioFoto = contenido => {
    const formData = new FormData();
    formData.append(
      'foto',
      new Blob([contenido], { type: 'image/png' }),
      'foto.png'
    );
    return formData;
  };
  const subirFoto = (authorization, contenido = png) => fetch(`${url}/foto`, {
    method: 'POST',
    headers: { Authorization: authorization },
    body: crearFormularioFoto(contenido)
  });

  const anonimo = await fetch(`${url}/foto`);
  assert.equal(anonimo.status, 401);

  const subida = await subirFoto(`Bearer ${token}`);
  const cuerpoSubida = await subida.json();
  assert.equal(subida.status, 200, cuerpoSubida.error);
  assert.equal(cuerpoSubida.fotoPerfil.tipo, 'image/png');

  const guardada = db.prepare(
    'SELECT foto_ruta FROM usuarios WHERE id = ?'
  ).get(usuarioId).foto_ruta;
  const rutaGuardada = resolve(raizProyecto, guardada);
  assert.ok(existsSync(rutaGuardada));

  const corrupta = await subirFoto(`Bearer ${token}`, Buffer.from('not an image'));
  assert.equal(corrupta.status, 400);
  assert.equal(
    db.prepare('SELECT foto_ruta FROM usuarios WHERE id = ?').get(usuarioId).foto_ruta,
    guardada
  );

  const descarga = await fetch(`${url}/foto`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(descarga.status, 200);
  assert.equal(descarga.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await descarga.arrayBuffer()), png);

  const fotoEnPerfil = await pedirPerfil();
  assert.equal(fotoEnPerfil.body.fotoPerfil.tipo, 'image/png');

  const reemplazo = await subirFoto(`Bearer ${token}`);
  assert.equal(reemplazo.status, 200);
  const rutaReemplazada = db.prepare(
    'SELECT foto_ruta FROM usuarios WHERE id = ?'
  ).get(usuarioId).foto_ruta;
  assert.notEqual(rutaReemplazada, guardada);
  assert.equal(existsSync(rutaGuardada), false);

  const eliminacion = await fetch(`${url}/foto`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(eliminacion.status, 200);
  assert.equal(existsSync(resolve(raizProyecto, rutaReemplazada)), false);
  assert.equal(
    db.prepare('SELECT foto_ruta FROM usuarios WHERE id = ?').get(usuarioId).foto_ruta,
    null
  );

  const empresaId = Number(db.prepare(`
    INSERT INTO usuarios (
      nombre, ci, telefono, password_hash, rol, consentimiento_fecha
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    'Empresa Foto',
    '1234599',
    '70000099',
    'hash-solo-pruebas',
    'empleador',
    new Date().toISOString()
  ).lastInsertRowid);
  const tokenEmpresa = crearToken({ id: empresaId });
  const fotoEmpresa = await subirFoto(`Bearer ${tokenEmpresa}`);
  assert.equal(fotoEmpresa.status, 200);
  const eliminadaEmpresa = await fetch(`${url}/foto`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenEmpresa}` }
  });
  assert.equal(eliminadaEmpresa.status, 200);
});

test('el PDF de identidad verifica automáticamente perfiles de trabajador y empleador', async () => {
  const crearFormulario = (contenido, nombre = 'identidad.pdf') => {
    const formData = new FormData();
    formData.append(
      'documento',
      new Blob([contenido], { type: 'application/pdf' }),
      nombre
    );
    return formData;
  };
  const subir = (authorization, contenido, nombre) => fetch(
    `${url}/verificacion`,
    {
      method: 'POST',
      headers: { Authorization: authorization },
      body: crearFormulario(contenido, nombre)
    }
  );

  const anonima = await fetch(`${url}/verificacion`, {
    method: 'POST',
    body: crearFormulario('%PDF-1.4\nDocumento')
  });
  assert.equal(anonima.status, 401);

  const invalida = await subir(
    `Bearer ${token}`,
    'no es un PDF',
    'identidad.pdf'
  );
  assert.equal(invalida.status, 400);
  assert.equal(
    db.prepare('SELECT estado_verificacion FROM usuarios WHERE id = ?')
      .get(usuarioId).estado_verificacion,
    'no_verificado'
  );

  const subida = await subir(
    `Bearer ${token}`,
    '%PDF-1.4\nDocumento de identidad',
    'identidad.pdf'
  );
  const cuerpoSubida = await subida.json();
  assert.equal(subida.status, 200, cuerpoSubida.error);
  assert.equal(cuerpoSubida.estado_verificacion, 'verificado');
  assert.equal('ruta' in cuerpoSubida.documentoIdentidad, false);

  const rutaGuardada = db.prepare(
    'SELECT documento_identidad_ruta FROM usuarios WHERE id = ?'
  ).get(usuarioId).documento_identidad_ruta;
  const archivoGuardado = resolve(raizProyecto, rutaGuardada);
  archivosIdentidad.push(archivoGuardado);
  assert.match(rutaGuardada, /^uploads\/verificacion-identidad\/identidad-/);
  assert.ok(existsSync(archivoGuardado));

  const perfilVerificado = await pedirPerfil();
  assert.equal(perfilVerificado.body.estado_verificacion, 'verificado');
  assert.equal(
    perfilVerificado.body.documentoIdentidad.nombre,
    'identidad.pdf'
  );
  assert.equal('ruta' in perfilVerificado.body.documentoIdentidad, false);

  const reemplazo = await subir(
    `Bearer ${token}`,
    '%PDF-1.4\nDocumento actualizado',
    'identidad-nueva.pdf'
  );
  assert.equal(reemplazo.status, 200);
  const nuevaRuta = resolve(
    raizProyecto,
    db.prepare(
      'SELECT documento_identidad_ruta FROM usuarios WHERE id = ?'
    ).get(usuarioId).documento_identidad_ruta
  );
  archivosIdentidad.push(nuevaRuta);
  assert.equal(existsSync(archivoGuardado), false);

  const empleadorId = Number(db.prepare(`
    INSERT INTO usuarios (
      nombre, ci, telefono, password_hash, rol, consentimiento_fecha
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    'Empresa Verificada',
    '1234588',
    '70000088',
    'hash-solo-pruebas',
    'empleador',
    new Date().toISOString()
  ).lastInsertRowid);
  db.prepare(
    'INSERT INTO usuario_roles (usuario_id, rol) VALUES (?, ?)'
  ).run(empleadorId, 'empleador');
  const tokenEmpleador = crearToken({ id: empleadorId });
  const subidaEmpleador = await subir(
    `Bearer ${tokenEmpleador}`,
    '%PDF-1.4\nDocumento de empresa',
    'identidad-empresa.pdf'
  );
  assert.equal(subidaEmpleador.status, 200);
  assert.equal(
    db.prepare('SELECT estado_verificacion FROM usuarios WHERE id = ?')
      .get(empleadorId).estado_verificacion,
    'verificado'
  );
  const rutaEmpleador = resolve(
    raizProyecto,
    db.prepare(
      'SELECT documento_identidad_ruta FROM usuarios WHERE id = ?'
    ).get(empleadorId).documento_identidad_ruta
  );
  archivosIdentidad.push(rutaEmpleador);
});
