import { RepositorioResenas } from '../contratos/RepositorioResenas.js';

export class RepositorioResenasSqlite extends RepositorioResenas {
  #db;

  constructor(db) {
    super();
    this.#db = db;
  }

  listarPorDestinatario(destinatarioId) {
    return this.#db.prepare(`
      SELECT r.id, r.autor_id, r.calificacion, r.comentario,
             r.creada_en, r.actualizada_en,
             u.nombre AS autor_nombre,
             u.estado_verificacion AS autor_estado_verificacion
      FROM resenas r
      JOIN usuarios u ON u.id = r.autor_id
      WHERE r.destinatario_id = ?
      ORDER BY r.creada_en DESC, r.id DESC
    `).all(destinatarioId).map(fila => ({
      id: Number(fila.id),
      autorId: Number(fila.autor_id),
      autorNombre: fila.autor_nombre,
      autorVerificado: fila.autor_estado_verificacion === 'verificado',
      calificacion: Number(fila.calificacion),
      comentario: fila.comentario,
      creadaEn: fila.creada_en,
      actualizadaEn: fila.actualizada_en
    }));
  }

  guardar(autorId, destinatarioId, calificacion, comentario) {
    this.#db.prepare(`
      INSERT INTO resenas (
        autor_id, destinatario_id, calificacion, comentario
      )
      VALUES (?, ?, ?, ?)
      ON CONFLICT (autor_id, destinatario_id)
      DO UPDATE SET
        calificacion = excluded.calificacion,
        comentario = excluded.comentario,
        actualizada_en = CURRENT_TIMESTAMP
    `).run(autorId, destinatarioId, calificacion, comentario);
  }
}
