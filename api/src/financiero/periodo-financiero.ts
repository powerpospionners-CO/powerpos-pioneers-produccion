import { BadRequestException } from '@nestjs/common';

// Los filtros de calendario abarcan el día completo de Colombia. Las fechas
// ISO con zona explícita conservan la hora solicitada por clientes anteriores.
export function rangoFinanciero(desde?: string, hasta?: string) {
  const leer = (v: string, fin: boolean) => {
    if (typeof v !== 'string') throw new BadRequestException('El rango de fechas no es válido');
    let d: Date;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      const calendario = new Date(`${v}T12:00:00Z`);
      if (!Number.isFinite(calendario.getTime()) || calendario.toISOString().slice(0, 10) !== v)
        throw new BadRequestException('El rango de fechas no es válido');
      d = new Date(`${v}T${fin ? '23:59:59.999' : '00:00:00.000'}-05:00`);
    } else {
      if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(v))
        throw new BadRequestException('El rango de fechas no es válido');
      d = new Date(v);
    }
    if (!Number.isFinite(d.getTime())) throw new BadRequestException('El rango de fechas no es válido');
    return d;
  };
  const gte = desde ? leer(desde, false) : undefined;
  const lte = hasta ? leer(hasta, true) : undefined;
  if (gte && lte && gte > lte) throw new BadRequestException('El rango de fechas no es válido');
  return { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };
}
