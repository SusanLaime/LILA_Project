import express from 'express';

export class PostulacionesController {
  #servicio;

  constructor(servicioPostulaciones, middlewareSesion) {
    this.#servicio = servicioPostulaciones;
    this.router = express.Router();
    this.router.use((req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    });

    this.router.get('/postulaciones/mias', middlewareSesion.requiereSesion,
      (req, res, next) => this.#responder(res, next, 200,
        () => this.#servicio.listarPropias(req.usuarioId)));

    this.router.post('/ofertas/:ofertaId/postulaciones',
      middlewareSesion.requiereSesion,
      (req, res, next) => this.#responder(res, next, 201,
        () => this.#servicio.postular(req.usuarioId, req.params.ofertaId)));

    this.router.get('/ofertas/:ofertaId/postulaciones',
      middlewareSesion.requiereSesion,
      (req, res, next) => this.#responder(res, next, 200,
        () => this.#servicio.listarParaOferta(
          req.usuarioId,
          req.params.ofertaId
        )));

    this.router.delete('/postulaciones/:id', middlewareSesion.requiereSesion,
      (req, res, next) => this.#responder(res, next, 200,
        () => this.#servicio.retirar(req.usuarioId, req.params.id)));

    this.router.patch('/postulaciones/:id/estado',
      middlewareSesion.requiereSesion,
      (req, res, next) => this.#responder(res, next, 200,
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
