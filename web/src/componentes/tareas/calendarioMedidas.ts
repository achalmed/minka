/**
 * LAS CUENTAS DE LA IMAGEN DEL CALENDARIO (2026-12-21, Edison, al compartir la semana en el grupo: «sale incompleto, hay
 * letras ocultándose»). Un bloque medía lo que su duración y su texto se cortaba con «…». Ahora es al revés: cada bloque dice
 * cuánto alto pide su texto completo y las horas crecen hasta dárselo. Puro: el dibujo está en `calendarioImagen.ts`.
 * Pruebas en `pruebas/calendarioMedidas.test.ts`.
 */

/** Un bloque de la rejilla: sus minutos desde la medianoche y el alto que pide su texto. */
export interface BloqueMedido { ini: number; fin: number; alto: number }

/**
 * La escala de horas elástica: de un minuto del día a su altura (px) bajo el inicio de la rejilla. Parte de `altoHora` por
 * hora y estira solo los tramos donde un bloque no cabe, repartido en todo lo que el bloque dura; las horas vacías quedan
 * bajas. Nada se encoge, así que lo que ya cabía sigue cabiendo. Los minutos fuera de [h0, h1] van al borde. Pura.
 */
export function escalaElastica(bloques: readonly BloqueMedido[], h0: number, h1: number, altoHora: number): (minuto: number) => number {
  const lo = h0 * 60
  const hi = h1 * 60
  const dentro = (m: number) => Math.max(lo, Math.min(hi, m))
  const cortes = new Set<number>()
  for (let h = h0; h <= h1; h++) cortes.add(h * 60)
  for (const b of bloques) { cortes.add(dentro(b.ini)); cortes.add(dentro(b.fin)) }
  const puntos = [...cortes].sort((a, b) => a - b)
  const altos = puntos.slice(1).map((p, i) => ((p - puntos[i]) / 60) * altoHora)
  // Del más breve al más largo: lo que estira uno breve ya cuenta para el largo que lo contiene.
  for (const b of [...bloques].sort((x, y) => (x.fin - x.ini) - (y.fin - y.ini))) {
    const i = puntos.indexOf(dentro(b.ini))
    const j = puntos.indexOf(dentro(b.fin))
    const tiene = altos.slice(i, j).reduce((s, x) => s + x, 0)
    if (tiene <= 0 || tiene >= b.alto) continue
    for (let k = i; k < j; k++) altos[k] *= b.alto / tiene
  }
  const ys = [0]
  altos.forEach((a, i) => ys.push(ys[i] + a))
  return (minuto) => {
    const m = dentro(minuto)
    const k = puntos.findIndex((p) => p >= m)
    if (k <= 0) return 0
    return ys[k - 1] + ((m - puntos[k - 1]) / (puntos[k] - puntos[k - 1])) * altos[k - 1]
  }
}

/** Lo que cabe de una palabra más ancha que la línea: hasta un guion o una barra si los hay («050-2026/COMITÉ-…»). */
function trozo(palabra: string, ancho: number, medir: (t: string) => number): string {
  let n = 1
  while (n < palabra.length && medir(palabra.slice(0, n + 1)) <= ancho) n++
  const corte = Math.max(palabra.lastIndexOf('-', n - 1), palabra.lastIndexOf('/', n - 1)) + 1
  return palabra.slice(0, corte > 1 ? corte : n)
}

/** «N° 0282» y «PL 14754» no se parten entre dos líneas: el espacio pasa a ser duro. Pura. */
export const unirNumeros = (t: string): string => t.replace(/(\bPL|\bN\.?\s?[°º])\s+(?=\d)/g, '$1\u00a0')

/** Parte un texto en TODAS las líneas que pida: por palabras y, si una no cabe sola, por dentro. Nunca recorta; el espacio duro no parte. Pura. */
export function envolver(texto: string, ancho: number, medir: (t: string) => number): string[] {
  const salida: string[] = []
  let actual = ''
  for (const entera of texto.split(/[ \t\n]+/).filter(Boolean)) {
    let palabra = entera
    const junta = actual ? `${actual} ${palabra}` : palabra
    if (medir(junta) <= ancho) { actual = junta; continue }
    if (actual) salida.push(actual)
    while (medir(palabra) > ancho && palabra.length > 1) {
      const t = trozo(palabra, ancho, medir)
      salida.push(t)
      palabra = palabra.slice(t.length)
    }
    actual = palabra
  }
  if (actual) salida.push(actual)
  return salida
}
