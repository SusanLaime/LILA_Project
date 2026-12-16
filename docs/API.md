# Contrato de la API y modelo de datos

> **Documento compartido.** Los cambios de rutas, campos o reglas deben acordarse con el
> equipo antes de implementarse.
>
> Este contrato permite que una persona tenga una cuenta con perfil de trabajador, empleador
> o ambos.

Todas las respuestas son JSON. Cuando algo falla, la respuesta tiene la forma:

```json
{ "error": "Mensaje claro para el usuario." }
```

---

## 1. Rutas

### `POST /api/registro`

Crea una cuenta única y activa uno o ambos perfiles.

**Envía:**
```json
{
  "nombre": "Ana Prueba",
  "ci": "1234567",
  "telefono": "70000001",
  "password": "clave-de-prueba",
  "consentimiento": true,
  "roles": ["trabajador", "empleador"]
}
```

`roles` debe ser una lista no vacía, sin duplicados; puede incluir `trabajador`, `empleador`
o ambos. Los perfiles seleccionados pertenecen a la misma cuenta y usan las mismas
credenciales.

| Estado | Cuándo | Respuesta |
|---|---|---|
| `201` | Cuenta creada | `{ "id": 1, "mensaje": "Cuenta creada correctamente." }` |
| `400` | Falta un dato o no cumple las reglas (sección 3) | `{ "error": "..." }` |
| `409` | El CI o el teléfono ya están registrados | `{ "error": "El CI o el teléfono ya están registrados." }` |

### `POST /api/login`

**Envía:**
```json
{ "ci": "1234567", "password": "clave-de-prueba" }
```

| Estado | Cuándo | Respuesta |
|---|---|---|
| `200` | Datos correctos | `{ "token": "...", "usuario": { "id": 1, "nombre": "Ana Prueba", "rol": "trabajador", "roles": ["trabajador", "empleador"] } }` |
| `400` | Falta el CI válido o la contraseña | `{ "error": "..." }` |
| `401` | Carnet o contraseña incorrectos | `{ "error": "Carnet o contraseña incorrectos." }` |

`roles` enumera los perfiles habilitados. `rol` indica el perfil inicial seleccionado y se
mantiene como dato de compatibilidad. El perfil activo es una preferencia de interfaz, no una
autorización.

### `GET /api/perfil`

Requiere el encabezado `Authorization` con el token JWT de sesión como credencial Bearer.
El parámetro opcional `rol` selecciona cuál perfil se devuelve en los campos superiores. Si
se omite o no pertenece a la cuenta, se usa su primer perfil habilitado.

| Estado | Cuándo | Respuesta |
|---|---|---|
| `200` | Sesión válida | Datos públicos de la cuenta, `roles`, `rol` activo y `perfiles` |
| `401` | Sin token o token inválido | `{ "error": "Debes iniciar sesión." }` |

Ejemplo de respuesta:
```json
{
  "id": 1,
  "nombre": "Ana Prueba",
  "telefono": "70000001",
  "correo": null,
  "estado_verificacion": "no_verificado",
  "rol": "trabajador",
  "roles": ["trabajador", "empleador"],
  "ciudad": "Cochabamba",
  "habilidades": "Ventas",
  "experiencia": "Dos años",
  "genero": "femenino",
  "edad": 25,
  "perfiles": {
    "trabajador": {
      "ciudad": "Cochabamba",
      "habilidades": "Ventas",
      "experiencia": "Dos años",
      "genero": "femenino",
      "edad": 25
    },
    "empleador": {
      "ciudad": "La Paz",
      "genero": "otro",
      "edad": 40
    }
  }
}
```

Nunca se devuelve `ci` ni `password_hash`.

### `POST /api/perfil/roles`

Requiere `Authorization` con el token JWT de sesión. Agrega un perfil a la cuenta autenticada;
no crea otro usuario ni solicita de nuevo CI, teléfono o contraseña.

**Envía:**
```json
{
  "rol": "empleador"
}
```

La operación es idempotente: si el perfil ya existe, devuelve los roles actuales sin duplicarlos.

