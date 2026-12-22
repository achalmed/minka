/**
 * EL CALENDARIO COMO IMAGEN (2026-11-01, Edison: «descargar como imagen todo el calendario de una semana, un mes o de
 * tres días»). Como la ficha de un evento (`fichaImagen.ts`), se dibuja en un lienzo, sin copiar la pantalla: sale
 * igual desde el celular o la laptop, en claro aunque la web esté en oscuro, y se lee sola reenviada por Telegram.
 *
 * Día, tres días y semana: columnas por día con su franja de horas (de 8 a 20, o lo que pida lo agendado), los eventos
 * de varios días como barra arriba y los que se superponen en carriles, como en la pantalla. Mes: la cuadrícula con la
 * hora y el título de cada evento por día. Lo por confirmar que se ve en la pantalla sale también (2026-11-24): hueco,
 * con contorno y con su etiqueta, para que quien la recibe decida; el pie dice qué significa. Se dibuja al doble de resolución, para que se lea nítida al ampliarla.
 *
 * NADA SE CORTA (2026-12-21, Edison, al compartirla en el grupo: «sale incompleto, hay letras ocultándose»): cada bloque lleva
 * su título, su lugar y su número de oficio completos, y es la rejilla la que cede. Las horas con mucho que decir crecen
 * (`escalaElastica`), los días con reuniones a la misma hora se ensanchan y los vacíos se angostan. Primero se compone y se
 * mide todo; después se dibuja. La misma imagen se descarga en PDF, en una sola página (`pdfDeImagen`).
 */
import { COLOR_TIPO_CLARO, FONDO_TIPO_CLARO, type EventoAgenda, type Feriado } from './tipos'
import {
  DIAS_CORTOS, MESES, carriles, cuadriculaMes, diaSemana, diasDeLaSemana, esDeFranja, franjaHoras, horaDe, isoDia,
  minutosDe, tramos, tresDias,
} from './calendario'
import { tituloAgenda } from './rotuloAgenda'
import { escalaElastica, envolver, unirNumeros } from './calendarioMedidas'
import { LETRA } from './fichaImagen'
import { oficiosDeEvento, sinEtiquetaDeOficio } from './oficiosDeEvento'
import { pdfDeImagen } from './pdfDeImagen'
import type { VistaCalendario } from './Calendario'

const ESCALA = 2
/** Lo que un lienzo admite en Safari del iPhone (16,7 millones de píxeles): un mes muy cargado baja de escala, no falla. */
const PIXELES_MAXIMOS = 16_000_000
const MARGEN = 40
const TINTA = '#1D1D1F'
const SECUNDARIO = '#515154'
const TENUE = '#66666B'
const LINEA = '#E5E5EA'
const LINEA_SUAVE = '#F0F0F3'
const ROJO = '#C0392B'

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

/** La etiqueta «Por confirmar», con su esquina superior izquierda en (x, y). */
function etiqueta(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.font = `650 12px ${LETRA}`
  const w = ctx.measureText(POR_CONFIRMAR).width + 14
  ctx.fillStyle = TINTA
  ctx.beginPath()
  ctx.roundRect(x, y, w, ALTO_ETIQUETA, 5)
  ctx.fill()
  ctx.fillStyle = '#FFFFFF'
  ctx.fillText(POR_CONFIRMAR, x + 7, y + 13.5)
}

// ── El cuerpo de un bloque: sus líneas, completas y ya medidas ──────────────────────────────────────────────────────

/** Una línea lista para dibujar; `hora` va al principio con el color de su tipo («09:00 Reunión con…»). */
interface Linea { t: string; font: string; color: string; alto: number; tacha?: boolean; hora?: string; colorHora?: string }
interface Cuerpo { lineas: Linea[]; etiqueta: boolean; alto: number }

const ALTO_ETIQUETA = 18
const AIRE = 8

/**
 * Todo lo que un bloque dice, partido en las líneas que pida un ancho: el título, la hora (en su línea, o por delante del
 * título en las barras y en el mes), el lugar y el número de oficio. Solo la hora de inicio (2026-12-02): la imagen que se
 * comparte no dice hasta qué hora.
 */
