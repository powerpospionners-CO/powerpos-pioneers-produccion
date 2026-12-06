import { createServer } from 'node:net';
import { ImpresionService } from './impresion.service';

describe('ImpresionService', () => {
  const originalEnv = { ...process.env };
  it('amplía toda la comanda solo en Trailer y conserva las notas completas', async () => {
    const service = new ImpresionService();
    const pedido = { numero: 'PED-1-20261022-0028', ladoNombre: 'PLANCHA', detalles: [{ cantidad: 2, producto: { nombre: 'HAMBURGUESA DOBLE CARNE ESPECIAL' }, exclusiones: ['CEBOLLA'], adicionales: [{ nombre: 'TOCINETA', cantidad: 2 }], observacion: 'UNA SIN SAL Y LA OTRA CON SAL' }] };
    const empresa = { nombre: 'TRAILER DEL SABOR' };
    const grande: Buffer = await (service as any).formatearComanda(pedido, 1, empresa);
    expect(grande.includes(Buffer.from([0x1d, 0x21, 0x11]))).toBe(true);
    expect(grande.includes(Buffer.from([0x1d, 0x21, 0x00]))).toBe(true);
    const texto = grande.toString('ascii').replace(/[\x00-\x1f]/g, ' ').replace(/\s+/g, ' ');
    expect(texto).toContain('HAMBURGUESA DOBLE CARNE ESPECIAL');
    expect(texto).toContain('SIN: CEBOLLA');
    expect(texto).toContain('ADIC: TOCINETA x2');
    expect(texto).toContain('NOTA: UNA SIN SAL Y LA OTRA CON SAL');
    jest.spyOn(service as any, 'generarLogoEscPos').mockResolvedValue(Buffer.alloc(0));
    const normal: Buffer = await (service as any).formatearComanda(pedido, 7, empresa);
    expect(normal.includes(Buffer.from([0x1d, 0x21, 0x11]))).toBe(false);
  });
  it('aprovecha 48 columnas en Enchila y conserva 32 en las otras tiendas', async () => {
    const service = new ImpresionService({ empresa: { findUnique: jest.fn().mockResolvedValue({ nombre: 'Enchila Market Pereira', tipoNegocio: 'TIENDA', direccion: 'Carrera 16 # 20A - 11, Local 5 Portal de la Pradera, Dosquebradas, Risaralda' }) } } as any);
    const pedido = { numero: 'PRUEBA', total: 58000, detalles: [{ cantidad: 1, producto: { nombre: 'CHAMOY TAJIN 475 ml' }, subtotal: 28000 }, { cantidad: 2, producto: { nombre: 'CHAMOY CHILERITO 355 ml' }, subtotal: 30000 }] };
    const ticket = (await (service as any).formatearRecibo(pedido, 2)).toString('ascii');
    expect(ticket).toContain('='.repeat(48) + '\n');
    expect(ticket).toContain('$28.000'.padStart(48) + '\n');
    expect(ticket).toContain('    $15.000 c/u' + ' '.repeat(26) + '$30.000');
    expect(ticket).toContain('TOTAL' + ' '.repeat(12) + '$58.000');
    expect(ticket).toContain('2 x CHAMOY CHILERITO 355 ml');
    expect(ticket).toContain('3 articulos');
    const otro = (await (service as any).formatearRecibo(pedido, 7)).toString('ascii');
    expect(otro).toContain('='.repeat(32) + '\n');
    expect(otro).not.toContain('='.repeat(48));
  });

  it.each([1, 2])('elige un mensaje cristiano aleatorio al pie para empresa %s', async empresaId => {
    const azar = jest.spyOn(Math, 'random');
    const service = new ImpresionService();
    try {
      azar.mockReturnValueOnce(0);
      const primero = (await (service as any).formatearRecibo({ numero: '1', total: 0, detalles: [] }, empresaId)).toString('ascii');
      azar.mockReturnValueOnce(0.999999);
      const segundo = (await (service as any).formatearRecibo({ numero: '1', total: 0, detalles: [] }, empresaId)).toString('ascii');
      expect(primero).toContain('Que Dios bendiga tu dia');
      expect(segundo).not.toEqual(primero);
      expect(primero.indexOf('Que Dios')).toBeGreaterThan(primero.indexOf('GRACIAS'));
    } finally { azar.mockRestore(); }
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('permite que el agente termine la recuperación de red antes de declarar fallido un recibo', async () => {
    process.env.ESC_POS_ENABLED = 'true'; process.env.IMPRESION_MODO = 'agente';
    const eventos = { enviarYEsperar: jest.fn().mockResolvedValue({ ok: true }) };
    const service = new ImpresionService(undefined, eventos as any);
    expect(await service.imprimirRecibo({ numero: 'PRUEBA', total: 0, detalles: [] }, 1)).toEqual({ impreso: true, modo: 'agente' });
    expect(eventos.enviarYEsperar.mock.calls[0][3]).toBe(15000);
    expect(eventos.enviarYEsperar).toHaveBeenCalledTimes(1);
  });

  it('should print a customer receipt via ESC/POS when enabled', async () => {
    const server = createServer((socket) => {
      socket.on('data', () => {
        socket.end();
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('No se pudo obtener el puerto del servidor de prueba');
    }

    process.env.ESC_POS_ENABLED = 'true';
    process.env.ESC_POS_HOST = '127.0.0.1';
    process.env.ESC_POS_PORT = String(address.port);

    const service = new ImpresionService();
    try {
    const resultado = await service.imprimirRecibo(
      {
        numero: '1001',
        detalles: [
          {
            cantidad: 2,
            producto: { nombre: 'Hamburguesa' },
            exclusiones: ['sin cebolla'],
            observacion: 'sin salsa',
          },
        ],
        observacion: 'Mesa 5',
        total: 24000,
      },
      7,
    );

    expect(resultado).toEqual({ impreso: true, modo: 'tcp' });
    } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    }
  });

  it('prints the full company address across receipt lines', async () => {
    const direccion = 'Carrera 15 # 93-60, Local 201, Centro Comercial Plaza Central, Pereira, Risaralda';
    const prisma = {
      empresa: {
        findUnique: jest.fn().mockResolvedValue({
          nombre: 'Tienda',
          tipoNegocio: 'TIENDA',
          direccion,
        }),
      },
    };
    const service = new ImpresionService(prisma as any);
    const contenido = await (service as any).formatearRecibo(
      { numero: '1002', detalles: [], total: 0 },
      7,
    );
    const ticket = contenido.toString('ascii');
    const limpio = ticket.replace(/\x1b[Ea][\x00\x01]|\x1d![\x00\x11]/g, '');
    const direccionImpresora = limpio.match(/TIENDA\n([\s\S]*?)\n={10}/)?.[1];

    expect(direccionImpresora).toBeDefined();
    expect(direccionImpresora!.replace(/\s+/g, ' ').trim()).toBe(direccion);
    expect(direccionImpresora!.split('\n').every((linea) => linea.length <= 32)).toBe(true);
  });

  it('imprime solo cliente y productos en Trailer, conservando instrucciones sin datos comerciales', async () => {
    const service = new ImpresionService();
    const empresa = { nombre:'NEGOCIO PRIVADO', nit:'NIT-PRIVADO', direccion:'DIRECCION PRIVADA', telefono:'TELEFONO NEGOCIO' };
    const datos = { numero: 'PEDIDO-PRIVADO', ladoNombre: 'VAPORERA', cliente:{nombre:'Ana Perez',telefono:'TELEFONO CLIENTE'},total:987654, detalles: [{ cantidad: 2, producto: { nombre: 'Perro' }, exclusiones: ['cebolla'], adicionales: [{ nombre: 'Queso', cantidad: 2 }], observacion: '[Para llevar] Sin sal' }] };
    const contenido = (await (service as any).formatearComanda(datos, 1, empresa)).toString('ascii');
    for (const texto of ['Ana Perez', '2x Perro', 'SIN: cebolla', 'Queso x2', '[Para llevar] Sin sal']) expect(contenido.replace(/\s+/g, ' ')).toContain(texto);
    for (const dato of [...Object.values(empresa),'TELEFONO CLIENTE','PEDIDO-PRIVADO','VAPORERA','COMANDA','987654','NIT:','DIR:','TEL:']) expect(contenido).not.toContain(dato);
    const otraEmpresa = (await (service as any).formatearComanda(datos, 2, empresa)).toString('ascii');
    for(const dato of ['NEGOCIO PRIVADO','PEDIDO-PRIVADO','TELEFONO CLIENTE']) expect(otraEmpresa).toContain(dato);
  });

  it('envía Plancha y Vaporera en un solo trabajo con dos cortes de papel', async () => {
    process.env.ESC_POS_ENABLED = 'true'; process.env.IMPRESION_MODO = 'agente';
    const eventos = { enviarYEsperar: jest.fn().mockResolvedValue({ ok: true }) };
    const service = new ImpresionService(undefined, eventos as any);
    const comandas = [{ numero: '42', ladoNombre: 'PLANCHA', detalles: [{ cantidad: 1, producto: { nombre: 'AREPA BURGER SENCILLA' } }] }, { numero: '42', ladoNombre: 'VAPORERA', detalles: [{ cantidad: 1, producto: { nombre: 'PERRO SENCILLO' } }] }];
    const resultado = await service.imprimirComandas(comandas, 1);
    expect(resultado).toEqual({ impreso: true, modo: 'agente', estaciones: ['PLANCHA', 'VAPORERA'] });
    expect(eventos.enviarYEsperar).toHaveBeenCalledTimes(1);
    const bytes = eventos.enviarYEsperar.mock.calls[0][2] as Buffer;
    for (const texto of ['AREPA BURGER SENCILLA', 'PERRO SENCILLO']) expect(bytes.toString('ascii')).toContain(texto);
    const corte = Buffer.from([0x1d, 0x56, 0x41, 0x03]);
    const primero = bytes.indexOf(corte), segundo = bytes.indexOf(corte, primero + corte.length);
    expect(primero).toBeGreaterThan(0); expect(segundo).toBeGreaterThan(primero); expect(bytes.indexOf(corte, segundo + corte.length)).toBe(-1);
  });

  it('no envía lotes vacíos, estaciones repetidas o de otra empresa', async () => {
    const eventos = { enviarYEsperar: jest.fn() }; const service = new ImpresionService(undefined, eventos as any);
    const comanda = { ladoNombre: 'PLANCHA', detalles: [{ producto: { nombre: 'Arepa' } }] };
    await expect(service.imprimirComandas([], 1)).rejects.toThrow();
    await expect(service.imprimirComandas([comanda, comanda], 1)).rejects.toThrow();
    await expect(service.imprimirComandas([comanda], 2)).rejects.toThrow();
    expect(eventos.enviarYEsperar).not.toHaveBeenCalled();
  });

  it('abre el cajón antes de las comandas, sin descargar el logo ni repetir consultas de empresa', async () => {
    process.env.ESC_POS_ENABLED='true';process.env.IMPRESION_MODO='agente';
    const prisma={empresa:{findUnique:jest.fn().mockResolvedValue({nombre:'Trailer',logo:'https://example.test/logo.png'})}};
    const eventos={enviarYEsperar:jest.fn().mockResolvedValue({ok:true})};
    const service=new ImpresionService(prisma as any,eventos as any);
    const logo=jest.spyOn(service as any,'generarLogoEscPos').mockRejectedValue(new Error('No se debe descargar'));
    await service.imprimirComandas([{numero:'42',ladoNombre:'PLANCHA',detalles:[{cantidad:1,producto:{nombre:'Hamburguesa'}}]},{numero:'42',ladoNombre:'VAPORERA',detalles:[{cantidad:1,producto:{nombre:'Perro'}}]}],1,true);
    expect(logo).not.toHaveBeenCalled();expect(prisma.empresa.findUnique).toHaveBeenCalledTimes(1);
    const bytes=eventos.enviarYEsperar.mock.calls[0][2] as Buffer;
    expect(bytes.indexOf(Buffer.from([27,112,0,25,250]))).toBeLessThan(bytes.indexOf(Buffer.from('Hamburguesa')));
    expect(eventos.enviarYEsperar).toHaveBeenCalledTimes(1);
    expect(eventos.enviarYEsperar.mock.calls[0][3]).toBe(15000);
  });

  it('procesa un logo real con el módulo sharp del servidor y reutiliza su caché', async () => {
    const sharp=require('sharp');const png=await sharp({create:{width:8,height:8,channels:3,background:'#000'}}).png().toBuffer();
    const consulta=jest.spyOn(global,'fetch').mockResolvedValue({ok:true,headers:new Headers({'content-type':'image/png'}),arrayBuffer:async()=>png} as any);
    try {
      const service=new ImpresionService();const empresa={logo:'https://example.test/logo.png'};
      const logo=await (service as any).generarLogoEscPos(empresa);
      expect(logo.length).toBeGreaterThan(0);await (service as any).generarLogoEscPos(empresa);expect(consulta).toHaveBeenCalledTimes(1);
    }finally{consulta.mockRestore();}
  });
});
