// Marca de «equipo de confianza» por usuario en este navegador. Por sí sola no da acceso:
// solo evita pedir el código de verificación junto con la contraseña correcta.
const LLAVE = 'pp-equipos-confianza';

function leer(): Record<string, string> {
  try {
    const datos = JSON.parse(localStorage.getItem(LLAVE) || '{}');
    return datos && typeof datos === 'object' && !Array.isArray(datos) ? datos : {};
  } catch {
    return {};
  }
}

const clave = (email: string) => email.trim().toLowerCase();

export function marcaEquipo(email: string): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const valor = leer()[clave(email)];
  return typeof valor === 'string' ? valor : undefined;
}

export function guardarMarcaEquipo(email: string, marca: string) {
  try {
    localStorage.setItem(LLAVE, JSON.stringify({ ...leer(), [clave(email)]: marca }));
  } catch {
    // Sin almacenamiento disponible se volverá a pedir el código.
  }
}

export function borrarMarcaEquipo(email: string) {
  try {
    const datos = leer();
    delete datos[clave(email)];
    localStorage.setItem(LLAVE, JSON.stringify(datos));
  } catch {
    // Nada que borrar.
  }
}
