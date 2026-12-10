
import { tomarSesionFuncionario } from './sesion-portal.js';

let token = '';
let postulacionActual = null;
let paginaActual = 1;
let totalPostulaciones = 0;

const inicio = document.getElementById('inicio');
const administracion = document.getElementById('administracion');
const evaluacion = document.getElementById('evaluacion');
const aviso = document.getElementById('aviso');
const salir = document.getElementById('salir');
const confirmacion = document.getElementById('confirmacionAdopcion');
const formConcrecion = document.getElementById('formConcrecion');
const avisoConcrecion = document.getElementById('avisoConcrecion');
const enviarConcrecion = document.getElementById('enviarConcrecion');
const cancelarConcrecion = document.getElementById('cancelarConcrecion');
let postulacionPorConcretar = null;

function mensaje(texto) {
  aviso.textContent = texto;
  aviso.hidden = !texto;
}

// Realizar peticiones a nuestra API
async function peticion(ruta, opciones = {}) {
  const respuesta = await fetch(ruta, {
    ...opciones,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...opciones.headers
    }
  });

  const datos = await respuesta.json();

  if (respuesta.status === 401 && token) salirDelPanel();
  if (!respuesta.ok) {
    throw new Error(
      datos.error?.mensaje || 'Ocurrió un error'
    );
  }

  return datos;
}

async function abrirPanel() {
  try {
    token = tomarSesionFuncionario(window.sessionStorage);
    if (!token) return salirDelPanel();
    await peticion('/api/adopciones/acceso/funcionario');

    inicio.hidden = true;
    administracion.hidden = false;
    salir.hidden = false;

    await cargarPostulaciones();

  } catch (error) {
    token = '';
    inicio.hidden = false;
    administracion.hidden = true;
    salir.hidden = true;
    mensaje(error.message);
  }
}

// LISTAR POSTULACIONES
async function cargarPostulaciones() {
  mensaje('');

  try {
    const resultado = await peticion(
      `/api/adopciones/postulaciones?page=${paginaActual}&limit=10`
    );

    const lista = document.getElementById('lista');
    lista.replaceChildren();

    totalPostulaciones = resultado.total || 0;

    for (const postulacion of resultado.datos) {
      const fila = document.createElement('tr');

      const valores = [
        postulacion.postulacionID,
        postulacion.postulanteRut,
        postulacion.animalID,
        postulacion.estado
      ];

      for (const valor of valores) {
        const celda = document.createElement('td');
        celda.textContent = valor ?? '';
        fila.appendChild(celda);
      }

      const celdaAccion = document.createElement('td');
      const boton = document.createElement('button');

      boton.textContent = 'Evaluar';
      boton.type = 'button';

      boton.addEventListener('click', () => {
        abrirEvaluacion(postulacion.postulacionID);
      });

      celdaAccion.appendChild(boton);
      if (postulacion.estado === 'aprobada') {
        const confirmar = document.createElement('button');
        confirmar.type = 'button';
        confirmar.textContent = 'Confirmar adopción';
        confirmar.addEventListener('click', () => {
          postulacionPorConcretar = postulacion.postulacionID;
          formConcrecion.reset();
          avisoConcrecion.textContent = '';
          document.getElementById('detalleConcrecion').textContent =
            `Animal: ${postulacion.animalID}`;
          confirmacion.showModal();
        });
        celdaAccion.appendChild(confirmar);
      }
      fila.appendChild(celdaAccion);
      lista.appendChild(fila);
    }

    document.getElementById('pagina').textContent =
      `Página ${paginaActual}`;

    document.getElementById('anterior').disabled =
      paginaActual === 1;

    document.getElementById('siguiente').disabled =
      paginaActual * 10 >= totalPostulaciones;

  } catch (error) {
    mensaje(error.message);
  }
}

