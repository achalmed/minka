/**
 * Cómo se ordena lo que se ve en Tareas y Agenda (2026-10-18, Edison: «que el tablero no se vea
 * saturado», «Mis tareas abruma», «quién creó y quién modificó cada agenda»). Puro: se prueba en
 * pruebas/organizar.test.ts. La clase (interna o externa) la calcula el servidor
 * (servicios/tareas_reglas.py::clase_tarea); aquí solo se filtra y se agrupa.
 */
import { enDias } from './plazoTarea.ts'
import type { Cuadrante, EventoAgenda, Prioridad, Tarea } from './tipos'

export type FiltroClase = 'todas' | 'interna' | 'externa'

/** Lo que entró por una persona: la ficha o el alta rápida, el pegado de un prompt, una importación (2026-11-09). */
const ORIGENES_PERSONA = ['qillqa', 'pegado', 'superproductivity', 'ics']

/** La creó el sistema y no una persona: el trámite de los oficios, Yachay, las reglas. La decide el
 *  servidor (`automatica`); sin ese campo (un servidor anterior), por el origen. */
export const esAutomatica = (t: Pick<Tarea, 'origen'> & { automatica?: boolean }) =>
  t.automatica ?? !ORIGENES_PERSONA.includes(t.origen || 'qillqa')

// --- a mano, automáticas o todas (2026-11-09, Edison: «la secretaria no encuentra las suyas») ------------------------

export type FiltroProcedencia = 'manuales' | 'automaticas' | 'todas'

export const NOMBRE_PROCEDENCIA: Record<FiltroProcedencia, string> = { manuales: 'A mano', automaticas: 'Automáticas', todas: 'Todas' }

export function filtrarProcedencia<T extends Pick<Tarea, 'origen'> & { automatica?: boolean }>(tareas: T[], filtro: FiltroProcedencia): T[] {
  return filtro === 'todas' ? tareas : tareas.filter((t) => esAutomatica(t) === (filtro === 'automaticas'))
}

export function contarProcedencias(tareas: (Pick<Tarea, 'origen'> & { automatica?: boolean })[]): Record<FiltroProcedencia, number> {
  const automaticas = tareas.filter(esAutomatica).length
  return { manuales: tareas.length - automaticas, automaticas, todas: tareas.length }
}

/** La matriz: lo escrito a mano primero, después por plazo (lo que vence antes arriba) y lo más reciente primero. */
export function ordenMatriz<T extends Pick<Tarea, 'origen' | 'vence_en' | 'id'> & { automatica?: boolean }>(tareas: T[]): T[] {
  return [...tareas].sort((a, b) => Number(esAutomatica(a)) - Number(esAutomatica(b))
    || (a.vence_en ?? '9999').localeCompare(b.vence_en ?? '9999') || b.id - a.id)
}

/** Lo que vale cada cuadrante en la ficha (2026-11-09): la importancia y si apremia sin mirar el plazo. «Alta» cuenta
 *  como importante y «baja» como normal (el alta rápida y el pegado las siguen escribiendo). */
export function cuadranteElegido(b: { prioridad: Prioridad; importante: boolean }): Cuadrante {
  const importante = b.importante || b.prioridad === 'alta'
  const urgente = b.prioridad === 'urgente'
  return urgente && importante ? 'hacer' : importante ? 'planificar' : urgente ? 'delegar' : 'despues'
}

/** Lo que se guarda al elegir un cuadrante en la ficha. */
export function valoresDeCuadrante(c: Cuadrante): { importante: boolean; prioridad: Prioridad } {
  return { importante: c === 'hacer' || c === 'planificar', prioridad: c === 'hacer' || c === 'delegar' ? 'urgente' : 'normal' }
}

/** Lo que cambia al soltar una tarjeta en un cuadrante de la matriz (el plazo, nunca). */
export function cambioPara(t: Pick<Tarea, 'prioridad' | 'vence_en'>, destino: Cuadrante, ahora = Date.now()): { importante: boolean; prioridad: Prioridad } {
  const p = t.prioridad
  const porFecha = t.vence_en !== null && new Date(t.vence_en).getTime() <= ahora + 2 * 864e5
  switch (destino) {
    case 'hacer':
      return { importante: true, prioridad: porFecha ? p : 'urgente' }
    case 'planificar':
      return { importante: true, prioridad: p === 'urgente' ? 'alta' : p }
    case 'delegar':
      return { importante: false, prioridad: porFecha ? (p === 'alta' ? 'normal' : p) : 'urgente' }
    default:
      return { importante: false, prioridad: p === 'alta' || p === 'urgente' ? 'normal' : p }
  }
}

/** Tareas (interna) o reuniones y eventos (externa): lo mismo que distingue la tarjeta. */
export const claseDe = (t: Pick<Tarea, 'clase' | 'actividad'>): 'interna' | 'externa' => (esDeAgenda(t) ? 'externa' : 'interna')

export function filtrarClase<T extends Pick<Tarea, 'clase' | 'actividad'>>(tareas: T[], filtro: FiltroClase): T[] {
  return filtro === 'todas' ? tareas : tareas.filter((t) => claseDe(t) === filtro)
}

