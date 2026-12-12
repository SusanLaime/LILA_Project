import { errorDeNegocio } from './errores.js';

const ESTADOS_GESTIONABLES = new Set([
  'recibida',
  'en_revision',
  'aceptada',
  'rechazada'
]);

export class ServicioPostulaciones {
  #usuarios;
  #ofertas;
  #postulaciones;

  constructor({ usuarios, ofertas, postulaciones }) {
    this.#usuarios = usuarios;
    this.#ofertas = ofertas;
    this.#postulaciones = postulaciones;
  }

    async postular(usuarioId, ofertaIdSolicitada) {
    const trabajador = await this.#requerirTrabajador(usuarioId);
    const ofertaId = this.#leerId(ofertaIdSolicitada);
    const oferta = await this.#ofertas.buscarPorId(ofertaId);

    if (!oferta) {
      throw errorDeNegocio('Oferta no encontrada.', 404);
    }
    if (oferta.estado !== 'active') {
      throw errorDeNegocio('Esta oferta ya no está recibiendo postulaciones.', 409);
    }
    if (oferta.empleadorId === trabajador.id) {
      throw errorDeNegocio('No puedes postularte a una oferta propia.', 403);
    }

    const perfil = trabajador.obtenerPerfil('trabajador');
    const completo = perfil &&
      [perfil.ciudad, perfil.habilidades, perfil.experiencia, perfil.genero]
        .every(valor => typeof valor === 'string' && valor.trim() !== '') &&
      Number.isInteger(perfil.edad) &&
      perfil.edad >= 18 &&
      perfil.edad <= 100;

    if (!completo) {
      throw errorDeNegocio(
        'Completa tu perfil de trabajador antes de postularte.',
        409
      );
    }

    try {
      return await this.#postulaciones.crear(ofertaId, usuarioId);
    } catch (error) {
      if (error.codigo === 'DUPLICADO') {
        throw errorDeNegocio(error.message, 409);
      }
      throw error;
    }
  }

  async listarPropias(usuarioId) {
    await this.#requerirTrabajador(usuarioId);
    return this.#postulaciones.listarPorTrabajador(usuarioId);
  }

  async retirar(usuarioId, idSolicitado) {
    await this.#requerirTrabajador(usuarioId);
    const id = this.#leerId(idSolicitado);
    const postulacion = await this.#postulaciones.buscarPorId(id);

    if (!postulacion || postulacion.trabajadorId !== usuarioId) {
      throw errorDeNegocio('Postulación no encontrada.', 404);
    }
    if (postulacion.estado !== 'retirada') {
      await this.#postulaciones.actualizarEstado(id, 'retirada');
    }
    return this.#postulaciones.buscarPorId(id);
  }

  async listarParaOferta(usuarioId, ofertaIdSolicitado) {
    await this.#requerirEmpleador(usuarioId);
    const ofertaId = this.#leerId(ofertaIdSolicitado);
    const oferta = await this.#ofertas.buscarPorId(ofertaId);
    if (!oferta || oferta.empleadorId !== usuarioId) {
      throw errorDeNegocio('Oferta no encontrada.', 404);
    }
    return this.#postulaciones.listarPorOferta(ofertaId);
  }

  async cambiarEstado(usuarioId, idSolicitado, estado) {
    await this.#requerirEmpleador(usuarioId);
    const id = this.#leerId(idSolicitado);
    if (!ESTADOS_GESTIONABLES.has(estado)) {
      throw errorDeNegocio('Selecciona un estado de postulación válido.', 400);
    }

    const postulacion = await this.#postulaciones.buscarPorId(id);
    if (!postulacion || postulacion.empleadorId !== usuarioId) {
      throw errorDeNegocio('Postulación no encontrada.', 404);
    }
    if (postulacion.estado === 'retirada') {
      throw errorDeNegocio('La persona retiró esta postulación.', 409);
    }

    await this.#postulaciones.actualizarEstado(id, estado);
    return this.#postulaciones.buscarPorId(id);
  }

  async #requerirTrabajador(usuarioId) {
    const usuario = await this.#usuarios.buscarPorId(usuarioId);
    if (!usuario) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }
    if (!usuario.tieneRol('trabajador')) {
      throw errorDeNegocio('Necesitas un perfil de trabajador para realizar esta acción.', 403);
    }
    return usuario;
  }

  async #requerirEmpleador(usuarioId) {
    const usuario = await this.#usuarios.buscarPorId(usuarioId);
    if (!usuario) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }
    if (!usuario.tieneRol('empleador')) {
      throw errorDeNegocio('Necesitas un perfil de empleador para realizar esta acción.', 403);
    }
    return usuario;
  }

  #leerId(valor) {
    const id = Number(valor);
    if (!Number.isSafeInteger(id) || id < 1) {
      throw errorDeNegocio('El identificador no es válido.', 400);
    }
    return id;
  }
}