| Estado | Cuándo | Respuesta |
|---|---|---|
| `200` | Perfil agregado o ya existente | `{ "mensaje": "...", "roles": ["trabajador", "empleador"] }` |
| `400` | Rol inválido | `{ "error": "..." }` |
| `401` | Sin sesión o usuario inexistente | `{ "error": "Debes iniciar sesión." }` |

### `PUT /api/perfil`

Requiere `Authorization` con el token JWT de sesión como credencial Bearer. `rol` identifica
el perfil que se actualiza y debe pertenecer a la cuenta.

**Envía:**
```json
{
  "rol": "trabajador",
  "ciudad": "Cochabamba",
  "habilidades": "Atención al cliente, ventas",
  "experiencia": "Dos años como vendedora",
  "profesion": "Asistente administrativa",
  "genero": "femenino",
  "edad": 25,
  "disponibilidad": "Tiempo completo",
  "correo": "ana@example.com"
}
```

`correo` es opcional, solo se puede editar en el perfil de trabajador y una cadena vacía lo
borra. `disponibilidad` también es opcional y acepta `Tiempo completo`, `Tiempo parcial`,
`Por proyecto` o `Por servicio`; se guarda únicamente en el perfil de trabajador. El perfil
del empleador no modifica estos datos del trabajador. `profesion` es opcional, admite hasta
80 caracteres y se guarda únicamente en el perfil de trabajador.

### Perfiles profesionales

Estas rutas requieren una sesión válida. Devuelven el perfil de trabajador cuando la cuenta
tiene ese rol; de lo contrario, muestran el perfil de empleador:

- `GET /api/perfil/publico/:usuarioId`: devuelve nombre, estado de verificación, profesión,
  ciudad, edad, habilidades, presentación y metadatos de foto/CV. No expone teléfono,
  correo, CI, documento de identidad ni rutas privadas. El parámetro opcional `rol` permite
  elegir el perfil `trabajador` o `empleador` cuando una cuenta tiene ambos; si se omite, se
  muestra el perfil de trabajador cuando existe.
- `GET /api/perfil/publico/:usuarioId/foto`: entrega la foto de perfil, si existe.
- `GET /api/perfil/publico/:usuarioId/cv`: descarga el CV de un trabajador, si existe. La
  descarga está disponible aunque el perfil no esté verificado; los perfiles de empleador
  no exponen CV.
- `GET /api/perfil/publico/:usuarioId/resenas`: lista las reseñas, el promedio, cantidad,
  `miResena`, `esPropio` y `puedeResenar` del usuario autenticado.
- `PUT /api/perfil/publico/:usuarioId/resenas`: publica o actualiza la reseña del usuario
  autenticado. Recibe `{ "calificacion": 5, "comentario": "..." }`. La calificación debe
  ser un entero de 1 a 5 y el comentario obligatorio, de hasta 1000 caracteres. Solo se
  permite una reseña por autor y perfil; una actualización conserva esa reseña.

Ambas rutas de reseñas requieren sesión. Solo usuarios con identidad verificada pueden
publicar; no es posible reseñar el propio perfil. Las reseñas recibidas aparecen en el
perfil público y en “Calificaciones” del panel propio.

Los perfiles profesionales son visibles para cualquier persona con sesión iniciada en LILA.

### Foto de perfil

Las rutas de foto requieren sesión y están disponibles para cuentas con perfil trabajador,
empleador o ambos:

- `POST /api/perfil/foto`: recibe `foto` como formulario multipart; acepta JPG, PNG o WebP de
  hasta 5 MB. Reemplaza la foto anterior.
- `GET /api/perfil/foto`: entrega la foto de la cuenta autenticada.
- `DELETE /api/perfil/foto`: elimina la foto y restablece el icono predeterminado.

El archivo se almacena en `uploads/fotos-perfil/`; SQLite guarda solo su ruta y metadatos en
las columnas `foto_*` de `usuarios`.

### Verificación de identidad

La ruta requiere sesión y está disponible para cuentas con perfil trabajador, empleador o
ambos:

- `POST /api/perfil/verificacion`: recibe `documento` como formulario multipart; acepta solo
  PDF de hasta 5 MB. Se espera un documento de dos hojas: en la primera, el frente y reverso
  del carnet de identidad; en la segunda, una foto de la persona sosteniendo el carnet.
