import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { finalize } from 'rxjs';
import { olvidarCatalogos } from './catalogo-publico.cache';

// Cualquier escritura (venta, producto, precio, configuración de la tienda, pedido) puede cambiar
// lo que muestra una tienda: se descarta la copia del catálogo para que la próxima visita la rehaga.
@Injectable()
export class CatalogoCambiosInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    if (ctx.getType() !== 'http') return next.handle();
    const metodo = ctx.switchToHttp().getRequest()?.method;
    if (!metodo || ['GET', 'HEAD', 'OPTIONS'].includes(metodo)) return next.handle();
    return next.handle().pipe(finalize(olvidarCatalogos));
  }
}
