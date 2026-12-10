// HU-02 – Postular a una adopción. Revisión funcional ES4 (Kristobal Ledezma).
// Prueba el flujo HTTP completo: autenticación con el Núcleo, perfil, validaciones,
// prohibición de tenencia, consentimiento, RN-06 y fallos de MongoDB.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { after, before, beforeEach, test } from 'node:test';
import { crearApp } from '../src/app.js';

const VECINO = { rut: '11111111-1', perfil: 'vecino', nombre: 'Vecino ficticio' };
const VECINO_PROHIBIDO = { rut: '9876543-3', perfil: 'vecino', nombre: 'Con prohibición' };
const FUNCIONARIO = { rut: '17777777-3', perfil: 'funcionario', nombre: 'Funcionario ficticio' };
const TOKENS = new Map([['t-vecino', VECINO], ['t-prohibido', VECINO_PROHIBIDO], ['t-funcionario', FUNCIONARIO]]);
const CLAVES = new Map([['11111111-1', 't-vecino'], ['17777777-3', 't-funcionario']]);
const ANIMALES = {
  'SIM-000001': { animalId: 'SIM-000001', estado: 'con_microchip', microchip: '900000000000001' },
  'SIM-000002': { animalId: 'SIM-000002', estado: 'inscrito', microchip: '900000000000002' },
  'SIM-000003': { animalId: 'SIM-000003', estado: 'registrado', microchip: null },
  'SIM-000004': { animalId: 'SIM-000004', estado: 'fallecido', microchip: '900000000000004' },
  'SIM-000006': { animalId: 'SIM-000006', estado: 'inscrito', microchip: '900000000000006' },
};

let nucleoCaido = false;
let falloMongo = null;
let guardadas;
let origen;
const servidores = [];

function json(res, estado, datos) {
  res.writeHead(estado, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(datos));
}

// Almacenamiento en memoria con las mismas reglas que repositorio-postulaciones.js.
function guardar(datos) {
  if (falloMongo) return Promise.reject(falloMongo);
  if (guardadas.some(p => p.postulanteRut === datos.postulanteRut && p.animalID === datos.animalID)) {
    return Promise.resolve({ conflicto: 'POSTULACION_DUPLICADA' });
  }
  const activas = guardadas.filter(p => p.postulanteRut === datos.postulanteRut &&
    ['recibida', 'en_evaluación'].includes(p.estado));
  if (activas.length >= 2) return Promise.resolve({ conflicto: 'LIMITE_POSTULACIONES' });
  const documento = {
    ...datos, postulacionID: String(guardadas.length + 1).padStart(24, 'a'),
    estado: 'recibida', fechaCreacion: new Date().toISOString(),
  };
  guardadas.push(documento);
  return Promise.resolve({ documento });
}

before(async () => {
  const nucleo = createServer(async (req, res) => {
    if (nucleoCaido) return json(res, 500, {});
    const usuario = TOKENS.get(req.headers.authorization?.slice(7));
    if (req.method === 'POST' && req.url === '/api/nucleo/sesiones') {
      let cuerpo = '';
      for await (const parte of req) cuerpo += parte;
      const { rut, clave } = JSON.parse(cuerpo);
      if (!/^\d{7,8}-[\dK]$/i.test(rut)) return json(res, 400, { error: { codigo: 'RUT_INVALIDO' } });
      const token = CLAVES.get(rut);
      if (!token || clave !== 'clave-ficticia') return json(res, 401, {});
      const u = TOKENS.get(token);
      return json(res, 201, { token, rut: u.rut, perfil: u.perfil, nombre: u.nombre, expira: '2099-01-01T00:00:00Z' });
    }
    if (req.url === '/api/nucleo/sesiones/actual') {
      return usuario ? json(res, 200, { rut: usuario.rut, perfil: usuario.perfil }) : json(res, 401, {});
    }
    const persona = req.url.match(/^\/api\/nucleo\/usuarios\/(.+)$/);
    if (persona) {
      if (!usuario) return json(res, 401, {});
      const rut = decodeURIComponent(persona[1]);
      return json(res, 200, { rut, nombre: 'x', prohibicionTenencia: rut === VECINO_PROHIBIDO.rut });
    }
    const animal = req.url.match(/^\/api\/registro\/animales\/([^/]+)$/);
    if (animal) {
      const datos = ANIMALES[decodeURIComponent(animal[1])];
      return datos ? json(res, 200, datos) : json(res, 404, { error: { codigo: 'ANIMAL_NO_ENCONTRADO' } });
    }
    json(res, 404, {});
  }).listen(0, '127.0.0.1');
  await once(nucleo, 'listening');
  guardar.listar = async () => ({ datos: [], total: 0, pagina: 1, limite: 10 });
  const app = crearApp({
    nucleoUrl: `http://127.0.0.1:${nucleo.address().port}`,
    timeoutMs: 2000,
    tokenRegistro: 'servicio-m1',
    guardarPostulacion: guardar,
  }).listen(0, '127.0.0.1');
  await once(app, 'listening');
  origen = `http://127.0.0.1:${app.address().port}`;
  servidores.push(nucleo, app);
});

