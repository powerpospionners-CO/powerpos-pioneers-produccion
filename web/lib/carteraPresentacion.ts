export function estadoVencimiento(fecha: string, hoy: string): 'vencido' | 'hoy' | 'proximo' | 'vigente' | 'revisar' {
  const dia = fecha.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !Number.isFinite(Date.parse(dia)) || new Date(dia).toISOString().slice(0,10) !== dia) return 'revisar';
  if (dia < hoy) return 'vencido';
  if (dia === hoy) return 'hoy';
  const distancia = (Date.parse(dia) - Date.parse(hoy)) / 86400000;
  return distancia <= 7 ? 'proximo' : 'vigente';
}
