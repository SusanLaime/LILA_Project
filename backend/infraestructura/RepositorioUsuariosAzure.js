import { RepositorioUsuarios } from '../contratos/RepositorioUsuarios.js';
import { Usuario } from '../dominio/Usuario.js';
import { PerfilTrabajador } from '../dominio/PerfilTrabajador.js';
import { PerfilEmpleador } from '../dominio/PerfilEmpleador.js';

const COLUMNAS = 'id, nombre, ci, telefono, correo, password_hash, rol, estado_verificacion';

export class RepositorioUsuariosAzure extends RepositorioUsuarios {
  #pool;
  #sql;

  constructor({ pool, sql }) {
    super();
    this.#pool = pool;
    this.#sql = sql;
  }

  async #consultar(texto, parametros = {}, origen = this.#pool) {
    const peticion = new this.#sql.Request(origen);
    for (const [nombre, valor] of Object.entries(parametros)) {
      const tipo = ['id', 'edad', 'tamano'].includes(nombre) ? this.#sql.Int : this.#sql.NVarChar;
      peticion.input(nombre, tipo, valor ?? null);
    }
    const resultado = await peticion.query(texto);
    return resultado.recordset ?? [];
  }

  async buscarPorId(id) {
    const [fila] = await this.#consultar(
      `SELECT ${COLUMNAS} FROM usuarios WHERE id = @id`, { id });
    return fila ? this.#armarUsuario(fila) : null;
  }

  async buscarPorCi(ci) {
    const [fila] = await this.#consultar(
      `SELECT ${COLUMNAS} FROM usuarios WHERE ci = @ci`, { ci });
    return fila ? this.#armarUsuario(fila) : null;
  }

  async existe(ci, telefono) {
    const filas = await this.#consultar(
      'SELECT id FROM usuarios WHERE ci = @ci OR telefono = @telefono',
      { ci, telefono });
    return filas.length > 0;
  }

  async guardar(usuario) {
    const transaccion = new this.#sql.Transaction(this.#pool);
    await transaccion.begin();
    try {
      if (usuario.id === null) {
        await this.#insertarUsuario(usuario, transaccion);
      }
      await this.#consultar(
        'UPDATE usuarios SET correo = @correo WHERE id = @id',
        { id: usuario.id, correo: usuario.correo }, transaccion);
      await this.#guardarPerfiles(usuario, transaccion);
      await transaccion.commit();
    } catch (error) {
      await transaccion.rollback().catch(() => {});
      if (error.number === 2627 || error.number === 2601) {
        throw Object.assign(
          new Error('El CI o el teléfono ya están registrados.'),
          { codigo: 'DUPLICADO' }
        );
      }
      throw error;
    }
    return usuario;
  }

  async #armarUsuario(fila) {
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

    const guardados = (await this.#consultar(
      `SELECT rol FROM usuario_roles WHERE usuario_id = @id
       ORDER BY CASE rol WHEN 'trabajador' THEN 0 ELSE 1 END`,
      { id: fila.id })).map(f => f.rol);
    const roles = guardados.length > 0 ? guardados : [fila.rol];

    if (roles.includes('trabajador')) {
      const [datos] = await this.#consultar(
        `SELECT ciudad, profesion, habilidades, experiencia, genero, edad, disponibilidad,
                cv_nombre, cv_ruta, cv_tipo, cv_tamano, cv_actualizado_en
         FROM perfiles_trabajador WHERE usuario_id = @id`, { id: fila.id });
      usuario.agregarPerfil(new PerfilTrabajador({ ...datos }));
    }

    if (roles.includes('empleador')) {
      const [datos] = await this.#consultar(
        `SELECT ciudad, genero, edad
         FROM perfiles_empleador WHERE usuario_id = @id`, { id: fila.id });
      usuario.agregarPerfil(new PerfilEmpleador({ ...datos }));
    }

    return usuario;
  }

  async #insertarUsuario(usuario, transaccion) {
    const [fila] = await this.#consultar(`
      INSERT INTO usuarios (nombre, ci, telefono, password_hash,
        rol, estado_verificacion, consentimiento_fecha)
      OUTPUT INSERTED.id
      VALUES (@nombre, @ci, @telefono, @hash, @rol, @estado, SYSUTCDATETIME())
    `, {
      nombre: usuario.nombre,
      ci: usuario.ci,
      telefono: usuario.telefono,
      hash: usuario.passwordHash,
      rol: usuario.rolOriginal ?? usuario.roles()[0],
      estado: usuario.estadoVerificacion
    }, transaccion);
    usuario.id = fila.id;
  }

  async #guardarPerfiles(usuario, transaccion) {
    const id = usuario.id;
    for (const perfil of usuario.perfiles()) {
      await this.#consultar(`
        IF NOT EXISTS (SELECT 1 FROM usuario_roles WHERE usuario_id = @id AND rol = @rol)
          INSERT INTO usuario_roles (usuario_id, rol) VALUES (@id, @rol)
      `, { id, rol: perfil.rol() }, transaccion);

      const esTrabajador = perfil instanceof PerfilTrabajador;
      const tabla = esTrabajador ? 'perfiles_trabajador' : 'perfiles_empleador';

      await this.#consultar(`
        IF NOT EXISTS (SELECT 1 FROM ${tabla} WHERE usuario_id = @id)
          INSERT INTO ${tabla} (usuario_id) VALUES (@id)
      `, { id }, transaccion);

      const extra = esTrabajador
        ? {
            profesion: perfil.profesion,
            habilidades: perfil.habilidades,
            experiencia: perfil.experiencia,
            disponibilidad: perfil.disponibilidad
          }
        : {};
      const asignaciones = esTrabajador
        ? `, profesion = @profesion, habilidades = @habilidades,
          experiencia = @experiencia, disponibilidad = @disponibilidad`
        : '';
      await this.#consultar(`
        UPDATE ${tabla}
        SET ciudad = @ciudad, genero = @genero, edad = @edad${asignaciones}
        WHERE usuario_id = @id
      `, { id, ciudad: perfil.ciudad, genero: perfil.genero, edad: perfil.edad, ...extra }, transaccion);
    }
  }

  async obtenerCv(usuarioId) {
    const [fila] = await this.#consultar(
      `SELECT cv_nombre, cv_ruta, cv_tipo, cv_tamano, cv_actualizado_en
       FROM perfiles_trabajador WHERE usuario_id = @id`, { id: usuarioId });
    return fila ?? null;
  }

  async guardarCv(usuarioId, datos) {
    await this.#consultar(`
      IF NOT EXISTS (SELECT 1 FROM perfiles_trabajador WHERE usuario_id = @id)
        INSERT INTO perfiles_trabajador (usuario_id) VALUES (@id)
    `, { id: usuarioId });
    const anterior = await this.obtenerCv(usuarioId);
    await this.#consultar(`
      UPDATE perfiles_trabajador
      SET cv_nombre = @nombre, cv_ruta = @ruta, cv_tipo = @tipo,
          cv_tamano = @tamano, cv_actualizado_en = @actualizado_en
      WHERE usuario_id = @id
    `, { id: usuarioId, ...datos });
    return anterior;
  }

  async eliminarCv(usuarioId) {
    const anterior = await this.obtenerCv(usuarioId);
    await this.#consultar(`
      UPDATE perfiles_trabajador
      SET cv_nombre = NULL, cv_ruta = NULL, cv_tipo = NULL,
          cv_tamano = NULL, cv_actualizado_en = NULL
      WHERE usuario_id = @id
    `, { id: usuarioId });
    return anterior;
  }

  async obtenerFotoPerfil(usuarioId) {
    const [fila] = await this.#consultar(
      `SELECT foto_nombre, foto_ruta, foto_tipo, foto_tamano, foto_actualizado_en
       FROM usuarios WHERE id = @id`, { id: usuarioId });
    return fila ?? null;
  }

  async guardarFotoPerfil(usuarioId, datos) {
    const anterior = await this.obtenerFotoPerfil(usuarioId);
    await this.#consultar(`
      UPDATE usuarios
      SET foto_nombre = @nombre, foto_ruta = @ruta, foto_tipo = @tipo,
          foto_tamano = @tamano, foto_actualizado_en = @actualizado_en
      WHERE id = @id
    `, { id: usuarioId, ...datos });
    return anterior;
  }

  async eliminarFotoPerfil(usuarioId) {
    const anterior = await this.obtenerFotoPerfil(usuarioId);
    await this.#consultar(`
      UPDATE usuarios
      SET foto_nombre = NULL, foto_ruta = NULL, foto_tipo = NULL,
          foto_tamano = NULL, foto_actualizado_en = NULL
      WHERE id = @id
    `, { id: usuarioId });
    return anterior;
  }

  async obtenerDocumentoIdentidad(usuarioId) {
    const [fila] = await this.#consultar(
      `SELECT documento_identidad_nombre, documento_identidad_ruta,
              documento_identidad_tipo, documento_identidad_tamano,
              documento_identidad_actualizado_en
       FROM usuarios WHERE id = @id`, { id: usuarioId });
    return fila ?? null;
  }

  async guardarDocumentoIdentidad(usuarioId, datos) {
    const anterior = await this.obtenerDocumentoIdentidad(usuarioId);
    await this.#consultar(`
      UPDATE usuarios
      SET documento_identidad_nombre = @nombre,
          documento_identidad_ruta = @ruta,
          documento_identidad_tipo = @tipo,
          documento_identidad_tamano = @tamano,
          documento_identidad_actualizado_en = @actualizado_en,
          estado_verificacion = 'verificado'
      WHERE id = @id
    `, { id: usuarioId, ...datos });
    return anterior;
  }
}