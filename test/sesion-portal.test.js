import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  entregarSesionFuncionario, tomarSesionFuncionario, validarAccesoPortal,
} from '../public/sesion-portal.js';

test('el acceso inicial verifica en el servidor el perfil devuelto por el núcleo', async () => {
  const api = async (ruta, opciones) => ({ ruta, opciones });
  for (const perfil of ['vecino', 'funcionario']) {
    const token = `sesion-ficticia-${perfil}`;
    assert.deepEqual(await validarAccesoPortal(api, { perfil, token }), {
      ruta: `/api/adopciones/acceso/${perfil}`,
      opciones: { bearer: token },
    });
  }
  assert.equal(validarAccesoPortal(() => assert.fail(), { perfil: 'comunitario' }), null);
});

test('el portal consume su sesión de traspaso una sola vez', () => {
  const datos = new Map();
  const almacen = {
    setItem: (clave, valor) => datos.set(clave, valor),
    getItem: clave => datos.get(clave) ?? null,
    removeItem: clave => datos.delete(clave),
  };
  entregarSesionFuncionario(almacen, 'sesion-ficticia');
  assert.equal(tomarSesionFuncionario(almacen), 'sesion-ficticia');
  assert.equal(tomarSesionFuncionario(almacen), null);
});
