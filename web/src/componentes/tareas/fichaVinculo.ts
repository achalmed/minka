/**
 * A QUIÉN CORRESPONDE CADA DOCUMENTO VINCULADO (2026-12-15, Edison: «poner el nombre del destinatario, institución u
 * organización, para saber rápidamente a quién corresponde cada documento»). El rótulo de un vínculo solo trae el número y el
 * asunto recortado a 80 letras; la ficha del documento o del recibido trae lo demás. Se pide al abrir la tarjeta, con los
 * permisos de quien mira: lo que no se puede leer (privado, sin red, sin ese módulo) se queda con su rótulo.
 */
import { useEffect, useState } from 'react'
import { api } from '@qillqa/tiqsi'
import { pdfDeVinculo, vinculoRetirado } from './calendario.ts'
import type { Vinculo } from './tipos'

export interface FichaVinculo {
  /** «Para» lo que sale del despacho; «De» lo recibido. */
  sentido: 'Para' | 'De'
  /** La institución u organización; si el documento no la dice aparte, el cargo (que suele nombrarla) o la persona. */
  entidad: string
  /** La persona, o su cargo si va sin nombre; vacío si ya es la entidad. */
  persona: string
  /** Completo, sin el recorte del rótulo. */
  asunto: string
}

interface DatosDocumento { destinatario?: string; asunto?: string; campos?: Record<string, unknown> | null }
interface DatosRecibido {
  remitente?: string; remitente_cargo?: string; remitente_tipo?: string; remitente_organizacion?: string
  remitente_institucion_nombre?: string; remitente_membrete?: string; asunto?: string
}

const limpio = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

function armar(sentido: 'Para' | 'De', institucion: string, cargo: string, nombre: string, asunto: string): FichaVinculo {
  const entidad = institucion || cargo || nombre
  return { sentido, entidad, persona: [nombre, cargo].find((x) => x && x !== entidad) ?? '', asunto }
}

/** De la ficha de un documento del despacho. Un renglón por destinatario: con más de tres, los dos primeros y cuántos más. Pura. */
export function fichaDeDocumento(d: DatosDocumento): FichaVinculo {
  const c = d.campos ?? {}
  const nombres = (limpio(c.destinatario_nombre) || limpio(d.destinatario)).split('\n').map((x) => x.trim()).filter(Boolean)
  const asunto = limpio(d.asunto)
  if (nombres.length > 1) {
    const vistos = nombres.length > 3 ? nombres.slice(0, 2) : nombres
    return { sentido: 'Para', entidad: `${nombres.length} destinatarios`, persona: vistos.join('\n') + (nombres.length > vistos.length ? `\ny ${nombres.length - vistos.length} más` : ''), asunto }
  }
  return armar('Para', limpio(c.destinatario_institucion), limpio(c.destinatario_cargo), nombres[0] ?? '', asunto)
}

/** De la ficha de un recibido: si firma una organización, ella; si no, la institución. Pura. */
export function fichaDeRecibido(e: DatosRecibido): FichaVinculo {
  const organizacion = limpio(e.remitente_organizacion)
  const entidad = (e.remitente_tipo === 'organizacion' && organizacion) || limpio(e.remitente_institucion_nombre) || organizacion || limpio(e.remitente_membrete)
  return armar('De', entidad, limpio(e.remitente_cargo), limpio(e.remitente), limpio(e.asunto))
}

/** Las fichas de lo vinculado, por clave; van llegando. `api` guarda lo leído: la segunda vez salen al instante. */
export function useFichasVinculo(vinculos: readonly Vinculo[]): Record<string, FichaVinculo> {
  const [fichas, setFichas] = useState<Record<string, FichaVinculo>>({})
  const claves = vinculos.filter((v) => pdfDeVinculo(v.id) !== null && !vinculoRetirado(v.texto)).map((v) => v.id).join('|')
  useEffect(() => {
    let vivo = true
    for (const id of claves ? claves.split('|') : []) {
      const [tipo, n] = id.split(':')
      const leida = tipo === 'doc' ? api<DatosDocumento>(`/api/documentos/${n}`).then(fichaDeDocumento) : api<DatosRecibido>(`/api/entradas/${n}`).then(fichaDeRecibido)
      leida.then((f) => { if (vivo) setFichas((t) => ({ ...t, [id]: f })) }).catch(() => undefined)
    }
    return () => { vivo = false }
  }, [claves])
  return fichas
}
