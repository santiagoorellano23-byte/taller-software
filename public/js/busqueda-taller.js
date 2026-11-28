// Búsqueda local del listado Taller: lo que se puede copiar de una fila tiene que encontrar esa fila.
// La normalización (sin tildes ni mayúsculas) solo se usa para comparar; la pantalla muestra el texto original.
import { normalizar } from './seleccion-rapida.js?v=0.1.0';

// «N.º 5», «Nº 5», «N° 5», «n 5» o «#5»: número de orden explícito, que pide la coincidencia exacta.
const NUMERO = /^(?:n\s*[.ºª°o]*|#)\s*(\d+)$/;

// Patente sin espacios ni guiones; marca, modelo y cliente normalizados; teléfono solo con dígitos.
export const claves = (v) => ({
  n: String(v.numero),
  p: (v.vehiculo?.patente || '').replace(/\W/g, '').toLowerCase(),
  t: normalizar(`${v.vehiculo?.marca || ''} ${v.vehiculo?.modelo || ''} ${v.contacto || ''} ${v.numero}`),
  d: (v.telefono || '').replace(/\D/g, '')
});

export function coincide(k, texto) {
  const s = normalizar(String(texto || '').trim());
  if (!s) return true;
  const num = s.match(NUMERO);
  if (num) return k.n === String(Number(num[1]));
  const sp = s.replace(/\W/g, ''), sd = s.replace(/\D/g, '');
  return (!!sp && k.p.includes(sp)) || k.t.includes(s) || (sd.length >= 3 && k.d.includes(sd));
}
