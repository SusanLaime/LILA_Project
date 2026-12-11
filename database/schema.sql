-- =====================================================================
-- Natalia Arze — Base de datos
-- schema.sql — Define las tablas de la base de datos (cuentas, roles y perfiles). db.js lo ejecuta al arrancar y solo crea las tablas que faltan.
-- =====================================================================
--
-- Cuentas de usuario: datos de acceso e identidad.
-- El CI y el teléfono son UNIQUE: no puede haber dos cuentas con el mismo (CA-02).
-- La contraseña se guarda solo como hash, nunca en texto plano.
-- Las columnas ciudad, habilidades, experiencia, género y edad son antiguas:
-- ahora esos datos viven en perfiles_trabajador y perfiles_empleador.
CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    ci TEXT NOT NULL UNIQUE,
    telefono TEXT NOT NULL UNIQUE,
    correo TEXT,
    password_hash TEXT NOT NULL,
    rol TEXT NOT NULL
        CHECK (rol IN ('trabajador', 'empleador')),
    ciudad TEXT,
    habilidades TEXT,
    experiencia TEXT,
    genero TEXT,
    edad INTEGER,
    estado_verificacion TEXT NOT NULL
        DEFAULT 'no_verificado',
    consentimiento_fecha TEXT NOT NULL,
    creado_en TEXT NOT NULL
        DEFAULT CURRENT_TIMESTAMP,
    foto_nombre TEXT,
    foto_ruta TEXT,
    foto_tipo TEXT,
    foto_tamano INTEGER,
    foto_actualizado_en TEXT,
    documento_identidad_nombre TEXT,
    documento_identidad_ruta TEXT,
    documento_identidad_tipo TEXT,
    documento_identidad_tamano INTEGER,
    documento_identidad_actualizado_en TEXT
);

-- usuarios.rol se conserva temporalmente para compatibilidad y referencia al rol inicial.
-- usuario_roles es la fuente de verdad para los permisos de perfil.
-- Roles de cada cuenta: una fila por rol. Una misma cuenta puede ser
-- trabajador y empleador (dos filas). No se puede repetir el mismo rol.
-- Si se borra el usuario, se borran también sus roles (ON DELETE CASCADE).
CREATE TABLE IF NOT EXISTS usuario_roles (
    usuario_id INTEGER NOT NULL
        REFERENCES usuarios(id) ON DELETE CASCADE,
    rol TEXT NOT NULL
        CHECK (rol IN ('trabajador', 'empleador')),
    PRIMARY KEY (usuario_id, rol)
);

-- Perfil de trabajador: una fila por usuario que tiene el rol trabajador.
-- Guarda ciudad, profesión, habilidades, experiencia, género, edad y disponibilidad laboral.
CREATE TABLE IF NOT EXISTS perfiles_trabajador (
    usuario_id INTEGER PRIMARY KEY
        REFERENCES usuarios(id) ON DELETE CASCADE,
    ciudad TEXT,
    profesion TEXT,
    habilidades TEXT,
    experiencia TEXT,
    genero TEXT,
    edad INTEGER,
    disponibilidad TEXT
        CHECK (
            disponibilidad IS NULL OR
            disponibilidad IN (
                'Tiempo completo',
                'Tiempo parcial',
                'Por proyecto',
                'Por servicio'
            )
        ),
    cv_nombre TEXT,
    cv_ruta TEXT,
    cv_tipo TEXT,
    cv_tamano INTEGER,
    cv_actualizado_en TEXT
);

-- Perfil de empleador: una fila por usuario que tiene el rol empleador.
-- Solo guarda ciudad, género y edad (no tiene habilidades ni experiencia).
CREATE TABLE IF NOT EXISTS perfiles_empleador (
    usuario_id INTEGER PRIMARY KEY
        REFERENCES usuarios(id) ON DELETE CASCADE,
    ciudad TEXT,
    genero TEXT,
    edad INTEGER
);

-- Ofertas persistidas, propiedad de la cuenta empleadora que las publica.
CREATE TABLE IF NOT EXISTS ofertas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    empleador_id INTEGER NOT NULL
        REFERENCES usuarios(id) ON DELETE CASCADE,
    titulo TEXT NOT NULL,
    ubicacion TEXT NOT NULL,
    modalidad TEXT NOT NULL,
    tipo_empleo TEXT NOT NULL
        CHECK (tipo_empleo IN ('formal', 'no-formal')),
    categoria TEXT NOT NULL
        CHECK (categoria IN ('gastronomia', 'marketing', 'eventos', 'ventas', 'otros')),
    pago TEXT NOT NULL,
    descripcion TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'active'
        CHECK (estado IN ('active', 'paused')),
    creada_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ofertas_estado_creada
    ON ofertas (estado, creada_en DESC);

CREATE INDEX IF NOT EXISTS idx_ofertas_empleador
    ON ofertas (empleador_id, creada_en DESC);

-- Una postulación por persona y oferta. "retirada" conserva el historial,
-- pero permite postularse de nuevo mediante una nueva transición a "recibida".
CREATE TABLE IF NOT EXISTS postulaciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    oferta_id INTEGER NOT NULL
        REFERENCES ofertas(id) ON DELETE CASCADE,
    trabajador_id INTEGER NOT NULL
        REFERENCES usuarios(id) ON DELETE CASCADE,
    estado TEXT NOT NULL DEFAULT 'recibida'
        CHECK (estado IN ('recibida', 'en_revision', 'aceptada', 'rechazada', 'retirada')),
    creada_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizada_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (oferta_id, trabajador_id)
);

CREATE INDEX IF NOT EXISTS idx_postulaciones_trabajador
    ON postulaciones (trabajador_id, creada_en DESC);

CREATE INDEX IF NOT EXISTS idx_postulaciones_oferta
    ON postulaciones (oferta_id, creada_en DESC);

-- Favoritos guardados por cada trabajador; se eliminan al borrar la cuenta
-- o la oferta, y no se permiten duplicados.
CREATE TABLE IF NOT EXISTS ofertas_favoritas (
    trabajador_id INTEGER NOT NULL
        REFERENCES usuarios(id) ON DELETE CASCADE,
    oferta_id INTEGER NOT NULL
        REFERENCES ofertas(id) ON DELETE CASCADE,
    guardada_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (trabajador_id, oferta_id)
);

CREATE INDEX IF NOT EXISTS idx_ofertas_favoritas_trabajador
    ON ofertas_favoritas (trabajador_id, guardada_en DESC);

-- Una reseña por autor y perfil; la misma persona puede editar su reseña.
CREATE TABLE IF NOT EXISTS resenas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    autor_id INTEGER NOT NULL
        REFERENCES usuarios(id) ON DELETE CASCADE,
    destinatario_id INTEGER NOT NULL
        REFERENCES usuarios(id) ON DELETE CASCADE,
    calificacion INTEGER NOT NULL
        CHECK (calificacion BETWEEN 1 AND 5),
    comentario TEXT NOT NULL
        CHECK (length(trim(comentario)) BETWEEN 1 AND 1000),
    creada_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizada_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (autor_id <> destinatario_id),
    UNIQUE (autor_id, destinatario_id)
);

CREATE INDEX IF NOT EXISTS idx_resenas_destinatario_fecha
    ON resenas (destinatario_id, creada_en DESC, id DESC);
