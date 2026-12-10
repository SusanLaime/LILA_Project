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

  postular(usuarioId, ofertaIdSolicitada) {
    const trabajador = this.#requerirTrabajador(usuarioId);
    const ofertaId = this.#leerId(ofertaIdSolicitada);
    const oferta = this.#ofertas.buscarPorId(ofertaId);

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
      return this.#postulaciones.crear(ofertaId, usuarioId);
    } catch (error) {
      if (error.codigo === 'DUPLICADO') {
        throw errorDeNegocio(error.message, 409);
      }
      throw error;
    }
  }

  listarPropias(usuarioId) {
    this.#requerirTrabajador(usuarioId);
    return this.#postulaciones.listarPorTrabajador(usuarioId);
  }

  retirar(usuarioId, idSolicitado) {
    this.#requerirTrabajador(usuarioId);
    const id = this.#leerId(idSolicitado);
    const postulacion = this.#postulaciones.buscarPorId(id);

    if (!postulacion || postulacion.trabajadorId !== usuarioId) {
      throw errorDeNegocio('Postulación no encontrada.', 404);
    }
    if (postulacion.estado !== 'retirada') {
      this.#postulaciones.actualizarEstado(id, 'retirada');
    }
    return this.#postulaciones.buscarPorId(id);
  }

  listarParaOferta(usuarioId, ofertaIdSolicitado) {
    this.#requerirEmpleador(usuarioId);
    const ofertaId = this.#leerId(ofertaIdSolicitado);
    const oferta = this.#ofertas.buscarPorId(ofertaId);
    if (!oferta || oferta.empleadorId !== usuarioId) {
      throw errorDeNegocio('Oferta no encontrada.', 404);
    }
    return this.#postulaciones.listarPorOferta(ofertaId);
  }

  cambiarEstado(usuarioId, idSolicitado, estado) {
    this.#requerirEmpleador(usuarioId);
    const id = this.#leerId(idSolicitado);
    if (!ESTADOS_GESTIONABLES.has(estado)) {
      throw errorDeNegocio('Selecciona un estado de postulación válido.', 400);
    }

    const postulacion = this.#postulaciones.buscarPorId(id);
    if (!postulacion || postulacion.empleadorId !== usuarioId) {
      throw errorDeNegocio('Postulación no encontrada.', 404);
    }
    if (postulacion.estado === 'retirada') {
      throw errorDeNegocio('La persona retiró esta postulación.', 409);
    }

    this.#postulaciones.actualizarEstado(id, estado);
    return this.#postulaciones.buscarPorId(id);
  }

  #requerirTrabajador(usuarioId) {
    const usuario = this.#usuarios.buscarPorId(usuarioId);
    if (!usuario) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }
    if (!usuario.tieneRol('trabajador')) {
      throw errorDeNegocio('Necesitas un perfil de trabajador para realizar esta acción.', 403);
    }
    return usuario;
  }

  #requerirEmpleador(usuarioId) {
    const usuario = this.#usuarios.buscarPorId(usuarioId);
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
