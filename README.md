
# LILA — Librería Laboral

Plataforma web que conecta a personas que buscan trabajo con empleadores en Bolivia.

## Índice

1. [¿Qué es LILA?](#qué-es-lila)
2. [Tecnologías](#tecnologías)
3. [Cómo ejecutarlo](#cómo-ejecutarlo)
4. [Despliegue y acceso público](#despliegue-y-acceso-público)
5. [Funcionalidades pendientes](#funcionalidades-pendientes)
6. [Estructura del proyecto](#estructura-del-proyecto)
7. [Arquitectura](#arquitectura)
8. [Diseño orientado a objetos](#diseño-orientado-a-objetos)
9. [Patrones de diseño](#patrones-de-diseño)
10. [Equipo](#equipo)
11. [Licencia](#licencia)

## ¿Qué es LILA?

**LILA conecta, de forma ágil, simple y confiable, a personas que buscan trabajo con empleadores que necesitan talento en Bolivia.**

- Reúne en un solo lugar trabajos formales, informales, temporales, por proyecto o por servicio, que hoy están dispersos en grupos y canales informales.
- Una misma cuenta puede ser **trabajador**, **empleador** o ambos.
- Las contraseñas se almacenan mediante hash y el sistema utiliza sesiones seguras y perfiles propios para cada rol.
- El sistema cubre: **registro → inicio de sesión → perfil → ofertas → postulaciones**.
- Los trabajadores con perfil completo pueden postularse y retirar sus postulaciones; los empleadores administran sus propias ofertas y revisan sus postulantes.

## Tecnologías

- **Backend:** Node.js 22.13 o superior (ES Modules) con Express 5. Versiones del entorno comprobado: Node.js 26.13.0 y npm 11.20.0.
- **Bases de datos:** SQLite con `node:sqlite` (versión comprobada: 3.54.0, incluida en Node.js) o Azure SQL mediante `mssql` (^12.8.4).
- **Dependencias de la aplicación:** `express` (^5.3.0), `bcryptjs` (^3.0.3), `jsonwebtoken` (^9.0.3), `mssql` (^12.8.4) y `multer` (^2.5.0).
- **Pruebas de navegador:** `playwright-core` (^1.49.1); `node:test` viene incluido en Node.js.
- **Frontend:** HTML, CSS y JavaScript sin frameworks, organizado en clases.

## Cómo ejecutarlo

### Prerrequisitos

- [Node.js](https://nodejs.org/) **22.13 o superior** (incluye npm).
- Git.
- Chrome o Edge instalado (solo para `npm run test:e2e`).

### Instalación

```bash
git clone https://github.com/SusanLaime/LILA_Project.git
cd LILA_Project
npm install
```

El repositorio incluye `package-lock.json` para instalar las versiones bloqueadas de las dependencias.

### Variables de entorno

Crea un archivo `.env` en la raíz del proyecto. Para generar una clave aleatoria para `JWT_SECRET`, ejecuta:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

#### Ejecución local con SQLite

Deja `DB_SERVER` sin configurar para usar SQLite local. Copia el resultado generado como valor de `JWT_SECRET`:

```dotenv
PORT=3000
DB_PATH=database/lila.db
JWT_SECRET=REEMPLAZA_POR_LA_CLAVE_ALEATORIA_GENERADA
```

`JWT_SECRET` es obligatoria. `PORT` (por defecto `3000`) y `DB_PATH` (por defecto `database/lila.db`) son opcionales. La base SQLite y sus tablas se crean al iniciar la aplicación.

#### Conexión a Azure SQL

Si configuras `DB_SERVER`, la aplicación usa Azure SQL en lugar de SQLite. En `.env`, configura las cuatro variables siguientes con los valores de tu servidor y añade también `JWT_SECRET`:

```dotenv
DB_SERVER=tu-servidor.database.windows.net
DB_NAME=nombre_de_la_base
DB_USER=usuario_de_la_base
DB_PASSWORD=tu_contraseña
JWT_SECRET=REEMPLAZA_POR_LA_CLAVE_ALEATORIA_GENERADA
```

No publiques ni compartas `JWT_SECRET` ni las credenciales de Azure SQL. El archivo `.env` está excluido del repositorio. Al usar Azure SQL, `DB_PATH` no se utiliza.

Para conectarte a Azure SQL necesitas acceso a un servidor y base de datos configurados, y que sus reglas de red permitan la conexión desde tu equipo. Si no tienes esas credenciales, deja `DB_SERVER` sin configurar y usa SQLite local.

### Datos de prueba

El repositorio no incluye credenciales de demostración: `database/seed.sql` no inserta usuarios. Con una base SQLite nueva, crea una cuenta con datos ficticios desde la opción de registro. Si usas Azure SQL, las cuentas existentes dependen de esa base de datos; no se proporcionan aquí credenciales para ellas.

### Inicio y comprobación

Para iniciar la aplicación, ejecuta:

```bash
npm start
```

Cuando aparezca `Servidor LILA funcionando en http://localhost:3000`, abre esa dirección en el navegador; debe mostrarse la página de inicio.

También puedes verificar la suite automatizada con:

```bash
npm test
```

Para desarrollo, `npm run dev` reinicia el servidor cuando guardas cambios.

```bash
npm run dev
```

Para ejecutar las pruebas de navegador:

```bash
npm run test:e2e
```

Este último comando requiere Chrome o Edge.

### Limpieza

Detén el servidor con `Ctrl+C` en la terminal donde ejecutaste `npm start`. Si usaste SQLite y solo quieres borrar datos de prueba, elimina `database/lila.db` después de detener el servidor:

```bash
node -e "require('node:fs').rmSync('database/lila.db', { force: true })"
```

La base se creará de nuevo al siguiente inicio. Esta acción borra todos los datos guardados en ese archivo. Si `DB_PATH` apunta a otro archivo, elimina ese archivo en su lugar.

Si usaste Azure SQL, los datos están en la base remota y no se borran eliminando archivos locales. Elimina únicamente los registros de prueba desde las herramientas de Azure o con autorización del administrador de esa base.

## Despliegue y acceso público

La aplicación LILA se encuentra desplegada en Microsoft Azure, lo que permite acceder al sistema mediante Internet sin necesidad de ejecutar el proyecto localmente.

**Enlace de acceso:**

https://lila-web-hffvd8g4cvbheshg.brazilsouth-01.azurewebsites.net/

El despliegue fue realizado como parte del trabajo colaborativo del equipo. La configuración específica utilizada para su publicación depende del entorno de Azure configurado para el proyecto.

Para comprobar el funcionamiento de la versión publicada, se puede acceder al enlace y verificar que la aplicación carga correctamente y permite realizar las operaciones disponibles.

Para la ejecución local, consultar los pasos de instalación y configuración de este documento.

## Funcionalidades pendientes

Aunque el sistema cuenta con las funcionalidades principales para conectar trabajadores y empleadores, quedaron fuera del alcance de la versión actual las siguientes mejoras:

- **Estadísticas avanzadas:** incorporar información y métricas más completas sobre las ofertas, postulaciones y actividad de los usuarios.
- **Recuperación de contraseñas:** implementar un mecanismo para que los usuarios puedan recuperar el acceso a sus cuentas.
- **Verificación de documentos de identidad:** integrar una API que permita verificar los documentos de identidad de los usuarios.

Estas funcionalidades se consideran mejoras futuras y no forman parte de la versión actualmente desplegada.

## Estructura del proyecto

```text
LILA_Project/
├── backend/
│   ├── contratos/
│   ├── controladores/
│   ├── dominio/
│   ├── infraestructura/
│   ├── servicios/
│   ├── db.js
│   ├── seguridad.js
│   ├── server.js
│   └── validacion.js
├── database/
├── docs/
├── frontend/
│   ├── assets/
│   ├── auth/
│   ├── components/
│   ├── images/
│   └── website/
├── tests/
└── README.md
```

- **backend/**: el servidor que recibe las peticiones, aplica las reglas del negocio y guarda los datos.
- **database/**: el esquema SQL y la semilla; la base SQLite local se crea al iniciar.
- **docs/**: la documentación del proyecto.
- **frontend/**: las pantallas, estilos y lógica que el usuario ve y usa en el navegador.
- **tests/**: las pruebas automáticas que revisan que todo funcione.
- **README.md**: este documento, con el resumen del proyecto.

En la raíz también hay archivos secundarios. `package.json` define los comandos (`npm start`, `npm test`) y las librerías que usa la aplicación. `package-lock.json` guarda la versión exacta de cada librería para que todo el equipo instale lo mismo. `.gitignore` indica qué archivos no se suben al repositorio, y `LICENSE` contiene la licencia del proyecto.

## Arquitectura

LILA combina cuatro ideas de arquitectura, y cada una responde a una pregunta distinta:

- **¿Cómo se despliega? Monolítica modular.** Todo el sistema funciona como una sola aplicación y usa SQLite local o Azure SQL según la configuración. Es más simple de construir, probar y poner en marcha que varios servicios separados. Por dentro, el código está dividido en módulos con responsabilidades claras, lo que permite repartir el trabajo entre el equipo.
- **¿Cómo se comunican sus partes? Cliente-servidor con API REST.** El navegador (cliente) pide información y el servidor la procesa y responde. Cada recurso tiene una dirección, cada acción usa un método HTTP y los datos viajan en formato JSON. Toda la lógica sensible se ejecuta en el servidor, porque lo que envía el cliente no se considera confiable.
- **¿Cómo se ordena el código? Tres capas.** La **presentación** muestra la información y recibe las acciones del usuario. La **aplicación** contiene las reglas del negocio. Los **datos** guardan y recuperan la información. Cada capa solo conversa con la de al lado.
- **¿Cómo se separan responsabilidades? MVC.** La **Vista** es lo que el usuario ve, el **Controlador** recibe sus acciones y decide qué hacer, y el **Modelo** representa los datos y sus reglas. Así, cambiar el diseño de una pantalla no obliga a cambiar la lógica, y al revés.

Además, el sistema aplica **inversión de dependencias**: las reglas del negocio no dependen de herramientas concretas (la base de datos, la librería de hash o la de tokens), sino de **contratos** que esas herramientas cumplen. Si mañana se cambia una tecnología, las reglas no se tocan.

## Diseño orientado a objetos

El sistema está modelado con **programación orientada a objetos**, siguiendo cuatro principios:

- **Una responsabilidad por clase:** cada clase tiene un solo motivo para cambiar. La que atiende peticiones no guarda datos, y la que guarda datos no decide reglas.
- **Herencia y polimorfismo:** los perfiles de trabajador y de empleador comparten una base común y cada uno agrega lo suyo. El resto del sistema los trata igual, sin preguntar de qué tipo son. Lo mismo ocurre con las páginas del navegador.
- **Composición:** un usuario está formado por uno o dos perfiles. Un perfil no existe sin su usuario.
- **Abstracción:** las partes del sistema se comunican mediante contratos (interfaces), no mediante detalles técnicos. Así, cada pieza puede cambiarse o probarse por separado.

El diagrama de clases se preparó antes del incremento de ofertas y postulaciones; las marcas «futuro» pueden no reflejar el código actual. El contrato vigente está en [docs/API.md](docs/API.md) y el flujo en [docs/diagrama-flujo.md](docs/diagrama-flujo.md).

## Patrones de diseño

LILA aplica 12 patrones y técnicas de diseño que se detallan a continuación:

### Patrones de arquitectura

1. **Repository:** los repositorios SQLite y Azure encapsulan el acceso a usuarios, ofertas, postulaciones y reseñas; los servicios trabajan con ellos sin depender del motor concreto.
2. **Inyección de dependencias:** `server.js` crea todas las piezas concretas y se las pasa a cada clase por su constructor, en vez de que cada una las cree.

### Principios de orientación a objetos

3. **Herencia:** `PerfilTrabajador` y `PerfilEmpleador` heredan de la clase abstracta `Perfil`, y las páginas del navegador heredan de `Pagina`.
4. **Polimorfismo:** `ServicioPerfil` llama a `actualizar(datos)` sobre cualquier perfil y cada tipo decide qué campos cambiar.
5. **Composición:** un `Usuario` contiene uno o dos perfiles (uno por rol), así una persona puede ser trabajador y empleador con una sola cuenta.

### Patrones clásicos

6. **Adapter:** `HasheadorBcrypt` y `TokensJwt` adaptan las funciones de `seguridad.js` a los contratos del sistema, y `Sesion` y `ClienteApi` hacen lo mismo en el navegador.
7. **Strategy:** `ServicioAuth` usa los contratos `Hasheador` y `Tokens`, hoy con una sola implementación cada uno (bcrypt y JWT), que podría cambiarse sin tocar las reglas del negocio.
8. **Template Method:** `Pagina.iniciar()` define cómo arranca toda página y cada página hija solo completa `alCargar()`.
9. **Facade:** `ClienteApi` ofrece a las páginas `get`, `post` y `put`, y oculta el token, el formato JSON y el manejo de errores de conexión.
10. **Chain of Responsibility:** en `/api/perfil`, el middleware de Express `MiddlewareSesion` revisa el token y corta con 401 o deja pasar la petición al controlador.
11. **Conexión compartida:** en modo SQLite, `db.js` comparte una conexión; en modo Azure SQL, `db_azure.js` crea un pool compartido por los repositorios.
12. **Observer:** las páginas se suscriben con `addEventListener` a los eventos del navegador (clics, envíos, cambios) y reaccionan cuando ocurren.

## Equipo

- Natalia Arze Torrez
- Susan Laime Lucero
- Sara Revollo Mérida
- Joaquin Peredo

## Licencia

Este proyecto se distribuye bajo la licencia Apache 2.0. Consulta el archivo [LICENSE](LICENSE).