after(() => servidores.forEach(s => s.close()));

beforeEach(() => {
  guardadas = [];
  falloMongo = null;
  nucleoCaido = false;
});

const valida = (cambios = {}) => ({
  postulanteRut: VECINO.rut,
  animalID: 'SIM-000001',
  viviendaTipo: 'casa',
  tienePatio: true,
  hayNinos: false,
  tieneOtrasMascotas: false,
  motivoAdopcion: 'Tenemos espacio y tiempo para cuidarlo.',
  consentimientoCohabitantes: true,
  ...cambios,
});

async function llamar(ruta, { metodo = 'GET', token, cuerpo, crudo } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cuerpo !== undefined || crudo !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(origen + ruta, {
    method: metodo, headers, body: crudo ?? (cuerpo === undefined ? undefined : JSON.stringify(cuerpo)),
  });
  return { estado: res.status, cuerpo: await res.json().catch(() => null), headers: res.headers };
}

const postular = (cuerpo, token = 't-vecino') =>
  llamar('/api/adopciones/postulaciones', { metodo: 'POST', token, cuerpo });

test('HU-02 login: el núcleo autentica, devuelve perfil y no se guarda en caché', async () => {
  const ok = await llamar('/api/nucleo/sesiones', { metodo: 'POST', cuerpo: { rut: '11111111-1', clave: 'clave-ficticia' } });
  assert.equal(ok.estado, 201);
  assert.equal(ok.cuerpo.perfil, 'vecino');
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  const f = await llamar('/api/nucleo/sesiones', { metodo: 'POST', cuerpo: { rut: '17777777-3', clave: 'clave-ficticia' } });
  assert.equal(f.cuerpo.perfil, 'funcionario');
});

test('HU-02 login: errores de autenticación (clave, RUT, datos faltantes, JSON, núcleo caído)', async () => {
  const sesion = cuerpo => llamar('/api/nucleo/sesiones', { metodo: 'POST', cuerpo });
  assert.equal((await sesion({ rut: '11111111-1', clave: 'mala' })).cuerpo.error.codigo, 'CREDENCIALES_INVALIDAS');
  assert.equal((await sesion({ rut: '1-9', clave: 'x' })).cuerpo.error.codigo, 'RUT_INVALIDO');
  assert.equal((await sesion({ rut: '11111111-1' })).cuerpo.error.codigo, 'DATOS_FALTANTES');
  const roto = await llamar('/api/nucleo/sesiones', { metodo: 'POST', crudo: '{"rut":' });
  assert.equal(roto.cuerpo.error.codigo, 'JSON_INVALIDO');
  nucleoCaido = true;
  assert.equal((await sesion({ rut: '11111111-1', clave: 'clave-ficticia' })).estado, 503);
});

test('HU-02 redirección por perfil: cada token solo abre su portal (200 / 403 / 401)', async () => {
  const acceso = (perfil, token) => llamar(`/api/adopciones/acceso/${perfil}`, { token });
  assert.equal((await acceso('vecino', 't-vecino')).estado, 200);
  assert.equal((await acceso('funcionario', 't-funcionario')).estado, 200);
  assert.equal((await acceso('funcionario', 't-vecino')).cuerpo.error.codigo, 'PERFIL_NO_AUTORIZADO');
  assert.equal((await acceso('vecino', 't-funcionario')).cuerpo.error.codigo, 'PERFIL_NO_AUTORIZADO');
  assert.equal((await acceso('vecino')).cuerpo.error.codigo, 'TOKEN_REQUERIDO');
  assert.equal((await acceso('vecino', 'token-falso')).cuerpo.error.codigo, 'TOKEN_INVALIDO');
});

test('HU-02 autorización: sin token 401, funcionario 403 y no se guarda nada', async () => {
  assert.equal((await postular(valida(), null)).estado, 401);
  const f = await postular(valida({ postulanteRut: FUNCIONARIO.rut }), 't-funcionario');
  assert.equal(f.estado, 403);
  assert.equal(f.cuerpo.error.codigo, 'PERFIL_NO_AUTORIZADO');
  assert.equal(guardadas.length, 0);
});

