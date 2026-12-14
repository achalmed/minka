/**
 * EL PLAZO DE UNA TAREA, EN PALABRAS (2026-12-13, Edison: el plazo leído como en la Mesa de Partes, «vence mañana»,
 * «venció hace 4 días», con color sobrio solo en lo vencido y en lo próximo). Las mismas palabras y los mismos tramos
 * que `punku/web/src/componentes/entradas/plazo.ts`, con lo propio de una tarea: puede llevar hora y lo vencido lo
 * decide el servidor (`vencida`, que sabe de la hora). Puro, sin importaciones: `pruebas/plazoTarea.test.ts`.
 */

/** En qué tramo está: lo único que lleva color es lo vencido y lo que vence pronto (hoy, mañana o pasado mañana). */
export type TramoPlazo = 'vencido' | 'pronto' | 'al_dia'

export interface LecturaPlazoTarea {
  texto: string
  tramo: TramoPlazo
  /** Días hasta el plazo (negativo si ya pasó). */
  dias: number
}

const DIA = 86_400_000
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic']
const dia = (iso: string): number => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)

/** Hasta cuántos días se cuenta («vence en 12 días»); más lejos se dice la fecha («vence el 3 mar»). */
const TOPE_CUENTA = 30
/** Vence pronto: hoy, mañana o pasado mañana (la misma vara con que una tarea pasa a «urgente»). */
const DIAS_PRONTO = 2

/** La lectura del plazo de una tarea; null si no tiene fecha. */
export function lecturaPlazoTarea(
  t: { vence_fecha: string | null; vence_hora?: string | null; vencida?: boolean },
  hoy: string,
): LecturaPlazoTarea | null {
  if (!t.vence_fecha) return null
  const f = dia(t.vence_fecha), h = dia(hoy)
  if (Number.isNaN(f) || Number.isNaN(h)) return null
  const dias = Math.round((f - h) / DIA)
  const hora = t.vence_hora ? `, ${t.vence_hora}` : ''
  const vencido = t.vencida ?? dias < 0
  let texto: string
  if (dias === 0) texto = `${vencido ? 'venció' : 'vence'} hoy${hora}`
  else if (dias === 1) texto = `vence mañana${hora}`
  else if (dias === -1) texto = `venció ayer${hora}`
  else if (dias < 0) texto = -dias <= TOPE_CUENTA ? `venció hace ${-dias} días` : `venció el ${fechaCorta(t.vence_fecha, hoy)}`
  else texto = dias <= TOPE_CUENTA ? `vence en ${dias} días` : `vence el ${fechaCorta(t.vence_fecha, hoy)}`
  return { texto, tramo: vencido ? 'vencido' : dias <= DIAS_PRONTO ? 'pronto' : 'al_dia', dias }
}

/** «3 mar», y con el año si no es el de hoy. */
function fechaCorta(fecha: string, hoy: string): string {
  const [a, m, d] = fecha.slice(0, 10).split('-').map(Number)
  return `${d} ${MESES[m - 1]}${a !== Number(hoy.slice(0, 4)) ? ` ${a}` : ''}`
}

/** El día que cae `n` días después de `hoy`, AAAA-MM-DD: hasta `enDias(hoy, 7)` llega «Próximos 7 días». Se cuenta
 *  desde hoy y no hasta el domingo: un viernes o un domingo, lo del lunes sigue estando cerca. */
export function enDias(hoy: string, n: number): string {
  return new Date(dia(hoy) + n * DIA).toISOString().slice(0, 10)
}
