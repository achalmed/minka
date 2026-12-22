/**
 * El calendario de la gestión pública (2026-12-21): los tipos de `GET /api/agenda/gestion-publica` y lo que la pantalla calcula
 * con ellos (la ventana de meses, dónde cae cada fase, qué fase corre, qué sigue). Puro: sin React ni red.
 */
import { fechaCorta } from './legislatura.ts'

export type Certeza = 'oficial' | 'norma' | 'estimada' | 'propia'
export type Nivel = 'nacional' | 'regional' | 'local'

export interface FaseGestion { clave: string; nombre: string; desde: string; hasta: string; detalle: string; certeza: Certeza }

export interface FechaGestion {
  clave: string
  nombre: string
  /** El vencimiento; con `desde`, el cierre de un periodo. */
  hasta: string
  desde: string | null
  responsable: string
  /** Los niveles de gobierno a los que obliga; vacío: a ninguno en particular (el MEF, el Congreso). */
  alcance: Nivel[]
  certeza: Certeza
  fuente: string
  nota: string
  principal: boolean
  ajustada: boolean
  /** El nombre que cabe en un renglón; vacío en lo que se añade a mano. */
  corto?: string
  /** Falso en «durante el primer trimestre»: su inicio no es un hecho y solo cuenta el cierre. */
  abre?: boolean
  /** En una entidad, a qué proceso suyo pertenece («Año escolar»); en un ciclo, vacío. */
  proceso: string
}

export interface CicloGestion { clave: string; sistema: string; nombre: string; resumen: string; desde: string; hasta: string; fases: FaseGestion[]; fechas: FechaGestion[] }

export interface SistemaGestion { clave: string; nombre: string; por_entidad: boolean }

export type ModoCalendario = 'principales' | 'todas' | 'ninguna'

export interface GestionPublica {
  hoy: string
  en_calendario: ModoCalendario
  ocultas: FechaGestion[]
  /** Los grupos de ciclos; `por_entidad`: cada ciclo es una entidad (un ministerio, un organismo) con sus procesos. */
  sistemas: SistemaGestion[]
  ciclos: CicloGestion[]
  mensuales: { cuando: string; nombre: string; fuente: string }[]
  fuentes: Record<string, { cita: string; url: string }>
}

/** Una fecha en el calendario o en «Hoy» (`GET …/fechas`): un periodo marca su inicio y su cierre. */
export interface MarcaGestion { clave: string; ciclo: string; ciclo_nombre: string; fecha: string; marca: '' | 'empieza' | 'cierra'; nombre: string; corto: string; certeza: Certeza }

export const RUTA_GESTION = '/gestion-publica'
/** La dirección de una fecha: abre su ciclo con ella a la vista. */
export const rutaDeFecha = (m: { ciclo: string; clave: string }): string => `${RUTA_GESTION}?ciclo=${encodeURIComponent(m.ciclo)}&fecha=${encodeURIComponent(m.clave)}`

/** Un nombre propio no baja a minúscula tras «Cierra:»: una sigla, «Sello Municipal», «Beca 18». */
const PROPIO = /^([A-ZÁÉÍÓÚÑ]{2}|\S+ [A-ZÁÉÍÓÚÑ]|Beca |Llamkasun|Procompite)/
const deMarca = (marca: MarcaGestion['marca'], t: string): string =>
  marca === '' ? t : `${marca === 'empieza' ? 'Empieza' : 'Cierra'}: ${(PROPIO.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1)).replace(': ', ', ')}`
export const textoMarca = (m: Pick<MarcaGestion, 'marca' | 'nombre'>): string => deMarca(m.marca, m.nombre)
/** Lo mismo con el nombre que cabe en un día del calendario. */
export const textoCorto = (m: Pick<MarcaGestion, 'marca' | 'corto'>): string => deMarca(m.marca, m.corto)

