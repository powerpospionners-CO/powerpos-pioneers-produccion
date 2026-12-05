import { BadRequestException } from '@nestjs/common';
import type { OpcionesCatalogo } from './catalogo.pdf';
export function opcionesCatalogo(
  query: Record<string, unknown> = {},
): OpcionesCatalogo {
  for (const campo of ['precios', 'existencias', 'vista'])
    if (
      query[campo] !== undefined &&
      !['0', '1'].includes(query[campo] as string)
    )
      throw new BadRequestException(
        'Selecciona opciones válidas para el catálogo',
      );
  if (
    query.columnas !== undefined &&
    !['2', '3'].includes(query.columnas as string)
  )
    throw new BadRequestException('Selecciona dos o tres columnas');
  return {
    precios: query.precios !== '0',
    existencias: query.existencias === '1',
    columnas: query.columnas === '3' ? 3 : 2,
  };
}
