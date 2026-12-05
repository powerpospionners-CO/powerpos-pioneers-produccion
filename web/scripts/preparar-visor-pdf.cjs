const fs = require('node:fs');
const path = require('node:path');
const paquete = path.dirname(require.resolve('pdfjs-dist/package.json'));
const version = require('pdfjs-dist/package.json').version;
const destino = path.join(__dirname, '..', 'public', 'vendor', 'pdfjs', version);
fs.mkdirSync(destino, { recursive: true });
// LiteSpeed sirve .mjs como text/plain; .js conserva el módulo con MIME JavaScript.
fs.copyFileSync(path.join(paquete, 'legacy', 'build', 'pdf.worker.min.mjs'), path.join(destino, 'pdf.worker.legacy.min.js'));
fs.cpSync(path.join(paquete, 'standard_fonts'), path.join(destino, 'standard_fonts'), { recursive: true });
console.log(`Visor PDF local preparado (${version}).`);