// MOSTRAR LOS ANTECEDENTES
async function abrirEvaluacion(id) {
  mensaje('');

  try {
    const respuesta = await peticion(
      `/api/adopciones/postulaciones/${id}`
    );

    const postulacion = respuesta.datos;
    const persona = await peticion(
      `/api/adopciones/funcionarios/usuarios/${encodeURIComponent(postulacion.postulanteRut)}`
    );
    postulacionActual = postulacion.postulacionID;

    const detalle = document.getElementById('detalle');
    detalle.replaceChildren();

    const campos = {
      'RUT': postulacion.postulanteRut,
      'Animal': postulacion.animalID,
      'Estado': postulacion.estado,
      'Vivienda': postulacion.viviendaTipo,
      'Patio': postulacion.tienePatio ? 'Sí' : 'No',
      'Niños': postulacion.hayNinos ? 'Sí' : 'No',
      'Otras mascotas': postulacion.tieneOtrasMascotas ? 'Sí' : 'No',
      'Motivo': postulacion.motivoAdopcion
    };

    // HU-05: resultado de la concreción registrado en MongoDB
    if (postulacion.estado === 'adopcion_concretada') {
      campos['Fecha de concreción'] = postulacion.fechaConcrecion
        ? new Date(postulacion.fechaConcrecion).toLocaleString('es-CL') : '';
      campos['Concretada por'] = postulacion.concretadaPor;
      campos['Retiro físico confirmado'] = postulacion.retiroFisicoConfirmado ? 'Sí' : 'No';
      campos['Acta firmada'] = postulacion.actaFirmada ? 'Sí' : 'No';
    }

    for (const [nombre, valor] of Object.entries(campos)) {
      const parrafo = document.createElement('p');
      parrafo.textContent = `${nombre}: ${valor ?? ''}`;
      detalle.appendChild(parrafo);
    }

    document.getElementById('habilitacion').textContent =
      persona.datos.prohibicionTenencia
        ? 'El postulante tiene prohibición de tenencia'
        : 'El postulante no registra prohibición de tenencia';

    const transiciones = new Map([
      ['recibida', [['en_evaluación', 'En evaluación']]],
      ['en_evaluación', [['aprobada', 'Aprobada'], ['rechazada', 'Rechazada']]]
    ]);
    const permitidas = transiciones.get(postulacion.estado) ?? [];
    const formulario = document.getElementById('formEvaluacion');
    const selector = formulario.elements.estado;
    selector.replaceChildren(new Option('Seleccionar', ''));
    for (const [valor, texto] of permitidas) {
      selector.add(new Option(texto, valor));
    }
    formulario.reset();
    formulario.hidden = permitidas.length === 0;
    document.getElementById('sinTransiciones').hidden = !formulario.hidden;

    administracion.hidden = true;
    evaluacion.hidden = false;

  } catch (error) {
    mensaje(error.message);
  }
}

// GUARDAR EVALUACION
document.getElementById('formEvaluacion').addEventListener('submit', async evento => {
  evento.preventDefault();
  mensaje('');

  const formulario = new FormData(evento.target);

  const estado = formulario.get('estado');
  const observaciones = String(
    formulario.get('observaciones') || ''
  ).trim();

  if (!estado || !observaciones) {
    mensaje('Debes seleccionar un estado e ingresar observaciones');
    return;
  }

  try {
    const resultado = await peticion(
      `/api/adopciones/postulaciones/${postulacionActual}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ estado, observaciones })
      }
    );

    evaluacion.hidden = true;
    administracion.hidden = false;

    await cargarPostulaciones();

    mensaje(
      `Estado actualizado. Postulaciones canceladas: ${resultado.canceladas || 0}`
    );

  } catch (error) {
    mensaje(error.message);
  }
});

cancelarConcrecion.addEventListener('click', () => confirmacion.close());
confirmacion.addEventListener('cancel', evento => {
  if (enviarConcrecion.disabled) evento.preventDefault();
});

formConcrecion.addEventListener('submit', async evento => {
  evento.preventDefault();
  if (enviarConcrecion.disabled || !formConcrecion.reportValidity()) return;

  const datos = new FormData(formConcrecion);
  const id = postulacionPorConcretar;
  avisoConcrecion.textContent = '';
  enviarConcrecion.disabled = cancelarConcrecion.disabled = true;
  try {
    const resultado = await peticion(`/api/adopciones/postulaciones/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        estado: 'adopcion_concretada',
        retiroFisicoConfirmado: datos.has('retiro'),
        actaFirmada: datos.has('acta')
      }),
    });
    confirmacion.close();
    await cargarPostulaciones();
    mensaje(`Adopción confirmada. Estado: ${resultado.datos.estado}.`);
  } catch (error) {
    avisoConcrecion.textContent = error.message;
  } finally {
    enviarConcrecion.disabled = cancelarConcrecion.disabled = false;
  }
});

// ACTUALIZAR LISTADO
document.getElementById('actualizar').addEventListener('click', cargarPostulaciones);

// PAGINACION
document.getElementById('anterior').addEventListener('click', async () => {
  if (paginaActual > 1) {
    paginaActual--;
    await cargarPostulaciones();
  }
});

document.getElementById('siguiente').addEventListener('click', async () => {
  if (paginaActual * 10 < totalPostulaciones) {
    paginaActual++;
    await cargarPostulaciones();
  }
});

// VOLVER AL LISTADO
document.getElementById('volver').addEventListener('click', () => {
  evaluacion.hidden = true;
  administracion.hidden = false;
  mensaje('');
});

// CERRAR SESION
function salirDelPanel() {
  token = '';
  administracion.hidden = true;
  evaluacion.hidden = true;
  salir.hidden = true;
  window.location.replace('/');
}

salir.addEventListener('click', salirDelPanel);
abrirPanel();
