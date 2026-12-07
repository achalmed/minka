/**
 * EL CALENDARIO COMO IMAGEN (2026-11-01, Edison: «descargar como imagen todo el calendario de una semana, un mes o de
 * tres días»). Como la ficha de un evento (`fichaImagen.ts`), se dibuja en un lienzo, sin copiar la pantalla: sale
 * igual desde el celular o la laptop, en claro aunque la web esté en oscuro, y se lee sola reenviada por Telegram.
 *
 * Día, tres días y semana: columnas por día con su franja de horas (de 8 a 20, o lo que pida lo agendado), los eventos
 * de varios días como barra arriba y los que se superponen en carriles, como en la pantalla. Mes: la cuadrícula con la
 * hora y el título de cada evento por día. Lo por confirmar que se ve en la pantalla sale también (2026-11-24): hueco,
 * con contorno y con su etiqueta, para que quien la recibe decida; el pie dice qué significa. Se dibuja al doble de resolución, para que se lea nítida al ampliarla.
 */
import { COLOR_TIPO_CLARO, FONDO_TIPO_CLARO, type EventoAgenda, type Feriado } from './tipos'
import {
  DIAS_CORTOS, MESES, carriles, cuadriculaMes, diaSemana, diasDeLaSemana, esDeFranja, franjaHoras, horaDe, isoDia,
  minutosDe, tramos, tresDias,
} from './calendario'
import { tituloAgenda } from './rotuloAgenda'
import { LETRA, lineas } from './fichaImagen'
import type { VistaCalendario } from './Calendario'

const ESCALA = 2
const MARGEN = 40
const TINTA = '#1D1D1F'
const SECUNDARIO = '#515154'
const TENUE = '#66666B'
const LINEA = '#E5E5EA'
const LINEA_SUAVE = '#F0F0F3'
const ROJO = '#C0392B'
const ALTO_BARRA = 30

export interface DatosImagen {
  vista: VistaCalendario
  fecha: Date
  /** El título de la vista, como en la pantalla: «2 – 8 de noviembre de 2026». */
  titulo: string
  eventos: EventoAgenda[]
  feriados?: Record<string, Feriado[]>
}

const color = (e: EventoAgenda) => COLOR_TIPO_CLARO[e.tipo] ?? SECUNDARIO
const fondo = (e: EventoAgenda) => FONDO_TIPO_CLARO[e.tipo] ?? '#F5F5F7'
const esFeriado = (fs?: Feriado[]) => Boolean(fs?.some((f) => f.tipo !== 'civica'))
const propuesto = (e: EventoAgenda) => e.estado === 'propuesto'
const tachado = (e: EventoAgenda) => e.estado === 'cancelado' || e.estado === 'suspendido'

// Lo por confirmar, sea del tipo que sea (2026-11-24): hueco, con contorno de tinta y su etiqueta en tinta; lo confirmado,
// lleno con el pastel de su tipo. Se distinguen también impresos en blanco y negro.
const CONTORNO = '#77777C'
const POR_CONFIRMAR = 'Por confirmar'

/** El rectángulo de lo por confirmar: blanco (tapa las líneas de las horas) y con su contorno por dentro. */
function hueco(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x + 1, y + 1, w - 2, h - 2, r)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.strokeStyle = CONTORNO
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.lineWidth = 1
}

/** El color de la hora: el del tipo, o gris en lo que falta confirmar. */
const colorHora = (e: EventoAgenda) => (propuesto(e) ? SECUNDARIO : color(e))

