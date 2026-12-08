const CLAVE_TRASPASO = 'adopciones:sesion-funcionario';

export function validarAccesoPortal(api, { perfil, token }) {
  if (perfil !== 'vecino' && perfil !== 'funcionario') return null;
  return api(`/api/adopciones/acceso/${perfil}`, { bearer: token });
}

export function entregarSesionFuncionario(almacen, token) {
  // Solo durante la navegación entre páginas del mismo origen.
  almacen.setItem(CLAVE_TRASPASO, token);
}

export function tomarSesionFuncionario(almacen) {
  const token = almacen.getItem(CLAVE_TRASPASO);
  almacen.removeItem(CLAVE_TRASPASO);
  return token;
}
