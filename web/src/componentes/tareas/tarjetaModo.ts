/**
 * QUÉ CUENTA LA TARJETA de una actividad en el calendario (2026-12-13). Edison: «las tarjetas pueden tener varios tipos de
 * presentación de información: quiero ver los documentos relacionados y el estado de cada uno, cuántos faltan enviar o
 * firmar de un evento». La línea tenue de cada bloque dice una cosa a la vez, la que se elija: el lugar (lo de siempre),
 * los documentos y en qué van, quiénes van, lo que le falta a la actividad o su nota. Puro; lo pinta Calendario.tsx.
 * Pruebas en `pruebas/tarjetaModo.test.ts`.
 */
import type { EventoAgenda, Vinculo } from './tipos.ts'

export type ModoTarjeta = 'lugar' | 'documentos' | 'personas' | 'falta' | 'nota'

export const MODOS_TARJETA: { id: ModoTarjeta; nombre: string; ayuda: string }[] = [
  { id: 'lugar', nombre: 'Lugar', ayuda: 'Dónde es y si coincide con otra' },
  { id: 'documentos', nombre: 'Documentos', ayuda: 'Los oficios y recibidos vinculados y en qué va cada uno' },
  { id: 'falta', nombre: 'Lo que falta', ayuda: 'Confirmar, lugar, responsable y documentos por firmar o enviar' },
  { id: 'personas', nombre: 'Personas', ayuda: 'Quién está a cargo y quiénes van' },
  { id: 'nota', nombre: 'Nota', ayuda: 'La primera línea de la descripción' },
]

export const modoDe = (crudo: unknown): ModoTarjeta => (MODOS_TARJETA.some((m) => m.id === crudo) ? (crudo as ModoTarjeta) : 'lugar')

/** Los modos que dependen de otros módulos (un oficio se firma en Gestión documental): la Agenda los relee sola. */
export const modoVivo = (m: ModoTarjeta): boolean => m === 'documentos' || m === 'falta'

// En qué grupo cae cada situación (tipos.ts, `SituacionVinculo.clave`) y cómo se cuenta, en el orden del trámite.
const GRUPOS: { claves: string[]; uno: string; varios: string; listo?: boolean }[] = [
  { claves: ['observado'], uno: 'observado', varios: 'observados' },
  { claves: ['borrador', 'en_revision', 'aprobado'], uno: 'en redacción', varios: 'en redacción' },
  { claves: ['por_firmar'], uno: 'por firmar', varios: 'por firmar' },
  { claves: ['firmado'], uno: 'por enviar', varios: 'por enviar' },
  { claves: ['enviado'], uno: 'espera cargo', varios: 'esperan cargo' },
  { claves: ['nueva', 'en_atencion'], uno: 'por atender', varios: 'por atender' },
  { claves: ['recibido', 'completo', 'respondida', 'archivado'], uno: 'listo', varios: 'listos', listo: true },
]

export interface ResumenDocumentos {
  /** Cuántos documentos y recibidos vinculados tienen trámite. */
  total: number
  /** Los que aún piden algo. */
  pendientes: number
  /** Lo que falta, por grupo y en el orden del trámite («1 por firmar», «2 por enviar»). */
  partes: string[]
  /** La situación de cada uno, en el orden del trámite: un punto por documento. */
  puntos: NonNullable<Vinculo['situacion']>[]
  /** La línea que se lee. */
  texto: string
}

/** Los documentos y recibidos de una actividad, contados por lo que les falta. */
export function resumenDocumentos(vinculos: readonly Vinculo[] | undefined): ResumenDocumentos {
  const con = (vinculos ?? []).filter((v) => v.situacion).map((v) => v.situacion!)
  const orden = (clave: string) => { const i = GRUPOS.findIndex((g) => g.claves.includes(clave)); return i < 0 ? GRUPOS.length : i }
  const puntos = con.slice().sort((a, b) => orden(a.clave) - orden(b.clave))
  const partes: string[] = []
  let listos = 0
  for (const g of GRUPOS) {
    const n = con.filter((s) => g.claves.includes(s.clave)).length
    if (g.listo) listos = n
    else if (n) partes.push(`${n} ${n === 1 ? g.uno : g.varios}`)
  }
  const total = con.length
  const texto = total === 0 ? 'sin documentos'
    : partes.length === 0 ? (total === 1 ? '1 documento listo' : `${total} documentos listos`)
    : partes.join(' · ')
  return { total, pendientes: total - listos, partes, puntos, texto }
}

/** Lo que le falta a una actividad para estar lista, en palabras breves; vacío si no le falta nada. */
export function faltaDe(e: EventoAgenda): string[] {
  if (e.estado === 'cancelado' || e.estado === 'suspendido' || e.estado === 'realizado') return []
  const f: string[] = []
  if (e.estado === 'propuesto') f.push('confirmar')
  if (e.choque) f.push('resolver el cruce')
  if (!e.lugar && e.modalidad !== 'virtual') f.push('lugar')
  if ((e.modalidad === 'virtual' || e.modalidad === 'hibrida') && !e.enlace) f.push('enlace')
  // El responsable va al final: suele faltar en muchas y no debe tapar lo que urge (un oficio por firmar).
  return [...f, ...resumenDocumentos(e.vinculos).partes, ...(e.responsable_id ? [] : ['responsable'])]
}

const nombrePila = (n: string) => n.trim().split(/\s+/)[0] ?? ''

/** Quién está a cargo y quiénes van, en una línea. */
export function personasDe(e: EventoAgenda): string {
  const van = (e.participantes ?? []).map((p) => nombrePila(p.nombre)).filter(Boolean)
  const con = van.length === 0 ? '' : van.length <= 2 ? `con ${van.join(' y ')}` : `con ${van.slice(0, 2).join(', ')} y ${van.length - 2} más`
  const cargo = e.responsable ? `a cargo: ${nombrePila(e.responsable)}` : 'sin responsable'
  return [cargo, con].filter(Boolean).join(' · ')
}

/**
 * La línea tenue de un bloque según el modo. `base` es la de siempre (estado, lugar, cruce; o el tipo): es la del modo
 * «lugar» y la que queda cuando el modo elegido no tiene nada que decir de esta actividad.
 */
export function detalleSegun(e: EventoAgenda, modo: ModoTarjeta, base: string): string {
  switch (modo) {
    // Sin documentos con trámite no hay nada que contar: queda la línea de siempre, no un «sin documentos» en cada tarjeta.
    case 'documentos': { const r = resumenDocumentos(e.vinculos); return r.total ? r.texto : base }
    case 'personas': return personasDe(e)
    case 'falta': {
      if (e.estado === 'cancelado' || e.estado === 'suspendido' || e.estado === 'realizado') return base
      const f = faltaDe(e)
      return f.length ? `falta: ${f.join(' · ')}` : 'todo listo'
    }
    case 'nota': return (e.descripcion ?? '').split('\n').map((l) => l.trim()).find(Boolean) ?? base
    default: return base
  }
}

/** Los puntos que acompañan la línea (uno por documento, en su tono): solo en los modos que hablan de documentos. */
export const puntosSegun = (e: EventoAgenda, modo: ModoTarjeta): NonNullable<Vinculo['situacion']>[] =>
  (modo === 'documentos' ? resumenDocumentos(e.vinculos).puntos : [])
