// =====================================================================
// PerfilTrabajador.js — Perfil de trabajador: campos comunes + habilidades y experiencia.
// =====================================================================

import { Perfil } from './Perfil.js';

export class PerfilTrabajador extends Perfil {
  constructor({
    habilidades = null,
    experiencia = null,
    disponibilidad = null,
    cv_nombre = null,
    cv_ruta = null,
    cv_tipo = null,
    cv_tamano = null,
    cv_actualizado_en = null,
    ...comunes
  } = {}) {
    super(comunes);
    this.habilidades = habilidades;
    this.experiencia = experiencia;
    this.disponibilidad = disponibilidad;
    this.cv = cv_nombre ? {
      nombre: cv_nombre,
      ruta: cv_ruta,
      tipo: cv_tipo,
      tamano: cv_tamano,
      actualizado_en: cv_actualizado_en
    } : null;
  }

  rol() {
    return 'trabajador';
  }

  actualizar(datos) {
    super.actualizar(datos);
    this.habilidades = datos.habilidades.trim();
    this.experiencia = datos.experiencia.trim();
    if (Object.hasOwn(datos, 'disponibilidad')) {
      this.disponibilidad = datos.disponibilidad || null;
    }
  }

  aJSON() {
    return {
      ciudad: this.ciudad,
      habilidades: this.habilidades,
      experiencia: this.experiencia,
      genero: this.genero,
      edad: this.edad,
      disponibilidad: this.disponibilidad,
      cv: this.cv
    };
  }
}
