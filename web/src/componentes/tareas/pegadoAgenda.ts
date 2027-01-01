/**
 * LO PEGADO, ANTES DE AGENDARLO (2026-12-31, Edison: «no me dio opciones para corregir o revisar como en Mesa de Partes»).
 * Lo puro de la revisión: qué se guardará de cada actividad (lo leído, los cambios aceptados y lo corregido a mano), el
 * cuándo como lo muestra un formulario, si se puede guardar y cómo se dice en una línea. Lo prueba web/pruebas.
 */
import { desdeIso, isoDia } from './calendario.ts'
import type { Participante } from './tipos.ts'

/** El cuerpo de `POST /eventos` y `PUT /eventos/{id}`; lo que no se toca (la recurrencia, la versión) viaja igual. */
export interface CuerpoEvento extends Record<string, unknown> {
  titulo: string
  descripcion: string
  tipo: string
  estado: string
  inicio: string
  fin: string | null
  todo_el_dia: boolean
  lugar: string
  modalidad: string
  enlace: string
  responsable_id: number | null
  participantes: Participante[]
  vinculos: string[]
}
/** Una cosa que cambiaría en el evento que ya está; `valores` son los campos del cuerpo que toca. */
export interface Cambio { clave: string; etiqueta: string; ahora: string; propuesto: string; valores: Record<string, unknown>; aviso?: string }
export interface Existente { id: number; titulo: string; inicio: string; cuerpo?: CuerpoEvento; cambios?: Cambio[] }
export interface Actividad {
  n: number
  evento: CuerpoEvento
  existente: Existente | null
  choques: { titulo: string; gravedad: string }[]
  participantes_sin_casar: string[]
  documento: string
  dudas: Record<string, { valor: string; opciones: string[] }>
  estado: 'nuevo' | 'existente' | 'con_choques'
  /** Faltan en una API sin reiniciar. */
  convoca?: string
  recibido?: { id: string; texto: string } | null
  avisos?: string[]
}
/** El cuándo tal como lo escriben los campos: puede estar a medias mientras se corrige. */
export interface Cuando { fecha: string; hora: string; fecha_fin: string; hora_fin: string; todo_el_dia: boolean }
/** Lo corregido a mano de una actividad; gana a lo leído. */
export interface Ajuste { campos: Partial<CuerpoEvento>; cuando?: Cuando }

export const cuandoDe = (c: Pick<CuerpoEvento, 'inicio' | 'fin' | 'todo_el_dia'>): Cuando => ({
  fecha: c.inicio.slice(0, 10), hora: c.todo_el_dia ? '' : c.inicio.slice(11, 16),
  fecha_fin: (c.fin ?? c.inicio).slice(0, 10), hora_fin: c.fin && !c.todo_el_dia ? c.fin.slice(11, 16) : '', todo_el_dia: c.todo_el_dia,
})

/** Las horas sin zona son las del despacho (el servidor las lee así); el fin de un día entero es su último día. */
export function momentosDe(q: Cuando): Pick<CuerpoEvento, 'inicio' | 'fin' | 'todo_el_dia'> {
  if (q.todo_el_dia) return { inicio: `${q.fecha}T00:00:00`, fin: q.fecha_fin > q.fecha ? `${q.fecha_fin}T00:00:00` : null, todo_el_dia: true }
  return { inicio: `${q.fecha}T${q.hora}:00`, fin: q.hora_fin ? `${q.fecha_fin || q.fecha}T${q.hora_fin}:00` : null, todo_el_dia: false }
}

/** Mover el primer día mueve también el último: una semana corrida sigue siendo una semana. */
export function moverInicio(q: Cuando, fecha: string): Cuando {
  if (!fecha || !q.fecha) return { ...q, fecha, fecha_fin: q.fecha_fin || fecha }
  const dura = Math.max(0, diasEntre(q.fecha, q.fecha_fin || q.fecha))
  const fin = desdeIso(fecha)
  fin.setDate(fin.getDate() + dura)
  return { ...q, fecha, fecha_fin: isoDia(fin) }
}

const diasEntre = (a: string, b: string) => Math.round((desdeIso(b).getTime() - desdeIso(a).getTime()) / 864e5)
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/

/** Lo que se guardaría: lo leído (o, si ya está en la Agenda, lo de hoy con los cambios aceptados) y encima lo corregido. */
export function cuerpoDe(a: Actividad, aceptados: ReadonlySet<string>, ajuste: Ajuste | undefined, vinculos: readonly string[] = []): CuerpoEvento {
  const base: CuerpoEvento = { ...(a.existente?.cuerpo ?? a.evento) }
  if (a.existente?.cuerpo) for (const c of a.existente.cambios ?? []) if (aceptados.has(c.clave)) Object.assign(base, c.valores)
  Object.assign(base, ajuste?.campos ?? {})
  if (ajuste?.cuando) Object.assign(base, momentosDe(ajuste.cuando))
  base.vinculos = [...new Set([...(base.vinculos ?? []), ...vinculos])]
  return base
}

/** Por qué no se puede guardar todavía, o vacío. */
export function falta(titulo: string, q: Cuando): string {
  if (!titulo.trim()) return 'Escriba el nombre de la actividad.'
  if (!ES_FECHA.test(q.fecha)) return 'Falta la fecha.'
  if (!q.todo_el_dia && !q.hora) return 'Falta la hora, o marque «Todo el día».'
  if (q.todo_el_dia ? Boolean(q.fecha_fin) && q.fecha_fin < q.fecha : Boolean(q.hora_fin) && `${q.fecha_fin || q.fecha}T${q.hora_fin}` < `${q.fecha}T${q.hora}`) {
    return 'Termina antes de empezar.'
  }
  return ''
}

const dia = (iso: string) => desdeIso(iso).toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit', month: '2-digit' })

/** «lun, 25/01 a vie, 29/01 · 5 días», «mié, 03/02 10:00 a 12:00» o «Sin fecha». */
export function enPalabras(q: Cuando): string {
  if (!ES_FECHA.test(q.fecha)) return 'Sin fecha'
  const hasta = ES_FECHA.test(q.fecha_fin) && q.fecha_fin > q.fecha ? q.fecha_fin : ''
  if (q.todo_el_dia) return hasta ? `${dia(q.fecha)} a ${dia(hasta)} · ${diasEntre(q.fecha, hasta) + 1} días` : `${dia(q.fecha)} · todo el día`
  if (!q.hora_fin) return `${dia(q.fecha)} ${q.hora}`.trim()
  return `${dia(q.fecha)} ${q.hora} a ${hasta ? `${dia(hasta)} ` : ''}${q.hora_fin}`
}

const SIN_SENTIDO = new Set(['n', 'no', 'nro', 'num', 'numero', 'o', 'de', 'del', 'la', 'oficio', 'carta', 'circular', 'multiple', 'memorando',
  'informe', 'documento', 'resolucion', 'cedula', 'notificacion'])
const piezas = (t: string) => (t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) ?? [])
  .filter((p) => !SIN_SENTIDO.has(p)).map((p) => (/^\d+$/.test(p) ? p.replace(/^0+(?=\d)/, '') : p))

/** ¿Dicen números de documento distintos? (el archivo adjunto y la respuesta de la IA). Con uno vacío no se sabe: no.
 *  El mismo criterio de `minka/agenda_reglas.py::mismo_documento`. */
export function otroDocumento(a: string, b: string): boolean {
  const [x, y] = [piezas(a), piezas(b)]
  return x.length > 0 && y.length > 0 && x.join('|') !== y.join('|')
}
