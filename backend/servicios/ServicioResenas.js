import { errorDeNegocio } from './errores.js';

export class ServicioResenas {
  #usuarios;
  #resenas;

  constructor({ usuarios, resenas }) {
    this.#usuarios = usuarios;
    this.#resenas = resenas;
  }

  async listar(destinatarioIdSolicitado, autorId) {
    const destinatario = await this.#obtenerPerfilPublico(destinatarioIdSolicitado);
    const autor = await this.#usuarios.buscarPorId(autorId);
    if (!autor) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }

    return this.#crearRespuesta(destinatario.id, autor);
  }

  async guardar(destinatarioIdSolicitado, autorId, datos) {
    const destinatario = await this.#obtenerPerfilPublico(destinatarioIdSolicitado);
    const autor = await this.#usuarios.buscarPorId(autorId);
    if (!autor) {
      throw errorDeNegocio('Debes iniciar sesión.', 401);
    }
    if (autor.id === destinatario.id) {
      throw errorDeNegocio('No puedes reseñar tu propio perfil.', 403);
    }
    if (autor.estadoVerificacion !== 'verificado') {
      throw errorDeNegocio(
        'Debes verificar tu identidad antes de publicar una reseña.',
        403
      );
    }

    const calificacion = datos?.calificacion;
    if (!Number.isInteger(calificacion) || calificacion < 1 || calificacion > 5) {
      throw errorDeNegocio('Selecciona una calificación de 1 a 5 estrellas.', 400);
    }
    if (
      typeof datos?.comentario !== 'string' ||
      datos.comentario.trim().length === 0 ||
      datos.comentario.trim().length > 1000
    ) {
      throw errorDeNegocio(
        'Escribe una reseña obligatoria de máximo 1000 caracteres.',
        400
      );
    }

    await this.#resenas.guardar(
      autor.id,
      destinatario.id,
      calificacion,
      datos.comentario.trim()
    );
    return this.#crearRespuesta(destinatario.id, autor);
  }

  async #crearRespuesta(destinatarioId, autor) {
    const resenasInternas = await this.#resenas.listarPorDestinatario(destinatarioId);
    const cantidad = resenasInternas.length;
    const promedio = cantidad
      ? Math.round(
        resenasInternas.reduce(
          (total, resena) => total + resena.calificacion,
          0
        ) / cantidad * 10
      ) / 10
      : 0;
    const miResena = resenasInternas.find(
      resena => resena.autorId === autor.id
    );

    return {
      promedio,
      cantidad,
      resenas: resenasInternas.map(({ autorId, ...resena }) => resena),
      miResena: miResena ? {
        calificacion: miResena.calificacion,
        comentario: miResena.comentario,
        creadaEn: miResena.creadaEn,
        actualizadaEn: miResena.actualizadaEn
      } : null,
      esPropio: autor.id === destinatarioId,
      puedeResenar: autor.id !== destinatarioId &&
        autor.estadoVerificacion === 'verificado'
    };
  }

  async #obtenerPerfilPublico(idSolicitado) {
    const id = Number(idSolicitado);
    if (!Number.isSafeInteger(id) || id < 1) {
      throw errorDeNegocio('Perfil no encontrado.', 404);
    }

    const usuario = await this.#usuarios.buscarPorId(id);
    if (
      !usuario ||
      (!usuario.obtenerPerfil('trabajador') && !usuario.obtenerPerfil('empleador'))
    ) {
      throw errorDeNegocio('Perfil no encontrado.', 404);
    }
    return usuario;
  }
}
