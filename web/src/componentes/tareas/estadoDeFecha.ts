/**
 * EL ESTADO DE UNA FECHA DE UNA SERIE (2026-11-24, Edison: suspender la sesión de un miércoles «debe aplicar solo a esa
 * tarjeta, no a la siguiente semana, a menos que lo pida»). Misma regla que minka/ocurrencias.py::estado_en, para que la
 * ficha muestre el de la fecha que se abrió. Pura; la prueba web/pruebas.
 */
export const ESTADOS_DE_FECHA = ['confirmado', 'suspendido', 'cancelado', 'realizado']

export type Alcance = 'fecha' | 'siguientes'

export function estadoDeFecha(
  e: { estado: string; ocurrencias?: Record<string, { estado?: string; estado_desde?: string }> },
  fecha: string,
): string {
  if (!ESTADOS_DE_FECHA.includes(e.estado)) return e.estado
  const dia = fecha.slice(0, 10)
  const ocs = e.ocurrencias ?? {}
  const propio = ocs[dia]?.estado
  if (propio && ESTADOS_DE_FECHA.includes(propio)) return propio
  const desde = Object.keys(ocs).filter((k) => k <= dia && ESTADOS_DE_FECHA.includes(ocs[k]?.estado_desde ?? '')).sort().pop()
  return desde ? ocs[desde].estado_desde! : e.estado
}
