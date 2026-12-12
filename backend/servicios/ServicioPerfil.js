// =====================================================================
// ServicioPerfil.js — Casos de uso del perfil: verlo, editarlo y agregar un rol.
// Contiene las reglas que antes estaban en routes/perfil.js.
// Solo depende del contrato RepositorioUsuarios y del dominio.
// =====================================================================

import { validarPerfil } from '../validacion.js';
import { PerfilTrabajador } from '../dominio/PerfilTrabajador.js';
import { PerfilEmpleador } from '../dominio/PerfilEmpleador.js';
import { errorDeNegocio } from './errores.js';

const ROLES_VALIDOS = ['trabajador', 'empleador'];

export class ServicioPerfil {
  #usuarios;

  constructor({ usuarios }) {
    this.#usuarios = usuarios;
  }

  // Devuelve el perfil del usuario con el rol pedido (o su primer rol) como activo.
  // La forma de la respuesta es la misma que documenta docs/API.md.
  async ver(usuarioId, rolSolicitado) {
    const usuario = await this.#usuarios.buscarPorId(usuarioId);
    if (!usuario) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }

    const roles = usuario.roles();
    const rolActivo = roles.includes(rolSolicitado) ? rolSolicitado : roles[0];
    const trabajador = usuario.obtenerPerfil('trabajador')?.aJSON() ?? null;
    const empleador = usuario.obtenerPerfil('empleador')?.aJSON() ?? null;
    const perfilActivo = rolActivo === 'empleador' ? empleador : trabajador;
    const fotoGuardada = await this.#usuarios.obtenerFotoPerfil(usuarioId);
    const documentoIdentidad = await this.#usuarios.obtenerDocumentoIdentidad(usuarioId);

