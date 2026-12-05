type UsuarioPanel = { rol: string; plan?: string; permisos?: Record<string, boolean>; permisosUsuario?: Record<string, boolean | { ver: boolean }> };
export function verModuloPanel(u: UsuarioPanel | null, modulo: string) {
  if (!u || !['ADMIN_EMPRESA', 'GERENTE'].includes(u.rol)) return false;
  const individual = u.permisosUsuario?.[modulo];
  if (individual === false || (typeof individual === 'object' && individual.ver !== true)) return false;
  if (typeof u.permisos?.[modulo] === 'boolean') return u.permisos[modulo];
  const planes: Record<string, string[]> = { BASICO: ['pos', 'productos'], MEDIUM: ['pos', 'dashboard', 'productos', 'inventario', 'clientes', 'configuracion'], PREMIUM: ['pos', 'dashboard', 'productos', 'inventario', 'clientes', 'financiero', 'reportes', 'configuracion'] };
  return (planes[u.plan || 'BASICO'] || planes.BASICO).includes(modulo);
}
