/**
 * LOS DÍAS QUE SE VEN (2026-11-24, Edison: en la matriz y el tablero, «que muestre solo lo de los días que quiero ver»,
 * navegando por día, tres días, semana y mes «como la Agenda»). Lo puro, común a la Agenda, la Matriz y el Tablero: qué
 * días abarca cada vista, cómo se llama y adónde lleva cada flecha; y en qué día cae una tarea. Lo prueba web/pruebas.
 */
import { cuadriculaMes, desdeIso, diasDeLaSemana, isoDia, sumarDias, tituloDia, tituloMes, tituloSemana, tituloTresDias, tresDias } from './calendario.ts'

export type VistaDias = 'mes' | 'semana' | 'tres' | 'dia'

/** [desde, hasta] (AAAA-MM-DD, incluidos). `cuadricula`: el mes como se pinta en el calendario, con los días vecinos. */
export function rangoDe(vista: VistaDias, fecha: Date, cuadricula = false): [string, string] {
  if (vista === 'mes') {
    if (cuadricula) {
      const c = cuadriculaMes(fecha)
      return [isoDia(c[0]), isoDia(c[41])]
    }
    return [isoDia(new Date(fecha.getFullYear(), fecha.getMonth(), 1)), isoDia(new Date(fecha.getFullYear(), fecha.getMonth() + 1, 0))]
  }
  const d = vista === 'semana' ? diasDeLaSemana(fecha) : vista === 'tres' ? tresDias(fecha) : [fecha]
  return [isoDia(d[0]), isoDia(d[d.length - 1])]
}

export const moverFecha = (vista: VistaDias, fecha: Date, n: number): Date =>
  vista === 'mes' ? new Date(fecha.getFullYear(), fecha.getMonth() + n, 1) : sumarDias(fecha, vista === 'semana' ? 7 * n : vista === 'tres' ? 3 * n : n)

export const tituloDe = (vista: VistaDias, fecha: Date): string =>
  vista === 'mes' ? tituloMes(fecha) : vista === 'semana' ? tituloSemana(fecha) : vista === 'tres' ? tituloTresDias(fecha) : tituloDia(fecha)

/** La fecha de la dirección (`?fecha=AAAA-MM-DD`) o, si no vale, hoy. */
export const fechaDe = (texto: string | null): Date => desdeIso(/^\d{4}-\d{2}-\d{2}$/.test(texto ?? '') ? texto! : isoDia(new Date()))

interface ConDia { estado: string; vence_fecha: string | null; creado_en: string | null; cerrada_en: string | null; vencida?: boolean; pasada?: boolean }

const diaIso = (iso: string | null): string => (iso ? isoDia(new Date(iso)) : '')
const cerrada = (t: ConDia) => t.estado === 'hecha' || t.estado === 'cancelada'

/** El día de una tarea: cerrada, el de su cierre; con plazo, el plazo; sin plazo (casi todas las del trámite), el día en que
 *  entró. */
export const diaDeTarea = (t: ConDia): string => (cerrada(t) && t.cerrada_en ? diaIso(t.cerrada_en) : t.vence_fecha || diaIso(t.creado_en))

/** Las tareas de esos días. Un encargo vencido sin hacer se ve mientras el rango incluya hoy: sigue pendiente. Una reunión que
 *  ya pasó, solo en su fecha y al mirar días anteriores a hoy (2026-11-24), salvo que se pidan (`conPasadas`). */
export function tareasEnDias<T extends ConDia>(tareas: T[], [desde, hasta]: [string, string], hoy: string, conPasadas = false): T[] {
  const conHoy = desde <= hoy && hoy <= hasta
  return tareas.filter((t) => {
    if (conHoy && t.vencida && !cerrada(t)) return true
    if (t.pasada && !cerrada(t) && t.vence_fecha && t.vence_fecha < hoy && conPasadas) return true
    if (conHoy && t.pasada && !cerrada(t) && t.vence_fecha && t.vence_fecha < hoy) return false
    const d = diaDeTarea(t)
    return desde <= d && d <= hasta
  })
}

/** Cuántos días atrás pedir de lo cerrado en «Mis tareas»: dos semanas, o los que falten hasta `desde` (null = todas), hasta
 *  los 90 que da el servidor. */
export function diasDeCerradas(desde: string | null, hoy: string): number {
  if (desde === null) return 90
  const dias = Math.round((desdeIso(hoy).getTime() - desdeIso(desde).getTime()) / 86_400_000) + 1
  return Math.min(90, Math.max(14, dias))
}
