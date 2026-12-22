/**
 * EL NÚMERO DE OFICIO DE UNA ACTIVIDAD, una línea por clase de documento (2026-12-21, Edison, sobre la imagen de la semana: «quiero que salga con
 * número de oficio más»). Sale de lo vinculado: «Oficio N° 0282», «Oficios N° 0280 y 0281», «Oficio Múltiple
 * N° 0020». Los borradores no tienen número y no salen; lo que está en la papelera, tampoco. Si la actividad solo
 * nace de un documento recibido, dice el de quien lo envió: «Recibido: Oficio N.º 050-2026/…». Puro.
 * Pruebas en `pruebas/oficiosDeEvento.test.ts`.
 */
import { vinculoRetirado } from './calendario.ts'
import { nombreBreve } from './textoBreve.ts'
import type { Vinculo } from './tipos.ts'

const conY = (xs: string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`)

/** «Oficio Múltiple» → «Oficios Múltiples»; «Nota de Prensa» → «Notas de Prensa». */
const plural = (tipo: string): string => {
  const [cabeza, ...resto] = tipo.split(/(?=\sde\s)/)
  return cabeza.split(' ').map((p) => p + (/[aeiouáéíóú]$/i.test(p) ? 's' : 'es')).join(' ') + resto.join('')
}

/** Las líneas con los números; ninguna si no hay. */
export function oficiosDeEvento(vinculos: readonly Vinculo[] | undefined): string[] {
  const breves = (prefijo: string) => (vinculos ?? [])
    .filter((v) => v.id.startsWith(prefijo) && v.texto !== v.id && !vinculoRetirado(v.texto))
    .map((v) => nombreBreve(v.texto))
    .filter((b) => !b.borrador && /\d/.test(b.nombre) && !/\bS\/N\b/i.test(b.nombre))
    .map((b) => b.nombre)
  const propios = new Map<string, string[]>()
  const sueltos: string[] = []
  for (const nombre of breves('doc:')) {
    const m = /^(\D*\S)\s+(\d+)$/.exec(nombre)
    if (!m) sueltos.push(nombre)
    else propios.set(m[1], [...(propios.get(m[1]) ?? []), m[2]])
  }
  const partes = [...propios].map(([tipo, ns]) => {
    const unicos = [...new Set(ns)].sort()
    return `${unicos.length > 1 ? plural(tipo) : tipo} N° ${conY(unicos)}`
  })
  if (partes.length || sueltos.length) return [...partes, ...sueltos]
  return [...new Set(breves('entrada:'))].map((n) => `Recibido: ${n}`)
}

/** El título sin la etiqueta del oficio al final, si la línea de los números ya lo dice: «… (OF-0272)». */
export function sinEtiquetaDeOficio(titulo: string, oficios: readonly string[]): string {
  const m = /\s*\([A-Z]{1,4}-(\d+)\)\s*$/.exec(titulo)
  return m && oficios.some((o) => o.includes(m[1])) ? titulo.slice(0, m.index) : titulo
}
