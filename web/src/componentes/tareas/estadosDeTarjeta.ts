/**
 * Qué estados ofrece el botón «Estado» de una tarjeta (2026-11-24): Confirmar y Descartar, primero; en una fecha de una
 * serie ya confirmada, Cancelar en vez de Descartar (una fecha no se descarta: queda tachada). Pura; la prueba web/pruebas.
 */
import { ESTADOS_DE_FECHA } from './estadoDeFecha.ts'

export interface OpcionEstado { estado: string; nombre: string }

export function estadosPara(e: { estado: string; recurrencia?: unknown; ocurrencia?: string }): { primeros: OpcionEstado[]; otros: OpcionEstado[]; deSerie: boolean } {
  const deSerie = Boolean(e.recurrencia && e.ocurrencia && ESTADOS_DE_FECHA.includes(e.estado))
  const confirmar = { estado: 'confirmado', nombre: 'Confirmar' }
  const cancelar = { estado: 'cancelado', nombre: 'Cancelar' }
  const comunes = [{ estado: 'suspendido', nombre: 'Suspender' }, { estado: 'realizado', nombre: 'Marcar realizado' }]
  if (deSerie) return { deSerie, primeros: [confirmar, cancelar], otros: comunes }
  return { deSerie, primeros: [confirmar, { estado: 'descartado', nombre: 'Descartar' }],
    otros: [{ estado: 'propuesto', nombre: 'Dejar por confirmar' }, cancelar, ...comunes] }
}
