const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const m={exports:{}};
new Function('exports',ts.transpileModule(fs.readFileSync('lib/presentacionDistribuidor.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m.exports);
const {resumenComisiones,estadoPedidoDistribuidor}=m.exports;
test('el resumen separa crédito, revisión, comisiones disponibles y liquidadas, sin habilitar cancelados ni ocultar pagos anteriores',()=>{
 const pedido={estado:'ENTREGADO',comisionMonto:'1000',liquidacionId:null};
 const registros=[{...pedido,estadoGestion:'PAGADO',comisionDisponible:true},{...pedido,estadoGestion:'PENDIENTE_PAGO',saldoPendiente:5000},{...pedido,estadoGestion:'EN_REVISION'},{...pedido,estadoGestion:'PAGADO',liquidacionId:8},{...pedido,estado:'ANULADO',liquidacionId:9}];
 assert.deepEqual(resumenComisiones(registros),{disponible:1000,pendiente:1000,revision:1000,liquidada:2000});
 assert.equal(estadoPedidoDistribuidor(registros[1]).texto,'Pendiente de pago');
 assert.equal(estadoPedidoDistribuidor(registros[4]).texto,'Cancelado');
 assert.equal(estadoPedidoDistribuidor(registros[3]).texto,'Comisión liquidada');
});
