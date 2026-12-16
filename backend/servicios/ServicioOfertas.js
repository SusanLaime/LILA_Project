import { errorDeNegocio } from './errores.js';

const CATEGORIAS = new Set([
  'gastronomia',
  'marketing',
  'eventos',
  'ventas',
  'otros'
]);
const MODALIDADES = new Set([
  'Tiempo completo',
  'Tiempo parcial',
  'Por proyecto',
  'Por servicio'
]);

export class ServicioOfertas {
  #usuarios;
  #ofertas;

  constructor({ usuarios, ofertas }) {
    this.#usuarios = usuarios;
    this.#ofertas = ofertas;
  }

    async listarActivas() {
    return this.#ofertas.listarActivas();
  }

  async listarPropias(usuarioId) {
    await this.#requerirEmpleador(usuarioId);
    return this.#ofertas.listarPorEmpleador(usuarioId);
  }

  async listarFavoritas(usuarioId) {
    await this.#requerirTrabajador(usuarioId);
    return this.#ofertas.listarFavoritas(usuarioId);
  }

  async guardarFavorita(usuarioId, idSolicitado) {
    await this.#requerirTrabajador(usuarioId);
    const id = this.#leerId(idSolicitado);
    const oferta = await this.#ofertas.buscarPorId(id);
    if (!oferta || oferta.estado !== 'active') {
      throw errorDeNegocio('Oferta no encontrada o no disponible.', 404);
    }

    await this.#ofertas.guardarFavorita(usuarioId, id);
    return { ofertaId: id, guardada: true };
  }

  async eliminarFavorita(usuarioId, idSolicitado) {
    await this.#requerirTrabajador(usuarioId);
    const id = this.#leerId(idSolicitado);
    await this.#ofertas.eliminarFavorita(usuarioId, id);
    return { ofertaId: id, guardada: false };
  }

  async crear(usuarioId, datos) {
    await this.#requerirEmpleador(usuarioId);
    const oferta = this.#validar(datos);
    return this.#ofertas.crear(usuarioId, oferta);
  }

  async cambiarEstado(usuarioId, idSolicitado, estado) {
    await this.#requerirEmpleador(usuarioId);
    const id = this.#leerId(idSolicitado);
    if (estado !== 'active' && estado !== 'paused') {
      throw errorDeNegocio('El estado debe ser active o paused.', 400);
    }

    if (!(await this.#ofertas.actualizarEstado(id, usuarioId, estado))) {
      throw errorDeNegocio('Oferta no encontrada.', 404);
    }
    return this.#ofertas.buscarPorId(id);
  }

  async #requerirEmpleador(usuarioId) {
    const usuario = await this.#usuarios.buscarPorId(usuarioId);
    if (!usuario) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }
    if (!usuario.tieneRol('empleador')) {
      throw errorDeNegocio('Necesitas un perfil de empleador para realizar esta acción.', 403);
    }
  }

  async #requerirTrabajador(usuarioId) {
    const usuario = await this.#usuarios.buscarPorId(usuarioId);
    if (!usuario) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }
    if (!usuario.tieneRol('trabajador')) {
      throw errorDeNegocio('Necesitas un perfil de trabajador para guardar favoritos.', 403);
    }
  }

  #validar(datos) {
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
      throw errorDeNegocio('Los datos de la oferta no son válidos.', 400);
    }

    const oferta = {
      titulo: typeof datos.titulo === 'string' ? datos.titulo.trim() : '',
      ubicacion: typeof datos.ubicacion === 'string' ? datos.ubicacion.trim() : '',
      modalidad: typeof datos.modalidad === 'string' ? datos.modalidad.trim() : '',
      tipoEmpleo: datos.tipoEmpleo,
      categoria: datos.categoria,
      pago: typeof datos.pago === 'string' ? datos.pago.trim() : '',
      descripcion: typeof datos.descripcion === 'string' ? datos.descripcion.trim() : ''
    };

    if (oferta.titulo.length < 3 || oferta.titulo.length > 120) {
      throw errorDeNegocio('El título debe tener entre 3 y 120 caracteres.', 400);
    }
    if (oferta.ubicacion.length < 2 || oferta.ubicacion.length > 100) {
      throw errorDeNegocio('La ubicación debe tener entre 2 y 100 caracteres.', 400);
    }
    if (!MODALIDADES.has(oferta.modalidad)) {
      throw errorDeNegocio('Selecciona una modalidad válida.', 400);
    }
    if (!['formal', 'no-formal'].includes(oferta.tipoEmpleo)) {
      throw errorDeNegocio('Selecciona un tipo de empleo válido.', 400);
    }
    if (!CATEGORIAS.has(oferta.categoria)) {
      throw errorDeNegocio('Selecciona una categoría válida.', 400);
    }
    if (oferta.pago.length < 1 || oferta.pago.length > 100) {
      throw errorDeNegocio('El pago debe tener máximo 100 caracteres.', 400);
    }
    if (oferta.descripcion.length < 10 || oferta.descripcion.length > 3000) {
      throw errorDeNegocio('La descripción debe tener entre 10 y 3000 caracteres.', 400);
    }
    return oferta;
  }

  #leerId(valor) {
    const id = Number(valor);
    if (!Number.isSafeInteger(id) || id < 1) {
      throw errorDeNegocio('El identificador no es válido.', 400);
    }
    return id;
  }
}
