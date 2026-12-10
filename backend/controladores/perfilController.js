/* =====================================================================
 * perfilController.js — Rutas de /api/perfil: permite al usuario con sesión
 * ver, editar y agregar sus perfiles de trabajador o empleador.
 * Antes era routes/perfil.js. Contrato: docs/API.md
 * ===================================================================== */
// Solo traduce entre HTTP y ServicioPerfil. La sesión la revisa
// MiddlewareSesion antes (cadena de responsabilidad).

import express from 'express';
import multer from 'multer';
import { mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

export class PerfilController {
  #servicio;
  #raiz;
  #subir;

  constructor(servicioPerfil, middlewareSesion) {
    this.#servicio = servicioPerfil;
    this.#raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    this.router = express.Router();

    const carpetaCv = resolve(this.#raiz, 'uploads', 'curriculums');
    mkdirSync(carpetaCv, { recursive: true });

    const almacenamiento = multer.diskStorage({
      destination: (req, file, callback) => callback(null, carpetaCv),
      filename: (req, file, callback) => {
        const identificador = randomBytes(12).toString('hex');
        callback(null, `cv-${req.usuarioId}-${identificador}${extname(file.originalname).toLowerCase()}`);
      }
    });

    this.#subir = multer({
      storage: almacenamiento,
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
      fileFilter: (req, file, callback) => {
        if (
          file.mimetype !== 'application/pdf' ||
          extname(file.originalname).toLowerCase() !== '.pdf'
        ) {
          return callback(Object.assign(
            new Error('Solo se permiten archivos PDF.'),
            { estadoArchivo: 400 }
          ));
        }
        callback(null, true);
      }
    });

    // Le pide al navegador no guardar en caché las respuestas del perfil.
    this.router.use((req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    });

    // Todas las rutas de este controlador exigen haber iniciado sesión.
    this.router.use(middlewareSesion.requiereSesion);

    this.router.get('/', (req, res, next) => this.#responder(res, next, 200,
      () => this.#servicio.ver(req.usuarioId, req.query.rol)));

    this.router.post('/roles', (req, res, next) => this.#responder(res, next, 200,
      () => ({
        mensaje: 'Perfil agregado correctamente.',
        roles: this.#servicio.agregarRol(req.usuarioId, req.body?.rol)
      })));

    this.router.put('/', (req, res, next) => this.#responder(res, next, 200,
      () => this.#servicio.actualizar(req.usuarioId, req.body?.rol, req.body)));

    this.router.post('/cv', this.#subir.single('cv'), (req, res, next) =>
      this.#subirCv(req, res, next));

    this.router.get('/cv', (req, res, next) =>
      this.#descargarCv(req, res, next));

    this.router.delete('/cv', (req, res, next) =>
      this.#eliminarCv(req, res, next));

    // Responde con mensajes claros a errores de formato o tamaño de Multer.
    this.router.use((error, req, res, next) => {
      if (error.estadoArchivo) {
        return res.status(error.estadoArchivo).json({ error: error.message });
      }
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          error: 'El CV no puede superar 5 MB.'
        });
      }
      if (error instanceof multer.MulterError) {
        return res.status(400).json({
          error: 'No se pudo procesar el archivo PDF.'
        });
      }
      return next(error);
    });
  }

  #subirCv(req, res, next) {
    try {
      if (!req.file) {
        return res.status(400).json({
          error: 'Selecciona un archivo PDF.'
        });
      }

      const inicio = readFileSync(req.file.path).subarray(0, 1024).toString('ascii');
      if (!inicio.startsWith('%PDF-')) {
        unlinkSync(req.file.path);
        return res.status(400).json({
          error: 'El archivo no contiene un PDF válido.'
        });
      }

      const datos = {
        nombre: req.file.originalname,
        ruta: `uploads/curriculums/${req.file.filename}`,
        tipo: 'application/pdf',
        tamano: req.file.size,
        actualizado_en: new Date().toISOString()
      };

      const anterior = this.#servicio.guardarCv(req.usuarioId, datos);
      if (anterior?.cv_ruta) {
        const rutaAnterior = resolve(this.#raiz, anterior.cv_ruta);
        const carpetaPermitida = resolve(this.#raiz, 'uploads', 'curriculums');
        if (
          dirname(rutaAnterior) === carpetaPermitida &&
          rutaAnterior !== req.file.path
        ) {
          try {
            unlinkSync(rutaAnterior);
          } catch (error) {
            if (error.code !== 'ENOENT') {
              console.error('No se pudo eliminar el CV anterior:', error);
            }
          }
        }
      }

      return res.status(200).json({
        mensaje: 'CV subido correctamente.',
        cv: datos
      });
    } catch (error) {
      if (req.file) {
        try {
          unlinkSync(req.file.path);
        } catch {}
      }
      if (error.estado) {
        return res.status(error.estado).json({ error: error.message });
      }
      return next(error);
    }
  }

  #descargarCv(req, res, next) {
    try {
      const cv = this.#servicio.obtenerCv(req.usuarioId);
      const ruta = resolve(this.#raiz, cv.cv_ruta);
      const carpetaPermitida = resolve(this.#raiz, 'uploads', 'curriculums');

      if (dirname(ruta) !== carpetaPermitida) {
        return res.status(404).json({ error: 'CV no encontrado.' });
      }

      return res.download(ruta, cv.cv_nombre, error => {
        if (error && !res.headersSent) {
          return res.status(404).json({ error: 'CV no encontrado.' });
        }
      });
    } catch (error) {
      if (error.estado) {
        return res.status(error.estado).json({ error: error.message });
      }
      return next(error);
    }
  }

  #eliminarCv(req, res, next) {
    try {
      const anterior = this.#servicio.eliminarCv(req.usuarioId);
      if (anterior?.cv_ruta) {
        const ruta = resolve(this.#raiz, anterior.cv_ruta);
        const carpetaPermitida = resolve(this.#raiz, 'uploads', 'curriculums');
        if (dirname(ruta) === carpetaPermitida) {
          try {
            unlinkSync(ruta);
          } catch (error) {
            if (error.code !== 'ENOENT') {
              console.error('No se pudo eliminar el CV:', error);
            }
          }
        }
      }
      return res.status(200).json({ mensaje: 'CV eliminado correctamente.' });
    } catch (error) {
      if (error.estado) {
        return res.status(error.estado).json({ error: error.message });
      }
      return next(error);
    }
  }

  // Ejecuta el caso de uso y responde. Los errores de negocio traen su "estado";
  // los inesperados pasan al manejador global de errores de server.js (500).
  #responder(res, next, estado, casoDeUso) {
    try {
      return res.status(estado).json(casoDeUso());
    } catch (error) {
      if (error.estado) {
        return res.status(error.estado).json({ error: error.message });
      }
      return next(error);
    }
  }
}
