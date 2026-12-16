/**
 * LO LARGO, EN BREVE (2026-12-15, Edison, sobre la tarjeta en el celular: «abrumador… no quiero textos en modo párrafos,
 * eso visualmente cansa»). El mismo asunto salía cuatro veces: en el detalle, en cada documento y sobre el visor. Aquí se
 * separa, solo para pintarlo, lo que llega en una sola cadena; lo guardado no cambia (Telegram y el formulario lo usan).
 */

export interface NombreBreve {
  /** «Oficio 0287»: con esto basta para reconocerlo. */
  nombre: string
  asunto: string
  borrador: boolean
}

/** «Oficio N°0287-2026-2027-SIGLAS — Solicita…» → nombre corto y asunto. El número de otra entidad va entero. Pura. */
export function nombreBreve(texto: string): NombreBreve {
  const limpio = texto.replace(/\s*\((?:en la papelera|eliminado)\)\s*$/i, '').replace(/^(?:Recibido|Documento):\s*/i, '').trim()
  const corte = limpio.indexOf(' — ')
  const cabeza = corte < 0 ? limpio : limpio.slice(0, corte)
  const borrador = /\s*\(borrador\)$/i.test(cabeza)
  const nombre = cabeza
    .replace(/\s*\(borrador\)$/i, '')
    .replace(/\s*N\.?\s*°\s*(\d+)-\d{4}-\d{4}\b\S*$/, ' $1')   // el número de la casa: correlativo y periodo de dos años
    .trim()
  return { nombre: nombre || limpio, asunto: corte < 0 ? '' : limpio.slice(corte + 3).trim(), borrador }
}

export interface DetalleBreve {
  /** De dónde salió, si lo detectó el sistema: «OF-0287». */
  origen: string
  /** La frase del documento que la originó, sin comillas. */
  cita: string
  /** Lo que escribió alguien. */
  texto: string
}

/**
 * La descripción sin lo que la tarjeta ya dice: en una actividad detectada quedan la frase que la originó y lo que alguien
 * haya añadido; se van «Revíselo y confírmelo…» (los botones están ahí) y, si el documento está vinculado, su asunto. Pura.
 */
export function detalleBreve(descripcion: string, conDocumento: boolean): DetalleBreve {
  const m = /^Detectado en (.+?): «([\s\S]*?)»[ \t]*(?:\n|$)/.exec(descripcion)
  if (!m) return { origen: '', cita: '', texto: descripcion.trim() }
  const resto = descripcion.slice(m[0].length).split('\n')
    .filter((l) => !/^Revíselo y confírmelo o bórrelo\.?\s*$/.test(l) && !(conDocumento && /^Asunto: /.test(l)))
    .join('\n').trim()
  return { origen: m[1].replace(/^el recibido /, ''), cita: m[2].trim(), texto: resto }
}
