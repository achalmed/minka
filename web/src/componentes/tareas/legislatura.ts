/** La legislatura y el receso (2026-12-21): los tipos de `GET /api/agenda/legislatura` y sus textos. Puro. */

export interface PeriodoLegislatura {
  clave: string
  nombre: string
  desde: string
  hasta: string
  ampliada_hasta: string | null
  /** En los días ampliados, ¿sesionan también las comisiones? */
  comisiones: boolean
  nota: string
  /** Puesto a mano: manda sobre las fechas del Reglamento. */
  ajustado: boolean
}

export interface EstadoLegislatura { fase: 'legislatura' | 'ampliacion' | 'receso'; texto: string; hasta: string | null }

export interface Legislatura { hoy: EstadoLegislatura; omitir: boolean; periodos: PeriodoLegislatura[] }

export type MotivoOmision = 'semana' | 'receso'

/** «2026-12-15» → «15 dic 2026» (la fecha tal cual, sin pasar por la zona horaria). */
export function fechaCorta(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  return `${d} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'][m - 1]} ${a}`
}

/** «27 jul 2026 a 15 dic 2026 · ampliada al 21 dic 2026, solo el Pleno». */
export function fechasDe(p: PeriodoLegislatura): string {
  const base = `${fechaCorta(p.desde)} a ${fechaCorta(p.hasta)}`
  return p.ampliada_hasta ? `${base} · ampliada al ${fechaCorta(p.ampliada_hasta)}${p.comisiones ? '' : ', solo el Pleno'}` : base
}

/** La línea del calendario: cuántas ordinarias no van en lo que se ve y por qué. `rotulos`: el motivo de cada una. */
export function textoOmitidas(omitidas: { motivo?: MotivoOmision; semana?: string }[]): string {
  if (!omitidas.length) return 'Sesiones ordinarias que caen en la Semana de representación o en el receso'
  const n = omitidas.length === 1 ? 'Una sesión ordinaria omitida' : `${omitidas.length} sesiones ordinarias omitidas`
  // El rótulo del receso ya dice hasta cuándo; el de la Semana lleva su código, que aquí sobra.
  const motivos = [...new Set(omitidas.map((o) => (o.motivo === 'receso' ? (o.semana ?? 'receso parlamentario') : 'Semana de representación')))]
  return `${n}: ${motivos.map((m) => (m.startsWith('Semana') ? m : m.charAt(0).toLowerCase() + m.slice(1))).join(' y ')}`
}