    return {
      id: usuario.id,
      nombre: usuario.nombre,
      telefono: usuario.telefono,
      correo: usuario.correo,
      estado_verificacion: usuario.estadoVerificacion,
      rol: rolActivo,
      roles,
      ciudad: perfilActivo?.ciudad ?? null,
      profesion: rolActivo === 'trabajador'
        ? trabajador?.profesion ?? null
        : null,
      habilidades: rolActivo === 'trabajador' ? trabajador?.habilidades ?? null : null,
      experiencia: rolActivo === 'trabajador' ? trabajador?.experiencia ?? null : null,
      disponibilidad: rolActivo === 'trabajador' ? trabajador?.disponibilidad ?? null : null,
      genero: perfilActivo?.genero ?? null,
      edad: perfilActivo?.edad ?? null,
      cv: rolActivo === 'trabajador' ? trabajador?.cv ?? null : null,
      fotoPerfil: fotoGuardada?.foto_ruta ? {
        nombre: fotoGuardada.foto_nombre,
        tipo: fotoGuardada.foto_tipo,
        tamano: fotoGuardada.foto_tamano,
        actualizado_en: fotoGuardada.foto_actualizado_en
      } : null,
      documentoIdentidad: documentoIdentidad?.documento_identidad_ruta ? {
        nombre: documentoIdentidad.documento_identidad_nombre,
        tipo: documentoIdentidad.documento_identidad_tipo,
        tamano: documentoIdentidad.documento_identidad_tamano,
        actualizado_en: documentoIdentidad.documento_identidad_actualizado_en
      } : null,
      perfiles: { trabajador, empleador }
    };
  }

  async verPublico(usuarioIdSolicitado, rolSolicitado) {
    const { usuario, perfil } =
      await this.#obtenerPerfilPublico(usuarioIdSolicitado, rolSolicitado);
    const esTrabajador = perfil.rol() === 'trabajador';
    const foto = await this.#usuarios.obtenerFotoPerfil(usuario.id);
    const cv = esTrabajador ? await this.#usuarios.obtenerCv(usuario.id) : null;

    return {
      id: usuario.id,
      nombre: usuario.nombre,
      rol: perfil.rol(),
      estado_verificacion: usuario.estadoVerificacion,
      profesion: esTrabajador ? perfil.profesion : null,
      ciudad: perfil.ciudad,
      edad: perfil.edad,
      habilidades: esTrabajador ? perfil.habilidades : null,
      sobreMi: esTrabajador ? perfil.experiencia : null,
      fotoPerfil: foto?.foto_ruta ? { tipo: foto.foto_tipo } : null,
      cv: cv?.cv_ruta ? { nombre: cv.cv_nombre } : null
    };
  }

  async obtenerCvPublico(usuarioIdSolicitado) {
    const { usuario, rol } =
      await this.#obtenerPerfilPublico(usuarioIdSolicitado);
    if (rol !== 'trabajador') {
      throw errorDeNegocio('Este perfil no tiene un CV disponible.', 404);
    }
    const cv = await this.#usuarios.obtenerCv(usuario.id);
    if (!cv?.cv_ruta) {
      throw errorDeNegocio('Esta persona no tiene un CV disponible.', 404);
    }
    return cv;
  }

  async obtenerFotoPerfilPublica(usuarioIdSolicitado) {
    const { usuario } =
      await this.#obtenerPerfilPublico(usuarioIdSolicitado);
    const foto = await this.#usuarios.obtenerFotoPerfil(usuario.id);
    if (!foto?.foto_ruta) {
      throw errorDeNegocio('Foto de perfil no encontrada.', 404);
    }
    return foto;
  }

  // Agrega un segundo rol a la cuenta con su perfil vacío. Devuelve la lista de roles.
  async agregarRol(usuarioId, rol) {
    if (!ROLES_VALIDOS.includes(rol)) {
      throw errorDeNegocio('El perfil debe ser trabajador o empleador.', 400);
    }

    const usuario = await this.#usuarios.buscarPorId(usuarioId);
    if (!usuario) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }

    usuario.agregarPerfil(rol === 'trabajador' ? new PerfilTrabajador() : new PerfilEmpleador());
    await this.#usuarios.guardar(usuario);
    return usuario.roles();
  }

  // Guarda los cambios del perfil indicado y devuelve el perfil actualizado.
  async actualizar(usuarioId, rolPedido, datos) {
    const validacion = validarPerfil(datos);
    if (!validacion.ok) {
      throw errorDeNegocio(validacion.errores.join(' '), 400);
    }

    const usuario = await this.#usuarios.buscarPorId(usuarioId);
    const roles = usuario ? usuario.roles() : [];
    const rol = rolPedido || roles[0];

    if (!ROLES_VALIDOS.includes(rol)) {
      throw errorDeNegocio('El perfil debe ser trabajador o empleador.', 400);
    }
    if (!usuario || !usuario.tieneRol(rol)) {
      throw errorDeNegocio('No tienes activo ese perfil.', 403);
    }

    // Polimorfismo: cada perfil sabe qué campos actualizar.
    usuario.obtenerPerfil(rol).actualizar(datos);
    if (rol === 'trabajador' && Object.hasOwn(datos, 'correo')) {
      usuario.correo = typeof datos.correo === 'string' && datos.correo.trim()
        ? datos.correo.trim()
        : null;
    }
    await this.#usuarios.guardar(usuario);
    return this.ver(usuarioId, rol);
  }

  async guardarCv(usuarioId, datos) {
    const usuario = await this.#usuarios.buscarPorId(usuarioId);
    if (!usuario || !usuario.tieneRol('trabajador')) {
      throw errorDeNegocio('Solo los perfiles trabajador pueden subir un CV.', 403);
    }

    return await this.#usuarios.guardarCv(usuarioId, datos);
  }

  async obtenerCv(usuarioId) {
    const usuario = await this.#usuarios.buscarPorId(usuarioId);
    if (!usuario || !usuario.tieneRol('trabajador')) {
      throw errorDeNegocio('Solo los perfiles trabajador pueden consultar el CV.', 403);
    }

    const cv = await this.#usuarios.obtenerCv(usuarioId);
    if (!cv?.cv_ruta) {
      throw errorDeNegocio('No tienes un CV cargado.', 404);
    }

    return cv;
  }

  async eliminarCv(usuarioId) {
    const usuario = await this.#usuarios.buscarPorId(usuarioId);
    if (!usuario || !usuario.tieneRol('trabajador')) {
      throw errorDeNegocio('Solo los perfiles trabajador pueden eliminar el CV.', 403);
    }

    return await this.#usuarios.eliminarCv(usuarioId);
  }

  async guardarFotoPerfil(usuarioId, datos) {
    if (!(await this.#usuarios.buscarPorId(usuarioId))) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }
    return await this.#usuarios.guardarFotoPerfil(usuarioId, datos);
  }

  async obtenerFotoPerfil(usuarioId) {
    if (!(await this.#usuarios.buscarPorId(usuarioId))) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }
    const foto = await this.#usuarios.obtenerFotoPerfil(usuarioId);
    if (!foto?.foto_ruta) {
      throw errorDeNegocio('No tienes una foto de perfil cargada.', 404);
    }
    return foto;
  }

  async eliminarFotoPerfil(usuarioId) {
    if (!(await this.#usuarios.buscarPorId(usuarioId))) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }
    return await this.#usuarios.eliminarFotoPerfil(usuarioId);
  }

  async guardarDocumentoIdentidad(usuarioId, datos) {
    if (!(await this.#usuarios.buscarPorId(usuarioId))) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }
    return await this.#usuarios.guardarDocumentoIdentidad(usuarioId, datos);
  }

  async #obtenerPerfilPublico(usuarioIdSolicitado, rolSolicitado) {
    const usuarioId = Number(usuarioIdSolicitado);
    if (!Number.isSafeInteger(usuarioId) || usuarioId < 1) {
      throw errorDeNegocio('Perfil público no encontrado.', 404);
    }

    const usuario = await this.#usuarios.buscarPorId(usuarioId);
    const perfilTrabajador = usuario?.obtenerPerfil('trabajador');
    const perfilEmpleador = usuario?.obtenerPerfil('empleador');
    if (
      rolSolicitado !== undefined &&
      !['trabajador', 'empleador'].includes(rolSolicitado)
    ) {
      throw errorDeNegocio('Perfil público no encontrado.', 404);
    }

    const perfil = rolSolicitado === 'empleador'
      ? perfilEmpleador
      : rolSolicitado === 'trabajador'
        ? perfilTrabajador
        : perfilTrabajador || perfilEmpleador;
    if (!usuario || !perfil) {
      throw errorDeNegocio('Perfil público no encontrado.', 404);
    }

    return {
      usuario,
      perfil,
      rol: perfil.rol()
    };
  }
}
