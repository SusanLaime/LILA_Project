// =====================================================================
// RepositorioUsuariosSqlite.js — Cumple el contrato RepositorioUsuarios con
// SQLite. Es el ÚNICO lugar con SQL de usuarios, roles y perfiles (antes
// estaba repartido en routes/registro.js, login.js y perfil.js).
// Recibe la conexión (db.js) por el constructor.
// =====================================================================

import { RepositorioUsuarios } from '../contratos/RepositorioUsuarios.js';
import { Usuario } from '../dominio/Usuario.js';
import { PerfilTrabajador } from '../dominio/PerfilTrabajador.js';
import { PerfilEmpleador } from '../dominio/PerfilEmpleador.js';

export class RepositorioUsuariosSqlite extends RepositorioUsuarios {
  #db;

  constructor(db) {
    super();
    this.#db = db;
  }

  buscarPorId(id) {
    const fila = this.#db.prepare(`
      SELECT id, nombre, ci, telefono, correo, password_hash, rol, estado_verificacion
      FROM usuarios
      WHERE id = ?
    `).get(id);
    return fila ? this.#armarUsuario(fila) : null;
  }

  buscarPorCi(ci) {
    const fila = this.#db.prepare(`
      SELECT id, nombre, ci, telefono, correo, password_hash, rol, estado_verificacion
      FROM usuarios
      WHERE ci = ?
    `).get(ci);
    return fila ? this.#armarUsuario(fila) : null;
  }

  existe(ci, telefono) {
    const fila = this.#db.prepare(
      'SELECT id FROM usuarios WHERE ci = ? OR telefono = ?'
    ).get(ci, telefono);
    return Boolean(fila);
  }

  guardar(usuario) {
    try {
      this.#db.exec('BEGIN IMMEDIATE');
      try {
        if (usuario.id === null) {
          this.#insertarUsuario(usuario);
        }
        this.#db.prepare(
          'UPDATE usuarios SET correo = ? WHERE id = ?'
        ).run(usuario.correo, usuario.id);
        this.#guardarPerfiles(usuario);
        this.#db.exec('COMMIT');
      } catch (error) {
        this.#db.exec('ROLLBACK');
        throw error;
      }
    } catch (error) {
      if (
        error.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
        error.message?.includes('UNIQUE constraint failed')
      ) {
        throw Object.assign(
          new Error('El CI o el teléfono ya están registrados.'),
          { codigo: 'DUPLICADO' }
        );
      }
      throw error;
    }
    return usuario;
  }

  // ---------------------------------------------------------------
  // De filas de la base de datos a objetos del dominio
  // ---------------------------------------------------------------

  #armarUsuario(fila) {
    const usuario = new Usuario({
      id: fila.id,
      nombre: fila.nombre,
      ci: fila.ci,
      telefono: fila.telefono,
      correo: fila.correo ?? null,
      passwordHash: fila.password_hash,
      estadoVerificacion: fila.estado_verificacion,
      rolOriginal: fila.rol
    });

    // Roles guardados (trabajador primero). Si no hay, se usa usuarios.rol.
    const guardados = this.#db.prepare(`
      SELECT rol
      FROM usuario_roles
      WHERE usuario_id = ?
      ORDER BY CASE rol
        WHEN 'trabajador' THEN 0
        WHEN 'empleador' THEN 1
      END
    `).all(fila.id).map(f => f.rol);
    const roles = guardados.length > 0 ? guardados : [fila.rol];

    if (roles.includes('trabajador')) {
      const datos = this.#db.prepare(`
        SELECT ciudad, profesion, habilidades, experiencia, genero, edad, disponibilidad,
               cv_nombre, cv_ruta, cv_tipo, cv_tamano, cv_actualizado_en
        FROM perfiles_trabajador
        WHERE usuario_id = ?
      `).get(fila.id);
      usuario.agregarPerfil(new PerfilTrabajador({ ...datos }));
    }

    if (roles.includes('empleador')) {
      const datos = this.#db.prepare(`
        SELECT ciudad, genero, edad
        FROM perfiles_empleador
        WHERE usuario_id = ?
      `).get(fila.id);
      usuario.agregarPerfil(new PerfilEmpleador({ ...datos }));
    }

    return usuario;
  }

  // ---------------------------------------------------------------
  // De objetos del dominio a filas de la base de datos
  // ---------------------------------------------------------------

  #insertarUsuario(usuario) {
    const resultado = this.#db.prepare(`
      INSERT INTO usuarios (
        nombre, ci, telefono, password_hash,
        rol, estado_verificacion, consentimiento_fecha
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      usuario.nombre,
      usuario.ci,
      usuario.telefono,
      usuario.passwordHash,
      usuario.rolOriginal ?? usuario.roles()[0],
      usuario.estadoVerificacion,
      new Date().toISOString()
    );
    usuario.id = Number(resultado.lastInsertRowid);
  }

