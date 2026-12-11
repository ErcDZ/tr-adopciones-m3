
const VIVIENDAS = ['casa', 'departamento', 'otra'];
const ESTADOS_ANIMAL = ['registrado', 'con_microchip', 'inscrito', 'fallecido', 'adoptado'];
const APTOS = ['con_microchip', 'inscrito'];
const MAX_MOTIVO = 1000;

export const RUTA_POSTULACIONES = '/api/adopciones/postulaciones';

const CONFLICTOS = {
  POSTULACION_DUPLICADA: 'Ya existe una postulación tuya para este animal',
  LIMITE_POSTULACIONES: 'Ya tienes el máximo de dos postulaciones activas',
  ANIMAL_NO_DISPONIBLE: 'El animal ya fue asignado en otra adopción',
};

export function crearPostulacion({ consultarNucleo, consultarRegistro, tokenRegistro, guardar, error }) {
  return async (req, res) => {
    const {
      postulanteRut, animalID, viviendaTipo, tienePatio, hayNinos,
      tieneOtrasMascotas, motivoAdopcion, consentimientoCohabitantes,
    } = req.body ?? {};

    // Validamos los datos antes de consultar otros servicios o MongoDB.
    if (typeof postulanteRut !== 'string' || !/^\d{1,8}-[\dK]$/i.test(postulanteRut)) {
      return error(res, 400, 'DATO_INVALIDO', 'Indica el RUT sin puntos y con guión');
    }
    const rut = req.usuario.rut.toUpperCase();
    if (postulanteRut.toUpperCase() !== rut) {
      return error(res, 403, 'RUT_NO_COINCIDE', 'Solo puedes postular con tu propio RUT');
    }
    if (typeof animalID !== 'string' || !/^[a-z\d][a-z\d_-]{0,79}$/i.test(animalID) ||
        !VIVIENDAS.includes(viviendaTipo) ||
        [tienePatio, hayNinos, tieneOtrasMascotas].some(valor => typeof valor !== 'boolean') ||
        typeof motivoAdopcion !== 'string' || !motivoAdopcion.trim() ||
        motivoAdopcion.trim().length > MAX_MOTIVO ||
        consentimientoCohabitantes !== true) {
      return error(res, 400, 'DATO_INVALIDO', 'Revisa el animal, los datos del hogar y el consentimiento');
    }
    if (!guardar) {
      return error(res, 503, 'SERVICIO_NO_DISPONIBLE', 'El almacenamiento no está disponible');
    }

    const autorizacion = req.get('Authorization');
    const animal = await consultarRegistro(`/api/registro/animales/${encodeURIComponent(animalID)}`, {
      headers: { Authorization: tokenRegistro ? `Bearer ${tokenRegistro}` : autorizacion },
    });
    if (animal.estado === 401 && !tokenRegistro) {
      return error(res, 401, 'TOKEN_INVALIDO', 'El token no es válido o expiró');
    }
    if (animal.estado === 403 && !tokenRegistro) {
      return error(res, 403, 'PERFIL_NO_AUTORIZADO', 'El registro no permite consultar este animal');
    }
    if (animal.estado === 404 && animal.datos?.error?.codigo === 'ANIMAL_NO_ENCONTRADO') {
      return error(res, 404, 'ANIMAL_NO_ENCONTRADO', 'El animal no existe en el registro');
    }
    const idAnimalRespuesta = animal.datos?.animalId ?? animal.datos?.animalID;
    if (animal.estado !== 200 || idAnimalRespuesta !== animalID ||
        !ESTADOS_ANIMAL.includes(animal.datos.estado)) {
      return error(res, 503, 'SERVICIO_NO_DISPONIBLE', 'No pudimos comprobar el animal');
    }
    if (!APTOS.includes(animal.datos.estado) || !animal.datos.microchip ||
        animal.datos.adoptado === true || animal.datos.fallecido === true) {
      return error(res, 409, 'ANIMAL_NO_DISPONIBLE', 'El animal no está apto para adopción');
    }

    const persona = await consultarNucleo(`/api/nucleo/usuarios/${encodeURIComponent(rut)}`, {
      headers: { Authorization: autorizacion },
    });
    if (persona.estado === 401) {
      return error(res, 401, 'TOKEN_INVALIDO', 'El token no es válido o expiró');
    }
    if (persona.estado !== 200 || persona.datos?.rut?.toUpperCase?.() !== rut ||
        typeof persona.datos.prohibicionTenencia !== 'boolean') {
      return error(res, 503, 'SERVICIO_NO_DISPONIBLE', 'No pudimos verificar la prohibición de tenencia');
    }
    if (persona.datos.prohibicionTenencia) {
      return error(res, 409, 'PROHIBICION_TENENCIA', 'Existe una prohibición de tenencia asociada a tu cuenta');
    }

    let conflicto;
    let documento;
    try {
      ({ conflicto, documento } = await guardar({
        postulanteRut: rut, animalID, viviendaTipo, tienePatio, hayNinos,
        tieneOtrasMascotas, motivoAdopcion: motivoAdopcion.trim(), consentimientoCohabitantes,
      }));
    } catch (fallo) {
      // E11000: el índice único RUT + animal detectó un duplicado concurrente.
      if (fallo?.code === 11000) {
        return error(res, 409, 'POSTULACION_DUPLICADA', CONFLICTOS.POSTULACION_DUPLICADA);
      }
      return error(res, 503, 'SERVICIO_NO_DISPONIBLE', 'No pudimos guardar la postulación. Intenta nuevamente');
    }
    if (conflicto) return error(res, 409, conflicto, CONFLICTOS[conflicto]);

    return res.location(`${RUTA_POSTULACIONES}/${documento.postulacionID}`)
      .set('Cache-Control', 'no-store').status(201).json(documento);
  };
}
