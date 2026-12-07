/**
 * LA FICHA DE UN EVENTO COMO IMAGEN (2026-10-22, Edison: «las tarjetas de agenda deben tener una opción de copiar
 * como imagen o descargar; esas tarjetas se van a enviar al diputado internamente o por grupos de Telegram»).
 *
 * Se dibuja en un lienzo, sin copiar la pantalla: sale igual en el celular y en la laptop, en claro aunque la web
 * esté en oscuro, y con lo necesario en orden de lectura: el tipo, el título, el día en grande, la hora, el lugar,
 * la modalidad o el enlace, el responsable, quiénes participan y la descripción. 1080 px de ancho (lo que Telegram y
 * WhatsApp muestran nítido); el alto, el que pida el texto.
 */
import { COLOR_TIPO_CLARO, FONDO_TIPO_CLARO, NOMBRE_TIPO, type EventoAgenda } from './tipos'
import { DIAS_LARGOS, MESES, desdeIso, horaDe } from './calendario'
import { tituloAgenda } from './rotuloAgenda'

const ANCHO = 1080
const MARGEN = 72
export const LETRA = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Inter, "Helvetica Neue", Arial, sans-serif'
const TINTA = '#1D1D1F'
const SECUNDARIO = '#515154'
const TENUE = '#66666B'
const LINEA = '#E5E5EA'

const ESTADO: Record<string, string> = { propuesto: 'POR CONFIRMAR', cancelado: 'CANCELADO', suspendido: 'SUSPENDIDO', realizado: 'REALIZADO' }

/** Parte un texto en líneas que caben en `ancho` (respeta los saltos de línea propios); a lo más `max` líneas. */
export function lineas(ctx: CanvasRenderingContext2D, texto: string, ancho: number, max = 99): string[] {
  const salida: string[] = []
  for (const parrafo of texto.split(/\n/)) {
    let actual = ''
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      const prueba = actual ? `${actual} ${palabra}` : palabra
      if (ctx.measureText(prueba).width <= ancho || !actual) actual = prueba
      else { salida.push(actual); actual = palabra }
    }
    salida.push(actual)
  }
  if (salida.length > max) {
    const cortadas = salida.slice(0, max)
    cortadas[max - 1] = `${cortadas[max - 1].replace(/\s+\S*$/, '')}…`
    return cortadas
  }
  return salida
}

type Renglon = { etiqueta: string; texto: string; fuerte?: boolean }

