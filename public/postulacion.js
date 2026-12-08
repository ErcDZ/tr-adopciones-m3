import { entregarSesionFuncionario, validarAccesoPortal } from './sesion-portal.js';

const porId = id => document.getElementById(id);
const inicio = porId('inicio');
const sesion = porId('sesion');
const menuVecino = porId('menu-vecino');
const catalogo = porId('catalogo');
const misPostulaciones = porId('mis-postulaciones');
const solicitud = porId('solicitud');
const formulario = porId('postulacion');
const aviso = porId('aviso');
const resultado = porId('resultado');
const salir = porId('salir');
const recargar = porId('recargar');
const estadoCatalogo = porId('estado-catalogo');
const formFiltros = porId('filtros-catalogo');
const inputEspecie = porId('filtro-especie');
const selectLimit = porId('filtro-limit');
const botonLimpiar = porId('limpiar-filtros');
const navPaginacion = porId('paginacion-catalogo');
const botonAnterior = porId('pagina-anterior');
const botonSiguiente = porId('pagina-siguiente');
const infoPagina = porId('info-pagina');
const recargarPostulaciones = porId('recargar-postulaciones');

let token;
let postulanteRut;
let animalID;
let paginaActual = 1;
let limiteActual = 10;
let especieActual = '';
let paginaPostulaciones = 1;
let consultaPostulaciones = 0;
const LIMITE_POR_PAGINA = 5;

const conflictos = new Map([
  ['LIMITE_POSTULACIONES', 'Ya tienes el máximo de dos postulaciones.'],
  ['PROHIBICION_TENENCIA', 'Existe una prohibición de tenencia asociada a tu cuenta.'],
  ['ANIMAL_NO_DISPONIBLE', 'El animal ya no está disponible para adopción.'],
]);

const etiquetasEstado = new Map([
  ['recibida', 'Recibida'],
  ['en_evaluacion', 'En evaluación'],
  ['en_evaluación', 'En evaluación'],
  ['aprobada', 'Aprobada'],
  ['rechazada', 'Rechazada'],
  ['cancelada', 'Cancelada'],
  ['adopcion_concretada', 'Adopción concretada'],
]);

const descripcionesEstado = new Map([
  ['recibida', 'Tu solicitud fue registrada y está a la espera de revisión municipal.'],
  ['en_evaluacion', 'Un funcionario está evaluando tus antecedentes y condiciones del hogar.'],
  ['aprobada', 'Tu postulación fue aprobada. Pronto coordinaremos el retiro y firma del acta.'],
  ['adopcion_concretada', 'Adopción finalizada con entrega física y acta de compromiso firmada.'],
  ['rechazada', 'La solicitud no cumplió con los requisitos de evaluación para este animal.'],
  ['cancelada', 'Solicitud cerrada automáticamente porque el animal fue asignado a otra familia aprobada.'],
]);

