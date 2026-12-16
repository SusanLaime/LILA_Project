import express from 'express';

export class OfertasController {
  #servicio;

  constructor(servicioOfertas, middlewareSesion) {
    this.#servicio = servicioOfertas;
    this.router = express.Router();
    this.router.use((req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    });

    this.router.get('/mias', middlewareSesion.requiereSesion, (req, res, next) =>
      this.#responder(res, next, 200,
        () => this.#servicio.listarPropias(req.usuarioId)));

    this.router.get('/favoritas', middlewareSesion.requiereSesion,
      (req, res, next) => this.#responder(res, next, 200,
        () => this.#servicio.listarFavoritas(req.usuarioId)));

    this.router.post('/:id/favorita', middlewareSesion.requiereSesion,
      (req, res, next) => this.#responder(res, next, 200,
        () => this.#servicio.guardarFavorita(req.usuarioId, req.params.id)));

    this.router.delete('/:id/favorita', middlewareSesion.requiereSesion,
      (req, res, next) => this.#responder(res, next, 200,
        () => this.#servicio.eliminarFavorita(req.usuarioId, req.params.id)));

    this.router.get('/', (req, res, next) =>
      this.#responder(res, next, 200,
        () => this.#servicio.listarActivas()));

    this.router.post('/', middlewareSesion.requiereSesion, (req, res, next) =>
      this.#responder(res, next, 201,
        () => this.#servicio.crear(req.usuarioId, req.body)));

    this.router.patch('/:id/estado', middlewareSesion.requiereSesion, (req, res, next) =>
      this.#responder(res, next, 200,
        () => this.#servicio.cambiarEstado(
          req.usuarioId,
          req.params.id,
          req.body?.estado
        )));
  }

  async #responder(res, next, estado, casoDeUso) {
    try {
      return res.status(estado).json(await casoDeUso());
    } catch (error) {
      if (error.estado) {
        return res.status(error.estado).json({ error: error.message });
      }
      return next(error);
    }
  }
}
