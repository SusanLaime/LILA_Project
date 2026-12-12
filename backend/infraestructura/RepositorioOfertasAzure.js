import { RepositorioOfertas } from '../contratos/RepositorioOfertas.js';

const SELECCION = `
  SELECT o.id, o.empleador_id, o.titulo, o.ubicacion, o.modalidad, o.tipo_empleo,
         o.categoria, o.pago, o.descripcion, o.estado, o.creada_en,
         u.nombre AS empleador,
         (SELECT COUNT(*) FROM postulaciones p
           WHERE p.oferta_id = o.id AND p.estado <> 'retirada') AS cantidad_postulaciones
  FROM ofertas o
  JOIN usuarios u ON u.id = o.empleador_id`;

export class RepositorioOfertasAzure extends RepositorioOfertas {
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

  async listarActivas() {
    const filas = await this.#consultar(
      `${SELECCION} WHERE o.estado = 'active' ORDER BY o.creada_en DESC, o.id DESC`);
    return filas.map(fila => this.#mapear(fila));
  }

  async listarPorEmpleador(empleadorId) {
    const filas = await this.#consultar(
      `${SELECCION} WHERE o.empleador_id = @empleadorId ORDER BY o.creada_en DESC, o.id DESC`,
      { empleadorId });
    return filas.map(fila => ({
      ...this.#mapear(fila),
      cantidadPostulaciones: Number(fila.cantidad_postulaciones)
    }));
  }

  async buscarPorId(id) {
    const [fila] = await this.#consultar(`${SELECCION} WHERE o.id = @id`, { id });
    return fila ? { ...this.#mapear(fila), empleadorId: Number(fila.empleador_id) } : null;
  }

  async crear(empleadorId, datos) {
    const [fila] = await this.#consultar(`
      INSERT INTO ofertas (empleador_id, titulo, ubicacion, modalidad, tipo_empleo,
        categoria, pago, descripcion)
      OUTPUT INSERTED.id
      VALUES (@empleadorId, @titulo, @ubicacion, @modalidad, @tipoEmpleo,
        @categoria, @pago, @descripcion)
    `, { empleadorId, ...datos });
    return this.buscarPorId(fila.id);
  }

  async actualizarEstado(id, empleadorId, estado) {
    const filas = await this.#consultar(`
      UPDATE ofertas SET estado = @estado
      OUTPUT INSERTED.id
      WHERE id = @id AND empleador_id = @empleadorId
    `, { id, empleadorId, estado });
    return filas.length > 0;
  }

  async listarFavoritas(trabajadorId) {
    const filas = await this.#consultar(`
      SELECT oferta_id FROM ofertas_favoritas
      WHERE trabajador_id = @trabajadorId
      ORDER BY guardada_en DESC, oferta_id DESC
    `, { trabajadorId });
    return filas.map(fila => Number(fila.oferta_id));
  }

  async guardarFavorita(trabajadorId, ofertaId) {
    await this.#consultar(`
      IF NOT EXISTS (SELECT 1 FROM ofertas_favoritas
                     WHERE trabajador_id = @trabajadorId AND oferta_id = @ofertaId)
        INSERT INTO ofertas_favoritas (trabajador_id, oferta_id)
        VALUES (@trabajadorId, @ofertaId)
    `, { trabajadorId, ofertaId });
  }

  async eliminarFavorita(trabajadorId, ofertaId) {
    await this.#consultar(`
      DELETE FROM ofertas_favoritas
      WHERE trabajador_id = @trabajadorId AND oferta_id = @ofertaId
    `, { trabajadorId, ofertaId });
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