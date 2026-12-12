import express from 'express';

export class ResenasController {
  #servicio;

  constructor(servicioResenas, middlewareSesion) {
    this.#servicio = servicioResenas;
    this.router = express.Router();
    this.router.use((req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    });

    this.router.get('/publico/:usuarioId/resenas',
      middlewareSesion.requiereSesion,
      (req, res, next) => this.#responder(res, next, 200,
        () => this.#servicio.listar(req.params.usuarioId, req.usuarioId)));

    this.router.put('/publico/:usuarioId/resenas',
      middlewareSesion.requiereSesion,
      (req, res, next) => this.#responder(res, next, 200,
        () => this.#servicio.guardar(
          req.params.usuarioId,
          req.usuarioId,
          req.body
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
