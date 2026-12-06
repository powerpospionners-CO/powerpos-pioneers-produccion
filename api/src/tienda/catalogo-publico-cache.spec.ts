import { of, lastValueFrom } from 'rxjs';
import { catalogoEnCache, olvidarCatalogos, FRESCO_MS, VIGENTE_MS } from './catalogo-publico.cache';
import { CatalogoCambiosInterceptor } from './catalogo-cambios.interceptor';

describe('copia breve del catálogo público', () => {
  beforeEach(() => olvidarCatalogos());

  it('varias visitas al mismo tiempo hacen una sola consulta', async () => {
    let n = 0;
    const cargar = () => new Promise((r) => setTimeout(() => r({ v: ++n }), 5));
    const [a, b, c] = await Promise.all([catalogoEnCache('x', cargar), catalogoEnCache('x', cargar), catalogoEnCache('x', cargar)]);
    expect(n).toBe(1);
    expect([a, b, c]).toEqual([{ v: 1 }, { v: 1 }, { v: 1 }]);
    expect(await catalogoEnCache('x', cargar)).toEqual({ v: 1 });
  });

  it('pasado el tiempo fresco responde con la copia y la renueva por detrás', async () => {
    let n = 0;
    const cargar = async () => ({ v: ++n });
    await catalogoEnCache('x', cargar);
    const t = Date.now();
    expect(await catalogoEnCache('x', cargar, t + FRESCO_MS + 1)).toEqual({ v: 1 });
    await new Promise((r) => setImmediate(r));
    expect(n).toBe(2);
    expect(await catalogoEnCache('x', cargar)).toEqual({ v: 2 });
  });

  it('una copia demasiado vieja no se usa', async () => {
    let n = 0;
    const cargar = async () => ({ v: ++n });
    await catalogoEnCache('x', cargar);
    expect(await catalogoEnCache('x', cargar, Date.now() + VIGENTE_MS + 1)).toEqual({ v: 2 });
  });

  it('un error no queda guardado', async () => {
    await expect(catalogoEnCache('x', async () => { throw new Error('caída'); })).rejects.toThrow('caída');
    expect(await catalogoEnCache('x', async () => 'ok')).toBe('ok');
  });

  it('cualquier escritura descarta la copia, también la que se estaba consultando', async () => {
    let n = 0;
    await catalogoEnCache('x', async () => ++n);
    const ctx = (method: string) => ({ getType: () => 'http', switchToHttp: () => ({ getRequest: () => ({ method }) }) }) as any;
    const i = new CatalogoCambiosInterceptor();
    await lastValueFrom(i.intercept(ctx('GET'), { handle: () => of(1) }));
    expect(await catalogoEnCache('x', async () => ++n)).toBe(1);
    await lastValueFrom(i.intercept(ctx('PATCH'), { handle: () => of(1) }));
    expect(await catalogoEnCache('x', async () => ++n)).toBe(2);
    let soltar!: (v: number) => void;
    const lenta = catalogoEnCache('y', () => new Promise<number>((r) => (soltar = r)));
    olvidarCatalogos();
    soltar(1);
    await lenta;
    expect(await catalogoEnCache('y', async () => 99)).toBe(99);
  });
});
