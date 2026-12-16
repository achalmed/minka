/**
 * REEMPLAZAR UNA REUNIÓN POR OTRA (2026-12-15): lo que la ficha del evento sabe de sus documentos y lo que ofrece por
 * cada uno. El servidor (minka/reemplazo.py, `GET /api/agenda/eventos/{id}/documentos`) dice qué anuncia cada documento
 * frente al evento y qué corresponde; aquí, qué acciones se muestran y el texto para el oficio que precisa. Puro.
 */

export interface ParReemplazo { campo?: string; de: string; a: string }

export interface DocumentoDelEvento {
  id: string
  doc_id: number
  mostrado: string
  asunto: string
  estado: string
  numerado: boolean
  situacion: { clave: string; texto: string; ayuda?: string } | null
  entregado: boolean
  revision: { otra_fecha: boolean; otra_hora: boolean; otro_tema: boolean; motivo: string; anuncia: { fecha: string; hora: string; nombre: string; frase: string } | null }
  alerta: boolean
  accion: Accion
  accion_texto: string
  reemplazos: ParReemplazo[]
}

export interface Reemplazo { id: number; titulo: string; inicio: string; todo_el_dia: boolean; estado: string; motivo: string; fecha: string }

export interface DocumentosDelEvento {
  documentos: DocumentoDelEvento[]
  alertas: number
  reemplazo: { reemplaza: Reemplazo | null; reemplazado_por: Reemplazo | null }
  evento: { id: number; titulo: string; fecha: string; hora: string; nombre: string; privado: boolean }
}

export type Accion = 'mantener' | 'reescribir' | 'archivar' | 'corregir' | 'precisar' | 'dejar_sin_efecto'

/** Lo que se puede hacer con un documento, la sugerida primero. Lo entregado ya no se toca: se precisa con otro oficio;
 *  lo numerado se corrige en él mismo; un borrador se reescribe o se archiva. Desvincular vale para todos. */
export function opcionesDe(d: DocumentoDelEvento): Accion[] {
  const posibles: Accion[] = d.entregado
    ? ['precisar', 'dejar_sin_efecto']
    : d.numerado ? ['corregir'] : ['reescribir', 'archivar']
  const sugerida = posibles.includes(d.accion) ? [d.accion] : []
  return [...sugerida, ...posibles.filter((a) => a !== d.accion)]
}

export const NOMBRE_ACCION: Record<Accion, string> = {
  mantener: 'Coincide',
  reescribir: 'Reescribir',
  archivar: 'Desvincular y archivar',
  corregir: 'Corregir y volver a firmar',
  precisar: 'Oficio que precisa',
  dejar_sin_efecto: 'Oficio que lo deja sin efecto',
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']

/** «9:00 a. m.», «3:30 p. m.», «12:00 m.» desde «HH:MM». */
export function horaLarga(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  if (h === 12 && m === 0) return '12:00 m.'
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`
}

/** Lo que dice ahora la agenda, para el oficio que precisa: «la reunión magisterial se realizará el sábado 19 de
 *  diciembre de 2026, a las 10:00 a. m., en el auditorio». Sin el motivo interno: no va en el documento. */
export function detalleDelEvento(e: { titulo: string; fecha: string; hora: string; lugar?: string }): string {
  const d = new Date(`${e.fecha}T12:00`)
  const cuando = `el ${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`
  const titulo = e.titulo.trim()
  const que = titulo ? `la ${titulo[0].toLowerCase()}${titulo.slice(1)}` : 'la reunión'
  return `${que} se realizará ${cuando}${e.hora ? `, a las ${horaLarga(e.hora)}` : ''}${e.lugar?.trim() ? `, en ${e.lugar.trim()}` : ''}.`
}
