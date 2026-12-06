import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { MongoClient, ObjectId } from 'mongodb';
import { crearApp } from '../src/app.js';
import { crearRepositorioPostulaciones } from '../src/repositorio-postulaciones.js';

const mongod = process.env.RN07_MONGOD;
const localhost = '127.0.0.1';

async function escuchar(servidor) {
  await once(servidor.listen(0, localhost), 'listening');
  return `${localhost}:${servidor.address().port}`;
}

test('RN-07 en MongoDB: concurrencia, cancelación selectiva y reversión', {
  skip: !mongod && 'Configurar RN07_MONGOD con el ejecutable local de MongoDB',
  timeout: 60_000
}, async t => {
  const reserva = createServer();
  const host = await escuchar(reserva);
  await new Promise(resolve => reserva.close(resolve));

  const directorio = await mkdtemp(join(tmpdir(), 'adopciones-rn07-'));
  const proceso = spawn(mongod, [
    '--dbpath', directorio, '--port', host.split(':')[1], '--bind_ip', localhost,
    '--replSet', 'rn07', '--logpath', join(directorio, 'mongod.log')
  ], { stdio: 'ignore' });
  const finalizado = once(proceso, 'close');
  // Registrar un manejador antes de la conexión para no perder errores de arranque.
  finalizado.catch(() => {});

  const inicio = new MongoClient(`mongodb://${host}/?directConnection=true`,
    { serverSelectionTimeoutMS: 10_000 });
  const cliente = new MongoClient(`mongodb://${host}/?replicaSet=rn07`,
    { serverSelectionTimeoutMS: 25_000 });
  t.after(async () => {
    await Promise.all([inicio.close(), cliente.close()]);
    proceso.kill();
    await finalizado.catch(() => {});
    await rm(directorio, { recursive: true, force: true, maxRetries: 3 });
  });
  await Promise.race([inicio.connect(), finalizado.then(([codigo]) => {
    throw new Error(`MongoDB local se detuvo con código ${codigo}`);
  })]);
  await inicio.db('admin').command({
    replSetInitiate: { _id: 'rn07', members: [{ _id: 0, host }] }
  });

  const guardarPostulacion = await crearRepositorioPostulaciones(cliente);
  const db = cliente.db('tr_adopciones');
  const postulaciones = db.collection('postulaciones');
  const nucleo = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.headers.authorization !== 'Bearer funcionario') {
      res.writeHead(401);
      return res.end('{}');
    }
    if (req.url.startsWith('/api/nucleo/usuarios/')) {
      return res.end(JSON.stringify({ prohibicionTenencia: false }));
    }
    res.end(JSON.stringify({ rut: '20000000-1', perfil: 'funcionario' }));
  });
  const nucleoUrl = 'http://' + await escuchar(nucleo);
  const api = createServer(crearApp({ nucleoUrl, guardarPostulacion }));
  t.after(() => Promise.all([api, nucleo].map(servidor =>
    new Promise(resolve => servidor.close(resolve)))));
  const url = 'http://' + await escuchar(api) + '/api/adopciones/postulaciones';

  async function crear(animalID, postulanteRut, estado) {
    const _id = new ObjectId();
    await postulaciones.insertOne({
      _id, postulacionID: _id.toHexString(), animalID, postulanteRut, estado
    });
    return _id;
  }

  async function aprobar(id) {
    const respuesta = await fetch(`${url}/${id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer funcionario', 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado: 'aprobada', observaciones: 'Evaluación ficticia' })
    });
    return { status: respuesta.status, body: await respuesta.json() };
  }

  const primera = await crear('SIM-RN07', '11111111-1', 'en_evaluación');
  const segunda = await crear('SIM-RN07', '12222222-5', 'en_evaluación');
  const tercera = await crear('SIM-RN07', '20000000-1', 'recibida');
  const otroAnimal = await crear('SIM-OTRO', '11111111-1', 'recibida');
  const estados = async ids => Promise.all(ids.map(async _id =>
    (await postulaciones.findOne({ _id })).estado));

  const resultados = await Promise.all([aprobar(primera), aprobar(segunda)]);
  assert.deepEqual(resultados.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(resultados.find(({ status }) => status === 200).body.canceladas, 2);
  assert.deepEqual((await estados([primera, segunda])).sort(), ['aprobada', 'cancelada']);
  assert.deepEqual(await estados([tercera, otroAnimal]), ['cancelada', 'recibida']);
  assert.equal((await aprobar(resultados[0].status === 200 ? primera : segunda)).status, 409);

  const elegida = await crear('SIM-ROLLBACK', '11111111-1', 'en_evaluación');
  const paralela = await crear('SIM-ROLLBACK', '12222222-5', 'recibida');
  const ids = [elegida, paralela, otroAnimal];
  const antes = await postulaciones.find({ _id: { $in: ids } }).sort({ _id: 1 }).toArray();
  // El servidor de prueba permite la aprobación y rechaza el cambio de la paralela.
  await db.command({
    collMod: 'postulaciones',
    validator: { $or: [{ _id: { $ne: paralela } }, { estado: { $ne: 'cancelada' } }] }
  });
  assert.equal((await aprobar(elegida)).status, 503);
  const despues = await postulaciones.find({ _id: { $in: ids } }).sort({ _id: 1 }).toArray();
  assert.deepEqual(despues, antes);
});
