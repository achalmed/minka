/**
 * LOS FILTROS DE «POR CONFIRMAR» (2026-11-23, Edison: «filtros que la secretaria pueda usar»). Lo puro: qué opciones
 * ofrece cada filtro con lo que hay en la lista, cómo se aplica cada uno y la pastilla que dice el que está puesto.
 * Origen, organización o remitente, tipo de actividad, desde y hasta (la fecha de la actividad) y si choca con otra.
 * El servidor da `origen_solicitud` y `remitente` (minka/acciones.py::por_confirmar). Lo prueba web/pruebas.
 */

/** Lo que el filtro necesita de cada solicitud (la forma de `EventoAgenda` de `/api/agenda/por-confirmar`). */
export interface Filtrable {
  inicio: string
  tipo: string
  origen_solicitud?: string
  origen_solicitud_nombre?: string
  remitente?: string
  choques?: unknown[]
  puesta_en_calendario?: boolean
}

export type Choque = '' | 'con' | 'sin'
/** Si ya se puso en el calendario como «por confirmar» (2026-12-11): 'en' = solo las puestas; 'fuera' = solo las que no. */
export type EnCalendario = '' | 'en' | 'fuera'

export interface Filtros {
  origen: string
  remitente: string
  tipo: string
  /** AAAA-MM-DD, incluido; '' = sin límite. */
  desde: string
  hasta: string
  choque: Choque
  calendario: EnCalendario
}

export const SIN_FILTROS: Filtros = { origen: '', remitente: '', tipo: '', desde: '', hasta: '', choque: '', calendario: '' }

/** Los orígenes en el orden de la lista (los mismos de `agenda_reglas.ORIGENES_SOLICITUD`). */
export const ORIGENES: { id: string; nombre: string }[] = [
  { id: 'mesa', nombre: 'Mesa de partes' },
  { id: 'documentos', nombre: 'Gestión documental' },
  { id: 'reunion', nombre: 'Solicitud de reunión' },
  { id: 'manual', nombre: 'Manual' },
]

/** El día local (AAAA-MM-DD) de un ISO, como lo ve quien filtra. */
export const diaLocal = (iso: string): string => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** ¿Pasa la solicitud todos los filtros puestos? (pura) */
export function pasa(e: Filtrable, f: Filtros): boolean {
  if (f.origen && (e.origen_solicitud || 'manual') !== f.origen) return false
  if (f.remitente && (e.remitente || '') !== f.remitente) return false
  if (f.tipo && e.tipo !== f.tipo) return false
  const dia = diaLocal(e.inicio)
  if (f.desde && (!dia || dia < f.desde)) return false
  if (f.hasta && (!dia || dia > f.hasta)) return false
  const choca = (e.choques?.length ?? 0) > 0
  if (f.choque === 'con' && !choca) return false
  if (f.choque === 'sin' && choca) return false
  if (f.calendario === 'en' && !e.puesta_en_calendario) return false
  if (f.calendario === 'fuera' && e.puesta_en_calendario) return false
  return true
}

export const filtrar = <T extends Filtrable>(eventos: T[], f: Filtros): T[] => eventos.filter((e) => pasa(e, f))

/** Cuántos filtros están puestos. */
export const puestos = (f: Filtros): number => (Object.keys(SIN_FILTROS) as (keyof Filtros)[]).filter((k) => f[k]).length

/** Los remitentes de la lista, sin repetir y en orden alfabético (una lista larga se elige de una lista, no de pastillas). */
export function remitentes(eventos: Filtrable[]): string[] {
  return [...new Set(eventos.map((e) => (e.remitente || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))
}

/** Los tipos que aparecen en la lista, en el orden del catálogo `nombres` ({id: nombre}); los que no están, al final. */
export function tiposPresentes(eventos: Filtrable[], nombres: Record<string, string>): { id: string; nombre: string }[] {
  const hay = new Set(eventos.map((e) => e.tipo).filter(Boolean))
  const conocidos = Object.keys(nombres).filter((t) => hay.has(t))
  const otros = [...hay].filter((t) => !(t in nombres)).sort()
  return [...conocidos, ...otros].map((id) => ({ id, nombre: nombres[id] ?? id }))
}

/** Los orígenes que aparecen en la lista, en su orden. */
export const origenesPresentes = (eventos: Filtrable[]) => {
  const hay = new Set(eventos.map((e) => e.origen_solicitud || 'manual'))
  return ORIGENES.filter((o) => hay.has(o.id))
}

const fechaCorta = (dia: string) => {
  const [a, m, d] = dia.split('-').map(Number)
  return a && m && d ? `${d}/${m}` : dia
}

/** Las pastillas de lo puesto, cada una con la clave que quita (pura). */
export function pastillas(f: Filtros, nombresTipo: Record<string, string>): { clave: keyof Filtros; texto: string }[] {
  const salida: { clave: keyof Filtros; texto: string }[] = []
  if (f.origen) salida.push({ clave: 'origen', texto: ORIGENES.find((o) => o.id === f.origen)?.nombre ?? f.origen })
  if (f.remitente) salida.push({ clave: 'remitente', texto: f.remitente })
  if (f.tipo) salida.push({ clave: 'tipo', texto: nombresTipo[f.tipo] ?? f.tipo })
  if (f.desde) salida.push({ clave: 'desde', texto: `Desde el ${fechaCorta(f.desde)}` })
  if (f.hasta) salida.push({ clave: 'hasta', texto: `Hasta el ${fechaCorta(f.hasta)}` })
  if (f.choque) salida.push({ clave: 'choque', texto: f.choque === 'con' ? 'Chocan con otra actividad' : 'Sin choques' })
  if (f.calendario) salida.push({ clave: 'calendario', texto: f.calendario === 'en' ? 'En el calendario' : 'Fuera del calendario' })
  return salida
}
