/**
 * RESERVADA O PUBLICADA (2026-12-15, Edison, sobre una reunión que confirmó y no llegó a Telegram: «¿cómo sé que está
 * marcada como reservada?»). Confirmar y publicar son dos hechos distintos: lo reservado no avisa a nadie aunque se
 * confirme. Una sola pieza para la tarjeta, la lista «Por confirmar», el menú «Estado» y el formulario: publicar o
 * reservar por su propia ruta, y la pregunta que sigue a confirmar algo reservado.
 */
import { api, avisar, confirmar } from '@qillqa/tiqsi'
import { mensajeError } from './datos'
import type { EventoAgenda } from './tipos'

type Reservable = Pick<EventoAgenda, 'id' | 'privado'>

/** Reserva la actividad o la publica (al publicarla sale su aviso). */
export const ponerReserva = (id: number, privado: boolean): Promise<unknown> =>
  api(`/api/agenda/eventos/${id}/privado`, { method: 'PUT', body: JSON.stringify({ privado }) })

/** Tras CONFIRMAR: si está reservada, lo dice y ofrece publicarla. Cerrar la pregunta la deja confirmada y reservada.
 *  → si se publicó. */
export async function ofrecerPublicar(e: Reservable): Promise<boolean> {
  if (!e.privado) return false
  const si = await confirmar('Quedó confirmada, pero está reservada: el equipo no la ve y no se avisó al grupo de Telegram. ¿Publicarla ahora?',
    { titulo: 'Actividad reservada', aceptar: 'Publicar', cancelar: 'Dejar reservada' })
  if (!si) return false
  try {
    await ponerReserva(e.id, false)
    return true
  } catch (x) {
    // La confirmación ya se guardó: solo se cuenta por qué no se publicó (p. ej., no es quien la creó).
    void avisar(`Quedó confirmada, pero no se publicó: ${mensajeError(x)}`)
    return false
  }
}

/** Los temas del grupo donde sigue su aviso, sin repetir. Pura. */
export function temasDelAviso(copias: readonly { tema?: string | null; quitado_en?: string | null }[] | null | undefined): string {
  return [...new Set((copias ?? []).filter((c) => !c.quitado_en && c.tema).map((c) => c.tema as string))].join(' · ')
}
