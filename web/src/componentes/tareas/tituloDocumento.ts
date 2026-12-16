/**
 * EL TÍTULO DE UNA TAREA QUE NOMBRA UN DOCUMENTO, EN SUS PARTES (2026-12-15, Edison, sobre «Pendientes» y el trámite: «cómo
 * podemos mejorar estos también»). «Subir el cargo de recepción de Oficio N°0087-2026-2027-ABC-CD/CRP · Solicitud de visita…»
 * se leía de corrido y, debajo, el vínculo repetía el mismo oficio cortado con «…». La fila lo dice en partes, como la tarjeta
 * de una actividad: qué hacer, el número en azul («Oficio 0087»), a quién va y el asunto entero. Puro.
 */

/** Las clases de documento que pueden encabezar un número (lo largo primero: «Oficio Múltiple» antes que «Oficio»). */
const TIPOS = [
  'Oficio Múltiple', 'Carta Múltiple', 'Memorando Múltiple', 'Proyecto de Ley', 'Nota de Prensa', 'Hoja de Envío', 'Hoja de Trámite',
  'Oficio', 'Carta', 'Informe', 'Memorando', 'Memorándum', 'Nota', 'Resolución', 'Proveído', 'Pedido', 'Acta', 'Dictamen',
  'Moción', 'Decreto', 'Solicitud', 'Constancia', 'Expediente',
]
// La clase y, antes del número, hasta seis palabras más: «Informe de Semana de Representación N°03-…».
const DOC = new RegExp(`(^|\\s)((?:${TIPOS.join('|')})(?:\\s+(?!N\\.?\\s?[°º])[^\\s·—]+){0,6}?)\\s*(?:N\\.?\\s?[°º]\\s?(\\d+)|(S/N))([-\\w/.]*)`, 'i')

export interface TituloDocumento {
  /** Lo que hay que hacer, sin el «de» final: «Subir el cargo de recepción». Vacío si el título empieza por el documento. */
  accion: string
  /** «Oficio 0087» u «Oficio S/N». */
  numero: string
  /** El código entero tal como viene («Oficio N°0087-2026-2027-ABC-CD/CRP»): para reconocer el vínculo que lo repite. */
  codigo: string
  /** Lo que sigue al documento, entero. */
  asunto: string
}

/** Las partes de un título que nombra un documento con su número; null si no nombra ninguno. */
export function leerTituloDocumento(titulo: string): TituloDocumento | null {
  const m = DOC.exec(titulo)
  if (!m) return null
  const inicio = m.index + m[1].length
  const accion = titulo.slice(0, inicio).trim().replace(/[\s:·—–-]+$/, '').replace(/\s+(de|del|el|al)$/i, '').trim()
  const tipo = m[2].replace(/\s+/g, ' ').trim()
  const numero = `${tipo} ${m[3] ?? 'S/N'}`
  const codigo = titulo.slice(inicio, m.index + m[0].length).trim()
  const asunto = titulo.slice(m.index + m[0].length).replace(/^[\s·—–:-]+/, '').trim()
  return { accion, numero, codigo, asunto }
}

/** El vínculo que es el documento del título: el que lo nombra igual o, si ninguno lo nombra, el único documento o recibido
 *  vinculado (un rótulo que el servidor no pudo armar llega como «doc:297» y no debe asomar así). Puro. */
export function vinculoDelTitulo<V extends { id: string; texto: string }>(vinculos: readonly V[], d: TituloDocumento): V | undefined {
  const igual = vinculos.find((v) => vinculoRepite(v.texto, d))
  if (igual) return igual
  const docs = vinculos.filter((v) => /^(doc|entrada):\d+$/.test(v.id))
  return docs.length === 1 && !leerTituloDocumento(docs[0].texto) ? docs[0] : undefined
}

/** ¿El rótulo de este vínculo es el mismo documento del título? Entonces no se repite debajo. Puro. */
export function vinculoRepite(texto: string, d: TituloDocumento): boolean {
  const otro = leerTituloDocumento(texto)
  return !!otro && otro.numero === d.numero && (otro.codigo === d.codigo || !otro.codigo.includes('-') || !d.codigo.includes('-'))
}
