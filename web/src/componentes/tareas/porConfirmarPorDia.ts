/**
 * LA LISTA «POR CONFIRMAR» POR DÍAS (2026-11-24, Edison: «que visualmente se note la separación por días» y que muestre
 * «solo lo correspondiente a esos días» del calendario, «para que la parte derecha no abrume»). Lo puro; lo prueba web/pruebas.
 */
import { DIAS_LARGOS, MESES, desdeIso, diaSemana, isoDia, sumarDias } from './calendario.ts'

interface ConFecha { inicio: string; fin: string | null; todo_el_dia: boolean }

const dia = (iso: string) => isoDia(new Date(iso))

/** ¿Toca alguno de los días [desde, hasta] (AAAA-MM-DD, incluidos)? Una de varios días, si los cruza. */
export function tocaDias(e: ConFecha, desde: string, hasta: string): boolean {
  const ini = dia(e.inicio)
  const fin = e.fin ? isoDia(new Date(new Date(e.fin).getTime() - (e.todo_el_dia ? 0 : 1))) : ini
  return ini <= hasta && (fin < ini ? ini : fin) >= desde
}

/** Grupos por el día en que empieza, en orden de fecha y de hora (las de todo el día, primero). */
export function porDia<T extends ConFecha>(lista: T[]): { dia: string; eventos: T[] }[] {
  const grupos = new Map<string, T[]>()
  for (const e of [...lista].sort((a, b) => dia(a.inicio).localeCompare(dia(b.inicio)) || Number(b.todo_el_dia) - Number(a.todo_el_dia) || a.inicio.localeCompare(b.inicio))) {
    const d = dia(e.inicio)
    grupos.set(d, [...(grupos.get(d) ?? []), e])
  }
  return [...grupos].map(([d, eventos]) => ({ dia: d, eventos }))
}

/** «Hoy, martes 24 de noviembre», «Mañana, miércoles 25 de noviembre», «Sábado 28 de noviembre» (con el año si es otro). */
export function rotuloDia(iso: string, hoy: string): string {
  const d = desdeIso(iso)
  const texto = `${DIAS_LARGOS[diaSemana(d)]} ${d.getDate()} de ${MESES[d.getMonth()]}${iso.slice(0, 4) === hoy.slice(0, 4) ? '' : ` de ${d.getFullYear()}`}`
  if (iso === hoy) return `Hoy, ${texto}`
  if (iso === isoDia(sumarDias(desdeIso(hoy), 1))) return `Mañana, ${texto}`
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** De «Recibido: Oficio N° 01540-2026-MINDEF/DM — Invitación al…», el documento: «Oficio N° 01540-2026-MINDEF/DM». */
export const documentoBreve = (texto: string): string => texto.replace(/^Recibido:\s*/i, '').split(/\s+—\s+/)[0].trim()