  // Inserta los roles y filas de perfil que falten y guarda los datos de cada perfil.
  #guardarPerfiles(usuario) {
    for (const perfil of usuario.perfiles()) {
      this.#db.prepare(`
        INSERT OR IGNORE INTO usuario_roles (usuario_id, rol)
        VALUES (?, ?)
      `).run(usuario.id, perfil.rol());

      if (perfil instanceof PerfilTrabajador) {
        this.#db.prepare(
          'INSERT OR IGNORE INTO perfiles_trabajador (usuario_id) VALUES (?)'
        ).run(usuario.id);
        this.#db.prepare(`
          UPDATE perfiles_trabajador
          SET ciudad = ?, profesion = ?, habilidades = ?, experiencia = ?,
              genero = ?, edad = ?, disponibilidad = ?
          WHERE usuario_id = ?
        `).run(
          perfil.ciudad,
          perfil.profesion,
          perfil.habilidades,
          perfil.experiencia,
          perfil.genero,
          perfil.edad,
          perfil.disponibilidad,
          usuario.id
        );
      } else {
        this.#db.prepare(
          'INSERT OR IGNORE INTO perfiles_empleador (usuario_id) VALUES (?)'
        ).run(usuario.id);
        this.#db.prepare(`
          UPDATE perfiles_empleador
          SET ciudad = ?, genero = ?, edad = ?
          WHERE usuario_id = ?
        `).run(perfil.ciudad, perfil.genero, perfil.edad, usuario.id);
      }
    }
  }

  guardarCv(usuarioId, datos) {
    this.#db.prepare(
      'INSERT OR IGNORE INTO perfiles_trabajador (usuario_id) VALUES (?)'
    ).run(usuarioId);

    const anterior = this.#db.prepare(`
      SELECT cv_nombre, cv_ruta
      FROM perfiles_trabajador
      WHERE usuario_id = ?
    `).get(usuarioId);

    this.#db.prepare(`
      UPDATE perfiles_trabajador
      SET cv_nombre = ?, cv_ruta = ?, cv_tipo = ?,
          cv_tamano = ?, cv_actualizado_en = ?
      WHERE usuario_id = ?
    `).run(
      datos.nombre,
      datos.ruta,
      datos.tipo,
      datos.tamano,
      datos.actualizado_en,
      usuarioId
    );

    return anterior;
  }

  obtenerCv(usuarioId) {
    return this.#db.prepare(`
      SELECT cv_nombre, cv_ruta, cv_tipo, cv_tamano, cv_actualizado_en
      FROM perfiles_trabajador
      WHERE usuario_id = ?
    `).get(usuarioId) ?? null;
  }

  eliminarCv(usuarioId) {
    const anterior = this.obtenerCv(usuarioId);

    this.#db.prepare(`
      UPDATE perfiles_trabajador
      SET cv_nombre = NULL, cv_ruta = NULL, cv_tipo = NULL,
          cv_tamano = NULL, cv_actualizado_en = NULL
      WHERE usuario_id = ?
    `).run(usuarioId);

    return anterior;
  }

  guardarFotoPerfil(usuarioId, datos) {
    const anterior = this.obtenerFotoPerfil(usuarioId);
    this.#db.prepare(`
      UPDATE usuarios
      SET foto_nombre = ?, foto_ruta = ?, foto_tipo = ?,
          foto_tamano = ?, foto_actualizado_en = ?
      WHERE id = ?
    `).run(
      datos.nombre,
      datos.ruta,
      datos.tipo,
      datos.tamano,
      datos.actualizado_en,
      usuarioId
    );
    return anterior;
  }

  obtenerFotoPerfil(usuarioId) {
    return this.#db.prepare(`
      SELECT foto_nombre, foto_ruta, foto_tipo, foto_tamano, foto_actualizado_en
      FROM usuarios
      WHERE id = ?
    `).get(usuarioId) ?? null;
  }

  eliminarFotoPerfil(usuarioId) {
    const anterior = this.obtenerFotoPerfil(usuarioId);
    this.#db.prepare(`
      UPDATE usuarios
      SET foto_nombre = NULL, foto_ruta = NULL, foto_tipo = NULL,
          foto_tamano = NULL, foto_actualizado_en = NULL
      WHERE id = ?
    `).run(usuarioId);
    return anterior;
  }

  guardarDocumentoIdentidad(usuarioId, datos) {
    const anterior = this.obtenerDocumentoIdentidad(usuarioId);
    this.#db.prepare(`
      UPDATE usuarios
      SET documento_identidad_nombre = ?,
          documento_identidad_ruta = ?,
          documento_identidad_tipo = ?,
          documento_identidad_tamano = ?,
          documento_identidad_actualizado_en = ?,
          estado_verificacion = 'verificado'
      WHERE id = ?
    `).run(
      datos.nombre,
      datos.ruta,
      datos.tipo,
      datos.tamano,
      datos.actualizado_en,
      usuarioId
    );
    return anterior;
  }

  obtenerDocumentoIdentidad(usuarioId) {
    return this.#db.prepare(`
      SELECT documento_identidad_nombre, documento_identidad_ruta,
             documento_identidad_tipo, documento_identidad_tamano,
             documento_identidad_actualizado_en
      FROM usuarios
      WHERE id = ?
    `).get(usuarioId) ?? null;
  }
}
