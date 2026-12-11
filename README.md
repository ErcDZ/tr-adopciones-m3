# tr-adopciones-m3

Proyecto Ingenieria de Software TI3043/D-IEI-N4-P2-C2(E-F)/D

Repositorio del Grupo 3 Modulo 3 sobre el Sistema municipal de tenencia responsable de mascotas

## Stack utilizado

- **Runtime:** Node.js 22+ (ESM) con `npm`

- **Framework:** Express

- **Base de datos:** MongoDB (`tr_adopciones`, colección `postulaciones`, con *replica set* o clúster de Atlas para transacciones)

- **Integraciones:** Servicio de Núcleo (autenticación, sesión activa y prohibición de tenencia) y Servicio de Registro / M1 (animales disponibles, estado y microchip)

- **Pruebas automatizadas:** Suite de pruebas con `npm test`



Módulo web para la gestión integral de adopciones municipales de animales de compañía. Permite a los vecinos explorar el catálogo disponible, registrar postulaciones con validación de antecedentes y hacer seguimiento visual del estado de sus trámites, mientras que los funcionarios municipales evalúan solicitudes, aplican reglas de negocio (como la cancelación automática en cascada) y concretan las adopciones.

---

## Enlaces de Entrega y Evidencia (ES4)

* **SHA demostrado en el video:** [`36e6badbf654fbe0d5af488a2e429173fe9e0291`](https://github.com/ErcDZ/tr-adopciones-m3/commit/36e6badbf654fbe0d5af488a2e429173fe9e0291)
* **Video demostrativo:** [Video grupal](https://drive.google.com/file/d/1eWFjtTQ2djiuOHv-wdZG6YBGM8Y5dVDa/view)
* **Diapositivas de la presentación:** [Diapositivas](https://inacapmailcl-my.sharepoint.com/:p:/g/personal/eric_gonzalez18_inacapmail_cl/IQC9ntsB4CQKSadcpM84WtawAS77VYQBsiaXJLusQ5BBqvg)
* **Aplicación desplegada (Render):** [Adopciones en Render](https://tr-adopciones-m3.onrender.com/)

---

## Tabla de Historias de Usuario

La [rama de integración y su último commit](https://github.com/ErcDZ/tr-adopciones-m3/pull/23/commits) se revisan en el PR #23. Incluye mejoras de presentación de HU-03 y el selector y la prueba transaccional de HU-04 posteriores al SHA grabado.

| ID | Historia de usuario | Responsable en GitHub | Estado en el SHA grabado |
| :--- | :--- | :--- | :--- |
| **HU-01** | Como vecino quiero consultar animales disponibles para elegir uno al que postular. | `IgnacioRivera33` (autoría ES3), `kristobal205-debug` (revisión ES4) | Funciona. Catálogo paginado y filtro por especie. |
| **HU-02** | Como vecino quiero registrar una postulación y acreditar los requisitos para que el municipio evalúe mi solicitud. | `cesarurra` (autoría ES3), `kristobal205-debug` (revisión ES4) | Funciona con MongoDB configurado. Formulario de postulación, consentimiento y RN-06. |
| **HU-03** | Como vecino quiero consultar mis postulaciones para conocer el estado de cada solicitud. | `ErcDZ` | Funciona. Listado paginado en **Mis postulaciones**. |
| **HU-04** | Como funcionario quiero evaluar postulaciones para registrar una decisión administrativa. | `bastianmanuel00-collab` | Funciona. Panel del funcionario, observaciones y cancelación de paralelas por RN-07. |
| **HU-05** | Como funcionario quiero confirmar una adopción aprobada para registrar la entrega y solicitar la actualización del tutor. | `kristobal205-debug` | Funciona con M1 simulado. La concreción se guarda en MongoDB. El simulador acepta el cambio de tutor y no lo persiste. |

---

## Requisitos e Instalación Local

### 1. Requisitos previos
* **Node.js** v22 o superior y **npm**.
* **Base de datos MongoDB:** Una instancia activa de MongoDB con soporte para transacciones (por ejemplo, un clúster gratuito **M0 en MongoDB Atlas** o una instancia local configurada como *Replica Set*).

> **Nota importante sobre la base de datos local:** Por seguridad, el repositorio no incluye credenciales ni cadenas de conexión activas (`.env` está ignorado en `.gitignore` y `.env.example` se mantiene limpio). Para levantar y probar el módulo en un entorno local, cada desarrollador o evaluador debe crear su propio archivo `.env` y apuntar `MONGODB_URI` a una base de datos propia (por ejemplo, creando un clúster gratuito en MongoDB Atlas y habilitando el acceso de red correspondiente).

### 2. Pasos para ejecutar el módulo
1. **Clonar el repositorio e instalar dependencias:**
   ```bash
   git clone https://github.com/ErcDZ/tr-adopciones-m3.git
   cd tr-adopciones-m3
   npm ci
   ```

2. **Configurar variables de entorno:**
   Copia `.env.example` a `.env` y completa `MONGODB_URI` con una base de pruebas aislada. El código utiliza la base `tr_adopciones`. Este ejemplo supone un replica set local ya iniciado con el nombre `rs0`:
   ```env
   PORT=3000
   MONGODB_URI=mongodb://127.0.0.1:27017/tr_adopciones?replicaSet=rs0
   NUCLEO_URL=https://nucleo-tr.onrender.com
   ```

   Si usas Atlas, guarda su URI privada únicamente en `.env`. `M1_URL` es opcional y usa el origen de `NUCLEO_URL` por defecto. Si falta `M1_TOKEN`, las lecturas de M1 usan el Bearer de sesión. `PORT` y `NUCLEO_TIMEOUT_MS` tienen valores predeterminados de 3000 y 35000 ms.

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
