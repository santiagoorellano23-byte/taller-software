// Importes en centavos. Lo comparten el servidor (validación definitiva) y la interfaz (vista previa antes de enviar),
// para que los dos lean igual "35.000", "35000", "1.234,50" o "$ 20.000". Devuelve null si no es un importe válido.
export function parseDinero(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) : null;
  let s = String(v ?? '').trim().replace(/^\$\s*/, '').replace(/\s/g, '');
  if (!s) return null;
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$|^\d+(\.\d{1,2})$/.test(s)) return null;
  if (/^\d+\.\d{1,2}$/.test(s) && !/^\d{1,3}\.\d{3}$/.test(s)) {
    return Math.round(Number(s) * 100);           // 1234.5 (punto decimal)
  }
  s = s.replace(/\./g, '').replace(',', '.');
  const n = Math.round(Number(s) * 100);
  return Number.isSafeInteger(n) ? n : null;
}
