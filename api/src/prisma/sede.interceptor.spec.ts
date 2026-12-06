import { ExecutionContext, ServiceUnavailableException } from '@nestjs/common';
import { SSE_METADATA } from '@nestjs/common/constants';
import { firstValueFrom, of } from 'rxjs';
import { PrismaService } from './prisma.service';
import { SedeInterceptor } from './sede.interceptor';

describe('Branch cutover barrier',()=>{
  it('mantiene liveness disponible sin consultar una base caída', async () => {
    const db = prisma();
    db.estadoAislamiento.mockRejectedValue(new Error('base caída'));
    await expect(firstValueFrom(new SedeInterceptor(db as unknown as PrismaService).intercept(contexto('/health'), handler))).resolves.toBe('ok');
    expect(db.estadoAislamiento).not.toHaveBeenCalled();
  });
  const handler={handle:()=>of('ok')};
  it('sirve las fotos reducidas sin sede ni base de datos, y solo para leer', async () => {
    const db = { ...prisma(), aislamientoActivo: true };
    const i = new SedeInterceptor(db as unknown as PrismaService);
    await expect(firstValueFrom(i.intercept(contexto('/img/400/catalogo/catalogo-1-2.png'), handler))).resolves.toBe('ok');
    expect(db.estadoAislamiento).not.toHaveBeenCalled();
    await expect(firstValueFrom(i.intercept(contexto('/img/400/catalogo/x.png', false, 'POST'), handler))).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  function contexto(url:string,sse=false,verbo='GET'){
    const method=()=>undefined;
    if(sse)Reflect.defineMetadata(SSE_METADATA,true,method);
    return {switchToHttp:()=>({getRequest:()=>({method:verbo,url})}),getHandler:()=>method} as unknown as ExecutionContext;
  }
  function prisma(suspendidas=false){
    return {aislamientoActivo:false,estadoAislamiento:jest.fn(async()=>({activo:false,escriturasSuspendidas:suspendidas})),conEscritura:jest.fn(async(_origen:string,trabajo:()=>Promise<unknown>)=>trabajo())};
  }
  it('drains GET handlers as well as writes before the initial copy',async()=>{
    const db=prisma();
    await expect(firstValueFrom(new SedeInterceptor(db as unknown as PrismaService).intercept(contexto('/inventario'),handler))).resolves.toBe('ok');
    expect(db.conEscritura).toHaveBeenCalledTimes(1);
  });
  it('blocks reads during the copy while retaining the health endpoint',async()=>{
    const db=prisma(true),interceptor=new SedeInterceptor(db as unknown as PrismaService);
    await expect(firstValueFrom(interceptor.intercept(contexto('/inventario'),handler))).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(firstValueFrom(interceptor.intercept(contexto('/'),handler))).resolves.toBe('ok');
    expect(db.conEscritura).not.toHaveBeenCalled();
  });
  it('does not retain a permanent cutover lease for an event stream',async()=>{
    const db=prisma();
    await expect(firstValueFrom(new SedeInterceptor(db as unknown as PrismaService).intercept(contexto('/pedidos/eventos',true),handler))).resolves.toBe('ok');
    expect(db.conEscritura).not.toHaveBeenCalled();
  });
  it('permite solo la lectura legal pública sin asignar una sede ni abrir rutas privadas', async()=>{
    const db = { ...prisma(), aislamientoActivo: true };
    const interceptor = new SedeInterceptor(db as unknown as PrismaService);
    await expect(firstValueFrom(interceptor.intercept(contexto('/legal-plataforma'), handler))).resolves.toBe('ok');
    for (const ruta of ['/legal-plataforma/gestion','/legal-plataforma/otra','/legal-plataforma-extra','/clientes']) await expect(firstValueFrom(interceptor.intercept(contexto(ruta),handler))).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(firstValueFrom(interceptor.intercept(contexto('/legal-plataforma',false,'PATCH'),handler))).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('allows the signed WhatsApp controller to resolve callbacks without a logged-in tenant', async()=>{
    const db = { ...prisma(), aislamientoActivo: true };
    await expect(firstValueFrom(new SedeInterceptor(db as unknown as PrismaService).intercept(contexto('/webhooks/whatsapp'),handler))).resolves.toBe('ok');
    await expect(firstValueFrom(new SedeInterceptor(db as unknown as PrismaService).intercept(contexto('/webhooks/otro'),handler))).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
