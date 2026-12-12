import { RepositorioPostulaciones } from '../contratos/RepositorioPostulaciones.js';

const AHORA = 'CONVERT(NVARCHAR(19), SYSUTCDATETIME(), 120)';
const BASE = 'p.id, p.oferta_id, p.trabajador_id, p.estado, p.creada_en, p.actualizada_en';
const YA_POSTULADO = 'Ya te postulaste a esta oferta.';

export class RepositorioPostulacionesAzure extends RepositorioPostulaciones {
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

  async crear(ofertaId, trabajadorId) {
    const [existente] = await this.#consultar(`
      SELECT id, estado FROM postulaciones
      WHERE oferta_id = @ofertaId AND trabajador_id = @trabajadorId
    `, { ofertaId, trabajadorId });

    if (existente?.estado === 'retirada') {
      await this.#consultar(`
        UPDATE postulaciones
        SET estado = 'recibida', creada_en = ${AHORA}, actualizada_en = ${AHORA}
        WHERE id = @id
      `, { id: existente.id });
      return this.buscarPorId(existente.id);
    }

    if (existente) {
      throw Object.assign(new Error(YA_POSTULADO), { codigo: 'DUPLICADO' });
    }

    try {
      const [fila] = await this.#consultar(`
        INSERT INTO postulaciones (oferta_id, trabajador_id)
        OUTPUT INSERTED.id
        VALUES (@ofertaId, @trabajadorId)
      `, { ofertaId, trabajadorId });
      return await this.buscarPorId(fila.id);
    } catch (error) {
      if (error.number === 2627 || error.number === 2601) {
        throw Object.assign(new Error(YA_POSTULADO), { codigo: 'DUPLICADO' });
      }
      throw error;
    }
  }

  async listarPorTrabajador(trabajadorId) {
    const filas = await this.#consultar(`
      SELECT ${BASE},
             o.titulo, o.ubicacion, o.modalidad, o.tipo_empleo,
             o.categoria, o.pago, o.estado AS estado_oferta,
             u.nombre AS empleador
      FROM postulaciones p
      JOIN ofertas o ON o.id = p.oferta_id
      JOIN usuarios u ON u.id = o.empleador_id
      WHERE p.trabajador_id = @trabajadorId
      ORDER BY p.creada_en DESC, p.id DESC
    `, { trabajadorId });
    return filas.map(fila => this.#mapear(fila));
  }

  async listarPorOferta(ofertaId) {
    const filas = await this.#consultar(`
      SELECT ${BASE},
             u.nombre AS trabajador, u.telefono, u.correo,
             pt.ciudad, pt.habilidades, pt.experiencia
      FROM postulaciones p
      JOIN usuarios u ON u.id = p.trabajador_id
      LEFT JOIN perfiles_trabajador pt ON pt.usuario_id = p.trabajador_id
      WHERE p.oferta_id = @ofertaId
      ORDER BY p.creada_en DESC, p.id DESC
    `, { ofertaId });
    return filas.map(fila => this.#mapear(fila));
  }

  async buscarPorId(id) {
    const [fila] = await this.#consultar(`
      SELECT ${BASE}, o.empleador_id
      FROM postulaciones p
      JOIN ofertas o ON o.id = p.oferta_id
      WHERE p.id = @id
    `, { id });
    return fila ? { ...this.#mapear(fila), empleadorId: Number(fila.empleador_id) } : null;
  }

  async actualizarEstado(id, estado) {
    const filas = await this.#consultar(`
      UPDATE postulaciones SET estado = @estado, actualizada_en = ${AHORA}
      OUTPUT INSERTED.id
      WHERE id = @id
    `, { id, estado });
    return filas.length > 0;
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