function renglones(e: EventoAgenda): Renglon[] {
  const r: Renglon[] = []
  // Solo la hora de inicio (2026-12-02, Edison: el titular no quiere la hora de fin en las imágenes que se comparten;
  // en la Agenda sigue a la vista). Lo mismo hace la ficha del servidor, `minka/ficha_imagen.py`.
  r.push({ etiqueta: 'Hora', texto: e.todo_el_dia ? 'Todo el día' : horaDe(e.inicio), fuerte: true })
  if (e.lugar) r.push({ etiqueta: 'Lugar', texto: e.lugar })
  if (e.modalidad && e.modalidad !== 'presencial') r.push({ etiqueta: 'Modalidad', texto: e.modalidad[0].toUpperCase() + e.modalidad.slice(1) })
  if (e.enlace) r.push({ etiqueta: 'Enlace', texto: e.enlace.replace(/^https?:\/\//, '') })
  if (e.responsable) r.push({ etiqueta: 'Responsable', texto: e.responsable })
  const participantes = (e.participantes ?? []).map((p) => p.nombre).filter(Boolean)
  if (participantes.length) r.push({ etiqueta: 'Participan', texto: participantes.join(', ') })
  return r
}

/** Dibuja la ficha y la devuelve en PNG. */
export async function fichaEventoPng(e: EventoAgenda): Promise<Blob> {
  const lienzo = document.createElement('canvas')
  const ctx = lienzo.getContext('2d')
  if (!ctx) throw new Error('El navegador no deja dibujar la imagen.')
  const util = ANCHO - MARGEN * 2
  const color = COLOR_TIPO_CLARO[e.tipo] ?? SECUNDARIO
  const fondo = FONDO_TIPO_CLARO[e.tipo] ?? '#F5F5F7'
  const dia = desdeIso(e.inicio.slice(0, 10))
  const diaSemana = DIAS_LARGOS[(dia.getDay() + 6) % 7]

  // Primero se mide (el alto depende del texto), luego se dibuja.
  ctx.font = `650 58px ${LETRA}`
  const titulo = lineas(ctx, tituloAgenda(e.titulo), util - 220, 4)
  const filas = renglones(e)
  ctx.font = `400 34px ${LETRA}`
  const medidas = filas.map((f) => lineas(ctx, f.texto, util - 250, 4))
  ctx.font = `400 32px ${LETRA}`
  const descripcion = e.descripcion ? lineas(ctx, e.descripcion.trim(), util, 8) : []
  const altoCabecera = 120 + Math.max(titulo.length * 70, 200) + 56
  const altoFilas = medidas.reduce((s, m) => s + m.length * 46 + 30, 0)
  const altoDesc = descripcion.length ? 40 + descripcion.length * 46 : 0
  const alto = altoCabecera + 48 + altoFilas + altoDesc + 110

  const escala = 1
  lienzo.width = ANCHO * escala
  lienzo.height = alto * escala
  ctx.scale(escala, escala)
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, ANCHO, alto)

  // Cabecera en el color tenue del tipo: tipo y estado, título y, a la derecha, el día como en un calendario.
  ctx.fillStyle = fondo
  ctx.fillRect(0, 0, ANCHO, altoCabecera)
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = color
  ctx.font = `700 28px ${LETRA}`
  const tipo = (NOMBRE_TIPO[e.tipo] ?? e.tipo).toUpperCase()
  ctx.fillText(tipo, MARGEN, 110)
  if (ESTADO[e.estado]) {
    const x = MARGEN + ctx.measureText(tipo).width + 24
    ctx.fillStyle = e.estado === 'propuesto' ? '#9A6700' : SECUNDARIO
    ctx.fillText(`· ${ESTADO[e.estado]}`, x, 110)
  }
  ctx.fillStyle = TINTA
  ctx.font = `650 58px ${LETRA}`
  titulo.forEach((l, i) => ctx.fillText(l, MARGEN, 190 + i * 70))

  // El día: número grande, mes y día de la semana.
  const xDia = ANCHO - MARGEN - 170
  ctx.fillStyle = '#FFFFFF'
  ctx.beginPath()
  ctx.roundRect(xDia, 76, 170, 200, 28)
  ctx.fill()
  ctx.textAlign = 'center'
  ctx.fillStyle = color
  ctx.font = `700 26px ${LETRA}`
  ctx.fillText(MESES[dia.getMonth()].toUpperCase(), xDia + 85, 124)
  ctx.fillStyle = TINTA
  ctx.font = `700 92px ${LETRA}`
  ctx.fillText(String(dia.getDate()), xDia + 85, 222)
  ctx.fillStyle = SECUNDARIO
  ctx.font = `400 26px ${LETRA}`
  ctx.fillText(diaSemana, xDia + 85, 258)
  ctx.textAlign = 'left'

  // Los datos, en dos columnas: la etiqueta tenue y el valor.
  let y = altoCabecera + 70
  filas.forEach((f, i) => {
    ctx.fillStyle = TENUE
    ctx.font = `600 26px ${LETRA}`
    ctx.fillText(f.etiqueta.toUpperCase(), MARGEN, y)
    ctx.fillStyle = TINTA
    ctx.font = `${f.fuerte ? 650 : 400} 34px ${LETRA}`
    medidas[i].forEach((l, j) => ctx.fillText(l, MARGEN + 250, y + j * 46))
    y += medidas[i].length * 46 + 30
  })
  if (descripcion.length) {
    ctx.fillStyle = LINEA
    ctx.fillRect(MARGEN, y - 12, util, 2)
    y += 40
    ctx.fillStyle = SECUNDARIO
    ctx.font = `400 32px ${LETRA}`
    descripcion.forEach((l, j) => ctx.fillText(l, MARGEN, y + j * 46))
    y += descripcion.length * 46
  }

  // Pie: la fecha completa, para que la imagen se entienda sola reenviada días después.
  ctx.fillStyle = TENUE
  ctx.font = `400 24px ${LETRA}`
  ctx.fillText(`${diaSemana} ${dia.getDate()} de ${MESES[dia.getMonth()]} de ${dia.getFullYear()} · Agenda`, MARGEN, alto - 52)

  return new Promise((resolver, rechazar) => lienzo.toBlob((b) => (b ? resolver(b) : rechazar(new Error('No se pudo crear la imagen.'))), 'image/png'))
}

/** Copia la ficha al portapapeles; en Safari, ClipboardItem recibe la promesa (si no, pierde el permiso del clic). */
export async function copiarFicha(e: EventoAgenda): Promise<void> {
  if (!('ClipboardItem' in window) || !navigator.clipboard?.write) throw new Error('Este navegador no copia imágenes: use «Descargar».')
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': fichaEventoPng(e) })])
}

/** Descarga la ficha con un nombre que dice qué es: «2026-10-24_Reunión con…png». */
export async function descargarFicha(e: EventoAgenda): Promise<void> {
  const b = await fichaEventoPng(e)
  const nombre = `${e.inicio.slice(0, 10)}_${tituloAgenda(e.titulo).replace(/[\\/:*?"<>|]+/g, '').slice(0, 60).trim()}.png`
  const a = document.createElement('a')
  a.href = URL.createObjectURL(b)
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
