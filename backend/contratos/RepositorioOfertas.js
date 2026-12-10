// Contrato para persistir ofertas sin acoplar los servicios al motor de datos.
export class RepositorioOfertas {
  listarActivas() { throw new Error('No implementado'); }
  listarPorEmpleador(empleadorId) { throw new Error('No implementado'); }
  buscarPorId(id) { throw new Error('No implementado'); }
  crear(empleadorId, datos) { throw new Error('No implementado'); }
  actualizarEstado(id, empleadorId, estado) { throw new Error('No implementado'); }
  listarFavoritas(trabajadorId) { throw new Error('No implementado'); }
  guardarFavorita(trabajadorId, ofertaId) { throw new Error('No implementado'); }
  eliminarFavorita(trabajadorId, ofertaId) { throw new Error('No implementado'); }
}
