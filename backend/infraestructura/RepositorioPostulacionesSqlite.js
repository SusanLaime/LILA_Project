import { RepositorioPostulaciones } from '../contratos/RepositorioPostulaciones.js';

export class RepositorioPostulacionesSqlite extends RepositorioPostulaciones {
  #db;

  constructor(db) {
    super();
    this.#db = db;
  }

  crear(ofertaId, trabajadorId) {
    const existente = this.#db.prepare(`
      SELECT id, estado
      FROM postulaciones
      WHERE oferta_id = ? AND trabajador_id = ?
    `).get(ofertaId, trabajadorId);

    if (existente?.estado === 'retirada') {
      this.#db.prepare(`
        UPDATE postulaciones
        SET estado = 'recibida',
            creada_en = CURRENT_TIMESTAMP,
            actualizada_en = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(existente.id);
      return this.buscarPorId(Number(existente.id));
    }

    if (existente) {
      throw Object.assign(
        new Error('Ya te postulaste a esta oferta.'),
        { codigo: 'DUPLICADO' }
      );
    }

    let id;
    try {
      const resultado = this.#db.prepare(`
        INSERT INTO postulaciones (oferta_id, trabajador_id)
        VALUES (?, ?)
      `).run(ofertaId, trabajadorId);
      id = Number(resultado.lastInsertRowid);
    } catch (error) {
      if (error.message?.includes('UNIQUE constraint failed')) {
        throw Object.assign(
          new Error('Ya te postulaste a esta oferta.'),
          { codigo: 'DUPLICADO' }
        );
      }
      throw error;
    }

    return this.buscarPorId(id);
  }

  listarPorTrabajador(trabajadorId) {
    return this.#db.prepare(`
      SELECT p.id, p.oferta_id, p.trabajador_id, p.estado,
             p.creada_en, p.actualizada_en,
             o.titulo, o.ubicacion, o.modalidad, o.tipo_empleo,
             o.categoria, o.pago, o.estado AS estado_oferta,
             u.nombre AS empleador
      FROM postulaciones p
      JOIN ofertas o ON o.id = p.oferta_id
      JOIN usuarios u ON u.id = o.empleador_id
      WHERE p.trabajador_id = ?
      ORDER BY p.creada_en DESC, p.id DESC
    `).all(trabajadorId).map(fila => this.#mapear(fila));
  }

  listarPorOferta(ofertaId) {
    return this.#db.prepare(`
      SELECT p.id, p.oferta_id, p.trabajador_id, p.estado,
             p.creada_en, p.actualizada_en,
             u.nombre AS trabajador, u.telefono, u.correo,
             pt.ciudad, pt.habilidades, pt.experiencia
      FROM postulaciones p
      JOIN usuarios u ON u.id = p.trabajador_id
      LEFT JOIN perfiles_trabajador pt ON pt.usuario_id = p.trabajador_id
      WHERE p.oferta_id = ?
      ORDER BY p.creada_en DESC, p.id DESC
    `).all(ofertaId).map(fila => this.#mapear(fila));
  }

  buscarPorId(id) {
    const fila = this.#db.prepare(`
      SELECT p.id, p.oferta_id, p.trabajador_id, p.estado,
             p.creada_en, p.actualizada_en, o.empleador_id
      FROM postulaciones p
      JOIN ofertas o ON o.id = p.oferta_id
      WHERE p.id = ?
    `).get(id);
    return fila ? {
      ...this.#mapear(fila),
      empleadorId: Number(fila.empleador_id)
    } : null;
  }

  actualizarEstado(id, estado) {
    const resultado = this.#db.prepare(`
      UPDATE postulaciones
      SET estado = ?, actualizada_en = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(estado, id);
    return Number(resultado.changes) > 0;
  }

  #mapear(fila) {
    return {
      id: Number(fila.id),
      ofertaId: Number(fila.oferta_id),
      trabajadorId: Number(fila.trabajador_id),
      estado: fila.estado,
      creadaEn: fila.creada_en,
      actualizadaEn: fila.actualizada_en,
      ...(fila.titulo !== undefined ? {
        oferta: {
          titulo: fila.titulo,
          ubicacion: fila.ubicacion,
          modalidad: fila.modalidad,
          tipoEmpleo: fila.tipo_empleo,
          categoria: fila.categoria,
          pago: fila.pago,
          estado: fila.estado_oferta,
          empleador: fila.empleador
        }
      } : {}),
      ...(fila.trabajador !== undefined ? {
        trabajador: {
          nombre: fila.trabajador,
          telefono: fila.telefono,
          correo: fila.correo ?? null,
          ciudad: fila.ciudad,
          habilidades: fila.habilidades,
          experiencia: fila.experiencia
        }
      } : {})
    };
  }
}
