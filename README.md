# tr-adopciones-m3

Proyecto Ingenieria de Software TI3043/D-IEI-N4-P2-C2(E-F)/D

Repositorio del Grupo 3 Modulo 3 sobre el Sistema municipal de tenencia responsable de mascotas

## Stack utilizado

- **Runtime:** Node.js 22+ (ESM) con `npm`

- **Framework:** Express

- **Base de datos:** MongoDB (`tr_adopciones`, colección `postulaciones`, con *replica set* o clúster de Atlas para transacciones)

- **Integraciones:** Servicio de Núcleo (autenticación, sesión activa y prohibición de tenencia) y Servicio de Registro / M1 (animales disponibles, estado y microchip)

- **Pruebas automatizadas:** Suite de pruebas con `npm test`



# Portal de Adopciones Municipales (`tr-adopciones-m3`)

Módulo web para la gestión integral de adopciones municipales de animales de compañía. Permite a los vecinos explorar el catálogo disponible, registrar postulaciones con validación de antecedentes y hacer seguimiento visual del estado de sus trámites, mientras que los funcionarios municipales evalúan solicitudes, aplican reglas de negocio (como la cancelación automática en cascada) y concretan las adopciones.

---

## Enlaces de Entrega y Evidencia (ES4)

* **Commit (SHA) demostrado en el video:** [`\[ENLACE_SHA_MOSTRADO_EN_VIDEO\]`](https://github.com/ErcDZ/tr-adopciones-m3/commit/c02969fd8786b76a8d83babc20ae08974cecc794)
* **Video demostrativo:** [`\[ENLACE_DEL_VIDEO\]`](https://drive.google.com/file/d/1eWFjtTQ2djiuOHv-wdZG6YBGM8Y5dVDa/view)
* **Diapositivas de la presentación:** [`\[ENLACE_DE_PPT\]`](https://inacapmailcl-my.sharepoint.com/:p:/g/personal/eric_gonzalez18_inacapmail_cl/IQC9ntsB4CQKSadcpM84WtawAS77VYQBsiaXJLusQ5BBqvg)
* **Aplicación desplegada (Render):** [`\[URL_DEL_RENDER_\]`](https://tr-adopciones-m3.onrender.com/)

---

## Tabla de Historias de Usuario

| ID | Historia de Usuario | Perfil | Descripción y Alcance Implementado | Estado |
| :--- | :--- | :--- | :--- | :--- |
| **HU-01** | Catálogo de animales disponibles | Vecino | Listado paginado de animales aptos para adopción con filtro por especie y visualización de identificación/microchip. | Completada |
| **HU-02** | Registro de solicitud de adopción | Vecino | Formulario de postulación con datos del hogar, consentimiento explícito (Ley 21.719) y validación de reglas (`409` por límite o prohibición). | Completada |
| **HU-03** | Mis Postulaciones (Seguimiento) | Vecino | Historial paginado de solicitudes con etiquetas (*badges*) por estado, barra de progreso en 3 etapas (`Recibida` → `En evaluación` → `Resultado`) y descripciones contextuales. | Completada |
| **HU-04** | Evaluación municipal de postulaciones | Funcionario | Revisión de antecedentes del hogar, verificación de habilitación/tenencia, cambio de estado con observaciones y cancelación en cascada de postulaciones paralelas al aprobar. | Completada |
| **HU-05** | Concreción de adopción | Funcionario | Registro formal de entrega física del animal y firma del acta de compromiso (`adopcion_concretada`). | Completada |

---

## Flujo de Estados del Trámite

```mermaid
stateDiagram-v2
    [*] --> recibida: Vecino envía solicitud (HU-02)
    recibida --> en_evaluacion: Funcionario inicia revisión (HU-04)
    en_evaluacion --> aprobada: Evaluación favorable (HU-04)
    en_evaluacion --> rechazada: No cumple requisitos (HU-04)
    recibida --> cancelada: Otro postulante aprobado para el mismo animal
    en_evaluacion --> cancelada: Otro postulante aprobado para el mismo animal
    aprobada --> adopcion_concretada: Retiro físico y acta firmada (HU-05)
    rechazada --> [*]
    cancelada --> [*]
    adopcion_concretada --> [*]
```

---

## Requisitos e Instalación Local

### 1. Requisitos previos
* **Node.js** v20 o superior y **npm**.
* **Base de datos MongoDB:** Una instancia activa de MongoDB con soporte para transacciones (por ejemplo, un clúster gratuito **M0 en MongoDB Atlas** o una instancia local configurada como *Replica Set*).

> **Nota importante sobre la base de datos local:** Por seguridad, el repositorio no incluye credenciales ni cadenas de conexión activas (`.env` está ignorado en `.gitignore` y `.env.example` se mantiene limpio). Para levantar y probar el módulo en un entorno local, cada desarrollador o evaluador debe crear su propio archivo `.env` y apuntar `MONGODB_URI` a una base de datos propia (por ejemplo, creando un clúster gratuito en MongoDB Atlas y habilitando el acceso de red correspondiente).

### 2. Pasos para ejecutar el módulo
1. **Clonar el repositorio e instalar dependencias:**
   ```bash
   git clone [PEGAR_URL_DEL_REPOSITORIO_AQUI]
   cd [NOMBRE_CARPETA_DONDE_VA_A_IR_PROYECTO]
   npm install
   ```

2. **Configurar variables de entorno:**
   Crea un archivo `.env` en la raíz del proyecto tomando como base `.env.example` y completa tu cadena de conexión:
   ```env
   PORT=3000
   MONGODB_URI=mongodb+srv://<usuario>:<password>@<cluster>.mongodb.net/tr_adopciones_test?retryWrites=true&w=majority
   NUCLEO_URL=[PEGAR_NUCLEO_URL_SI_APLICA_O_DEJAR_POR_DEFECTO]
   ```

3. **Iniciar el servidor local:**
   ```bash
   npm start
   ```
   La aplicación quedará disponible en `http://localhost:3000`.

4. **Verificar conexión con la base de datos (`/salud`):**
   Abre `http://localhost:3000/salud` en el navegador o ejecuta una petición `GET`. Si la configuración es correcta, responderá con código `HTTP 200`:
   ```json
   {
     "estado": "ok",
     "baseDatos": "conectada"
   }
   ```

5. **Ejecutar pruebas automatizadas:**
   ```bash
   npm test
   ```

---

## Usuarios de Prueba

Para validar los flujos de ambos perfiles en el portal (`http://localhost:3000`), utiliza las siguientes credenciales del servicio de autenticación:

| Perfil | RUT | Clave | Funcionalidades a probar |
| :--- | :--- | :--- | :--- |
| **Vecino** | `11111111-1` | `tenencia2026` | Catálogo, postulación y visualización de estados en **Mis postulaciones**. |
| **Vecino** | `12222222-5` | `tenencia2026` | Creación de nueva postulación desde cero y validación de duplicados (`HTTP 409`). |
| **Vecino** | `9876543-3` | `tenencia2026` | Prueba de un usuario con cuenta marcada con Prohibición de tenencia. |
| **Funcionario** | `17777777-3` | `tenencia2026` | Panel administrativo (`/funcionario.html`), evaluación, aprobación/rechazo y concreción. |
| **Funcionario** | `18888888-7` | `tenencia2026` | Panel administrativo (`/funcionario.html`), evaluación, aprobación/rechazo y concreción. |

---

## Estructura del Proyecto

* `src/` — Lógica de servidor Express, conexión a MongoDB, controladores de postulaciones, validaciones y reglas de negocio.
* `public/` — Interfaz web accesible (`index.html`, `postulacion.js`, `funcionario.html`, `funcionario.js`, `sesion-portal.js`, `estilos.css`).
* `test/` — Suite de pruebas unitarias y de integración (incluyendo pruebas de concurrencia y cancelación en cascada).
* `.env.example` — Plantilla limpia de variables de entorno requeridas.