function componer(ctx: CanvasRenderingContext2D, e: EventoAgenda, ancho: number, o: { letra?: number; horaAparte?: boolean; lugar?: boolean; etiqueta?: boolean } = {}): Cuerpo {
  const letra = o.letra ?? 14
  const alto = letra + 4
  const salida: Linea[] = []
  const texto = (t: string, font: string, color: string, mas: Partial<Linea> = {}) => {
    ctx.font = font
    envolver(unirNumeros(t), ancho, (x) => ctx.measureText(x).width).forEach((l) => salida.push({ t: l, font, color, alto, ...mas }))
  }
  const oficios = oficiosDeEvento(e.vinculos)
  // Cada clase de documento en su línea.
  const titulo = sinEtiquetaDeOficio(tituloAgenda(e.titulo), oficios)
  const hora = e.todo_el_dia ? '' : horaDe(e.inicio)
  const delante = hora && !o.horaAparte ? hora : ''
  texto(delante ? `${delante} ${titulo}` : titulo, `650 ${letra}px ${LETRA}`, TINTA, { tacha: tachado(e) })
  if (delante && salida.length) Object.assign(salida[0], { hora: delante, colorHora: colorHora(e) })
  if (hora && o.horaAparte) texto(hora, `650 ${letra - 1}px ${LETRA}`, colorHora(e))
  if (o.lugar && e.lugar) texto(e.lugar, `400 ${letra - 1}px ${LETRA}`, SECUNDARIO)
  oficios.forEach((n) => texto(n, `600 ${letra - 1}px ${LETRA}`, SECUNDARIO))
  const conEtiqueta = Boolean(o.etiqueta) && propuesto(e)
  return { lineas: salida, etiqueta: conEtiqueta, alto: AIRE * 2 - 2 + (conEtiqueta ? ALTO_ETIQUETA + 4 : 0) + salida.reduce((s, l) => s + l.alto, 0) }
}

/** El bloque: su fondo (o su contorno, si falta confirmar) y su cuerpo desde arriba. */
function bloque(ctx: CanvasRenderingContext2D, e: EventoAgenda, c: Cuerpo, x: number, y: number, ancho: number, alto: number, radio = 8) {
  if (propuesto(e)) hueco(ctx, x, y, ancho, alto, radio)
  else {
    ctx.fillStyle = fondo(e)
    ctx.beginPath()
    ctx.roundRect(x, y, ancho, alto, radio)
    ctx.fill()
  }
  let yl = y + AIRE - 1
  if (c.etiqueta) { etiqueta(ctx, x + AIRE, yl); yl += ALTO_ETIQUETA + 4 }
  for (const l of c.lineas) {
    const base = yl + l.alto - 5
    let desde = x + AIRE
    let t = l.t
    ctx.font = l.font
    if (l.hora) {
      ctx.fillStyle = l.colorHora ?? l.color
      ctx.fillText(l.hora, desde, base)
      desde += ctx.measureText(`${l.hora} `).width
      t = t.slice(l.hora.length).trimStart()
    }
    ctx.fillStyle = l.color
    ctx.fillText(t, desde, base)
    if (l.tacha) ctx.fillRect(desde, base - 5, ctx.measureText(t).width, 1.5)
    yl += l.alto
  }
}

/** Los de varios días y los de todo el día de una fila de días: cada barra baja hasta la última de SUS días (una larga de
 *  un solo día no abre un hueco en los demás); `fondos`, hasta dónde llegan en cada día, y `alto`, en el que más. */
function componerBarras(ctx: CanvasRenderingContext2D, eventos: EventoAgenda[], isos: string[], xs: number[]) {
  const barras = tramos(eventos, isos).map((t) => {
    const x = xs[t.desde] + 4
    const ancho = xs[t.hasta + 1] - 4 - x
    return { ...t, x, ancho, y: 0, cuerpo: componer(ctx, t.ev, ancho - AIRE * 2, { lugar: true, etiqueta: true }) }
  })
  const fondos = isos.map(() => 0)
  for (const b of [...barras].sort((p, q) => p.renglon - q.renglon)) {
    b.y = Math.max(...fondos.slice(b.desde, b.hasta + 1))
    fondos.fill(b.y + b.cuerpo.alto + 5, b.desde, b.hasta + 1)
  }
  return {
    fondos,
    alto: Math.max(0, ...fondos),
    dibujar: (en: CanvasRenderingContext2D, y: number) => barras.forEach((b) => bloque(en, b.ev, b.cuerpo, b.x, y + b.y, b.ancho, b.cuerpo.alto, 6)),
  }
}

