// HU-05 – Concretar adopciones (verificación ES4, Kristobal Ledezma).
// Complementa test/concrecion.test.js con errores externos, duplicados y concurrencia.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { after, before, beforeEach, test } from 'node:test';
import { crearApp } from '../src/app.js';

const ID = '671234567890123456789012';
const ID_2 = '671234567890123456789013';
const CONFIRMAR = { estado: 'adopcion_concretada', retiroFisicoConfirmado: true, actaFirmada: true };

let respuestaM1;
let demoraM1 = 0;
let llamadasM1 = 0;
let base;
let origen;
const servidores = [];

// Repositorio en memoria con la misma semántica que la transacción de MongoDB:
// serializa por animal, exige estado "aprobada" y descarta el cambio si notificar() falla.
function crearRepositorio() {
  let cola = Promise.resolve();
  const repo = () => {};
  repo.operacionesConcrecion = {
    obtener: async id => (base.get(id) ? { ...base.get(id) } : null),
    concretar(id, animalID, cambios, notificar) {
      const tarea = cola.then(async () => {
        const otra = [...base.entries()].find(([k, p]) =>
          k !== id && p.animalID === animalID && p.estado === 'adopcion_concretada');
        if (otra) return { conflicto: 'ANIMAL_NO_DISPONIBLE' };
        const actual = base.get(id);
        if (!actual || actual.estado !== 'aprobada') return { conflicto: 'TRANSICION_INVALIDA' };
        const borrador = { ...actual, ...cambios, estado: 'adopcion_concretada' };
        await notificar(borrador); // si lanza, no se confirma (rollback)
        base.set(id, borrador);
        return { documento: borrador };
      });
      cola = tarea.catch(() => {});
      return tarea;
    },
  };
  return repo;
}

before(async () => {
  const nucleo = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/nucleo/sesiones/actual') {
      const perfiles = { 'Bearer funcionario': 'funcionario', 'Bearer vecino': 'vecino' };
      const perfil = perfiles[req.headers.authorization];
      res.statusCode = perfil ? 200 : 401;
      return res.end(JSON.stringify(perfil ? { perfil, rut: perfil === 'funcionario' ? '17777777-3' : '11111111-1' } : {}));
    }
    if (/^\/api\/registro\/animales\/[^/]+\/tutor$/.test(req.url) && req.method === 'PATCH') {
      llamadasM1++;
      let cuerpo = '';
      for await (const parte of req) cuerpo += parte;
      const { tutorRut } = JSON.parse(cuerpo);
      if (demoraM1) await new Promise(r => setTimeout(r, demoraM1));
      const animalId = decodeURIComponent(req.url.split('/')[4]);
      const r = typeof respuestaM1 === 'function' ? respuestaM1({ animalId, tutorRut }) : respuestaM1;
      res.statusCode = r.estado;
      return res.end(JSON.stringify(r.datos ?? {}));
    }
    res.statusCode = 404;
    res.end('{}');
  }).listen(0, '127.0.0.1');
  await once(nucleo, 'listening');
  const app = crearApp({
    nucleoUrl: `http://127.0.0.1:${nucleo.address().port}`,
    timeoutMs: 300,
    guardarPostulacion: crearRepositorio(),
  }).listen(0, '127.0.0.1');
  await once(app, 'listening');
  origen = `http://127.0.0.1:${app.address().port}`;
  servidores.push(nucleo, app);
});

after(() => servidores.forEach(s => s.close()));

beforeEach(() => {
  base = new Map([
    [ID, { postulacionID: ID, animalID: 'SIM-000001', postulanteRut: '12222222-5', estado: 'aprobada' }],
    [ID_2, { postulacionID: ID_2, animalID: 'SIM-000001', postulanteRut: '11111111-1', estado: 'aprobada' }],
  ]);
  // M1 simulado: acepta y devuelve el animal con el nuevo tutor (aunque no lo persiste).
  respuestaM1 = ({ animalId, tutorRut }) => ({ estado: 200, datos: { animalId, tutorRut } });
  demoraM1 = 0;
  llamadasM1 = 0;
});