test('HU-02 identidad: RUT con formato inválido 400 y RUT ajeno 403', async () => {
  for (const rut of ['11.111.111-1', '111111111', '11111111-X', '', 123]) {
    assert.equal((await postular(valida({ postulanteRut: rut }))).estado, 400, String(rut));
  }
  const ajeno = await postular(valida({ postulanteRut: '12222222-5' }));
  assert.equal(ajeno.estado, 403);
  assert.equal(ajeno.cuerpo.error.codigo, 'RUT_NO_COINCIDE');
  assert.equal(guardadas.length, 0);
});

test('HU-02 requisitos del formulario: vivienda, booleanos, motivo y consentimiento', async () => {
  const invalidos = [
    { viviendaTipo: 'castillo' }, { tienePatio: 'si' }, { hayNinos: null },
    { tieneOtrasMascotas: 1 }, { motivoAdopcion: '   ' }, { motivoAdopcion: 'x'.repeat(1001) },
    { consentimientoCohabitantes: false }, { consentimientoCohabitantes: 'true' },
    { animalID: '../SIM-000001' },
  ];
  for (const cambio of invalidos) {
    const r = await postular(valida(cambio));
    assert.equal(r.estado, 400, JSON.stringify(cambio));
    assert.equal(r.cuerpo.error.codigo, 'DATO_INVALIDO');
  }
  assert.equal(guardadas.length, 0);
  assert.equal((await postular(valida({ motivoAdopcion: 'x'.repeat(1000) }))).estado, 201);
});

test('HU-02 animal: inexistente 404 y no apto (sin microchip o fallecido) 409', async () => {
  assert.equal((await postular(valida({ animalID: 'SIM-999999' }))).cuerpo.error.codigo, 'ANIMAL_NO_ENCONTRADO');
  for (const animalID of ['SIM-000003', 'SIM-000004']) {
    const r = await postular(valida({ animalID }));
    assert.equal(r.estado, 409);
    assert.equal(r.cuerpo.error.codigo, 'ANIMAL_NO_DISPONIBLE');
  }
});

test('HU-02 prohibición de tenencia (RN-04): 409 y no se guarda', async () => {
  const r = await postular(valida({ postulanteRut: VECINO_PROHIBIDO.rut }), 't-prohibido');
  assert.equal(r.estado, 409);
  assert.equal(r.cuerpo.error.codigo, 'PROHIBICION_TENENCIA');
  assert.equal(guardadas.length, 0);
});

test('HU-02 alta correcta: 201, estado recibida, Location y RUT confirmado por el núcleo', async () => {
  const r = await postular(valida());
  assert.equal(r.estado, 201);
  assert.equal(r.cuerpo.estado, 'recibida');
  assert.equal(r.cuerpo.postulanteRut, VECINO.rut);
  assert.equal(r.headers.get('location'), `/api/adopciones/postulaciones/${r.cuerpo.postulacionID}`);
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('HU-02 RN-06: máximo dos postulaciones activas y sin duplicados', async () => {
  assert.equal((await postular(valida({ animalID: 'SIM-000001' }))).estado, 201);
  assert.equal((await postular(valida({ animalID: 'SIM-000001' }))).cuerpo.error.codigo, 'POSTULACION_DUPLICADA');
  assert.equal((await postular(valida({ animalID: 'SIM-000002' }))).estado, 201);
  const tercera = await postular(valida({ animalID: 'SIM-000006' }));
  assert.equal(tercera.estado, 409);
  assert.equal(tercera.cuerpo.error.codigo, 'LIMITE_POSTULACIONES');
  guardadas[0].estado = 'rechazada'; // una deja de estar activa
  assert.equal((await postular(valida({ animalID: 'SIM-000006' }))).estado, 201);
});

test('HU-02 MongoDB: fallo de conexión 503 controlado y duplicado concurrente (E11000) 409', async () => {
  falloMongo = new Error('MongoNetworkError');
  const caido = await postular(valida());
  assert.equal(caido.estado, 503);
  assert.equal(caido.cuerpo.error.codigo, 'SERVICIO_NO_DISPONIBLE');
  falloMongo = Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
  const duplicado = await postular(valida());
  assert.equal(duplicado.estado, 409);
  assert.equal(duplicado.cuerpo.error.codigo, 'POSTULACION_DUPLICADA');
});

test('HU-02 consulta: el vecino solo ve sus propias postulaciones', async () => {
  const propia = await llamar(`/api/adopciones/postulaciones?postulanteRut=${VECINO.rut}`, { token: 't-vecino' });
  assert.equal(propia.estado, 200);
  const ajena = await llamar('/api/adopciones/postulaciones?postulanteRut=12222222-5', { token: 't-vecino' });
  assert.equal(ajena.estado, 403);
});