/** La etiqueta «Por confirmar», con su esquina superior izquierda en (x, y); devuelve su ancho. No cabe: no se dibuja. */
function etiqueta(ctx: CanvasRenderingContext2D, x: number, y: number, ancho: number): number {
  ctx.font = `650 12px ${LETRA}`
  const w = ctx.measureText(POR_CONFIRMAR).width + 14
  if (w > ancho) {
    // Columna angosta: sin la pastilla, en letra menor.
    ctx.font = `650 11px ${LETRA}`
    const solo = ctx.measureText(POR_CONFIRMAR).width
    if (solo > ancho + 4) return 0
    ctx.fillStyle = TINTA
    ctx.fillText(POR_CONFIRMAR, x, y + 13)
    return solo
  }
  ctx.fillStyle = TINTA
  ctx.beginPath()
  ctx.roundRect(x, y, w, 18, 5)
  ctx.fill()
  ctx.fillStyle = '#FFFFFF'
  ctx.fillText(POR_CONFIRMAR, x + 7, y + 13.5)
  return w
}

/** Un texto en una línea que cabe en `ancho`, con «…» si hay que cortarlo. */
function cortar(ctx: CanvasRenderingContext2D, texto: string, ancho: number): string {
  if (ctx.measureText(texto).width <= ancho) return texto
  let t = texto
  while (t.length > 1 && ctx.measureText(`${t}…`).width > ancho) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}

const eventosDelDia = (eventos: EventoAgenda[], dia: string) =>
  eventos.filter((e) => {
    const ini = isoDia(new Date(e.inicio))
    const fin = e.fin ? isoDia(new Date(new Date(e.fin).getTime() - (e.todo_el_dia ? 0 : 1))) : ini
    return ini <= dia && dia <= fin
  })

function lienzo(ancho: number, alto: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('El navegador no deja dibujar la imagen.')
  c.width = Math.ceil(ancho * ESCALA)
  c.height = Math.ceil(alto * ESCALA)
  ctx.scale(ESCALA, ESCALA)
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, ancho, alto)
  ctx.textBaseline = 'alphabetic'
  return [c, ctx]
}

function encabezado(ctx: CanvasRenderingContext2D, titulo: string) {
  ctx.fillStyle = TENUE
  ctx.font = `700 15px ${LETRA}`
  ctx.fillText('AGENDA', MARGEN, 44)
  ctx.fillStyle = TINTA
  ctx.font = `650 30px ${LETRA}`
  ctx.fillText(titulo.charAt(0).toUpperCase() + titulo.slice(1), MARGEN, 82)
}

/** «1 confirmada · 2 por confirmar», arriba a la derecha: lo que falta decidir, de un vistazo. */
function cuenta(ctx: CanvasRenderingContext2D, ancho: number, eventos: EventoAgenda[]) {
  const faltan = eventos.filter(propuesto).length
  if (!faltan) return
  const firmes = eventos.filter((e) => !propuesto(e) && !tachado(e)).length
  ctx.textAlign = 'right'
  ctx.font = `700 15px ${LETRA}`
  ctx.fillStyle = TINTA
  const texto = `${faltan} por confirmar`
  ctx.fillText(texto, ancho - MARGEN, 44)
  ctx.fillStyle = SECUNDARIO
  ctx.font = `400 15px ${LETRA}`
  ctx.fillText(`${firmes} ${firmes === 1 ? 'confirmada' : 'confirmadas'}  ·  `, ancho - MARGEN - 8 - ctx.measureText(texto).width, 44)
  ctx.textAlign = 'left'
}

function pie(ctx: CanvasRenderingContext2D, alto: number, conPropuestos: boolean) {
  const hoy = new Date()
  ctx.fillStyle = TENUE
  ctx.font = `400 14px ${LETRA}`
  const texto = `Agenda al ${hoy.getDate()} de ${MESES[hoy.getMonth()]} de ${hoy.getFullYear()}, ${horaDe(hoy.toISOString())}`
  ctx.fillText(texto, MARGEN, alto - 24)
  if (!conPropuestos) return
  // Las dos muestras: quien recibe la imagen no tiene la leyenda de la pantalla.
  let x = MARGEN + ctx.measureText(texto).width + 28
  ctx.fillStyle = '#E4E7EC'
  ctx.beginPath()
  ctx.roundRect(x, alto - 37, 24, 16, 4)
  ctx.fill()
  ctx.fillStyle = TENUE
  ctx.fillText('Confirmado', x + 32, alto - 24)
  x += 32 + ctx.measureText('Confirmado').width + 24
  hueco(ctx, x, alto - 37, 24, 16, 4)
  ctx.fillStyle = TENUE
  ctx.font = `400 14px ${LETRA}`
  ctx.fillText('Por confirmar', x + 32, alto - 24)
}