- Al guardarse el documento, el estado de verificación cambia automáticamente a
  `verificado`. El perfil incluye los metadatos del documento, pero nunca su ruta privada.

El PDF se almacena de forma privada en `uploads/verificacion-identidad/`; SQLite guarda su
ruta y metadatos en las columnas `documento_identidad_*` de `usuarios`. La subida reemplaza
el archivo anterior.

| Estado | Cuándo | Respuesta |
|---|---|---|
| `200` | Perfil guardado | Perfil actualizado, con el mismo formato de `GET` |
| `400` | Datos no válidos | `{ "error": "..." }` |
| `401` | Sin sesión | `{ "error": "Debes iniciar sesión." }` |
| `403` | La cuenta no tiene ese perfil | `{ "error": "No tienes activo ese perfil." }` |

Cada operación protegida que requiera un perfil (por ejemplo, publicar una oferta o postular)
debe comprobar en el servidor que la cuenta tiene el rol necesario. No se debe confiar en un
rol enviado solamente por el frontend.

### `GET /api/ofertas`

Devuelve las ofertas activas. No requiere sesión.
Cada elemento incluye `id`, `titulo`, `ubicacion`, `modalidad`, `tipoEmpleo`, `categoria`,
`pago`, `descripcion`, `estado`, `creadaEn` y el nombre público del empleador.

### Favoritos de ofertas

Las siguientes rutas requieren sesión y perfil de trabajador:

- `GET /api/ofertas/favoritas`: devuelve un arreglo con los identificadores de las ofertas guardadas.
- `POST /api/ofertas/:id/favorita`: guarda una oferta activa como favorita; repetir la petición no duplica el registro.
- `DELETE /api/ofertas/:id/favorita`: elimina la oferta de favoritos.

Los favoritos se persisten en SQLite en `ofertas_favoritas`, vinculados al trabajador y a la oferta. Se eliminan automáticamente si se borra alguno de esos registros.

### `POST /api/ofertas`

Requiere sesión y perfil de empleador. Crea una oferta propiedad de la cuenta autenticada.

**Envía:**
```json
{
  "titulo": "Asistente de ventas",
  "ubicacion": "Cochabamba",
  "modalidad": "Tiempo completo",
  "tipoEmpleo": "formal",
  "categoria": "ventas",
  "pago": "Bs. 2500 al mes",
  "descripcion": "Atención al cliente y organización de productos."
}
```

Devuelve `201` con la oferta creada. `GET /api/ofertas/mias` también incluye
`cantidadPostulaciones`.

### `GET /api/ofertas/mias`

Requiere sesión y perfil de empleador. Devuelve las ofertas propias con
`cantidadPostulaciones`.

### `PATCH /api/ofertas/:id/estado`

Requiere sesión y propiedad de la oferta. Recibe `{ "estado": "active" }` o
`{ "estado": "paused" }`.

### `POST /api/ofertas/:id/postulaciones`

Requiere sesión, rol trabajador, perfil completo y oferta activa. El servidor obtiene el ID
del trabajador desde la sesión; no acepta un ID de usuario desde el navegador.
Para este flujo, perfil completo significa que el perfil de trabajador tiene ciudad,
habilidades, experiencia, género y una edad válida. El CV no forma parte de este requisito.

| Estado | Cuándo |
|---|---|
| `201` | Postulación creada |
| `401` | Sin sesión |
| `403` | La cuenta no tiene rol trabajador o intenta postularse a una oferta propia |
| `404` | Oferta inexistente |
| `409` | Perfil incompleto, oferta pausada o postulación duplicada |

La respuesta contiene la postulación con estado `recibida`.

### `GET /api/postulaciones/mias`

Requiere sesión y rol trabajador. Lista las postulaciones propias y el estado actual.

### `DELETE /api/postulaciones/:id`

Requiere sesión y propiedad de la postulación. La marca como `retirada` para conservar el
historial. Una postulación retirada se puede volver a enviar; se reactiva como `recibida`.

### `GET /api/ofertas/:id/postulaciones`

Requiere sesión y que la oferta pertenezca a la cuenta con rol empleador. Devuelve nombre y
datos laborales básicos, teléfono y correo (si se registró) del trabajador. No devuelve CI.
Estos datos solo se incluyen para el empleador propietario; nunca se exponen en la lista
pública de ofertas ni en las postulaciones del propio trabajador.

