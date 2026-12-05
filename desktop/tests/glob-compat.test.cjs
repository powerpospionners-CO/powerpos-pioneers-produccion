const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { promisify } = require('node:util');
const glob = require('glob');
test('el empaquetador conserva callbacks y excluye rutas absolutas dentro de carpetas con llaves', async () => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(),'powerpos-glob-'));
  try {
    const carpeta = path.join(base,'{datos}'); await fs.mkdir(carpeta);
    await fs.writeFile(path.join(carpeta,'visible.txt'),'prueba');
    const oculto=path.join(carpeta,'privado.txt'); await fs.writeFile(oculto,'no empaquetar');
    const opciones={cwd:carpeta,ignore:[oculto.replaceAll('\\','/')],absolute:false};
    const porCallback = await new Promise((resolve,reject)=>glob('*.txt',opciones,(e,r)=>e?reject(e):resolve(r)));
    assert.deepEqual(porCallback,['visible.txt']);
    assert.deepEqual(glob.sync('*.txt',opciones),['visible.txt']);
    assert.deepEqual(await promisify(glob.glob)('*.txt',opciones),['visible.txt']);
  } finally { await fs.rm(base,{recursive:true,force:true}); }
});
test('asar empaqueta y recupera archivos con el motor corregido', async () => {
  const asar=require('@electron/asar');
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'powerpos-asar-'));
  try {
    const carpeta=path.join(base,'app');await fs.mkdir(carpeta);
    await fs.writeFile(path.join(carpeta,'prueba.txt'),'contenido de prueba');
    const archivo=path.join(base,'demo.asar');await asar.createPackage(carpeta,archivo);
    assert.equal(asar.extractFile(archivo,'prueba.txt').toString(),'contenido de prueba');
  } finally { await fs.rm(base,{recursive:true,force:true}); }
});
