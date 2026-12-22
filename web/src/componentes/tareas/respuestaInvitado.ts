/**
 * LA RESPUESTA DE CADA INVITADO (2026-12-15, Edison: «confirmar por invitado, no en general; la confirmación general sale solo
 * cuando todos confirman»). Cada oficio del despacho vinculado a una actividad es un invitado; su respuesta la pone una persona
 * desde la tarjeta o el recibido que contesta el oficio (minka/respuestas.py). Aquí, lo puro: rótulos, tonos y el resumen.
 */
import { api, PALETA } from '@qillqa/tiqsi'
import type { Asistencia, RespuestaInvitado } from './tipos'

export const ESTADOS_RESPUESTA = [
  { clave: 'confirma', texto: 'Confirmó' },
  // Lo que decidió el despacho sin su respuesta (2026-12-16, la reunión con SEDA: «no confirmó pero vamos a ir»).
  { clave: 'va_igual', texto: 'No confirmó, vamos igual' },
  { clave: 'reprograma', texto: 'Pide reprogramar' },
  { clave: 'cancela', texto: 'No asistirá' },
] as const

export const MEDIOS_RESPUESTA = [
  { clave: 'documento', texto: 'Documento' },
  { clave: 'whatsapp', texto: 'WhatsApp' },
  { clave: 'llamada', texto: 'Llamada' },
  { clave: 'correo', texto: 'Correo' },
  { clave: 'presencial', texto: 'En persona' },
  { clave: 'otro', texto: 'Otro medio' },
] as const

/** El tono de una respuesta: el del éxito, el del aviso y el del error (no asistirá no se confunde con «Nuevo»). */
export function tonoRespuesta(estado: RespuestaInvitado['estado']): string {
  return estado === 'confirma' ? PALETA.exito : estado === 'va_igual' ? PALETA.info : estado === 'reprograma' ? PALETA.aviso : PALETA.error
}

/** «Confirmó por WhatsApp el 15/12 · Ana»: lo que va en el `title` y para el lector de pantalla. Pura. */
export function detalleRespuesta(r: RespuestaInvitado): string {
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(r.fecha) ? ` el ${r.fecha.slice(8, 10)}/${r.fecha.slice(5, 7)}` : ''
  if (r.estado === 'va_igual') return [r.texto, r.nota, r.por_nombre ? `Lo anotó ${r.por_nombre}` : ''].filter(Boolean).join('. ')
  const medio = r.medio === 'presencial' ? ' en persona' : r.medio_texto ? ` por ${r.medio_texto.replace(/^(Llamada|Correo|Documento|Otro medio)$/, (m) => m.toLowerCase())}` : ''
  const quien = r.origen === 'documento' ? 'Lo leyó el sistema del recibido' : r.por_nombre ? `Lo anotó ${r.por_nombre}` : ''
  return [`${r.texto}${medio}${dia}`, r.nota, quien].filter(Boolean).join('. ')
}

/** La línea de la asistencia: «1 de 4 confirmaron · 1 pide reprogramar · 2 sin respuesta» o «Todos confirmaron».
 *  Vacía con un solo invitado que no respondió (la fila ya lo dice). Pura. */
export function textoAsistencia(a: Asistencia | undefined | null): string {
  if (!a || a.invitados === 0) return ''
  if (a.todos) return a.invitados === 1 ? 'El invitado confirmó' : `Los ${a.invitados} invitados confirmaron`
  if (a.invitados === 1 && a.sin_respuesta === 1) return ''
  const igual = a.va_igual ?? 0
  if (a.invitados === 1 && igual === 1) return 'No confirmó, vamos igual'
  if (a.decidido) {   // nadie por resolver: unos confirmaron y a los demás se va sin su confirmación
    return [a.confirma ? `${a.confirma} ${a.confirma === 1 ? 'confirmó' : 'confirmaron'}` : '',
      `${igual} sin confirmar, vamos igual`].filter(Boolean).join(' · ')
  }
  const partes = [`${a.confirma} de ${a.invitados} ${a.confirma === 1 ? 'confirmó' : 'confirmaron'}`]
  if (igual) partes.push(`${igual} sin confirmar, vamos igual`)
  if (a.reprograma) partes.push(`${a.reprograma} ${a.reprograma === 1 ? 'pide' : 'piden'} reprogramar`)
  if (a.cancela) partes.push(`${a.cancela} no ${a.cancela === 1 ? 'asistirá' : 'asistirán'}`)
  if (a.sin_respuesta) partes.push(`${a.sin_respuesta} sin respuesta`)
  return partes.join(' · ')
}

export interface DatosRespuesta { estado: RespuestaInvitado['estado'] | null; medio: string; fecha: string; nota: string }

/** Guarda (o quita, con `estado` null) la respuesta de un invitado. → la actividad al día. */
export const ponerRespuesta = (evento: number, destino: string, d: DatosRespuesta): Promise<unknown> =>
  api(`/api/agenda/eventos/${evento}/respuesta`, { method: 'PUT', body: JSON.stringify({ destino, ...d }) })