export function contarClases(tareas: Pick<Tarea, 'clase' | 'actividad'>[]): Record<FiltroClase, number> {
  const n = { todas: tareas.length, interna: 0, externa: 0 }
  tareas.forEach((t) => n[claseDe(t)]++)
  return n
}

/** Una columna del tablero: primero lo que escribió una persona (en su orden; lo nuevo nace arriba), después las
 *  automáticas. Con el mismo orden, la más reciente primero. */
export function ordenColumna<T extends Pick<Tarea, 'orden' | 'id' | 'origen'> & { automatica?: boolean }>(tareas: T[]): T[] {
  return [...tareas].sort((a, b) => Number(esAutomatica(a)) - Number(esAutomatica(b)) || a.orden - b.orden || b.id - a.id)
}

/**
 * Prioritaria: urgente o alta, lo urgente e importante (cuadrante «hacer» de la matriz) o lo que
 * una persona marcó importante. Las automáticas nacen importantes (para la matriz): solo cuentan
 * cuando además apremian, o la pestaña se llenaría con todo el trámite.
 */
export const esPrioritaria = (t: Pick<Tarea, 'prioridad' | 'importante' | 'cuadrante' | 'origen'>) =>
  t.prioridad === 'urgente' || t.prioridad === 'alta' || t.cuadrante === 'hacer' || (Boolean(t.importante) && !esAutomatica(t))

export const estaCerrada = (t: Pick<Tarea, 'estado'>) => t.estado === 'hecha' || t.estado === 'cancelada'

export interface Grupo { clave: string; titulo: string; tareas: Tarea[] }

/**
 * La lista por plazo (2026-12-13): Vencidas, Hoy, Próximos 7 días, Después, Sin fecha y, al final, las
 * reuniones que ya pasaron. Dentro de cada uno, lo prioritario primero; el orden de llegada del servidor decide lo demás.
 * La usan «Mis tareas» y «Todas».
 */
export function gruposPendientes(tareas: Tarea[], hoy: string): Grupo[] {
  const g: Record<string, Tarea[]> = { vencidas: [], hoy: [], semana: [], despues: [], sin_fecha: [], pasadas: [] }
  const semana = enDias(hoy, 7)
  for (const t of tareas) {
    if (estaCerrada(t)) continue
    if (t.pasada && t.vence_fecha && t.vence_fecha < hoy) g.pasadas.push(t)
    else if (t.vencida) g.vencidas.push(t)
    else if (!t.vence_fecha) g.sin_fecha.push(t)
    else if (t.vence_fecha <= hoy) g.hoy.push(t)
    else if (t.vence_fecha <= semana) g.semana.push(t)
    else g.despues.push(t)
  }
  const titulos: Record<string, string> = { vencidas: 'Vencidas', hoy: 'Hoy', semana: 'Próximos 7 días', despues: 'Después', sin_fecha: 'Sin fecha', pasadas: 'Ya pasaron' }
  // Lo prioritario primero; después lo escrito a mano antes que lo automático (2026-11-09). Con fecha, lo que vence antes.
  const primero = (xs: Tarea[]) => [...xs].sort((a, b) => Number(esPrioritaria(b)) - Number(esPrioritaria(a)) || Number(esAutomatica(a)) - Number(esAutomatica(b)))
  const porFecha = (xs: Tarea[]) => [...xs].sort((a, b) => (a.vence_fecha ?? '').localeCompare(b.vence_fecha ?? '') || (a.vence_hora ?? '99').localeCompare(b.vence_hora ?? '99'))
  const orden: Record<string, (xs: Tarea[]) => Tarea[]> = { semana: porFecha, despues: porFecha, vencidas: (xs) => primero(porFecha(xs)) }
  return Object.entries(g).filter(([, v]) => v.length).map(([clave, v]) => ({ clave, titulo: titulos[clave], tareas: (orden[clave] ?? primero)(v) }))
}

/** La línea de contexto bajo el título (2026-12-13): cuántas siguen abiertas, cuántas vencieron y cuántas son de hoy. */
export function resumenPlazos(tareas: Tarea[], hoy: string): { pendientes: number; vencidas: number; hoy: number } {
  const abiertas = tareas.filter((t) => !estaCerrada(t))
  return { pendientes: abiertas.length, vencidas: abiertas.filter((t) => t.vencida).length, hoy: abiertas.filter((t) => !t.vencida && t.vence_fecha === hoy).length }
}

export type VistaMias = 'pendientes' | 'prioritarias' | 'hechas'

export function resumenMias(tareas: Tarea[]): Record<VistaMias, number> {
  const abiertas = tareas.filter((t) => !estaCerrada(t))
  return { pendientes: abiertas.length, prioritarias: abiertas.filter(esPrioritaria).length, hechas: tareas.filter((t) => t.estado === 'hecha').length }
}

/**
 * La línea tenue de la ficha de un evento: «Creada por Ana · editada por Luis». Sin editor
 * distinto, solo quién la creó; lo detectado en un documento lo dice. Vacía si no se sabe nada.
 */