function claveEstado(estado) {
  return String(estado ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function construirProgreso(estadoNormalizado) {
  const lista = document.createElement('ol');
  lista.className = 'progreso-postulacion';
  lista.setAttribute('aria-label', 'Progreso de la postulación');

  const cerrada = estadoNormalizado === 'rechazada' || estadoNormalizado === 'cancelada';
  const pasoActual =
    estadoNormalizado === 'recibida' ? 1 :
    estadoNormalizado === 'en_evaluacion' ? 2 : 3;

  const etapas = [
    '1. Recibida',
    '2. En evaluación',
    '3. Resultado',
  ];

  etapas.forEach((texto, indice) => {
    const paso = document.createElement('li');
    const numero = indice + 1;
    paso.textContent = texto;
    if (numero < pasoActual) paso.className = 'completado';
    else if (numero === pasoActual) paso.className = cerrada ? 'detenido' : 'activo';
    lista.append(paso);
  });

  return lista;
}

function mostrar(elemento, texto = '') {
  elemento.textContent = texto;
  elemento.hidden = !texto;
  if (elemento === aviso && texto) elemento.focus();
}

async function api(ruta, { bearer, datos } = {}) {
  const headers = { Accept: 'application/json' };
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (datos) headers['Content-Type'] = 'application/json';
  const respuesta = await fetch(ruta, {
    method: datos ? 'POST' : 'GET',
    headers,
    body: datos ? JSON.stringify(datos) : undefined,
  });
  const cuerpo = await respuesta.json().catch(() => null);
  return { estado: respuesta.status, cuerpo };
}

function mensaje(cuerpo, alternativa) {
  const detalle = cuerpo?.error?.mensaje ?? cuerpo?.mensaje;
  return typeof detalle === 'string' && detalle.trim() ? detalle : alternativa;
}

function reiniciarFiltros() {
  paginaActual = 1;
  limiteActual = 10;
  especieActual = '';
  inputEspecie.value = '';
  selectLimit.value = '10';
}

function ocultarVistas() {
  catalogo.hidden = true;
  misPostulaciones.hidden = true;
  solicitud.hidden = true;
}

function cerrarSesion(texto) {
  token = undefined;
  postulanteRut = undefined;
  animalID = undefined;
  reiniciarFiltros();
  paginaPostulaciones = 1;
  formulario.reset();
  ocultarVistas();
  menuVecino.hidden = true;
  navPaginacion.hidden = true;
  inicio.hidden = false;
  mostrar(estadoCatalogo);
  mostrar(resultado);
  mostrar(aviso, texto);
}

salir.addEventListener('click', () => cerrarSesion());
recargar.addEventListener('click', cargarCatalogo);
recargarPostulaciones.addEventListener('click', () => cargarPostulaciones(paginaPostulaciones));

porId('ver-catalogo').addEventListener('click', async () => {
  if (!token) return;
  ocultarVistas();
  mostrar(aviso);
  mostrar(resultado);
  catalogo.hidden = false;
  await cargarCatalogo();
});

porId('ver-postulaciones').addEventListener('click', async () => {
  if (!token) return;
  ocultarVistas();
  mostrar(aviso);
  mostrar(resultado);
  misPostulaciones.hidden = false;
  await cargarPostulaciones(1);
});

porId('postulaciones-anterior').addEventListener('click', () => {
  if (paginaPostulaciones > 1) cargarPostulaciones(paginaPostulaciones - 1);
});

porId('postulaciones-siguiente').addEventListener('click', () => {
  cargarPostulaciones(paginaPostulaciones + 1);
});

async function cargarPostulaciones(pagina = 1) {
  const activo = token;
  const consulta = ++consultaPostulaciones;
  paginaPostulaciones = pagina;
  const contenedor = porId('lista-postulaciones');
  const paginacion = porId('paginacion-postulaciones');
  contenedor.replaceChildren();
  paginacion.hidden = true;
  recargarPostulaciones.hidden = true;
  mostrar(aviso);

  try {
    const params = new URLSearchParams({ page: pagina, limit: LIMITE_POR_PAGINA, postulanteRut });
    const ruta = `/api/adopciones/postulaciones?${params}`;
    const { estado, cuerpo } = await api(ruta, { bearer: activo });
    if (activo !== token || consulta !== consultaPostulaciones || misPostulaciones.hidden) return;
    if (estado === 401) return cerrarSesion('Tu sesión expiró. Inicia sesión nuevamente.');
    if (estado !== 200 || !Array.isArray(cuerpo?.datos)) throw new Error();

    paginaPostulaciones = cuerpo.page;
    const totalPaginas = Math.max(1, Math.ceil(cuerpo.total / cuerpo.limit));

    if (cuerpo.datos.length === 0) {
      contenedor.textContent = 'Aún no tienes solicitudes de adopción registradas.';
      return;
    }

    for (const item of cuerpo.datos) {
      const estadoNorm = claveEstado(item.estado);
      const etiqueta = etiquetasEstado.get(item.estado) ?? etiquetasEstado.get(estadoNorm) ?? item.estado;

      const tarjeta = document.createElement('article');
      tarjeta.className = 'tarjeta-postulacion';

      const cabecera = document.createElement('div');
      cabecera.className = 'cabecera-postulacion';

      const titulo = document.createElement('strong');
      titulo.textContent = `Animal: ${item.animalID}`;

      const badge = document.createElement('span');
      badge.className = `badge-estado badge-${estadoNorm}`;
      badge.textContent = etiqueta;

      cabecera.append(titulo, badge);

      const detalle = document.createElement('p');
      detalle.className = 'detalle-postulacion';
      const fecha = item.fechaCreacion ? new Date(item.fechaCreacion).toLocaleString('es-CL') : 'Sin fecha';
      detalle.textContent = `Código: ${item.postulacionID} · Fecha: ${fecha} · Vivienda: ${item.viviendaTipo}`;

      tarjeta.append(cabecera, construirProgreso(estadoNorm), detalle);

      const textoEstado = descripcionesEstado.get(estadoNorm);
      if (textoEstado) {
        const desc = document.createElement('p');
        desc.className = 'descripcion-estado';
        desc.textContent = textoEstado;
        tarjeta.append(desc);
      }

      if (item.observaciones) {
        const obs = document.createElement('p');
        obs.className = 'obs-postulacion';
        obs.textContent = `Observaciones: ${item.observaciones}`;
        tarjeta.append(obs);
      }
      contenedor.append(tarjeta);
    }

    if (cuerpo.total > cuerpo.limit) {
      porId('postulaciones-info-pagina').textContent = `Página ${paginaPostulaciones} de ${totalPaginas} (${cuerpo.total} solicitudes)`;
      porId('postulaciones-anterior').disabled = paginaPostulaciones <= 1;
      porId('postulaciones-siguiente').disabled = paginaPostulaciones >= totalPaginas;
      paginacion.hidden = false;
    }
  } catch {
    if (activo !== token || consulta !== consultaPostulaciones || misPostulaciones.hidden) return;
    mostrar(aviso, 'No pudimos cargar tus postulaciones. Intenta nuevamente.');
    recargarPostulaciones.hidden = false;
  }
}

function construirUrlCatalogo() {
  const params = new URLSearchParams();
  params.set('page', String(paginaActual));
  params.set('limit', String(limiteActual));
  if (especieActual) {
    params.set('especie', especieActual);
  }
  return `/api/adopciones/animales-disponibles?${params.toString()}`;
}

function actualizarPaginacion(page, limit, total) {
  const totalPaginas = Math.max(1, Math.ceil(total / limit));
  const sinResultados = total === 0;
  navPaginacion.hidden = sinResultados;
  if (sinResultados) return;

  infoPagina.textContent = `Página ${page} de ${totalPaginas} (Total: ${total})`;
  botonAnterior.disabled = page <= 1;
  botonSiguiente.disabled = page >= totalPaginas;
}

async function cargarCatalogo() {
  const activo = token;
  const animales = porId('animales');
  animales.replaceChildren();
  navPaginacion.hidden = true;
  recargar.hidden = true;
  mostrar(aviso);
  mostrar(estadoCatalogo, 'Cargando animales disponibles...');

  try {
    const { estado, cuerpo } = await api(construirUrlCatalogo(), { bearer: activo });
    if (activo !== token) return;
    mostrar(estadoCatalogo);

    if (estado === 401) return cerrarSesion('Tu sesión expiró. Inicia sesión nuevamente.');
    if (estado !== 200 || !Array.isArray(cuerpo?.datos)) throw new Error();

    const total = Number.isInteger(cuerpo.total) ? cuerpo.total : cuerpo.datos.length;
    const page = Number.isInteger(cuerpo.page) ? cuerpo.page : paginaActual;
    const limit = Number.isInteger(cuerpo.limit) ? cuerpo.limit : limiteActual;
    paginaActual = page;
    limiteActual = limit;

    const disponibles = cuerpo.datos.filter(
      animal => typeof animal?.animalID === 'string' && animal.animalID.trim()
    );

    if (disponibles.length === 0) {
      mostrar(estadoCatalogo, 'No hay animales disponibles para mostrar.');
      actualizarPaginacion(page, limit, 0);
      return;
    }

    for (const animal of disponibles) {
      const id = animal.animalID.trim();
      const nombreTexto = animal.nombre || id;
      const especieTexto = animal.especie || 'No especificada';
      const microshipTexto = animal.microship || animal.microchip || 'Sin microship';

      const fila = document.createElement('article');

      const tituloAnimal = document.createElement('strong');
      tituloAnimal.textContent = `${nombreTexto} (${id})`;

      const detalle = document.createElement('p');
      detalle.textContent = `Especie: ${especieTexto} · Microship: ${microshipTexto}`;

      const boton = document.createElement('button');
      boton.type = 'button';
      boton.textContent = 'Postular';
      boton.setAttribute('aria-label', `Postular a ${nombreTexto} (${id})`);
      boton.addEventListener('click', () => elegirAnimal(id, nombreTexto));

      fila.append(tituloAnimal, detalle, boton);
      animales.append(fila);
    }

    actualizarPaginacion(page, limit, total);
  } catch {
    if (activo !== token) return;
    mostrar(estadoCatalogo);
    mostrar(aviso, 'No pudimos cargar el catálogo. Intenta nuevamente.');
    recargar.hidden = false;
  }
}

formFiltros.addEventListener('submit', evento => {
  evento.preventDefault();
  especieActual = inputEspecie.value.trim();
  limiteActual = Number.parseInt(selectLimit.value, 10) || 10;
  paginaActual = 1;
  cargarCatalogo();
});

selectLimit.addEventListener('change', () => {
  limiteActual = Number.parseInt(selectLimit.value, 10) || 10;
  paginaActual = 1;
  cargarCatalogo();
});

botonLimpiar.addEventListener('click', () => {
  especieActual = '';
  inputEspecie.value = '';
  paginaActual = 1;
  cargarCatalogo();
});

botonAnterior.addEventListener('click', () => {
  if (paginaActual > 1) {
    paginaActual -= 1;
    cargarCatalogo();
  }
});

botonSiguiente.addEventListener('click', () => {
  paginaActual += 1;
  cargarCatalogo();
});

function elegirAnimal(id, nombre) {
  if (!token) return;
  animalID = id;
  porId('animal').textContent = nombre === id ? id : `${nombre} (${id})`;
  formulario.reset();
  mostrar(aviso);
  mostrar(resultado);
  catalogo.hidden = true;
  solicitud.hidden = false;
  porId('titulo').focus();
}

porId('volver').addEventListener('click', () => {
  solicitud.hidden = true;
  catalogo.hidden = false;
  animalID = undefined;
  mostrar(aviso);
});

sesion.addEventListener('submit', async evento => {
  evento.preventDefault();
  const boton = sesion.querySelector('button');
  if (boton.disabled) return;
  boton.disabled = true;
  mostrar(aviso);
  const datos = Object.fromEntries(new FormData(sesion));
  try {
    const login = await api('/api/nucleo/sesiones', { datos });
    if (login.estado !== 201 || !login.cuerpo?.token) {
      return mostrar(aviso, mensaje(login.cuerpo, 'No pudimos iniciar sesión.'));
    }
    const { perfil, token: bearer } = login.cuerpo;
    const validacion = await validarAccesoPortal(api, login.cuerpo);
    if (!validacion || validacion.estado === 403) return mostrar(aviso, 'Tu perfil no tiene acceso a este portal.');
    if (validacion.estado !== 200 || validacion.cuerpo?.perfil !== perfil || !validacion.cuerpo.rut) {
      return mostrar(aviso, mensaje(validacion.cuerpo, 'No pudimos validar tu sesión.'));
    }
    if (perfil === 'funcionario') {
      entregarSesionFuncionario(window.sessionStorage, bearer);
      window.location.replace('/funcionario.html');
      return;
    }
    token = bearer;
    postulanteRut = validacion.cuerpo.rut;
    reiniciarFiltros();
    inicio.hidden = true;
    menuVecino.hidden = false;
    catalogo.hidden = false;
    await cargarCatalogo();
  } catch {
    mostrar(aviso, 'No pudimos conectar con el servicio. Intenta nuevamente.');
  } finally {
    sesion.elements.clave.value = '';
    boton.disabled = false;
  }
});

formulario.addEventListener('submit', async evento => {
  evento.preventDefault();
  const boton = formulario.querySelector('button');
  if (!token || !animalID || boton.disabled) return;
  mostrar(aviso);
  const campos = new FormData(formulario);
  const motivoAdopcion = campos.get('motivoAdopcion').trim();
  if (!motivoAdopcion) {
    mostrar(aviso, 'Escribe el motivo de adopción.');
    formulario.elements.motivoAdopcion.focus();
    return;
  }

  const activo = token;
  const datos = {
    postulanteRut,
    animalID,
    viviendaTipo: campos.get('viviendaTipo'),
    tienePatio: campos.get('tienePatio') === 'si',
    hayNinos: campos.get('hayNinos') === 'si',
    tieneOtrasMascotas: campos.get('tieneOtrasMascotas') === 'si',
    motivoAdopcion,
    consentimientoCohabitantes: campos.has('consentimientoCohabitantes'),
  };
  boton.disabled = true;
  porId('volver').disabled = true;
  salir.disabled = true;
  try {
    const { estado, cuerpo } = await api('/api/adopciones/postulaciones', { bearer: activo, datos });
    if (activo !== token) return;
    if (estado === 201) {
      const id = cuerpo?.postulacionID;
      solicitud.hidden = true;
      catalogo.hidden = false;
      formulario.reset();
      animalID = undefined;
      if ((typeof id === 'string' && id.trim()) || Number.isSafeInteger(id)) {
        mostrar(resultado, `Solicitud recibida. Código de postulación ${id}.`);
        resultado.focus();
      } else {
        mostrar(aviso, 'El servidor recibió la solicitud, pero no devolvió su código.');
      }
      return;
    }
    if (estado === 400) return mostrar(aviso, mensaje(cuerpo, 'Revisa que todos los datos obligatorios estén completos y sean válidos.'));
    if (estado === 409) {
      const codigo = cuerpo?.error?.codigo ?? cuerpo?.error;
      return mostrar(aviso, conflictos.get(codigo) ?? mensaje(cuerpo, 'No puedes postular en este momento. Revisa tus postulaciones y la disponibilidad del animal.'));
    }
    if (estado === 401) return cerrarSesion('Tu sesión expiró. Inicia sesión nuevamente.');
    if (estado === 403) return cerrarSesion('Tu cuenta no tiene permiso para postular.');
    mostrar(aviso, 'No pudimos confirmar el envío. Verifica tu solicitud antes de volver a enviarla.');
    if (estado === 401) return cerrarSesion('Tu sesión expiró. Inicia sesión nuevamente.');
    if (estado === 403) return cerrarSesion('Tu cuenta no tiene permiso para postular.');
    if (estado === 503) return mostrar(aviso, mensaje(cuerpo, 'El servicio de postulaciones no está disponible temporalmente. Intenta más tarde.'));
    mostrar(aviso, 'No pudimos confirmar el envío. Verifica tu solicitud antes de volver a enviarla.');
  } catch {
    if (activo === token) mostrar(aviso, 'Se perdió la conexión. Verifica tu solicitud antes de volver a enviarla.');
  } finally {
    boton.disabled = false;
    porId('volver').disabled = false;
    salir.disabled = false;
  }
});
