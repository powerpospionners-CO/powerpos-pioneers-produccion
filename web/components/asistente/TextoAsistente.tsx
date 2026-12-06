import { Fragment, type ReactNode } from 'react';

// Muestra el Markdown sencillo que escribe el asistente (párrafos, listas, negritas y tablas)
// armando elementos de React: nunca inserta HTML, así que un texto con etiquetas se ve como texto.

function enLinea(texto: string): ReactNode[] {
  return texto.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g).map((parte, i) =>
    parte.startsWith('**') && parte.endsWith('**') && parte.length > 4
      ? <strong key={i} className="font-semibold text-white">{parte.slice(2, -2)}</strong>
      : parte.length > 2 && parte.startsWith('*') && parte.endsWith('*')
        ? <em key={i}>{parte.slice(1, -1)}</em>
        : <Fragment key={i}>{parte}</Fragment>,
  );
}

const celdas = (fila: string) => fila.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const esSeparador = (fila: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(fila);

type Bloque =
  | { tipo: 'p'; texto: string }
  | { tipo: 'titulo'; texto: string }
  | { tipo: 'lista'; ordenada: boolean; items: string[] }
  | { tipo: 'tabla'; encabezado: string[]; filas: string[][] };

export function bloques(texto: string): Bloque[] {
  const lineas = texto.replace(/\r/g, '').split('\n');
  const salida: Bloque[] = [];
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (!l.trim()) continue;
    if (l.trim().startsWith('|') && esSeparador(lineas[i + 1] || '')) {
      const encabezado = celdas(l);
      const filas: string[][] = [];
      i += 2;
      while (i < lineas.length && lineas[i].trim().startsWith('|')) filas.push(celdas(lineas[i++]));
      i--;
      salida.push({ tipo: 'tabla', encabezado, filas });
      continue;
    }
    const vineta = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(l);
    if (vineta) {
      const ordenada = Boolean(vineta[1]);
      const items = [vineta[2]];
      while (i + 1 < lineas.length) {
        const s = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(lineas[i + 1]);
        if (!s || Boolean(s[1]) !== ordenada) break;
        items.push(s[2]);
        i++;
      }
      salida.push({ tipo: 'lista', ordenada, items });
      continue;
    }
    const titulo = /^#{1,6}\s+(.*)$/.exec(l);
    salida.push(titulo ? { tipo: 'titulo', texto: titulo[1] } : { tipo: 'p', texto: l });
  }
  return salida;
}

export default function TextoAsistente({ texto }: { texto: string }) {
  return (
    <div className="space-y-2 text-sm leading-relaxed text-gray-200">
      {bloques(texto).map((b, i) => {
        if (b.tipo === 'titulo') return <p key={i} className="pt-1 font-semibold text-white">{enLinea(b.texto)}</p>;
        if (b.tipo === 'p') return <p key={i}>{enLinea(b.texto)}</p>;
        if (b.tipo === 'lista') {
          const Lista = b.ordenada ? 'ol' : 'ul';
          return <Lista key={i} className={`space-y-1 pl-5 ${b.ordenada ? 'list-decimal' : 'list-disc'} marker:text-orange-400`}>{b.items.map((it, j) => <li key={j}>{enLinea(it)}</li>)}</Lista>;
        }
        return (
          <div key={i} className="overflow-x-auto rounded-lg border border-gray-800">
            <table className="w-full text-xs">
              <thead className="bg-gray-800/60"><tr>{b.encabezado.map((c, j) => <th key={j} className="px-3 py-2 text-left font-medium text-gray-400 whitespace-nowrap">{enLinea(c)}</th>)}</tr></thead>
              <tbody>{b.filas.map((f, j) => <tr key={j} className="border-t border-gray-800">{f.map((c, k) => <td key={k} className={`px-3 py-2 whitespace-nowrap ${/^[-$\d.,% ]+$/.test(c) ? 'text-right tabular-nums' : ''}`}>{enLinea(c)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
