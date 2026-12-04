"use client";
export default function CodigoDistribuidor({valor,onChange,disabled=false}:{valor:string;onChange:(codigo:string)=>void;disabled?:boolean}) {
 return <label className="my-3 block text-sm">Código del distribuidor que te recomendó (opcional)<input type="text" maxLength={50} autoComplete="off" value={valor} disabled={disabled} onChange={e=>onChange(e.target.value)} placeholder="Ingresa el código del distribuidor" className="mt-1 block w-full rounded-lg border border-gray-600 bg-transparent p-3" /></label>;
}