export const ROTULO_CERTEZA: Record<Certeza, string> = { oficial: 'Fecha publicada', norma: 'Plazo de la norma', estimada: 'Estimada', propia: 'Puesta a mano' }
export const AYUDA_CERTEZA: Record<Certeza, string> = {
  oficial: 'La entidad rectora la publicó para ese periodo.',
  norma: 'La ley o la directiva la fija igual todos los años.',
  estimada: 'El cronograma de ese año aún no se publica: se calcula con el del último año publicado.',
  propia: 'La puso o la corrigió el equipo.',
}

// Los días se cuentan en UTC: así un cambio de hora no suma ni quita uno.
const numero = (iso: string): number => { const [a, m, d] = iso.split('-').map(Number); return Date.UTC(a, m - 1, d) / 864e5 }
const aIso = (n: number): string => new Date(n * 864e5).toISOString().slice(0, 10)

export const diasHasta = (hoy: string, iso: string): number => numero(iso) - numero(hoy)
export const masDias = (iso: string, n: number): string => aIso(numero(iso) + n)

/** «hoy», «mañana», «en 12 días», «en 3 meses», «hace 5 días». */
export function cuantoFalta(hoy: string, iso: string): string {
  const n = diasHasta(hoy, iso)
  if (n === 0) return 'hoy'
  if (n === 1) return 'mañana'
  if (n === -1) return 'ayer'
  const a = Math.abs(n)
  const t = a < 60 ? `${a} días` : a < 700 ? `${Math.round(a / 30.4)} meses` : `${Math.round(a / 365)} años`
  return n > 0 ? `en ${t}` : `hace ${t}`
}

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic']
export const MES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']

/** «9 feb» o «9 feb 2028»: el año, solo si no es el de `hoy`. */
export function diaCorto(iso: string, hoy: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  return `${d} ${MES[m - 1]}${a === Number(hoy.slice(0, 4)) ? '' : ` ${a}`}`
}
/** «9 al 17 feb 2027», «23 feb al 6 mar 2027», «31 dic 2026». */
export function periodo(desde: string | null, hasta: string): string {
  if (!desde || desde === hasta) return fechaCorta(hasta)
  const [a1, m1, d1] = desde.split('-').map(Number)
  if (desde.slice(0, 7) === hasta.slice(0, 7)) return `${d1} al ${fechaCorta(hasta)}`
  return `${a1 === Number(hasta.slice(0, 4)) ? `${d1} ${MES[m1 - 1]}` : fechaCorta(desde)} al ${fechaCorta(hasta)}`
}

// --- la ventana de meses ------------------------------------------------------------------------------------------
export interface Ventana { desde: string; hasta: string; meses: { iso: string; rotulo: string; anio: number; inicio: number; ancho: number }[] }

/** El primer día del mes de `iso`, corrido `n` meses. */
export function mesDe(iso: string, n = 0): string {
  const [a, m] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 10)
}

/** `cuantos` meses enteros desde `inicio` (un primero de mes), con el sitio de cada uno en porcentaje. */
export function ventana(inicio: string, cuantos = 12): Ventana {
  const fin = masDias(mesDe(inicio, cuantos), -1)
  const total = diasHasta(inicio, fin) + 1
  const meses = Array.from({ length: cuantos }, (_, i) => {
    const iso = mesDe(inicio, i)
    return { iso, rotulo: MES[Number(iso.slice(5, 7)) - 1], anio: Number(iso.slice(0, 4)), inicio: (diasHasta(inicio, iso) / total) * 100, ancho: (diasHasta(iso, mesDe(iso, 1)) / total) * 100 }
  })
  return { desde: inicio, hasta: fin, meses }
}

/** Dónde cae un tramo en la ventana, en porcentaje; `null` si no la toca. `corta`: sigue más allá de ese lado. */
export function sitio(v: Pick<Ventana, 'desde' | 'hasta'>, desde: string, hasta: string): { inicio: number; ancho: number; cortaAntes: boolean; cortaDespues: boolean } | null {
  if (hasta < v.desde || desde > v.hasta) return null
  const total = diasHasta(v.desde, v.hasta) + 1
  const a = Math.max(0, diasHasta(v.desde, desde))
  const b = Math.min(total, diasHasta(v.desde, hasta) + 1)
  return { inicio: (a / total) * 100, ancho: ((b - a) / total) * 100, cortaAntes: desde < v.desde, cortaDespues: hasta > v.hasta }
}

