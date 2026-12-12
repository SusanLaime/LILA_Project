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
import { basename, dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

export class PerfilController {
  #servicio;
  #raiz;
  #subir;
  #subirFoto;
  #subirDocumentoIdentidad;

  constructor(servicioPerfil, middlewareSesion) {
    this.#servicio = servicioPerfil;
    this.#raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    this.router = express.Router();

    const carpetaCv = resolve(this.#raiz, 'uploads', 'curriculums');
    const carpetaFotos = resolve(this.#raiz, 'uploads', 'fotos-perfil');
    const carpetaIdentidad = resolve(this.#raiz, 'uploads', 'verificacion-identidad');
    mkdirSync(carpetaCv, { recursive: true });
    mkdirSync(carpetaFotos, { recursive: true });
    mkdirSync(carpetaIdentidad, { recursive: true });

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

    const extensionesFoto = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp'
    };
    const almacenamientoFotos = multer.diskStorage({
      destination: (req, file, callback) => callback(null, carpetaFotos),
      filename: (req, file, callback) => {
        const identificador = randomBytes(12).toString('hex');
        callback(
          null,
          `foto-${req.usuarioId}-${identificador}${extensionesFoto[file.mimetype]}`
        );
      }
    });

    this.#subirFoto = multer({
      storage: almacenamientoFotos,
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
      fileFilter: (req, file, callback) => {
        if (!Object.hasOwn(extensionesFoto, file.mimetype)) {
          return callback(Object.assign(
            new Error('La foto debe estar en formato JPG, PNG o WebP.'),
            { estadoArchivo: 400 }
          ));
        }
        callback(null, true);
      }
    });

    const almacenamientoIdentidad = multer.diskStorage({
      destination: (req, file, callback) => callback(null, carpetaIdentidad),
      filename: (req, file, callback) => {
        const identificador = randomBytes(12).toString('hex');
        callback(null, `identidad-${req.usuarioId}-${identificador}.pdf`);
      }
    });

    this.#subirDocumentoIdentidad = multer({
      storage: almacenamientoIdentidad,
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
      fileFilter: (req, file, callback) => {
        if (
          file.mimetype !== 'application/pdf' ||
          extname(file.originalname).toLowerCase() !== '.pdf'
        ) {
          return callback(Object.assign(
            new Error('El documento de identidad debe ser un PDF.'),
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
      async () => await this.#servicio.ver(req.usuarioId, req.query.rol)));

    this.router.get('/publico/:usuarioId', (req, res, next) =>
      this.#responder(res, next, 200,
        async () => await this.#servicio.verPublico(
          req.params.usuarioId,
          req.query.rol
        )));

    this.router.get('/publico/:usuarioId/foto', (req, res, next) =>
      this.#descargarFotoPerfilPublica(req, res, next));

    this.router.get('/publico/:usuarioId/cv', (req, res, next) =>
      this.#descargarCvPublico(req, res, next));

    this.router.post('/roles', (req, res, next) => this.#responder(res, next, 200,
      async () => ({
        mensaje: 'Perfil agregado correctamente.',
        roles: await this.#servicio.agregarRol(req.usuarioId, req.body?.rol)
      })));

    this.router.put('/', (req, res, next) => this.#responder(res, next, 200,
      async () => await this.#servicio.actualizar(req.usuarioId, req.body?.rol, req.body)));

    this.router.post('/cv', this.#subir.single('cv'), (req, res, next) =>
      this.#subirCv(req, res, next));

    this.router.get('/cv', (req, res, next) =>
      this.#descargarCv(req, res, next));

    this.router.delete('/cv', (req, res, next) =>
      this.#eliminarCv(req, res, next));

    this.router.post('/foto', this.#subirFoto.single('foto'), (req, res, next) =>
      this.#subirFotoPerfil(req, res, next));

    this.router.get('/foto', (req, res, next) =>
      this.#descargarFotoPerfil(req, res, next));

    this.router.delete('/foto', (req, res, next) =>
      this.#eliminarFotoPerfil(req, res, next));

    this.router.post(
      '/verificacion',
      this.#subirDocumentoIdentidad.single('documento'),
      (req, res, next) => this.#subirDocumentoVerificacion(req, res, next)
    );

    // Responde con mensajes claros a errores de formato o tamaño de Multer.
    this.router.use((error, req, res, next) => {
      if (error.estadoArchivo) {
        return res.status(error.estadoArchivo).json({ error: error.message });
      }
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          error: req.path === '/foto'
            ? 'La foto no puede superar 5 MB.'
            : req.path === '/verificacion'
              ? 'El documento de identidad no puede superar 5 MB.'
              : 'El CV no puede superar 5 MB.'
        });
      }
      if (error instanceof multer.MulterError) {
        return res.status(400).json({
          error: req.path === '/foto'
            ? 'No se pudo procesar la foto de perfil.'
            : 'No se pudo procesar el archivo PDF.'
        });
      }
      return next(error);
    });
  }

  async #subirCv(req, res, next) {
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

      const anterior = await this.#servicio.guardarCv(req.usuarioId, datos);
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

  async #descargarCv(req, res, next) {
    try {
      const cv = await this.#servicio.obtenerCv(req.usuarioId);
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

  async #descargarCvPublico(req, res, next) {
    try {
      const cv = await this.#servicio.obtenerCvPublico(req.params.usuarioId);
      const ruta = resolve(this.#raiz, cv.cv_ruta);
      const carpetaPermitida = resolve(this.#raiz, 'uploads', 'curriculums');

      if (dirname(ruta) !== carpetaPermitida) {
        return res.status(404).json({ error: 'CV no encontrado.' });
      }

      return res.download(ruta, basename(cv.cv_nombre || 'CV.pdf'), error => {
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

  async #eliminarCv(req, res, next) {
    try {
      const anterior = await this.#servicio.eliminarCv(req.usuarioId);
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

  async #subirFotoPerfil(req, res, next) {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Selecciona una foto de perfil.' });
      }

      const contenido = readFileSync(req.file.path);
      if (!this.#esImagenValida(contenido, req.file.mimetype)) {
        this.#limpiarSubida(req.file.path);
        return res.status(400).json({
          error: 'El archivo no contiene una imagen JPG, PNG o WebP válida.'
        });
      }

      const datos = {
        nombre: basename(req.file.originalname)
          .replace(/[\u0000-\u001f\u007f]/g, '')
          .slice(0, 255),
        ruta: `uploads/fotos-perfil/${req.file.filename}`,
        tipo: req.file.mimetype,
        tamano: req.file.size,
        actualizado_en: new Date().toISOString()
      };
      const anterior = await this.#servicio.guardarFotoPerfil(req.usuarioId, datos);
      if (anterior?.foto_ruta) {
        this.#eliminarArchivoGuardado(anterior.foto_ruta, 'fotos-perfil');
      }

      return res.status(200).json({
        mensaje: 'Foto de perfil guardada correctamente.',
        fotoPerfil: {
          nombre: datos.nombre,
          tipo: datos.tipo,
          tamano: datos.tamano,
          actualizado_en: datos.actualizado_en
        }
      });
    } catch (error) {
      if (req.file) this.#limpiarSubida(req.file.path);
      if (error.estado) {
        return res.status(error.estado).json({ error: error.message });
      }
      return next(error);
    }
  }

  async #descargarFotoPerfil(req, res, next) {
    try {
      const foto = await this.#servicio.obtenerFotoPerfil(req.usuarioId);
      const ruta = resolve(this.#raiz, foto.foto_ruta);
      const carpetaPermitida = resolve(this.#raiz, 'uploads', 'fotos-perfil');
      if (dirname(ruta) !== carpetaPermitida) {
        return res.status(404).json({ error: 'Foto de perfil no encontrada.' });
      }

      res.set('Content-Type', foto.foto_tipo);
      res.set('Cache-Control', 'private, no-store');
      return res.sendFile(ruta, error => {
        if (error && !res.headersSent) {
          return res.status(404).json({ error: 'Foto de perfil no encontrada.' });
        }
      });
    } catch (error) {
      if (error.estado) {
        return res.status(error.estado).json({ error: error.message });
      }
      return next(error);
    }
  }

  async #descargarFotoPerfilPublica(req, res, next) {
    try {
      const foto = await this.#servicio.obtenerFotoPerfilPublica(
        req.params.usuarioId
      );
      const ruta = resolve(this.#raiz, foto.foto_ruta);
      const carpetaPermitida = resolve(this.#raiz, 'uploads', 'fotos-perfil');
      if (dirname(ruta) !== carpetaPermitida) {
        return res.status(404).json({ error: 'Foto de perfil no encontrada.' });
      }

      res.set('Content-Type', foto.foto_tipo);
      res.set('Cache-Control', 'private, no-store');
      return res.sendFile(ruta, error => {
        if (error && !res.headersSent) {
          return res.status(404).json({ error: 'Foto de perfil no encontrada.' });
        }
      });
    } catch (error) {
      if (error.estado) {
        return res.status(error.estado).json({ error: error.message });
      }
      return next(error);
    }
  }

  async #eliminarFotoPerfil(req, res, next) {
    try {
      const anterior = await this.#servicio.eliminarFotoPerfil(req.usuarioId);
      if (anterior?.foto_ruta) {
        this.#eliminarArchivoGuardado(anterior.foto_ruta, 'fotos-perfil');
      }
      return res.status(200).json({
        mensaje: 'Foto de perfil eliminada correctamente.'
      });
    } catch (error) {
      if (error.estado) {
        return res.status(error.estado).json({ error: error.message });
      }
      return next(error);
    }
  }

  async #subirDocumentoVerificacion(req, res, next) {
    try {
      if (!req.file) {
        return res.status(400).json({
          error: 'Selecciona el PDF de verificación de identidad.'
        });
      }

      const inicio = readFileSync(req.file.path)
        .subarray(0, 1024)
        .toString('ascii');
      if (!inicio.startsWith('%PDF-')) {
        this.#limpiarSubida(req.file.path);
        return res.status(400).json({
          error: 'El archivo no contiene un PDF válido.'
        });
      }

      const datos = {
        nombre: basename(req.file.originalname)
          .replace(/[\u0000-\u001f\u007f]/g, '')
          .slice(0, 255),
        ruta: `uploads/verificacion-identidad/${req.file.filename}`,
        tipo: 'application/pdf',
        tamano: req.file.size,
        actualizado_en: new Date().toISOString()
      };
      const anterior = await this.#servicio.guardarDocumentoIdentidad(
        req.usuarioId,
        datos
      );
      if (anterior?.documento_identidad_ruta) {
        this.#eliminarArchivoGuardado(
          anterior.documento_identidad_ruta,
          'verificacion-identidad'
        );
      }

      return res.status(200).json({
        mensaje: 'Documento recibido. El perfil se marcó como verificado.',
        estado_verificacion: 'verificado',
        documentoIdentidad: {
          nombre: datos.nombre,
          tipo: datos.tipo,
          tamano: datos.tamano,
          actualizado_en: datos.actualizado_en
        }
      });
    } catch (error) {
      if (req.file) this.#limpiarSubida(req.file.path);
      if (error.estado) {
        return res.status(error.estado).json({ error: error.message });
      }
      return next(error);
    }
  }

  #esImagenValida(contenido, tipo) {
    if (tipo === 'image/jpeg') {
      return contenido.length >= 3 &&
        contenido[0] === 0xff &&
        contenido[1] === 0xd8 &&
        contenido[2] === 0xff;
    }
    if (tipo === 'image/png') {
      return contenido.subarray(0, 8).equals(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      );
    }
    return tipo === 'image/webp' &&
      contenido.subarray(0, 4).toString('ascii') === 'RIFF' &&
      contenido.subarray(8, 12).toString('ascii') === 'WEBP';
  }

  #limpiarSubida(ruta) {
    try {
      unlinkSync(ruta);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.error('No se pudo limpiar el archivo temporal:', error);
      }
    }
  }

  async #eliminarArchivoGuardado(rutaRelativa, subcarpeta) {
    const ruta = resolve(this.#raiz, rutaRelativa);
    const carpetaPermitida = resolve(this.#raiz, 'uploads', subcarpeta);
    if (dirname(ruta) !== carpetaPermitida) return;

    try {
      unlinkSync(ruta);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.error('No se pudo eliminar el archivo de perfil:', error);
      }
    }
  }

  // Ejecuta el caso de uso y responde. Los errores de negocio traen su "estado";
  // los inesperados pasan al manejador global de errores de server.js (500).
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
