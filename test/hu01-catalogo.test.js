// HU-01 – Catálogo de animales disponibles.
// Desarrollo original: Ignacio Rivera. Verificación y mantención (ES4): Kristobal Ledezma.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { crearApp } from '../src/app.js';

const RUTA = '/api/adopciones/animales-disponibles';
const usuarios = new Map([
  ['vecino', { rut: '11111111-1', perfil: 'vecino' }],
  ['funcionario', { rut: '17777777-3', perfil: 'funcionario' }],
  ['admin', { rut: '30000000-5', perfil: 'admin' }],
]);

// Réplica reducida del M1 simulado: usa "animalId" y los estados del contrato.
const ANIMALES_M1 = [
  { animalId: 'SIM-000001', nombre: 'Luna', especie: 'perro', estado: 'con_microchip', microchip: '900000000000001' },
  { animalId: 'SIM-000002', nombre: 'Michi', especie: 'gato', estado: 'inscrito', microchip: '900000000000002' },
  { animalId: 'SIM-000003', nombre: 'Toby', especie: 'perro', estado: 'registrado', microchip: null },
  { animalId: 'SIM-000004', nombre: 'Rocky', especie: 'perro', estado: 'fallecido', microchip: '900000000000004' },
  { animalId: 'SIM-000005', nombre: 'Nala', especie: 'gato', estado: 'inscrito', microchip: '' },
  { animalId: 'SIM-000006', nombre: 'Max', especie: 'perro', estado: 'inscrito', microchip: '900000000000006' },
  { animalId: 'SIM-000007', nombre: 'Pulga', especie: 'perro', estado: 'con_microchip', microchip: '900000000000007' },
];

let modoM1 = 'ok';
let asignados = [];
let origen;
const servidores = [];

before(async () => {
  const nucleo = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/nucleo/sesiones/actual') {
      const usuario = usuarios.get(req.headers.authorization?.slice(7));
      res.statusCode = usuario ? 200 : 401;
      return res.end(JSON.stringify(usuario ?? {}));
    }
    if (req.url === '/api/registro/animales') {
      assert.equal(req.headers.authorization, 'Bearer servicio-m1');
      if (modoM1 === 'caido') { res.statusCode = 500; return res.end('{}'); }
      if (modoM1 === 'formato') return res.end(JSON.stringify({ inesperado: true }));
      return res.end(JSON.stringify({ datos: ANIMALES_M1, total: ANIMALES_M1.length }));
    }
    res.statusCode = 404;
    res.end('{}');
  }).listen(0, '127.0.0.1');
  await once(nucleo, 'listening');

  const repositorio = () => {};
  repositorio.animalesNoDisponibles = async () => {
    if (asignados === 'error') throw new Error('MongoDB no responde');
    return asignados;
  };

  const app = crearApp({
    nucleoUrl: `http://127.0.0.1:${nucleo.address().port}`,
    tokenRegistro: 'servicio-m1',
    guardarPostulacion: repositorio,
  }).listen(0, '127.0.0.1');
  await once(app, 'listening');
  origen = `http://127.0.0.1:${app.address().port}`;
  servidores.push(nucleo, app);
});

after(() => servidores.forEach(s => s.close()));

async function consultar(query = '', perfil = 'vecino', ruta = RUTA) {
  const headers = perfil ? { Authorization: `Bearer ${perfil}` } : {};
  const res = await fetch(`${origen}${ruta}${query}`, { headers });
  return { estado: res.status, cuerpo: await res.json() };
}

test('HU-01: lista solo animales aptos (con microchip y estado con_microchip/inscrito)', async () => {
  modoM1 = 'ok'; asignados = [];
  const { estado, cuerpo } = await consultar();
  assert.equal(estado, 200);
  assert.deepEqual(cuerpo.datos.map(a => a.animalID), ['SIM-000001', 'SIM-000002', 'SIM-000006', 'SIM-000007']);
  assert.equal(cuerpo.total, 4);
});

test('HU-01: conserva el identificador de M1 (animalId → animalID) sin alterarlo', async () => {
  const { cuerpo } = await consultar();
  assert.deepEqual(cuerpo.datos[0], {
    animalID: 'SIM-000001', especie: 'perro', nombre: 'Luna', microship: '900000000000001',
  });
});

test('HU-01: filtra por especie sin distinguir mayúsculas', async () => {
  const { estado, cuerpo } = await consultar('?especie=GATO');
  assert.equal(estado, 200);
  assert.deepEqual(cuerpo.datos.map(a => a.animalID), ['SIM-000002']);
  assert.equal(cuerpo.total, 1);
});

test('HU-01: pagina los resultados y respeta el total', async () => {
  const p1 = await consultar('?page=1&limit=3');
  const p2 = await consultar('?page=2&limit=3');
  assert.deepEqual(p1.cuerpo.datos.map(a => a.animalID), ['SIM-000001', 'SIM-000002', 'SIM-000006']);
  assert.deepEqual(p2.cuerpo.datos.map(a => a.animalID), ['SIM-000007']);
  assert.equal(p2.cuerpo.page, 2);
  assert.equal(p2.cuerpo.limit, 3);
  assert.equal(p2.cuerpo.total, 4);
  const vacia = await consultar('?page=9&limit=3');
  assert.deepEqual(vacia.cuerpo.datos, []);
});

test('HU-01: rechaza paginación inválida con 400', async () => {
  for (const query of ['?page=0', '?page=-1', '?limit=101', '?limit=abc', '?page=1.5']) {
    const { estado, cuerpo } = await consultar(query);
    assert.equal(estado, 400, query);
    assert.equal(cuerpo.error.codigo, 'PARAMETROS_PAGINACION_INVALIDOS');
  }
});

test('HU-01: perfiles — vecino y funcionario ven el catálogo; otro perfil 403; sin sesión 401', async () => {
  assert.equal((await consultar('', 'vecino')).estado, 200);
  assert.equal((await consultar('', 'funcionario')).estado, 200);
  assert.equal((await consultar('', 'admin')).cuerpo.error.codigo, 'PERFIL_NO_AUTORIZADO');
  assert.equal((await consultar('', null)).estado, 401);
  assert.equal((await consultar('', 'token-desconocido')).estado, 401);
});

test('HU-01: la ruta alias /api/adopciones/catalogo responde igual', async () => {
  const { estado, cuerpo } = await consultar('', 'vecino', '/api/adopciones/catalogo');
  assert.equal(estado, 200);
  assert.equal(cuerpo.total, 4);
});

test('HU-01: si M1 falla o responde con otro formato, 503 sin detalles internos', async () => {
  for (const modo of ['caido', 'formato']) {
    modoM1 = modo;
    const { estado, cuerpo } = await consultar();
    assert.equal(estado, 503);
    assert.equal(cuerpo.error.codigo, 'SERVICIO_NO_DISPONIBLE');
  }
  modoM1 = 'ok';
});

test('HU-01/HU-05: oculta animales con adopción aprobada o concretada en MongoDB (M1 simulado no persiste el tutor)', async () => {
  asignados = ['SIM-000001', 'SIM-000007'];
  const { estado, cuerpo } = await consultar();
  assert.equal(estado, 200);
  assert.deepEqual(cuerpo.datos.map(a => a.animalID), ['SIM-000002', 'SIM-000006']);
  assert.equal(cuerpo.total, 2);

  asignados = 'error';
  assert.equal((await consultar()).estado, 503);
  asignados = [];
});