/** El centro de un día en la ventana, en porcentaje (fuera de ella, `null`). */
export function punto(v: Pick<Ventana, 'desde' | 'hasta'>, iso: string): number | null {
  const s = sitio(v, iso, iso)
  return s ? s.inicio + s.ancho / 2 : null
}

// --- en qué va cada ciclo ------------------------------------------------------------------------------------------
export type Tiempo = 'pasada' | 'actual' | 'futura'
export const tiempoDe = (hoy: string, desde: string, hasta: string): Tiempo => (hasta < hoy ? 'pasada' : desde > hoy ? 'futura' : 'actual')

export const faseActual = (c: Pick<CicloGestion, 'fases'>, hoy: string): FaseGestion | null => c.fases.find((f) => tiempoDe(hoy, f.desde, f.hasta) === 'actual') ?? null

/** En qué va el ciclo, en una línea: «Ejecución, hasta el 31 dic», «Empieza el 9 feb 2027», «Terminó el 8 ene». */
export function comoVa(c: CicloGestion, hoy: string): string {
  const f = faseActual(c, hoy)
  if (f) return `${f.nombre}, hasta el ${diaCorto(f.hasta, hoy)}`
  const sigue = c.fases.find((x) => x.desde > hoy)
  if (sigue) return `${sigue === c.fases[0] ? 'Empieza' : `Sigue ${sigue.nombre.toLowerCase()}`} el ${diaCorto(sigue.desde, hoy)}`
  const fecha = c.fechas.find((x) => x.hasta >= hoy)
  if (fecha) return `Lo próximo, el ${diaCorto(fecha.desde && fecha.desde >= hoy ? fecha.desde : fecha.hasta, hoy)}`
  return `Terminó el ${diaCorto(c.hasta, hoy)}`
}

/** Las fechas de una entidad que siguen, la más cercana primero. */
export const loQueSigue = (c: Pick<CicloGestion, 'fechas'>, hoy: string): FechaGestion[] => c.fechas.filter((f) => f.hasta >= hoy).sort((a, b) => a.hasta.localeCompare(b.hasta) || a.clave.localeCompare(b.clave))

/** El nombre de una fecha donde no cabe entero. */
export const breve = (f: Pick<FechaGestion, 'nombre' | 'corto'>): string => f.corto || f.nombre

/** El día que viene de una fecha: su inicio, si abre algo y aún no llega; si no, su cierre. */
export const hito = (f: Pick<FechaGestion, 'desde' | 'hasta' | 'abre'>, hoy: string): string => (f.desde && f.abre !== false && f.desde >= hoy ? f.desde : f.hasta)

/** Lo próximo de una entidad, en una línea: «29 ene: Matrícula», «Hasta el 31 mar: …» si es un plazo que corre. */
export function proximoDe(c: Pick<CicloGestion, 'fechas'>, hoy: string): string {
  const f = loQueSigue(c, hoy).sort((a, b) => hito(a, hoy).localeCompare(hito(b, hoy)))[0]
  if (!f) return 'Sin fechas por venir'
  return `${f.desde && hito(f, hoy) === f.hasta ? 'Hasta el ' : ''}${diaCorto(hito(f, hoy), hoy)}: ${breve(f)}`
}

/** Los periodos que se cruzan, repartidos en renglones: cada uno va al primero que quedó libre. */
export function renglones(fechas: FechaGestion[]): FechaGestion[][] {
  const filas: FechaGestion[][] = []
  for (const f of [...fechas].sort((a, b) => (a.desde ?? a.hasta).localeCompare(b.desde ?? b.hasta))) {
    const libre = filas.find((r) => r[r.length - 1].hasta < (f.desde ?? f.hasta))
    if (libre) libre.push(f)
    else filas.push([f])
  }
  return filas
}

