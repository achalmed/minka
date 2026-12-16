/**
 * LA HORA ACTUAL EN LA LISTA DEL DÍA (2026-12-15, Edison: «que tenga su indicador de avance de hora, una línea que va
 * avanzando con el tiempo»). En la lista del celular no hay franja de horas: la línea se pone ENTRE las actividades, antes
 * de la primera que aún no empezó, y la que está en curso lleva su barra de avance. Puro.
 */
interface ConHora { inicio: string; fin: string | null; todo_el_dia: boolean }

/** El índice ante el que va la línea de «ahora»: después de lo de todo el día y de lo que ya empezó. */
export function dondeVaAhora(eventos: readonly ConHora[], ahora: Date): number {
  const t = ahora.getTime()
  let n = 0
  eventos.forEach((e, i) => { if (e.todo_el_dia || new Date(e.inicio).getTime() <= t) n = i + 1 })
  return n
}

/** Cuánto avanzó una actividad con hora (0 a 1), o null si no está en curso (sin fin, se cuenta una hora). */
export function avanceDe(e: ConHora, ahora: Date): number | null {
  if (e.todo_el_dia) return null
  const i = new Date(e.inicio).getTime()
  const f = e.fin ? new Date(e.fin).getTime() : i + 3_600_000
  const t = ahora.getTime()
  if (t < i || t >= f || f <= i) return null
  return (t - i) / (f - i)
}

/** ¿Ya terminó (hoy)? Lo de todo el día no termina hasta mañana. */
export function yaPaso(e: ConHora, ahora: Date): boolean {
  if (e.todo_el_dia) return false
  const i = new Date(e.inicio).getTime()
  return (e.fin ? new Date(e.fin).getTime() : i + 3_600_000) <= ahora.getTime()
}

/** «quedan 25 min» o «queda 1 h 10 min» de una actividad en curso. */
export function queda(e: ConHora, ahora: Date): string {
  const i = new Date(e.inicio).getTime()
  const f = e.fin ? new Date(e.fin).getTime() : i + 3_600_000
  const min = Math.max(1, Math.round((f - ahora.getTime()) / 60_000))
  const h = Math.floor(min / 60)
  const m = min % 60
  const texto = h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`
  return `${min === 1 || (h === 1 && !m) ? 'queda' : 'quedan'} ${texto}`
}
