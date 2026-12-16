import { RepositorioResenas } from '../contratos/RepositorioResenas.js';

export class RepositorioResenasAzure extends RepositorioResenas {
  #pool;
  #sql;

  constructor({ pool, sql }) {
    super();
    this.#pool = pool;
    this.#sql = sql;
  }

  async #consultar(texto, parametros = {}) {
    const peticion = new this.#sql.Request(this.#pool);
    for (const [nombre, valor] of Object.entries(parametros)) {
      const tipo = typeof valor === 'number' ? this.#sql.Int : this.#sql.NVarChar;
      peticion.input(nombre, tipo, valor ?? null);
    }
    const resultado = await peticion.query(texto);
    return resultado.recordset ?? [];
  }

  async listarPorDestinatario(destinatarioId) {
    const filas = await this.#consultar(`
      SELECT r.id, r.autor_id, r.calificacion, r.comentario,
             r.creada_en, r.actualizada_en,
             u.nombre AS autor_nombre,
             u.estado_verificacion AS autor_estado_verificacion
      FROM resenas r
      JOIN usuarios u ON u.id = r.autor_id
      WHERE r.destinatario_id = @destinatarioId
      ORDER BY r.creada_en DESC, r.id DESC
    `, { destinatarioId });

    return filas.map(fila => ({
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

  async guardar(autorId, destinatarioId, calificacion, comentario) {
    await this.#consultar(`
      IF EXISTS (SELECT 1 FROM resenas
                 WHERE autor_id = @autorId AND destinatario_id = @destinatarioId)
        UPDATE resenas
        SET calificacion = @calificacion, comentario = @comentario,
            actualizada_en = CONVERT(NVARCHAR(19), SYSUTCDATETIME(), 120)
        WHERE autor_id = @autorId AND destinatario_id = @destinatarioId
      ELSE
        INSERT INTO resenas (autor_id, destinatario_id, calificacion, comentario)
        VALUES (@autorId, @destinatarioId, @calificacion, @comentario)
    `, { autorId, destinatarioId, calificacion, comentario });
  }
}