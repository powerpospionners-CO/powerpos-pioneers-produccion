// asar 3 y rimraf 2 esperan callbacks y glob.sync. El motor que resuelve
// patrones es glob 14 corregido; no se conserva código de glob antiguo.
const moderno = require('glob-modern');
const { promisify } = require('node:util');
function glob(patron, opciones, callback) {
  if (typeof opciones === 'function') { callback = opciones; opciones = {}; }
  const resultado = moderno.glob(patron, opciones || {});
  if (callback) resultado.then(r => callback(null, r), e => callback(e));
  return resultado;
}
Object.assign(glob, moderno, { glob, sync: moderno.globSync });
glob[promisify.custom] = moderno.glob;
module.exports = glob;