export function lineaAutoria(e: Pick<EventoAgenda, 'creado_por' | 'creado_por_nombre' | 'actualizado_por' | 'actualizado_por_nombre' | 'origen' | 'version'>): string {
  const partes: string[] = []
  if (e.origen === 'detectado') partes.push('Detectada en un documento')
  else if (e.creado_por_nombre) partes.push(`Creada por ${e.creado_por_nombre}`)
  const editor = e.actualizado_por_nombre
  if (editor && (e.version ?? 1) > 1 && (e.actualizado_por !== e.creado_por || e.origen === 'detectado')) partes.push(`editada por ${editor}`)
  return partes.join(' · ')
}

// --- Mis tareas sin saturar (2026-10-19, Edison: «sigue muy saturado») ---------------------
//
// Lo que crea solo el trámite («Subir el cargo de recepción de Oficio N°0087-… · Solicitud…») llena
// «Sin fecha» con decenas de títulos largos. Se agrupan por paso del trámite y se leen cortos:
// el paso una vez como título del grupo y, en cada fila, solo el número y el asunto.

const PASOS_TRAMITE = ['Firmar y subir el firmado de', 'Enviar por mesa de partes', 'Subir el cargo de recepción de', 'Registrar en el STD']
const NOMBRE_PASO: Record<string, string> = {
  'Firmar y subir el firmado de': 'Firmar y subir el firmado',
  'Enviar por mesa de partes': 'Enviar por mesa de partes',
  'Subir el cargo de recepción de': 'Subir el cargo de recepción',
  'Registrar en el STD': 'Registrar en el STD',
}

export interface TituloCorto { paso: string; documento: string; asunto: string }

/**
 * «Registrar en el STD Oficio N°0156-2026-2027-ABC-CD/CRP · Evaluación urgente…» →
 * {paso: 'Registrar en el STD', documento: 'Oficio N° 0156', asunto: 'Evaluación urgente…'}.
 * Un título que no sigue ese molde vuelve entero en `asunto` con `paso` vacío. Puro.
 */
export function tituloCorto(titulo: string): TituloCorto {
  const paso = PASOS_TRAMITE.find((p) => titulo.startsWith(`${p} `))
  if (!paso) return { paso: '', documento: '', asunto: titulo }
  const resto = titulo.slice(paso.length + 1)
  const [doc, ...asunto] = resto.split(' · ')
  // «Oficio N°0156-2026-2027-ABC-CD/CRP» → «Oficio N° 0156»; «Oficio S/N-…» → «Oficio S/N».
  const m = /^(.+?)\s*(?:N\.?\s?°\s?(\d+)|(S\/N))/i.exec(doc)
  const documento = m ? (m[2] ? `${m[1].trim()} N° ${m[2]}` : `${m[1].trim()} S/N`) : doc.trim()
  return { paso: NOMBRE_PASO[paso] ?? paso, documento, asunto: asunto.join(' · ').trim() }
}

/** El título de una tarjeta en dos: qué hay que hacer («Enviar por mesa de partes Oficio N°0251-2026-…») y, tras el primer
 *  « · », el asunto. Sin esa forma, todo es qué. Puro. */
export function partesTitulo(titulo: string): { que: string; asunto: string } {
  const i = titulo.indexOf(' · ')
  return i > 0 ? { que: titulo.slice(0, i).trim(), asunto: titulo.slice(i + 3).trim() } : { que: titulo, asunto: '' }
}

/** Lo que es de la agenda y no un encargo (2026-11-24): una reunión, un foro, una audiencia. Lo decide el servidor
 *  (`actividad`); sin ese dato (un servidor anterior), por la clase. Pura. */
export const esDeAgenda = (t: { actividad?: boolean; clase?: string }): boolean => t.actividad ?? t.clase === 'externa'

export interface GrupoTramite { paso: string; tareas: Tarea[] }

/** Las automáticas del trámite por paso, en el orden del trámite; las demás, aparte. */
export function separarTramite(tareas: Tarea[]): { propias: Tarea[]; tramite: GrupoTramite[] } {
  const propias: Tarea[] = []
  const porPaso = new Map<string, Tarea[]>()
  for (const t of tareas) {
    const c = esAutomatica(t) ? tituloCorto(t.titulo) : null
    if (!c?.paso) propias.push(t)
    else (porPaso.get(c.paso) ?? porPaso.set(c.paso, []).get(c.paso)!).push(t)
  }
  const orden = PASOS_TRAMITE.map((p) => NOMBRE_PASO[p])
  const tramite = [...porPaso.entries()].sort((a, b) => orden.indexOf(a[0]) - orden.indexOf(b[0])).map(([paso, ts]) => ({ paso, tareas: ts }))
  return { propias, tramite }
}

// --- aviso de cruces breve (2026-10-19, Edison: «la notificación en amarillo es muy grande») --

/** «1 cruce de horario» / «3 cruces de horario»; vacío si no hay. Puro. */
export const textoCruces = (n: number): string => (n <= 0 ? '' : n === 1 ? '1 cruce de horario' : `${n} cruces de horario`)
