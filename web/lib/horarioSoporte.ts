export type DiaSoporte = { dia: number; abierto: boolean; apertura: string; cierre: string };
export const diasSoporte = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const horarioVacio = (): DiaSoporte[] => diasSoporte.map((_, dia) => ({ dia, abierto: false, apertura: '08:00', cierre: '18:00' }));
export function resumirHorario(dias: DiaSoporte[]) {
  const grupos: { dias: string[]; apertura: string; cierre: string }[] = [];
  for (const d of dias.filter(d => d.abierto)) {
    let g = grupos.find(g => g.apertura === d.apertura && g.cierre === d.cierre);
    if (!g) { g = { dias: [], apertura: d.apertura, cierre: d.cierre }; grupos.push(g); }
    g.dias.push(diasSoporte[d.dia]);
  }
  return grupos.map(g => `${g.dias.join(', ')}: ${g.apertura}–${g.cierre}${g.cierre < g.apertura ? ' (día siguiente)' : ''}`).join('; ');
}