/** Una barra de varios días (o de todo el día) entre dos x. */
function barra(ctx: CanvasRenderingContext2D, e: EventoAgenda, x: number, y: number, ancho: number) {
  if (propuesto(e)) hueco(ctx, x, y, ancho, ALTO_BARRA - 6, 6)
  else {
    ctx.fillStyle = fondo(e)
    ctx.beginPath()
    ctx.roundRect(x, y, ancho, ALTO_BARRA - 6, 6)
    ctx.fill()
  }
  let xt = x + 8
  if (propuesto(e)) {
    const w = etiqueta(ctx, xt, y + 3, ancho / 2)
    xt += w ? w + 6 : 0
  }
  ctx.fillStyle = TINTA
  ctx.font = `600 14px ${LETRA}`
  ctx.fillText(cortar(ctx, `${e.todo_el_dia ? '' : `${horaDe(e.inicio)} `}${tituloAgenda(e.titulo)}`, x + ancho - 8 - xt), xt, y + 17)
}

/** Día, tres días o semana: columnas con horas. */
function columnas(d: DatosImagen, dias: Date[]): HTMLCanvasElement {
  const isos = dias.map(isoDia)
  const anchoCol = dias.length === 7 ? 200 : dias.length === 3 ? 340 : 620
  const canal = 64
  const ancho = MARGEN * 2 + canal + anchoCol * dias.length
  const barras = tramos(d.eventos, isos)
  const renglones = barras.reduce((m, t) => Math.max(m, t.renglon + 1), 0)
  const conFeriado = isos.some((i) => d.feriados?.[i]?.length)
  const [h0, h1] = franjaHoras(d.eventos, isos)
  // Con algo por confirmar, horas más altas: una actividad de una hora lleva su etiqueta en línea propia.
  const altoHora = d.eventos.some((e) => propuesto(e) && !esDeFranja(e)) ? 84 : 64
  const yDias = 116
  const altoDias = conFeriado ? 62 : 44
  const yBarras = yDias + altoDias
  const yGrilla = yBarras + renglones * ALTO_BARRA + 10
  const alto = yGrilla + (h1 - h0) * altoHora + 64
  const [c, ctx] = lienzo(ancho, alto)
  const x0 = MARGEN + canal
  encabezado(ctx, d.titulo)

  // Los días: «LUN 2», en rojo si es feriado, y el nombre del feriado o de la fecha cívica debajo.
  isos.forEach((iso, i) => {
    const x = x0 + i * anchoCol
    const fs = d.feriados?.[iso]
    ctx.fillStyle = TENUE
    ctx.font = `600 14px ${LETRA}`
    const nombre = DIAS_CORTOS[diaSemana(dias[i])].toUpperCase()
    ctx.fillText(nombre, x + 10, yDias + 24)
    const xNumero = x + 10 + ctx.measureText(nombre).width + 6
    ctx.fillStyle = esFeriado(fs) ? ROJO : TINTA
    ctx.font = `700 22px ${LETRA}`
    ctx.fillText(String(dias[i].getDate()), xNumero, yDias + 25)
    if (fs?.length) {
      ctx.fillStyle = esFeriado(fs) ? ROJO : TENUE
      ctx.font = `${esFeriado(fs) ? 600 : 'italic 400'} 12px ${LETRA}`
      ctx.fillText(cortar(ctx, fs.map((f) => f.nombre).join(' · '), anchoCol - 20), x + 10, yDias + 46)
    }
  })
  // Líneas: las de cada día de arriba abajo y las de cada hora.
  ctx.fillStyle = LINEA
  for (let i = 0; i <= dias.length; i++) ctx.fillRect(x0 + i * anchoCol, yDias, 1, alto - 64 - yDias)
  ctx.fillRect(MARGEN, yGrilla, ancho - MARGEN * 2, 1)
  for (let h = h0; h <= h1; h++) {
    const y = yGrilla + (h - h0) * altoHora
    ctx.fillStyle = h === h0 ? LINEA : LINEA_SUAVE
    ctx.fillRect(x0, y, anchoCol * dias.length, 1)
    if (h > h0 && h < h1) {
      ctx.fillStyle = TENUE
      ctx.font = `400 13px ${LETRA}`
      ctx.textAlign = 'right'
      ctx.fillText(`${String(h).padStart(2, '0')}:00`, x0 - 10, y + 5)
      ctx.textAlign = 'left'
    }
  }
  // Los de varios días, arriba como barra.
  barras.forEach((t) => barra(ctx, t.ev, x0 + t.desde * anchoCol + 4, yBarras + t.renglon * ALTO_BARRA, (t.hasta - t.desde + 1) * anchoCol - 8))

  // Los de cada día, en su hora y en carriles si se superponen.
  isos.forEach((iso, i) => {
    const conHora = eventosDelDia(d.eventos, iso).filter((e) => !esDeFranja(e))
    for (const { ev, carril, de, ancho: cuantos } of carriles(conHora)) {
      const ini = Math.max(h0 * 60, minutosDe(ev.inicio))
      const finMin = ev.fin && isoDia(new Date(ev.fin)) === iso ? minutosDe(ev.fin) : ev.fin ? h1 * 60 : ini + 60
      const fin = Math.min(h1 * 60, Math.max(finMin, ini + 30))
      const y = yGrilla + ((ini - h0 * 60) / 60) * altoHora + 2
      const altoEv = Math.max(26, ((fin - ini) / 60) * altoHora - 4)
      const anchoCarril = (anchoCol - 8) / de
      const x = x0 + i * anchoCol + 4 + carril * anchoCarril
      const anchoEv = anchoCarril * cuantos - 4
      if (propuesto(ev)) hueco(ctx, x, y, anchoEv, altoEv, 8)
      else {
        ctx.fillStyle = fondo(ev)
        ctx.beginPath()
        ctx.roundRect(x, y, anchoEv, altoEv, 8)
        ctx.fill()
      }
      // El título en las líneas que quepan, la hora debajo y el lugar si queda sitio.
      const util = anchoEv - 16
      const lineasTotales = Math.max(1, Math.floor((altoEv - 10) / 18))
      const conHoraTxt = lineasTotales >= 2
      // La etiqueta va en su línea, arriba; en un bloque de dos líneas, tras la hora; en uno de una, tras el título.
      const arriba = propuesto(ev) && lineasTotales >= 3
      const libres = lineasTotales - (arriba ? 1 : 0)
      const conLugar = Boolean(ev.lugar) && libres >= 4
      let yt = y + 19
      if (arriba && etiqueta(ctx, x + 7, y + 7, util)) yt += 22
      const anchoEtiqueta = propuesto(ev) && !arriba && util >= 220 ? 110 : 0
      ctx.font = `650 14px ${LETRA}`
      const titulo = lineas(ctx, tituloAgenda(ev.titulo), util, Math.max(1, libres - (conHoraTxt ? 1 : 0) - (conLugar ? 1 : 0)))
      ctx.fillStyle = TINTA
      titulo.forEach((l) => {
        const t = cortar(ctx, l, conHoraTxt ? util : util - anchoEtiqueta)
        ctx.fillText(t, x + 8, yt)
        if (tachado(ev)) ctx.fillRect(x + 8, yt - 5, ctx.measureText(t).width, 1.5)
        if (anchoEtiqueta && !conHoraTxt) etiqueta(ctx, x + 14 + ctx.measureText(t).width, yt - 13, anchoEtiqueta)
        yt += 18
      })
      if (conHoraTxt) {
        ctx.fillStyle = colorHora(ev)
        ctx.font = `650 13px ${LETRA}`
        // Solo la hora de inicio (2026-12-02): la imagen que se comparte no dice hasta qué hora. El alto del bloque
        // sigue mostrando cuánto dura.
        const t = cortar(ctx, horaDe(ev.inicio), util)
        ctx.fillText(t, x + 8, yt)
        let usado = ctx.measureText(t).width
        if (anchoEtiqueta) usado += etiqueta(ctx, x + 14 + usado, yt - 13, util - usado - 6) + 6
        // Sin línea propia para el lugar (una actividad de una hora), va tras la hora si queda sitio: quien decide lo necesita.
        if (!conLugar && ev.lugar && util - usado > 90) {
          ctx.fillStyle = SECUNDARIO
          ctx.font = `400 13px ${LETRA}`
          ctx.fillText(cortar(ctx, ev.lugar, util - usado - 8), x + 16 + usado, yt)
        }
        yt += 18
      }
      if (conLugar) {
        ctx.fillStyle = SECUNDARIO
        ctx.font = `400 13px ${LETRA}`
        ctx.fillText(cortar(ctx, ev.lugar, util), x + 8, yt)
      }
    }
  })
  cuenta(ctx, ancho, d.eventos)
  pie(ctx, alto, d.eventos.some(propuesto))
  return c
}