### `PATCH /api/postulaciones/:id/estado`

Requiere sesión y que la postulación corresponda a una oferta propia. El empleador puede
usar `recibida`, `en_revision`, `aceptada` o `rechazada`. No puede modificar una postulación
que el trabajador retiró.

---

## 2. Modelo de datos

### Tabla `usuarios`

Guarda la identidad y las credenciales de una persona: `id`, `nombre`, `ci`, `telefono`,
`correo` (opcional),
`password_hash`, `estado_verificacion`, `consentimiento_fecha` y `creado_en`. El CI y el
teléfono son únicos; la contraseña se almacena como hash bcrypt.

Por compatibilidad con el esquema anterior, `usuarios.rol`, `ciudad`, `habilidades`,
`experiencia`, `genero` y `edad` se conservan temporalmente. `usuarios.rol` se usa solo para
guardar el rol inicial y migrar cuentas antiguas. Los permisos actuales se consultan desde
`usuario_roles`, que es la fuente de verdad para saber si una cuenta es trabajadora,
empleadora o ambas.

### Tabla `usuario_roles`

Una fila por perfil habilitado, con clave primaria compuesta (`usuario_id`, `rol`).
`usuario_id` referencia `usuarios.id`; `rol` solo acepta `trabajador` o `empleador`.

### Tablas `perfiles_trabajador` y `perfiles_empleador`

Cada perfil se relaciona con `usuarios.id` mediante `usuario_id`, que es clave primaria y
foránea. El perfil de trabajador contiene `ciudad`, `habilidades`, `experiencia`, `genero` y
`edad`. El de empleador contiene `ciudad`, `genero` y `edad`. La cuenta puede tener uno o los
dos perfiles.

Al iniciar la aplicación, la migración convierte el rol y los datos de perfil existentes en
filas de estas tablas. No elimina las columnas antiguas.

### Tabla `ofertas`

Cada oferta pertenece a `empleador_id`, referencia una cuenta existente y guarda título,
ubicación, modalidad, tipo, categoría, pago, descripción, estado y fecha de creación. Los
estados de oferta son `active` y `paused`.

### Tabla `postulaciones`
Relaciona una oferta con un trabajador mediante `oferta_id` y `trabajador_id`. La pareja es
única. Los estados de gestión son `recibida`, `en_revision`, `aceptada` y `rechazada`;
`retirada` se usa cuando el trabajador cancela su postulación.

### Tabla `resenas`
Guarda una calificación de 1 a 5 y un comentario de hasta 1000 caracteres entre dos usuarios.
La pareja `autor_id` y `destinatario_id` es única, por lo que la persona autora puede editar
su reseña sin duplicarla. No se permiten reseñas al propio perfil.

---

## 3. Reglas de validación

| Campo | Regla |
|---|---|
| `nombre` | Obligatorio, entre 3 y 100 caracteres |
| `ci` | Obligatorio, solo números, entre 5 y 10 dígitos |
| `telefono` | Obligatorio, 8 dígitos, empieza con 6 o 7 |
| `correo` | Opcional en el perfil de trabajador, máximo 254 caracteres y formato de correo válido |
| `password` | Obligatoria, mínimo 8 caracteres |
| `consentimiento` | Debe ser `true` |
| `roles` | Lista no vacía, sin duplicados; cada elemento debe ser `trabajador` o `empleador` |
| `ciudad` | Texto de máximo 60 caracteres |
| `habilidades` | Texto de máximo 300 caracteres (perfil de trabajador) |
| `experiencia` | Texto de máximo 1000 caracteres (perfil de trabajador) |
| `genero` | `masculino`, `femenino` u `otro` |
| `edad` | Número entero entre 18 y 100 |

---

## 4. Sesión del navegador

- El token se guarda en `localStorage` con la clave `lila_token`.
- El perfil activo se elige entre los `roles` recibidos del servidor y puede guardarse como
  preferencia de interfaz; nunca sustituye la autorización del backend.
- Las pantallas llaman al servidor con `pedirApi()` de `frontend/assets/js/api.js`.
