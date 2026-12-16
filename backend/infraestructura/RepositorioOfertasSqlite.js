import { RepositorioOfertas } from '../contratos/RepositorioOfertas.js';

export class RepositorioOfertasSqlite extends RepositorioOfertas {
  #db;

  constructor(db) {
    super();
    this.#db = db;
  }

  listarActivas() {
    return this.#db.prepare(`
      SELECT o.id, o.titulo, o.ubicacion, o.modalidad, o.tipo_empleo,
             o.categoria, o.pago, o.descripcion, o.estado, o.creada_en,
             u.nombre AS empleador
      FROM ofertas o
      JOIN usuarios u ON u.id = o.empleador_id
      WHERE o.estado = 'active'
      ORDER BY o.creada_en DESC, o.id DESC
    `).all().map(fila => this.#mapear(fila));
  }

  listarPorEmpleador(empleadorId) {
    return this.#db.prepare(`
      SELECT o.id, o.titulo, o.ubicacion, o.modalidad, o.tipo_empleo,
             o.categoria, o.pago, o.descripcion, o.estado, o.creada_en,
             u.nombre AS empleador,
             COUNT(p.id) AS cantidad_postulaciones
      FROM ofertas o
      JOIN usuarios u ON u.id = o.empleador_id
      LEFT JOIN postulaciones p
        ON p.oferta_id = o.id AND p.estado != 'retirada'
      WHERE o.empleador_id = ?
      GROUP BY o.id
      ORDER BY o.creada_en DESC, o.id DESC
    `).all(empleadorId).map(fila => ({
      ...this.#mapear(fila),
      cantidadPostulaciones: Number(fila.cantidad_postulaciones)
    }));
  }

  buscarPorId(id) {
    const fila = this.#db.prepare(`
      SELECT o.id, o.empleador_id, o.titulo, o.ubicacion, o.modalidad,
             o.tipo_empleo, o.categoria, o.pago, o.descripcion, o.estado,
             o.creada_en, u.nombre AS empleador
      FROM ofertas o
      JOIN usuarios u ON u.id = o.empleador_id
      WHERE o.id = ?
    `).get(id);
    return fila ? {
      ...this.#mapear(fila),
      empleadorId: Number(fila.empleador_id)
    } : null;
  }

  crear(empleadorId, datos) {
    const resultado = this.#db.prepare(`
      INSERT INTO ofertas (
        empleador_id, titulo, ubicacion, modalidad, tipo_empleo,
        categoria, pago, descripcion
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      empleadorId,
      datos.titulo,
      datos.ubicacion,
      datos.modalidad,
      datos.tipoEmpleo,
      datos.categoria,
      datos.pago,
      datos.descripcion
    );
    return this.buscarPorId(Number(resultado.lastInsertRowid));
  }

  actualizarEstado(id, empleadorId, estado) {
    const resultado = this.#db.prepare(`
      UPDATE ofertas
      SET estado = ?
      WHERE id = ? AND empleador_id = ?
    `).run(estado, id, empleadorId);
    return Number(resultado.changes) > 0;
  }

  listarFavoritas(trabajadorId) {
    return this.#db.prepare(`
      SELECT oferta_id
      FROM ofertas_favoritas
      WHERE trabajador_id = ?
      ORDER BY guardada_en DESC, oferta_id DESC
    `).all(trabajadorId).map(fila => Number(fila.oferta_id));
  }

  guardarFavorita(trabajadorId, ofertaId) {
    this.#db.prepare(`
      INSERT OR IGNORE INTO ofertas_favoritas (trabajador_id, oferta_id)
      VALUES (?, ?)
    `).run(trabajadorId, ofertaId);
  }

  eliminarFavorita(trabajadorId, ofertaId) {
    this.#db.prepare(`
      DELETE FROM ofertas_favoritas
      WHERE trabajador_id = ? AND oferta_id = ?
    `).run(trabajadorId, ofertaId);
  }

  #mapear(fila) {
    return {
      id: Number(fila.id),
      titulo: fila.titulo,
      ubicacion: fila.ubicacion,
      modalidad: fila.modalidad,
      tipoEmpleo: fila.tipo_empleo,
      categoria: fila.categoria,
      pago: fila.pago,
      descripcion: fila.descripcion,
      estado: fila.estado,
      creadaEn: fila.creada_en,
      empleador: fila.empleador
    };
  }
}
