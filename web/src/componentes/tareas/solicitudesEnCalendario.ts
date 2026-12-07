/**
 * LO POR CONFIRMAR DENTRO DEL CALENDARIO (2026-11-24, idea de la secretaria: ver y mandar en la imagen del día lo
 * confirmado y lo que falta decidir). Se ve lo que se PUSO en el calendario (`puesta_en_calendario`, lo guarda el
 * servidor: lo ve todo el equipo) y pasa los filtros de la lista «Por confirmar». Lo puro; lo prueba web/pruebas.
 */
import { filtrar, puestos, type Filtrable, type Filtros } from './filtrosPorConfirmar.ts'

interface Solicitud extends Filtrable { id: number; puesta_en_calendario?: boolean }
interface Propuesta { id: number; choques?: unknown[] }

/** Las propuestas de la vista que se pintan: todas sin filtros; con filtros, las que los pasan en la lista. Cada una
 *  lleva los choques de la lista (con qué coincide), que la vista no trae. Sin la lista leída aún, tal cual. */
export function propuestasVisibles<P extends Propuesta, S extends Solicitud & { choques?: P['choques'] }>(propuestas: P[], solicitudes: S[] | null, f: Filtros): P[] {
  if (!solicitudes) return puestos(f) ? [] : propuestas
  const porId = new Map(solicitudes.map((s) => [s.id, s]))
  const pasan = new Set(filtrar(solicitudes, f).map((s) => s.id))
  return propuestas
    .filter((p) => pasan.has(p.id) || (!porId.has(p.id) && !puestos(f)))
    .map((p) => (porId.has(p.id) ? { ...p, choques: porId.get(p.id)!.choques } : p))
}

/** De lo marcado y a la vista: qué falta poner en el calendario y qué se puede quitar de él. */
export function reparto(vistas: Solicitud[], marcadas: ReadonlySet<number>): { poner: number[]; quitar: number[] } {
  const elegidas = vistas.filter((s) => marcadas.has(s.id))
  return {
    poner: elegidas.filter((s) => !s.puesta_en_calendario).map((s) => s.id),
    quitar: elegidas.filter((s) => s.puesta_en_calendario).map((s) => s.id),
  }
}