/** Mes: la cuadrícula, con la hora y el título de cada evento en su día. */
function mes(d: DatosImagen): HTMLCanvasElement {
  const dias = cuadriculaMes(d.fecha)
  const ancho = 1400
  const anchoCol = (ancho - MARGEN * 2) / 7
  const yDias = 116
  const MAX = 6
  const filas = Array.from({ length: dias.length / 7 }, (_, f) => {
    const semana = dias.slice(f * 7, f * 7 + 7)
    const isos = semana.map(isoDia)
    const barras = tramos(d.eventos, isos)
    const renglones = barras.reduce((m, t) => Math.max(m, t.renglon + 1), 0)
    const porDia = isos.map((iso) => eventosDelDia(d.eventos, iso).filter((e) => !esDeFranja(e)).sort((a, b) => a.inicio.localeCompare(b.inicio)))
    const n = Math.min(MAX + 1, Math.max(0, ...porDia.map((p) => p.length)))
    const conFeriado = isos.some((i) => d.feriados?.[i]?.length)
    return { semana, isos, barras, renglones, porDia, conFeriado, alto: Math.max(120, 40 + (conFeriado ? 16 : 0) + renglones * ALTO_BARRA + n * 22 + 12) }
  })
  const alto = yDias + 32 + filas.reduce((s, f) => s + f.alto, 0) + 64
  const [c, ctx] = lienzo(ancho, alto)
  encabezado(ctx, d.titulo)
  ctx.fillStyle = TENUE
  ctx.font = `600 13px ${LETRA}`
  DIAS_CORTOS.forEach((n, i) => ctx.fillText(n.toUpperCase(), MARGEN + i * anchoCol + 10, yDias + 20))
  let y = yDias + 32
  const delMes = d.fecha.getMonth()
  for (const f of filas) {
    ctx.fillStyle = LINEA
    ctx.fillRect(MARGEN, y, ancho - MARGEN * 2, 1)
    f.semana.forEach((dia, i) => {
      const x = MARGEN + i * anchoCol
      const fs = d.feriados?.[f.isos[i]]
      if (dia.getMonth() !== delMes) {
        ctx.fillStyle = '#FAFAFB'
        ctx.fillRect(x + 1, y + 1, anchoCol - 1, f.alto - 1)
      }
      ctx.fillStyle = dia.getMonth() !== delMes ? TENUE : esFeriado(fs) ? ROJO : TINTA
      ctx.font = `700 16px ${LETRA}`
      ctx.fillText(String(dia.getDate()), x + 10, y + 24)
      if (fs?.length) {
        ctx.fillStyle = esFeriado(fs) ? ROJO : TENUE
        ctx.font = `${esFeriado(fs) ? 600 : 'italic 400'} 11px ${LETRA}`
        ctx.fillText(cortar(ctx, fs.map((x) => x.nombre).join(' · '), anchoCol - 46), x + 36, y + 23)
      }
      // Los de este día con hora, uno por línea; lo que no cabe, «+n más».
      let yl = y + 40 + (f.conFeriado ? 16 : 0) + f.renglones * ALTO_BARRA + 14
      const lista = f.porDia[i]
      lista.slice(0, lista.length > MAX ? MAX - 1 : MAX).forEach((e) => {
        if (propuesto(e)) hueco(ctx, x + 5, yl - 15, anchoCol - 10, 20, 5)
        ctx.fillStyle = colorHora(e)
        ctx.font = `650 12.5px ${LETRA}`
        const hora = e.todo_el_dia ? '' : `${horaDe(e.inicio)} `
        ctx.fillText(hora, x + 10, yl)
        const ancho = ctx.measureText(hora).width
        ctx.fillStyle = TINTA
        ctx.font = `400 12.5px ${LETRA}`
        const t = cortar(ctx, tituloAgenda(e.titulo), anchoCol - 20 - ancho)
        ctx.fillText(t, x + 10 + ancho, yl)
        if (tachado(e)) ctx.fillRect(x + 10 + ancho, yl - 4, ctx.measureText(t).width, 1)
        yl += 22
      })
      if (lista.length > MAX) {
        ctx.fillStyle = SECUNDARIO
        ctx.font = `600 12px ${LETRA}`
        ctx.fillText(`+${lista.length - (MAX - 1)} más`, x + 10, yl)
      }
    })
    f.barras.forEach((t) => barra(ctx, t.ev, MARGEN + t.desde * anchoCol + 4, y + 36 + (f.conFeriado ? 16 : 0) + t.renglon * ALTO_BARRA, (t.hasta - t.desde + 1) * anchoCol - 8))
    y += f.alto
  }
  ctx.fillStyle = LINEA
  ctx.fillRect(MARGEN, y, ancho - MARGEN * 2, 1)
  for (let i = 0; i <= 7; i++) ctx.fillRect(MARGEN + i * anchoCol, yDias + 32, 1, y - yDias - 32)
  cuenta(ctx, ancho, d.eventos)
  pie(ctx, alto, d.eventos.some(propuesto))
  return c
}