/** Los feriados y las fechas cívicas de cada día, completos: las líneas de cada uno y las del que más tiene. */
function componerFeriados(ctx: CanvasRenderingContext2D, d: DatosImagen, isos: string[], anchos: number[]) {
  const font = (fs?: Feriado[]) => `${esFeriado(fs) ? 600 : 'italic 400'} 12px ${LETRA}`
  const textos = isos.map((iso, i) => {
    const fs = d.feriados?.[iso]
    ctx.font = font(fs)
    return fs?.length ? envolver(fs.map((f) => f.nombre).join(' · '), anchos[i] - 20, (x) => ctx.measureText(x).width) : []
  })
  return {
    alto: Math.max(0, ...textos.map((t) => t.length)) * 15,
    dibujar: (en: CanvasRenderingContext2D, i: number, x: number, y: number) => {
      const fs = d.feriados?.[isos[i]]
      en.fillStyle = esFeriado(fs) ? ROJO : TENUE
      en.font = font(fs)
      textos[i].forEach((t, j) => en.fillText(t, x, y + j * 15))
    },
  }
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
  const escala = Math.min(ESCALA, Math.sqrt(PIXELES_MAXIMOS / (ancho * alto)))
  c.width = Math.floor(ancho * escala)
  c.height = Math.floor(alto * escala)
  ctx.scale(escala, escala)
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

/** Los bordes de las columnas (una más que los días) a partir de sus anchos. */
const bordes = (x0: number, anchos: number[]): number[] => anchos.reduce((xs, a) => [...xs, xs[xs.length - 1] + a], [x0])

/** Día, tres días o semana: columnas con horas. */
function columnas(d: DatosImagen, dias: Date[]): HTMLCanvasElement {
  const isos = dias.map(isoDia)
  const [, medir] = lienzo(1, 1)
  // Lo de cada día en sus carriles. Un fin igual o anterior al inicio cuenta como sin fin (una hora), como en la pantalla.
  const porDia = isos.map((iso) => carriles(eventosDelDia(d.eventos, iso).filter((e) => !esDeFranja(e))
    .map((ev) => ({ ev, inicio: ev.inicio, fin: ev.fin && ev.fin > ev.inicio ? ev.fin : null }))))
  // El ancho de cada día: el doble si tiene dos a la misma hora; el vacío cede el suyo (salvo que una barra lo use).
  const [base, porCarril, vacio] = dias.length === 7 ? [210, 180, 150] : dias.length === 3 ? [340, 220, 340] : [620, 260, 620]
  const conBarra = new Set(tramos(d.eventos, isos).filter((t) => t.desde === t.hasta).map((t) => t.desde))
  const anchos = porDia.map((p, i) => (p.length ? Math.max(base, ...p.map((c) => c.de * porCarril)) : conBarra.has(i) ? base : vacio))
  const x0 = MARGEN + 64
  const xs = bordes(x0, anchos)
  const xFin = xs[xs.length - 1]
  const ancho = xFin + MARGEN

  const bloques = porDia.flatMap((p, i) => p.map(({ ev: { ev, inicio, fin }, carril, de, ancho: cuantos }) => {
    const anchoCarril = (anchos[i] - 8) / de
    const anchoEv = anchoCarril * cuantos - 4
    const cuerpo = componer(medir, ev, anchoEv - AIRE * 2, { horaAparte: true, lugar: true, etiqueta: true })
    const ini = minutosDe(inicio)
    return { ev, cuerpo, x: xs[i] + 4 + carril * anchoCarril, ancho: anchoEv, ini, fin: fin ? minutosDe(fin) : ini + 60, alto: cuerpo.alto + 4 }
  }))
  const [h0, h1] = franjaHoras(d.eventos, isos)
  const yDe = escalaElastica(bloques, h0, h1, 56)
  const barras = componerBarras(medir, d.eventos, isos, xs)
  const feriados = componerFeriados(medir, d, isos, anchos)

  const yDias = 116
  const yBarras = yDias + 44 + (feriados.alto ? feriados.alto + 4 : 0)
  const yGrilla = yBarras + barras.alto + 8
  const yFin = yGrilla + yDe(h1 * 60)
  const alto = yFin + 64
  const [c, ctx] = lienzo(ancho, alto)
  encabezado(ctx, d.titulo)

  // Los días: «LUN 2», en rojo si es feriado, y el nombre del feriado o de la fecha cívica debajo.
  isos.forEach((iso, i) => {
    const x = xs[i]
    ctx.fillStyle = TENUE
    ctx.font = `600 14px ${LETRA}`
    const nombre = DIAS_CORTOS[diaSemana(dias[i])].toUpperCase()
    ctx.fillText(nombre, x + 10, yDias + 24)
    const xNumero = x + 10 + ctx.measureText(nombre).width + 6
    ctx.fillStyle = esFeriado(d.feriados?.[iso]) ? ROJO : TINTA
    ctx.font = `700 22px ${LETRA}`
    ctx.fillText(String(dias[i].getDate()), xNumero, yDias + 25)
    feriados.dibujar(ctx, i, x + 10, yDias + 46)
  })
  // Líneas: las de cada día de arriba abajo y las de cada hora.
  ctx.fillStyle = LINEA
  xs.forEach((x) => ctx.fillRect(x, yDias, 1, yFin - yDias))
  ctx.fillRect(MARGEN, yGrilla, xFin - MARGEN, 1)
  for (let h = h0; h <= h1; h++) {
    const y = yGrilla + yDe(h * 60)
    ctx.fillStyle = h === h0 ? LINEA : LINEA_SUAVE
    ctx.fillRect(x0, y, xFin - x0, 1)
    if (h < h1) {
      ctx.fillStyle = TENUE
      ctx.font = `400 13px ${LETRA}`
      ctx.textAlign = 'right'
      // La primera, bajo la línea que separa la rejilla de las barras; las demás, a la altura de la suya.
      ctx.fillText(`${String(h).padStart(2, '0')}:00`, x0 - 10, y + (h === h0 ? 14 : 5))
      ctx.textAlign = 'left'
    }
  }
  barras.dibujar(ctx, yBarras)
  // Los de cada día, en su hora: el bloque dura lo que dura y su texto siempre cabe.
  for (const b of bloques) {
    const y = yGrilla + yDe(b.ini)
    bloque(ctx, b.ev, b.cuerpo, b.x, y + 2, b.ancho, yDe(b.fin) - yDe(b.ini) - 4)
  }
  cuenta(ctx, ancho, d.eventos)
  pie(ctx, alto, d.eventos.some(propuesto))
  return c
}

/** Mes: la cuadrícula, con todo lo de cada día: la hora, el título y el número de oficio. La fila crece con el día más lleno. */
function mes(d: DatosImagen): HTMLCanvasElement {
  const dias = cuadriculaMes(d.fecha)
  const ancho = 1600
  const anchoCol = (ancho - MARGEN * 2) / 7
  const anchos = Array(7).fill(anchoCol) as number[]
  const xs = bordes(MARGEN, anchos)
  const yDias = 116
  const [, medir] = lienzo(1, 1)
  const filas = Array.from({ length: dias.length / 7 }, (_, f) => {
    const semana = dias.slice(f * 7, f * 7 + 7)
    const isos = semana.map(isoDia)
    const barras = componerBarras(medir, d.eventos, isos, xs)
    const feriados = componerFeriados(medir, d, isos, anchos)
    const porDia = isos.map((iso) => eventosDelDia(d.eventos, iso).filter((e) => !esDeFranja(e)).sort((a, b) => a.inicio.localeCompare(b.inicio))
      .map((ev) => ({ ev, cuerpo: componer(medir, ev, anchoCol - 8 - AIRE * 2, { letra: 13 }) })))
    const cabeza = 34 + feriados.alto
    // Lo de cada día empieza bajo sus propias barras, no bajo las del vecino.
    const cuerpo = Math.max(0, ...porDia.map((p, i) => barras.fondos[i] + p.reduce((s, x) => s + x.cuerpo.alto + 4, 0)))
    return { semana, isos, barras, feriados, porDia, cabeza, alto: Math.max(110, cabeza + cuerpo + 8) }
  })
  const alto = yDias + 32 + filas.reduce((s, f) => s + f.alto, 0) + 64
  const [c, ctx] = lienzo(ancho, alto)
  encabezado(ctx, d.titulo)
  ctx.fillStyle = TENUE
  ctx.font = `600 13px ${LETRA}`
  DIAS_CORTOS.forEach((n, i) => ctx.fillText(n.toUpperCase(), xs[i] + 10, yDias + 20))
  let y = yDias + 32
  const delMes = d.fecha.getMonth()
  for (const f of filas) {
    ctx.fillStyle = LINEA
    ctx.fillRect(MARGEN, y, ancho - MARGEN * 2, 1)
    f.semana.forEach((dia, i) => {
      // Las líneas de los días van antes que los bloques: una barra de varios días las tapa, no la cruzan.
      ctx.fillStyle = LINEA
      ctx.fillRect(xs[i], y, 1, f.alto)
      if (i === 6) ctx.fillRect(xs[7], y, 1, f.alto)
      if (dia.getMonth() !== delMes) {
        ctx.fillStyle = '#FAFAFB'
        ctx.fillRect(xs[i] + 1, y + 1, anchoCol - 1, f.alto - 1)
      }
      ctx.fillStyle = dia.getMonth() !== delMes ? TENUE : esFeriado(d.feriados?.[f.isos[i]]) ? ROJO : TINTA
      ctx.font = `700 16px ${LETRA}`
      ctx.fillText(String(dia.getDate()), xs[i] + 10, y + 24)
      f.feriados.dibujar(ctx, i, xs[i] + 10, y + 42)
      let yl = y + f.cabeza + f.barras.fondos[i]
      for (const { ev, cuerpo } of f.porDia[i]) {
        bloque(ctx, ev, cuerpo, xs[i] + 4, yl, anchoCol - 8, cuerpo.alto, 6)
        yl += cuerpo.alto + 4
      }
    })
    f.barras.dibujar(ctx, y + f.cabeza)
    y += f.alto
  }
  ctx.fillStyle = LINEA
  ctx.fillRect(MARGEN, y, ancho - MARGEN * 2, 1)
  cuenta(ctx, ancho, d.eventos)
  pie(ctx, alto, d.eventos.some(propuesto))
  return c
}

const dibujar = (d: DatosImagen): HTMLCanvasElement => (d.vista === 'mes' ? mes(d)
  : columnas(d, d.vista === 'semana' ? diasDeLaSemana(d.fecha) : d.vista === 'tres' ? tresDias(d.fecha) : [d.fecha]))

const aBlob = (c: HTMLCanvasElement, tipo: string, calidad?: number): Promise<Blob> =>
  new Promise((resolver, rechazar) => c.toBlob((b) => (b ? resolver(b) : rechazar(new Error('No se pudo crear la imagen.'))), tipo, calidad))

/** Dibuja la vista y la devuelve en PNG. */
export const calendarioPng = async (d: DatosImagen): Promise<Blob> => aBlob(dibujar(d), 'image/png')

/** La misma vista en un PDF de una página: se envía como documento, y Telegram o WhatsApp no la comprimen. */
export async function calendarioPdf(d: DatosImagen): Promise<Blob> {
  const c = dibujar(d)
  const jpeg = new Uint8Array(await (await aBlob(c, 'image/jpeg', 0.95)).arrayBuffer())
  return new Blob([pdfDeImagen(jpeg, c.width, c.height)], { type: 'application/pdf' })
}

/** «Agenda_2026-11-02_a_2026-11-08.png», o el mes, o el día. */
export function nombreImagen(d: DatosImagen, extension: 'png' | 'pdf' = 'png'): string {
  if (d.vista === 'mes') return `Agenda_${isoDia(d.fecha).slice(0, 7)}.${extension}`
  const dias = d.vista === 'semana' ? diasDeLaSemana(d.fecha) : d.vista === 'tres' ? tresDias(d.fecha) : [d.fecha]
  return `Agenda_${[...new Set([isoDia(dias[0]), isoDia(dias[dias.length - 1])])].join('_a_')}.${extension}`
}

/** Descarga la vista como imagen o en PDF. */
export async function descargarCalendario(d: DatosImagen, extension: 'png' | 'pdf' = 'png'): Promise<void> {
  const b = await (extension === 'pdf' ? calendarioPdf(d) : calendarioPng(d))
  const a = document.createElement('a')
  a.href = URL.createObjectURL(b)
  a.download = nombreImagen(d, extension)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

/** Copia la imagen al portapapeles; en Safari, ClipboardItem recibe la promesa (si no, pierde el permiso del clic). */
export async function copiarCalendario(d: DatosImagen): Promise<void> {
  if (!('ClipboardItem' in window) || !navigator.clipboard?.write) throw new Error('Este navegador no copia imágenes: use «Descargar como imagen».')
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': calendarioPng(d) })])
}
