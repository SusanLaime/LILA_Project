# Diagrama de flujo de LILA

Flujo implementado de registro, inicio de sesión, perfiles, ofertas y postulaciones.

```mermaid
flowchart TD
    A([Inicio]) --> B{Acción del usuario}

    subgraph Frontend
        B -->|Crear cuenta| R1["PaginaRegistro<br/>Template Method"]
        B -->|Iniciar sesión| L1["PaginaLogin<br/>Template Method"]
        B -->|Ver o editar perfil| P1["PaginaPerfil<br/>Template Method"]
        R1 --> R2["ClienteApi / pedirApi<br/>Facade"]
        L1 --> L2["ClienteApi / pedirApi<br/>Facade"]
        P1 --> P2["ClienteApi añade token Bearer<br/>Facade"]
        B -->|Buscar ofertas| OF1["Página de ofertas del trabajador"]
        B -->|Publicar y administrar ofertas| OFE1["Panel del empleador"]
        B -->|Revisar solicitudes| AP1["Mis postulaciones / postulantes"]
        OF1 --> OF2["GET ofertas y POST postulación"]
        OFE1 --> OF2
        AP1 --> AP2["GET propias, DELETE retiro<br/>PATCH estado"]
    end

    subgraph Backend
        W["server.js: raíz de composición<br/>Inyección de dependencias"]

        R2 --> R3[POST /api/registro]
        R3 --> R4[RegistroController]
        R4 --> R5[ServicioAuth: valida datos]
        R5 --> R6{¿Datos válidos?}
        R6 -->|No| R7[Respuesta 400]
        R6 -->|Sí| R8{¿CI o teléfono duplicado?}
        R8 -->|Sí| R9[Respuesta 409]
        R8 -->|No| R10["HasheadorBcrypt<br/>Adapter"]
        R10 --> R11[Crear Usuario y perfiles]
        R11 --> R12["RepositorioUsuariosSqlite<br/>Repository"]
        R12 --> DB[(SQLite)]
        DB --> R13[Respuesta 201]
        R13 --> R14[Frontend dirige a inicio de sesión]

        L2 --> L3[POST /api/login]
        L3 --> L4[LoginController]
        L4 --> L5[ServicioAuth: valida y busca cuenta]
        L5 --> L6[Comparar contraseña con hash]
        L6 --> L7{¿Credenciales correctas?}
        L7 -->|No| L8[Respuesta 401]
        L7 -->|Sí| L9["TokensJwt crea token<br/>Adapter"]
        L9 --> L10[Devolver token y roles]
        L10 --> L11["Sesion guarda token<br/>Adapter; elige página de inicio"]

        P2 --> P3[GET /api/perfil, PUT /api/perfil o POST /api/perfil/roles]
        P3 --> P4["MiddlewareSesion verifica token<br/>Chain of Responsibility"]
        P4 --> P5{¿Token válido?}
        P5 -->|No| P6[Respuesta 401]
        P5 -->|Sí| P7[PerfilController]
        P7 --> P8[ServicioPerfil]
        P8 --> P9{Operación}
        P9 -->|Consultar| P10[Buscar usuario y perfil]
        P9 -->|Actualizar| P11[Validar datos y comprobar rol]
        P11 --> P12["Perfil actualiza sus campos<br/>polimorfismo"]
        P9 -->|Agregar rol| P13[Crear perfil faltante]
        P12 --> P14["RepositorioUsuariosSqlite<br/>Repository"]
        P13 --> P14
        P10 --> P15[Preparar respuesta del perfil]
        P14 --> DB
        DB --> P15
        P15 --> P16[JSON de respuesta]

        OF2 --> OF3["OfertasController / PostulacionesController"]
        OF3 --> OF4["ServicioOfertas / ServicioPostulaciones"]
        OF4 --> OF5{Validar rol, perfil completo,<br/>estado y propiedad}
        OF5 --> OF6["RepositorioOfertasSqlite /<br/>RepositorioPostulacionesSqlite"]
        OF6 --> DB
        OF5 -->|Error| OF7[Respuesta 4xx]
        OF6 --> OF8[JSON de respuesta]

        W -. "inyecta dependencias" .-> R5
        W -. "inyecta dependencias" .-> P8
        W -. "inyecta dependencias" .-> P4
        W -. "inyecta dependencias" .-> OF4
    end

    P16 --> P17[Frontend muestra o refresca el perfil]

```

> Las flechas punteadas indican inyección/configuración de dependencias; no representan una petición del usuario.