/** Las fechas de una entidad por proceso, en el orden de lo que vence primero. */
export function porProceso(fechas: FechaGestion[]): { proceso: string; fechas: FechaGestion[] }[] {
  const grupos = new Map<string, FechaGestion[]>()
  for (const f of [...fechas].sort((a, b) => a.hasta.localeCompare(b.hasta))) grupos.set(f.proceso, [...(grupos.get(f.proceso) ?? []), f])
  return [...grupos].map(([proceso, fs]) => ({ proceso, fechas: fs }))
}

/** Los ciclos de la ventana, por sistema y en su orden: los del Estado o, con `entidades`, los de cada entidad. */
export function porSistema(g: Pick<GestionPublica, 'sistemas' | 'ciclos'>, v: Pick<Ventana, 'desde' | 'hasta'>, entidades = false): { clave: string; nombre: string; ciclos: CicloGestion[] }[] {
  return g.sistemas
    .filter((s) => s.por_entidad === entidades)
    .map((s) => ({ ...s, ciclos: g.ciclos.filter((c) => c.sistema === s.clave && (c.fases.some((f) => sitio(v, f.desde, f.hasta)) || c.fechas.some((f) => sitio(v, f.desde ?? f.hasta, f.hasta)))) }))
    .filter((s) => s.ciclos.length > 0)
}

// --- la lista de fechas ---------------------------------------------------------------------------------------------
/** `sistema`: la clave de un sistema o la de una entidad. */
export interface FiltroGestion { nivel: Nivel | ''; sistema: string; todas: boolean }
export interface FilaGestion { fecha: FechaGestion; ciclo: CicloGestion }

/** Las fechas que vienen (o que corren) hasta `hasta`, por su vencimiento. Con un nivel elegido quedan también las que no
 *  obligan a ninguno en particular (el proyecto de ley, la Cuenta General): a todos les importan. */
export function porVenir(g: Pick<GestionPublica, 'ciclos'>, hoy: string, hasta: string, f: FiltroGestion): FilaGestion[] {
  return g.ciclos
    .filter((c) => !f.sistema || c.sistema === f.sistema || c.clave === f.sistema)
    .flatMap((ciclo) => ciclo.fechas.map((fecha) => ({ fecha, ciclo })))
    .filter(({ fecha: x }) => x.hasta >= hoy && (x.desde ?? x.hasta) <= hasta && (f.todas || x.principal) && (!f.nivel || !x.alcance.length || x.alcance.includes(f.nivel)))
    .sort((a, b) => a.fecha.hasta.localeCompare(b.fecha.hasta) || a.fecha.clave.localeCompare(b.fecha.clave))
}

/** Por mes de vencimiento, con su rótulo («enero de 2027»). */
export function porMes(filas: FilaGestion[]): { mes: string; rotulo: string; filas: FilaGestion[] }[] {
  const grupos = new Map<string, FilaGestion[]>()
  for (const x of filas) { const k = x.fecha.hasta.slice(0, 7); grupos.set(k, [...(grupos.get(k) ?? []), x]) }
  return [...grupos].map(([mes, fs]) => ({ mes, rotulo: `${MES_LARGO[Number(mes.slice(5)) - 1]} de ${mes.slice(0, 4)}`, filas: fs }))
}

/** Las fechas de un ciclo repartidas en sus fases (por su vencimiento); las que no caen en ninguna, al final con `fase: null`. */
export function porFase(c: CicloGestion): { fase: FaseGestion | null; fechas: FechaGestion[] }[] {
  const dentro = (f: FaseGestion, x: FechaGestion) => f.desde <= x.hasta && x.hasta <= f.hasta
  const grupos: { fase: FaseGestion | null; fechas: FechaGestion[] }[] = c.fases.map((fase) => ({ fase, fechas: c.fechas.filter((x) => dentro(fase, x)) }))
  const sueltas = c.fechas.filter((x) => !c.fases.some((f) => dentro(f, x)))
  return sueltas.length ? [...grupos, { fase: null, fechas: sueltas }] : grupos
}