/** Dibuja la vista y la devuelve en PNG. */
export function calendarioPng(d: DatosImagen): Promise<Blob> {
  const c = d.vista === 'mes' ? mes(d)
    : columnas(d, d.vista === 'semana' ? diasDeLaSemana(d.fecha) : d.vista === 'tres' ? tresDias(d.fecha) : [d.fecha])
  return new Promise((resolver, rechazar) => c.toBlob((b) => (b ? resolver(b) : rechazar(new Error('No se pudo crear la imagen.'))), 'image/png'))
}

/** «Agenda_2026-11-02_a_2026-11-08.png», o el mes, o el día. */
export function nombreImagen(d: DatosImagen): string {
  if (d.vista === 'mes') return `Agenda_${isoDia(d.fecha).slice(0, 7)}.png`
  const dias = d.vista === 'semana' ? diasDeLaSemana(d.fecha) : d.vista === 'tres' ? tresDias(d.fecha) : [d.fecha]
  return dias.length > 1 ? `Agenda_${isoDia(dias[0])}_a_${isoDia(dias[dias.length - 1])}.png` : `Agenda_${isoDia(dias[0])}.png`
}

export async function descargarCalendario(d: DatosImagen): Promise<void> {
  const b = await calendarioPng(d)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(b)
  a.download = nombreImagen(d)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

/** Copia la imagen al portapapeles; en Safari, ClipboardItem recibe la promesa (si no, pierde el permiso del clic). */
export async function copiarCalendario(d: DatosImagen): Promise<void> {
  if (!('ClipboardItem' in window) || !navigator.clipboard?.write) throw new Error('Este navegador no copia imágenes: use «Descargar como imagen».')
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': calendarioPng(d) })])
}