async function concretar(id = ID, cuerpo = CONFIRMAR, token = 'funcionario') {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${origen}/api/adopciones/postulaciones/${id}`, {
    method: 'PATCH', headers, body: JSON.stringify(cuerpo),
  });
  return { estado: res.status, cuerpo: await res.json() };
}

test('HU-05: sin sesión 401 y vecino 403; nunca llama a M1', async () => {
  assert.equal((await concretar(ID, CONFIRMAR, null)).estado, 401);
  assert.equal((await concretar(ID, CONFIRMAR, 'vecino')).estado, 403);
  assert.equal(llamadasM1, 0);
  assert.equal(base.get(ID).estado, 'aprobada');
});

test('HU-05: identificador inválido y confirmaciones no booleanas → 400', async () => {
  assert.equal((await concretar('abc')).cuerpo.error.codigo, 'ID_INVALIDO');
  assert.equal((await concretar(ID, { ...CONFIRMAR, actaFirmada: 'si' })).estado, 400);
  assert.equal(llamadasM1, 0);
});

test('HU-05: postulación inexistente → 404', async () => {
  const { estado, cuerpo } = await concretar('aaaaaaaaaaaaaaaaaaaaaaaa');
  assert.equal(estado, 404);
  assert.equal(cuerpo.error.codigo, 'POSTULACION_NO_ENCONTRADA');
});

test('HU-05: transiciones inválidas (recibida, rechazada, cancelada) → 409 sin llamar a M1', async () => {
  for (const estado of ['recibida', 'en_evaluación', 'rechazada', 'cancelada']) {
    base.get(ID).estado = estado;
    const r = await concretar();
    assert.equal(r.estado, 409, estado);
    assert.equal(r.cuerpo.error.codigo, 'TRANSICION_INVALIDA');
  }
  assert.equal(llamadasM1, 0);
});

test('HU-05: errores de M1 (404, 409, 500, tiempo agotado) no dejan la adopción concretada', async () => {
  const casos = [
    [{ estado: 404 }, 404, 'ANIMAL_NO_ENCONTRADO'],
    [{ estado: 409 }, 409, 'TUTOR_NO_ACTUALIZADO'],
    [{ estado: 500 }, 503, 'SERVICIO_NO_DISPONIBLE'],
  ];
  for (const [m1, http, codigo] of casos) {
    respuestaM1 = m1;
    const r = await concretar();
    assert.equal(r.estado, http);
    assert.equal(r.cuerpo.error.codigo, codigo);
    assert.equal(base.get(ID).estado, 'aprobada');
  }
  respuestaM1 = ({ animalId, tutorRut }) => ({ estado: 200, datos: { animalId, tutorRut } });
  demoraM1 = 1000; // mayor que timeoutMs
  const lento = await concretar();
  assert.equal(lento.estado, 503);
  assert.equal(base.get(ID).estado, 'aprobada');
});

test('HU-05: éxito registra estado final, funcionario, fecha y confirmaciones', async () => {
  const { estado, cuerpo } = await concretar();
  assert.equal(estado, 200);
  assert.equal(cuerpo.datos.estado, 'adopcion_concretada');
  assert.equal(cuerpo.datos.concretadaPor, '17777777-3');
  assert.equal(cuerpo.datos.retiroFisicoConfirmado, true);
  assert.equal(cuerpo.datos.actaFirmada, true);
  assert.ok(!Number.isNaN(Date.parse(cuerpo.datos.fechaConcrecion)));
  assert.equal(base.get(ID).estado, 'adopcion_concretada');
  assert.equal(llamadasM1, 1);
});

test('HU-05: no hay concreciones duplicadas (reintento ni doble clic simultáneo)', async () => {
  demoraM1 = 50;
  const [a, b] = await Promise.all([concretar(), concretar()]);
  assert.deepEqual([a.estado, b.estado].sort(), [200, 409]);
  assert.equal(llamadasM1, 1);
  assert.equal((await concretar()).estado, 409);
  assert.equal(llamadasM1, 1);
});

test('HU-05: un mismo animal no puede concretarse con dos postulaciones distintas', async () => {
  assert.equal((await concretar(ID)).estado, 200);
  const segunda = await concretar(ID_2);
  assert.equal(segunda.estado, 409);
  assert.equal(segunda.cuerpo.error.codigo, 'ANIMAL_NO_DISPONIBLE');
  assert.equal(base.get(ID_2).estado, 'aprobada');
});
