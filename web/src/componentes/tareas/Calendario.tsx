/**
 * CALENDARIO hecho a mano con MUI (sin librería): vistas de mes, semana y día, al modo
 * de Google Calendar. Los eventos que se superponen se reparten en carriles y los que
 * chocan llevan un borde de aviso. Las tareas con plazo se ven en su día (como en
 * Super Productivity), atenuadas. En el celular la semana se lee como lista por día
 * (siete columnas no caben) y el mes como puntos que llevan al día. Los feriados del Perú
 * marcan su día (número en rojo y su nombre); las fechas cívicas, solo su nombre. En día, tres días y semana,
 * una tarjeta se arrastra a otra hora u otro día (2026-11-01). Lo por confirmar que se puso en el calendario
 * (2026-11-24) va hueco (contorno de tinta, sin relleno) y con la etiqueta «Por confirmar»; se arrastra y se decide igual.
 * 2026-12-13 (Edison: la semana leída de un vistazo): el día de hoy lleva su número en un círculo de tinta y su columna un
 * velo; la línea de la hora actual tiene su punto y avanza sola cada minuto; una actividad suspendida, cancelada o ya
 * realizada lo dice con su palabra en la línea tenue del bloque, sin tener que abrirla.
 */
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as PointerEventReact } from 'react'
import { useNavigate } from 'react-router'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import Tooltip from '@mui/material/Tooltip'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import RepeatIcon from '@mui/icons-material/Repeat'
import AddIcon from '@mui/icons-material/Add'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked'
import { PALETA } from '@qillqa/tiqsi'
import { DIAS_CORTOS, PASO_ARRASTRE, altoHoraLeible, carriles, esToque, cuadriculaMes, diaSemana, diasDeLaSemana, esDeFranja, horaDe, isoDia, lineasDeTexto, moverEvento, posicionEnDia, tituloDia, tramos, tresDias } from './calendario'
import MarcaCruce from './MarcaCruce'
import { EtiquetaPorConfirmar } from './AccionesSolicitud'
import { MarcaReservada, reservadaTexto } from './InterruptorReserva'
import { nombreDePila } from './apoyo'
import { tituloAgenda } from './rotuloAgenda'
import { COLOR_TIPO, FONDO_TIPO, NOMBRE_TIPO, type EventoAgenda, type Feriado, type Tarea } from './tipos'
import { detalleSegun, puntosSegun, type ModoTarjeta } from './tarjetaModo'
import { rutaDeFecha, textoCorto, textoMarca, type MarcaGestion } from './gestionPublica'
import { avanceDe, dondeVaAhora, queda, yaPaso } from './lineaAhora'
import { PuntoSituacion } from './TarjetaRapida'

export type VistaCalendario = 'mes' | 'semana' | 'tres' | 'dia'

const HORA_INI = 7
const HORA_FIN = 22
const ALTO_HORA = 48
/** Una hora en la que nadie tiene nada, y el peso de un día sin nada frente a uno con actividades (2026-12-13). */
const ALTO_HORA_VACIA = 24
const PESO_DIA_VACIO = 0.45

interface Props {
  vista: VistaCalendario
  fecha: Date
  eventos: EventoAgenda[]
  tareas: Tarea[]
  /** Feriados y fechas cívicas del periodo, por día (AAAA-MM-DD). */
  feriados?: Record<string, Feriado[]>
  /** Las fechas de la gestión pública (2026-12-21), por día: tenues, con su cuadrito, y llevan a su ciclo. */
  gestion?: Record<string, MarcaGestion[]>
  alAbrirEvento: (e: EventoAgenda) => void
  alAbrirTarea: (t: Tarea) => void
  alNuevo: (fecha: string, hora?: string) => void
  alIrADia: (fecha: string) => void
  /** Arrastrar una tarjeta de día, semana o tres días a otra hora u otro día (2026-11-01). Sin él, no se arrastra. */
  alMover?: (e: EventoAgenda, inicio: Date, fin: Date | null) => Promise<void>
  /** Tarjetas con todo su texto (por omisión): la hora crece lo que haga falta. Con `false`, la hora de 48 px de siempre. */
  completas?: boolean
  /** El tamaño de todo el calendario (letra, tarjetas, horas): 1 = normal; 0.7 = al 70 %. */
  zoom?: number
  /** Qué cuenta la línea tenue de cada tarjeta (tarjetaModo.ts): el lugar, los documentos, lo que falta, las personas o la nota. */
  tarjeta?: ModoTarjeta
  /** Ocupa todo el alto de su contenedor (2026-12-16, «solo el calendario»): las horas se desplazan dentro del espacio
   *  que queda bajo la cabecera, en vez del 68 % de la pantalla de siempre. El contenedor tiene que tener alto. */
  llenar?: boolean
}

/** Se arrastra un evento único con hora: una serie se mueve desde su formulario (moverla de aquí correría toda la serie). */
const sePuedeMover = (e: EventoAgenda) => !e.recurrencia && !e.todo_el_dia

/** La tarjeta que se está arrastrando: dónde la tomó el puntero y cuánto se ha corrido (en días y minutos). */
interface Arrastre { clave: string; x: number; y: number; desde: number; columna: number; activo: boolean; dias: number; minutos: number; guardando: boolean }

const eventosDelDia = (eventos: EventoAgenda[], dia: string) =>
  eventos.filter((e) => {
    const ini = isoDia(new Date(e.inicio))
    const fin = e.fin ? isoDia(new Date(new Date(e.fin).getTime() - (e.todo_el_dia ? 0 : 1))) : ini
    return ini <= dia && dia <= fin
  })

const esFeriado = (fs?: Feriado[]) => Boolean(fs?.some((f) => f.tipo !== 'civica'))

/** El nombre de los feriados y fechas cívicas de un día, en una línea. */
function NombresFeriado({ fs }: { fs?: Feriado[] }) {
  if (!fs?.length) return null
  return (
    <Typography
      variant="caption"
      title={fs.map((f) => `${f.nombre}${f.tipo === 'no_laborable' ? ' (no laborable)' : f.tipo === 'civica' ? '' : ' (feriado)'}`).join(' · ')}
      sx={{ display: 'block', px: 0.5, fontSize: 11, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        color: esFeriado(fs) ? PALETA.error : 'text.secondary', fontWeight: esFeriado(fs) ? 600 : 400, fontStyle: esFeriado(fs) ? 'normal' : 'italic' }}
    >
      {fs.map((f) => f.nombre).join(' · ')}
    </Typography>
  )
}

/** Las fechas de la gestión pública de un día: una línea tenue cada una, que abre su ciclo. */
function NombresGestion({ ms, max = 2, entero = false }: { ms?: MarcaGestion[]; max?: number; entero?: boolean }) {
  const navegar = useNavigate()
  if (!ms?.length) return null
  return (
    <>
      {ms.slice(0, max).map((m) => (
        <ButtonBase key={`${m.clave}:${m.marca}`} title={`${textoMarca(m)} · ${m.ciclo_nombre}`} onClick={(e) => { e.stopPropagation(); navegar(rutaDeFecha(m)) }}
          sx={{ display: 'flex', width: '100%', justifyContent: 'flex-start', alignItems: 'center', gap: 0.5, px: 0.5, borderRadius: '4px', color: 'text.secondary', '&:hover': { color: 'text.primary', textDecoration: 'underline' }, '@media (pointer: coarse)': { minHeight: 28 } }}>
          <Box component="span" sx={{ width: 5, height: 5, flexShrink: 0, borderRadius: '1px', bgcolor: 'primary.main' }} />
          <Box component="span" sx={{ fontSize: 11, lineHeight: 1.45, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entero ? textoMarca(m) : textoCorto(m)}</Box>
        </ButtonBase>
      ))}
      {ms.length > max && (
        <ButtonBase onClick={(e) => { e.stopPropagation(); navegar(rutaDeFecha(ms[max])) }} title={ms.slice(max).map(textoMarca).join(' · ')} sx={{ display: 'block', px: 0.5, ml: '9px', fontSize: 11, lineHeight: 1.45, color: 'text.secondary' }}>
          {ms.length - max} más de gestión pública
        </ButtonBase>
      )}
    </>
  )
}

/** El estado que conviene leer sin abrir la actividad (lo confirmado es lo normal y no se dice; lo por confirmar lleva su etiqueta). */
const PALABRA_ESTADO: Record<string, string> = { suspendido: 'Suspendida', cancelado: 'Cancelada', realizado: 'Realizada' }
/** La línea tenue de un bloque: su estado si no es el normal, el lugar y si coincide con otro; sin nada de eso, el tipo. */
const detalleDe = (e: EventoAgenda, modo: ModoTarjeta = 'lugar') => detalleSegun(e, modo, [PALABRA_ESTADO[e.estado], e.lugar, e.choque ? 'coincide con otro' : ''].filter(Boolean).join(' · ') || (NOMBRE_TIPO[e.tipo] ?? ''))
/** Un punto por documento vinculado, en el tono de su situación (modo «Documentos»). */
function Puntos({ de }: { de: ReturnType<typeof puntosSegun> }) {
  if (de.length === 0) return null
  return <Box component="span" sx={{ display: 'inline-flex', gap: '3px', mr: 0.5, verticalAlign: 'middle' }}>{de.map((s, i) => <PuntoSituacion key={i} clave={s.clave} />)}</Box>
}
/** El minuto del día en que estamos, al día: la línea de la hora actual avanza sin recargar. */
export function useMinutoActual(): Date {
  const [ahora, setAhora] = useState(() => new Date())
  useEffect(() => {
    const t = window.setInterval(() => setAhora(new Date()), 60_000)
    return () => window.clearInterval(t)
  }, [])
  return ahora
}
/** Las líneas que un bloque necesita para leerse entero en `ancho` px de texto: título, hora y detalle. */
function lineasDe(e: EventoAgenda, ancho: number, modo: ModoTarjeta = 'lugar'): { titulo: number; hora: number; detalle: number } {
  // Los puntos del modo «Documentos» ocupan sitio delante del texto: se cuentan como letras.
  const detalle = '●'.repeat(puntosSegun(e, modo).length) + detalleDe(e, modo)
  return {
    titulo: lineasDeTexto(tituloAgenda(e.titulo), ancho - (e.recurrencia ? 14 : 0), 7.2),
    hora: lineasDeTexto(e.fin ? '00:00–00:00' : '00:00', ancho, 6.6),
    detalle: detalle ? lineasDeTexto(detalle, ancho, 6.4) : 0,
  }
}

const tachado = (e: EventoAgenda) => e.estado === 'cancelado' || e.estado === 'suspendido'
/** Por confirmar (puesto en el calendario por quien lleva la agenda, 2026-11-24): hueco y con su etiqueta. */
const propuesto = (e: EventoAgenda) => e.estado === 'propuesto'
const POR_CONFIRMAR = ' · por confirmar'
/** Sin relleno y con contorno de tinta, sea del tipo que sea (2026-11-24, Edison: «otro color más elegante», que combine con
 *  Qillqa): lo confirmado va lleno con el pastel de su tipo; lo que falta confirmar, hueco y con su etiqueta en tinta. */
export const hueco = () => ({
  bgcolor: PALETA.superficie,
  border: `1.5px solid color-mix(in srgb, ${PALETA.texto} 55%, ${PALETA.superficie})`,
})

function Pastilla({ e, alAbrir, compacta, entera, modo = 'lugar', ahora }: { e: EventoAgenda; alAbrir: () => void; compacta?: boolean; entera?: boolean; columnaCruce?: boolean; modo?: ModoTarjeta; /** Solo hoy: lo que ya pasó y lo que está en curso. */ ahora?: Date }) {
  const color = COLOR_TIPO[e.tipo] ?? PALETA.textoTenue
  const fondo = FONDO_TIPO[e.tipo] ?? PALETA.superficieMedia
  // `entera` (la semana del celular, 2026-10-19): el título completo en varias líneas, la hora de
  // fin y el lugar debajo; nada cortado con «…». La del mes sigue en una línea (no hay sitio).
  // Sin caja, sin barra ni relleno (2026-10-19, «limpio, moderno, minimalista»): la hora lleva el
  // color del tipo; lo por confirmar, hueco y con su etiqueta; el cruce, su icono.
  if (entera) {
    // Una TARJETA por actividad (2026-12-15, Edison: «que los eventos sean tarjetas elegantes, con su indicador de hora»):
    // blanca y con sombra leve sobre el fondo de la lista; a la izquierda la hora, grande en el tono del tipo, y su fin
    // debajo; a la derecha el título entero y el lugar. Hoy, lo que ya pasó se aquieta y lo que está en curso lleva su
    // barra de avance (lineaAhora.ts). Lo por confirmar sigue hueco y con su etiqueta.
    const avance = ahora ? avanceDe(e, ahora) : null
    const paso = ahora ? yaPaso(e, ahora) : false
    const tonoHora = propuesto(e) ? PALETA.textoSecundario : color
    const lugar = modo === 'lugar' ? [PALABRA_ESTADO[e.estado], e.lugar].filter(Boolean).join(' · ') : null
    return (
      <ButtonBase
        onClick={(ev) => { ev.stopPropagation(); alAbrir() }}
        aria-label={`${e.todo_el_dia ? 'Todo el día' : `${horaDe(e.inicio)}${e.fin ? ` a ${horaDe(e.fin)}` : ''}`}: ${tituloAgenda(e.titulo)}${e.lugar ? `, ${e.lugar}` : ''}${propuesto(e) ? POR_CONFIRMAR : ''}${reservadaTexto(e, ', ')}${avance !== null ? ', en curso' : paso ? ', ya pasó' : ''}`}
        sx={{
          display: 'block', width: '100%', textAlign: 'left', fontFamily: 'inherit', borderRadius: 3, overflow: 'hidden',
          bgcolor: PALETA.superficie, boxShadow: PALETA.sombra, border: '1px solid', borderColor: PALETA.borde,
          opacity: tachado(e) ? 0.55 : paso ? 0.62 : 1, transition: 'box-shadow .15s, opacity .3s',
          ...(propuesto(e) ? { ...hueco(), boxShadow: 'none' } : {}),
          '&:hover': { boxShadow: `0 1px 2px rgba(0,0,0,.06), 0 6px 20px rgba(0,0,0,.08)` },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, px: 1.5, py: 1.25 }}>
          {/* La hora en su columna fija: todas las tarjetas alinean el título en la misma vertical. */}
          <Box sx={{ width: 50, flexShrink: 0, pt: '1px', fontVariantNumeric: 'tabular-nums' }}>
            {e.todo_el_dia
              ? <Box sx={{ fontSize: 12, fontWeight: 700, lineHeight: 1.25, color: tonoHora }}>Todo<br />el día</Box>
              : <>
                  <Box sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1.2, letterSpacing: -0.2, color: tonoHora }}>{horaDe(e.inicio)}</Box>
                  {e.fin && <Box sx={{ fontSize: 12, lineHeight: 1.4, color: 'text.secondary' }}>{horaDe(e.fin)}</Box>}
                </>}
          </Box>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
              <Typography sx={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, lineHeight: 1.35, overflowWrap: 'anywhere', color: 'text.primary', textDecoration: tachado(e) ? 'line-through' : 'none' }}>
                {e.privado && <Box component="span" sx={{ mr: 0.5 }}><MarcaReservada tamano={14} /></Box>}
                {e.recurrencia && <RepeatIcon sx={{ fontSize: 13, color: 'text.secondary', mr: 0.5, verticalAlign: '-1px' }} />}
                {tituloAgenda(e.titulo)}
              </Typography>
              {propuesto(e) && <Box sx={{ flexShrink: 0, mt: 0.15 }}><EtiquetaPorConfirmar /></Box>}
            </Box>
            {(lugar || e.choque || modo !== 'lugar') && (
              <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75, mt: 0.4, fontSize: 13, lineHeight: 1.4, color: 'text.secondary' }}>
                {e.choque && <Box component="span" sx={{ flexShrink: 0 }}><MarcaCruce /></Box>}
                <Box component="span" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{lugar ?? <><Puntos de={puntosSegun(e, modo)} />{detalleDe(e, modo)}</>}</Box>
              </Box>
            )}
            {avance !== null && ahora && (
              <Box sx={{ mt: 1 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600, color: PALETA.error, mb: 0.4 }}>
                  <span>En curso</span><span>{queda(e, ahora)}</span>
                </Box>
                <Box role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(avance * 100)} aria-label="Avance de la actividad"
                  sx={{ height: 4, borderRadius: 999, bgcolor: PALETA.superficieMedia, overflow: 'hidden' }}>
                  <Box sx={{ height: '100%', width: `${avance * 100}%`, bgcolor: PALETA.error, borderRadius: 999, transition: 'width 600ms', '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }} />
                </Box>
              </Box>
            )}
          </Box>
        </Box>
      </ButtonBase>
    )
  }
  return (
    <ButtonBase
      onClick={(ev) => { ev.stopPropagation(); alAbrir() }}
      title={`${e.todo_el_dia ? 'Todo el día' : `${horaDe(e.inicio)}${e.fin ? `–${horaDe(e.fin)}` : ''}`} · ${e.titulo}${e.lugar ? ` · ${e.lugar}` : ''}${propuesto(e) ? POR_CONFIRMAR : ''}${reservadaTexto(e)}`}
      sx={{
        display: 'flex', alignItems: 'center', gap: 0.5, width: '100%', justifyContent: 'flex-start', textAlign: 'left',
        px: 0.75, py: compacta ? 0.1 : 0.25, borderRadius: 1.5, fontSize: 12, lineHeight: 1.35, overflow: 'hidden',
        // Tarjeta pastel del tipo (2026-10-19): sin barra lateral ni contorno; el cruce, su pastilla.
        bgcolor: fondo, color: PALETA.texto, ...(propuesto(e) ? hueco() : {}),
        textDecoration: tachado(e) ? 'line-through' : 'none', opacity: tachado(e) ? 0.6 : 1,
      }}
    >
      {e.choque && <MarcaCruce forma="punto" />}
      {!e.todo_el_dia && <Box component="span" sx={{ fontWeight: 600, flexShrink: 0, color }}>{horaDe(e.inicio)}</Box>}
      {e.privado && <MarcaReservada tamano={11} />}
      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tituloAgenda(e.titulo)}</Box>
    </ButtonBase>
  )
}

/** Un evento de varios días: UNA barra de su primer a su último día visibles (2026-10-08).
 *  Con «‹ ›» si empieza antes o termina después de la fila. */
// WCAG 2.5.8 (2026-11-13): de centro a centro, 24 px entre dos objetivos apilados.
const ALTO_BARRA = 24
function Barra({ e, sigueAntes, sigueDespues, alAbrir }: { e: EventoAgenda; sigueAntes: boolean; sigueDespues: boolean; alAbrir: () => void }) {
  const fondo = FONDO_TIPO[e.tipo] ?? PALETA.superficieMedia
  return (
    <ButtonBase
      onClick={(ev) => { ev.stopPropagation(); alAbrir() }}
      title={`${e.titulo}${e.lugar ? ` · ${e.lugar}` : ''}${propuesto(e) ? POR_CONFIRMAR : ''}${reservadaTexto(e)}`}
      sx={{
        display: 'flex', alignItems: 'center', gap: 0.5, width: '100%', height: ALTO_BARRA - 2, justifyContent: 'flex-start', textAlign: 'left',
        px: 0.75, fontSize: 12, fontWeight: 600, overflow: 'hidden',
        bgcolor: fondo, color: PALETA.texto,
        ...(propuesto(e) ? hueco() : {}),
        borderTopLeftRadius: sigueAntes ? 0 : 6, borderBottomLeftRadius: sigueAntes ? 0 : 6,
        borderTopRightRadius: sigueDespues ? 0 : 6, borderBottomRightRadius: sigueDespues ? 0 : 6,
        textDecoration: tachado(e) ? 'line-through' : 'none', opacity: tachado(e) ? 0.6 : 1,
      }}
    >
      {sigueAntes && <Box component="span" sx={{ opacity: 0.8 }}>‹</Box>}
      {!e.todo_el_dia && <Box component="span" sx={{ flexShrink: 0 }}>{horaDe(e.inicio)}</Box>}
      {e.privado && <MarcaReservada tamano={12} />}
      <Box component="span" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tituloAgenda(e.titulo)}</Box>
      {propuesto(e) && <EtiquetaPorConfirmar />}
      {sigueDespues && <Box component="span" sx={{ opacity: 0.8 }}>›</Box>}
    </ButtonBase>
  )
}

/** Con `conResponsable` (la lista semanal, a lo ancho), el nombre de pila del responsable va al final de la misma
 *  línea, en texto tenue (2026-11-13: en el celular no hay `title` que leer); el título cede antes que él. */
function PastillaTarea({ t, alAbrir, conResponsable }: { t: Tarea; alAbrir: () => void; conResponsable?: boolean }) {
  const hecha = t.estado === 'hecha'
  const pila = conResponsable && t.responsable ? nombreDePila(t.responsable) : ''
  return (
    <ButtonBase
      onClick={(ev) => { ev.stopPropagation(); alAbrir() }}
      title={`Tarea: ${t.titulo}${t.responsable ? ` · ${t.responsable}` : ''}`}
      sx={{ display: 'flex', alignItems: 'center', gap: 0.75, width: '100%', minWidth: 0, overflow: 'hidden', justifyContent: 'flex-start', px: 0.5, py: 0.25, fontSize: 13, color: t.vencida ? PALETA.error : 'text.secondary', borderRadius: 1 }}
    >
      {hecha ? <CheckCircleOutlineIcon sx={{ fontSize: 13, flexShrink: 0 }} /> : <RadioButtonUncheckedIcon sx={{ fontSize: 13, flexShrink: 0 }} />}
      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: hecha ? 'line-through' : 'none' }}>
        {t.vence_hora ? `${t.vence_hora} ` : ''}{t.titulo}
      </Box>
      {pila && <Box component="span" sx={{ flexShrink: 0, ml: 'auto', pl: 0.5, fontSize: 12, color: PALETA.textoTenue, whiteSpace: 'nowrap' }}>{pila}</Box>}
    </ButtonBase>
  )
}

/** La rejilla va en una ficha del mosaico (2026-12-13): el mismo radio grande de `FICHA`. */
const RADIO_REJILLA = { xs: '20px', sm: '24px' } as const

function Mes({ fecha, eventos, tareas, feriados, gestion, alAbrirEvento, alAbrirTarea, alNuevo, alIrADia }: Omit<Props, 'vista'>) {
  const tema = useTheme()
  const celular = useMediaQuery(tema.breakpoints.down('sm'))
  const hoy = isoDia(new Date())
  const dias = cuadriculaMes(fecha)
  const mes = fecha.getMonth()
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: RADIO_REJILLA, overflow: 'hidden', bgcolor: 'background.paper' }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', borderBottom: '1px solid', borderColor: 'divider', bgcolor: PALETA.superficieTenue }}>
        {DIAS_CORTOS.map((d) => <Typography key={d} variant="caption" sx={{ textAlign: 'center', py: 0.5, color: 'text.secondary', textTransform: 'uppercase', fontSize: 11 }}>{d}</Typography>)}
      </Box>
      {/* Por filas de semana: los eventos de varios días son UNA barra que cruza los días
          (2026-10-08), dibujada encima de la fila bajo el número del día. */}
      {Array.from({ length: dias.length / 7 }, (_, fila) => {
        const semana = dias.slice(fila * 7, fila * 7 + 7)
        const isos = semana.map(isoDia)
        const barras = celular ? [] : tramos(eventos, isos)
        const renglones = barras.reduce((m, t) => Math.max(m, t.renglon + 1), 0)
        return (
          <Box key={isos[0]} sx={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', minHeight: { xs: 64, sm: 112 }, borderBottom: fila < dias.length / 7 - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
            {semana.map((d, i) => {
              const iso = isos[i]
              const ev = eventosDelDia(eventos, iso).filter((e) => celular || !esDeFranja(e))
              const ts = tareas.filter((t) => t.vence_fecha === iso)
              const fs = feriados?.[iso]
              const total = ev.length + ts.length
              const max = Math.max(1, (fs?.length || gestion?.[iso]?.length ? 2 : 3) - ((gestion?.[iso]?.length ?? 0) > 1 ? 1 : 0) - renglones)
              return (
                <Box
                  key={iso}
                  onClick={() => (celular ? alIrADia(iso) : alNuevo(iso))}
                  sx={{
                    borderRight: i < 6 ? '1px solid' : 'none', borderColor: 'divider',
                    p: 0.5, minWidth: 0, overflow: 'hidden', cursor: 'pointer', bgcolor: d.getMonth() !== mes ? PALETA.superficieTenue : 'transparent',
                    '&:hover': { bgcolor: PALETA.guindaSuave },
                  }}
                >
                  <ButtonBase
                    onClick={(e) => { e.stopPropagation(); alIrADia(iso) }}
                    sx={{
                      width: 24, height: 24, borderRadius: '50%', fontSize: 12, fontWeight: iso === hoy ? 700 : 400, mb: 0.25,
                      bgcolor: iso === hoy ? 'primary.main' : 'transparent',
                      color: iso === hoy ? 'primary.contrastText' : d.getMonth() !== mes ? 'text.disabled' : esFeriado(fs) ? PALETA.error : 'text.primary',
                    }}
                    aria-label={`Ver el ${tituloDia(d)}`}
                  >
                    {d.getDate()}
                  </ButtonBase>
                  {/* Sitio para las barras de varios días de esta semana. */}
                  {renglones > 0 && <Box sx={{ height: renglones * ALTO_BARRA }} />}
                  {!celular && <NombresFeriado fs={fs} />}
                  {!celular && <NombresGestion ms={gestion?.[iso]} />}
                  {celular ? (
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.4, px: 0.25 }}>
                      {ev.slice(0, 6).map((e) => <Box key={e.clave ?? e.id} sx={{ width: 6, height: 6, borderRadius: '50%', ...(propuesto(e) ? { border: `1.5px solid ${COLOR_TIPO[e.tipo] ?? PALETA.textoTenue}` } : { bgcolor: COLOR_TIPO[e.tipo] ?? PALETA.textoTenue }) }} />)}
                      {ts.length > 0 && <Box sx={{ width: 6, height: 6, borderRadius: '50%', border: `1.5px solid ${PALETA.apagado}` }} />}
                    </Box>
                  ) : (
                    <Box sx={{ display: 'grid', gap: 0.75 }}>
                      {ev.slice(0, max).map((e) => <Pastilla key={e.clave ?? e.id} e={e} compacta alAbrir={() => alAbrirEvento(e)} />)}
                      {ts.slice(0, Math.max(0, max - ev.length)).map((t) => <PastillaTarea key={t.id} t={t} alAbrir={() => alAbrirTarea(t)} />)}
                      {total > max && (
                        <Typography variant="caption" onClick={(e) => { e.stopPropagation(); alIrADia(iso) }} sx={{ px: 0.5, color: 'primary.main', fontWeight: 600, cursor: 'pointer' }}>
                          +{total - max} más
                        </Typography>
                      )}
                    </Box>
                  )}
                </Box>
              )
            })}
            {barras.map((t) => (
              <Box
                key={t.ev.clave ?? t.ev.id}
                sx={{
                  position: 'absolute', top: 30 + t.renglon * ALTO_BARRA, zIndex: 1, px: 0.5,
                  left: `${(t.desde / 7) * 100}%`, width: `${((t.hasta - t.desde + 1) / 7) * 100}%`,
                }}
              >
                <Barra e={t.ev} sigueAntes={t.sigueAntes} sigueDespues={t.sigueDespues} alAbrir={() => alAbrirEvento(t.ev)} />
              </Box>
            ))}
          </Box>
        )
      })}
    </Box>
  )
}

/** Columnas de horas (semana o día) con los eventos posicionados. */
function Columnas({ dias, eventos, tareas, feriados, gestion, alAbrirEvento, alAbrirTarea, alNuevo, alIrADia, alMover, completas = true, zoom = 1, tarjeta: modo = 'lugar', llenar = false }: Omit<Props, 'vista' | 'fecha'> & { dias: Date[] }) {
  const hoy = isoDia(new Date())
  const horas = Array.from({ length: HORA_FIN - HORA_INI }, (_, i) => HORA_INI + i)
  const ahora = useMinutoActual()
  const minutoAhora = ahora.getHours() * 60 + ahora.getMinutes() - HORA_INI * 60
  // Todo el texto a la vista (2026-12-13, Edison, con la semana en un cuarto de la vista dividida: «si no muestra todo no
  // sirve de nada, y toma tiempo estar abriendo cada tarjeta»): se mide el ancho de una columna y la hora crece hasta
  // que el bloque más apretado muestra título, hora y lugar completos. La proporción entre bloques no cambia.
  const rejilla = useRef<HTMLDivElement | null>(null)
  const marco = useRef<HTMLDivElement | null>(null)
  const [anchoDias, setAnchoDias] = useState(0)
  useLayoutEffect(() => {
    const el = rejilla.current
    if (!el) return
    // Con zoom, el ancho se toma del marco de fuera (que no lo lleva) y se pasa a las medidas de dentro: así no depende
    // de cómo cada navegador informa el tamaño de lo ampliado.
    const medir = () => {
      const fuera = marco.current
      const parte = fuera ? el.getBoundingClientRect().width / (fuera.getBoundingClientRect().width || 1) : 1
      const ancho = fuera ? (fuera.clientWidth * parte) / zoom : el.clientWidth
      setAnchoDias(Math.max(0, ancho - 44))
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    if (marco.current) ro.observe(marco.current)
    return () => ro.disconnect()
  }, [dias.length, zoom])
  const porDia = dias.map((d) => {
    const iso = isoDia(d)
    return carriles(eventosDelDia(eventos, iso).filter((e) => !esDeFranja(e))).map((b) => ({ ...b, ...posicionEnDia(b.ev.inicio, b.ev.fin, iso, HORA_INI, HORA_FIN) }))
  })
  // El espacio, para lo agendado (2026-12-13, Edison: «que las filas y columnas sin agenda sean más cortas»): un día sin
  // actividades ni tareas pesa menos de la mitad que uno con ellas, y una hora en la que nadie tiene nada mide la mitad.
  const pesos = dias.map((d, i) => (dias.length === 1 || porDia[i].length > 0 || tareas.some((t) => t.vence_fecha === isoDia(d)) ? 1 : PESO_DIA_VACIO))
  const pesoTotal = pesos.reduce((a, b) => a + b, 0)
  const columnasRejilla = `44px ${pesos.map((w) => `minmax(0, ${w}fr)`).join(' ')}`
  const anchoDe = (columna: number) => (anchoDias * pesos[columna]) / pesoTotal
  const inicioDe = (columna: number) => pesos.slice(0, columna).reduce((a, w) => a + (anchoDias * w) / pesoTotal, 0)
  /** El ancho del texto de un bloque: su parte de la columna menos márgenes, relleno y contorno. */
  const anchoTexto = (columna: number, ancho: number, de: number) => (anchoDe(columna) * ancho) / de - 19
  const medido = completas && anchoDias > 0
  const altoHora = medido
    // Un carril de menos de 60 px (tres o más actividades a la misma hora en una columna angosta) no se lee con ninguna
    // altura: no estira la semana; para esos queda el toque.
    ? altoHoraLeible(porDia.flatMap((bloques, i) => bloques.filter(({ ancho, de }) => anchoTexto(i, ancho, de) >= 60).map(({ ev, ancho, de, alto }) => {
        const n = lineasDe(ev, anchoTexto(i, ancho, de), modo)
        return { minutos: alto, lineas: n.titulo + n.hora + n.detalle + (propuesto(ev) ? 1.25 : 0) }
      })), ALTO_HORA)
    : ALTO_HORA
  // El alto de cada hora y dónde empieza: con horas de dos medidas, la posición de un minuto ya no es una regla de tres.
  const altos = horas.map((_, i) => (porDia.some((bloques) => bloques.some((b) => b.desde < (i + 1) * 60 && b.desde + b.alto > i * 60)) ? altoHora : ALTO_HORA_VACIA))
  const tope = altos.reduce((a, b) => a + b, 0)
  /** Dónde cae un minuto de la franja (px desde arriba) y, al revés, qué minuto hay en una posición. */
  const minAPx = (m: number) => {
    const mm = Math.max(0, Math.min(horas.length * 60, m))
    const h = Math.min(horas.length - 1, Math.floor(mm / 60))
    return altos.slice(0, h).reduce((a, b) => a + b, 0) + ((mm - h * 60) / 60) * altos[h]
  }
  const pxAMin = (y: number) => {
    let resto = Math.max(0, Math.min(tope, y))
    for (let h = 0; h < altos.length; h++) {
      if (resto <= altos[h]) return h * 60 + (resto / altos[h]) * 60
      resto -= altos[h]
    }
    return horas.length * 60
  }
  // Con horas más altas, la primera actividad de la semana puede quedar fuera de la vista: al abrir la semana (y al
  // cambiar la escala) el cuerpo se desplaza hasta media hora antes de ella.
  const cuerpo = useRef<HTMLDivElement | null>(null)
  const primerMinuto = porDia.reduce((m, bloques) => bloques.reduce((n, b) => Math.min(n, b.desde), m), Infinity)
  const primerDia = isoDia(dias[0])
  useLayoutEffect(() => {
    if (cuerpo.current && Number.isFinite(primerMinuto)) cuerpo.current.scrollTop = minAPx(primerMinuto - 30)
  }, [primerDia, dias.length, altoHora, primerMinuto, tope])
  // Arrastrar para reprogramar (2026-11-01): se toma la tarjeta, se corre a otra hora (de 15 en 15 minutos) o a otra
  // columna y, al soltarla, se guarda con «reprogramar». Un toque sin moverse sigue abriendo la tarjeta; Esc cancela.
  const [arrastre, setArrastre] = useState<Arrastre | null>(null)
  const recienSoltada = useRef(false)
  // Una celda de hora abre «Agendar» solo con un toque sin movimiento (2026-11-13): desplazar con el dedo no la abre.
  const toqueCelda = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    if (!arrastre?.activo || arrastre.guardando) return
    const alTecla = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setArrastre(null) }
    window.addEventListener('keydown', alTecla)
    return () => window.removeEventListener('keydown', alTecla)
  }, [arrastre?.activo, arrastre?.guardando])
  const tomar = (ev: PointerEventReact<HTMLElement>, e: EventoAgenda, columna: number, desde: number) => {
    if (!alMover || !sePuedeMover(e) || ev.button !== 0 || ev.pointerType === 'touch' || arrastre?.guardando) return
    ev.currentTarget.setPointerCapture(ev.pointerId)
    setArrastre({ clave: e.clave ?? String(e.id), x: ev.clientX, y: ev.clientY, desde, columna, activo: false, dias: 0, minutos: 0, guardando: false })
  }
  const correr = (ev: PointerEventReact<HTMLElement>) => {
    if (!arrastre || arrastre.guardando) return
    const dx = ev.clientX - arrastre.x
    const dy = ev.clientY - arrastre.y
    if (!arrastre.activo && Math.hypot(dx, dy) < 6) return
    // El puntero se mueve en píxeles de pantalla; la rejilla, en los del zoom. La columna de destino es la que queda
    // bajo el centro de la tarjeta, y los minutos, los que hay entre su sitio y donde quedó (las horas no miden igual).
    const centro = inicioDe(arrastre.columna) + anchoDe(arrastre.columna) / 2 + dx / zoom
    let destino = dias.length - 1
    for (let c = 0; c < dias.length; c++) { if (centro < inicioDe(c) + anchoDe(c)) { destino = c; break } }
    const diasCorridos = destino - arrastre.columna
    const minutos = Math.round((pxAMin(minAPx(arrastre.desde) + dy / zoom) - arrastre.desde) / PASO_ARRASTRE) * PASO_ARRASTRE
    if (arrastre.activo && diasCorridos === arrastre.dias && minutos === arrastre.minutos) return
    setArrastre({ ...arrastre, activo: true, dias: diasCorridos, minutos })
  }
  const soltar = async (e: EventoAgenda) => {
    const a = arrastre
    if (!a || a.guardando) return
    if (!a.activo) { setArrastre(null); return }
    recienSoltada.current = true  // el clic que sigue al soltar no abre la tarjeta
    if (!alMover || (a.dias === 0 && a.minutos === 0)) { setArrastre(null); return }
    // La tarjeta se queda donde se soltó mientras se guarda y se relee la agenda.
    setArrastre({ ...a, guardando: true })
    const m = moverEvento(e.inicio, e.fin, a.dias, a.minutos)
    try { await alMover(e, m.inicio, m.fin) } finally { setArrastre(null) }
  }
  return (
    <Box ref={marco} sx={llenar ? { height: '100%' } : undefined}>
    {/* Con `llenar`, una columna: la cabecera a su alto y las horas en lo que sobra (el alto, dividido por el zoom, que
        lo vuelve a multiplicar). */}
    <Box sx={{ zoom, border: '1px solid', borderColor: 'divider', borderRadius: RADIO_REJILLA, overflow: 'hidden', bgcolor: 'background.paper',
      ...(llenar ? { height: `calc(100% / ${zoom})`, display: 'flex', flexDirection: 'column' } : {}) }}>
      {/* Cabecera: el día; los eventos de varios días como UNA barra de inicio a fin (2026-10-08);
          debajo, las tareas de cada día. Cuadrícula con columnas superpuestas para las líneas. */}
      {(() => {
        const isos = dias.map(isoDia)
        const barras = tramos(eventos, isos)
        const renglones = barras.reduce((m, t) => Math.max(m, t.renglon + 1), 0)
        const filaTareas = 2 + renglones + 1
        return (
          // overflowY + scrollbarGutter: la misma reserva de barra que el cuerpo con horas, o las
          // columnas de la cabecera quedan más anchas y las líneas no coinciden (2026-10-08).
          <Box sx={{ flexShrink: 0, overflowY: 'hidden', scrollbarGutter: 'stable', display: 'grid', gridTemplateColumns: columnasRejilla, gridTemplateRows: `auto ${renglones ? `repeat(${renglones}, ${ALTO_BARRA}px)` : ''} 4px auto`, borderBottom: '1px solid', borderColor: 'divider' }}>
            {isos.map((iso, i) => (
              <Box key={`linea-${iso}`} sx={{ gridColumn: i + 2, gridRow: '1 / -1', borderLeft: '1px solid', borderColor: 'divider' }} />
            ))}
            {dias.map((d, i) => {
              const iso = isos[i]
              return (
                <Box key={iso} sx={{ gridColumn: i + 2, gridRow: 1, p: 0.5, pb: 0.25, minWidth: 0 }}>
                  <ButtonBase onClick={() => alIrADia(iso)} aria-current={iso === hoy ? 'date' : undefined} sx={{ display: 'flex', gap: 0.5, alignItems: iso === hoy ? 'center' : 'baseline', mb: 0.25, borderRadius: 1, px: 0.5, minHeight: 28 }}>
                    <Typography variant="caption" sx={{ textTransform: 'uppercase', color: 'text.secondary', fontSize: 11 }}>{DIAS_CORTOS[(d.getDay() + 6) % 7]}</Typography>
                    {/* Hoy: el número en un círculo de tinta, como en el mes. */}
                    <Typography sx={{ fontWeight: 700, fontSize: 16, color: iso === hoy ? 'primary.contrastText' : esFeriado(feriados?.[iso]) ? PALETA.error : 'text.primary',
                      ...(iso === hoy ? { bgcolor: 'primary.main', minWidth: 28, height: 28, lineHeight: '28px', borderRadius: 999, textAlign: 'center', px: 0.5, fontSize: 14 } : {}) }}>{d.getDate()}</Typography>
                  </ButtonBase>
                  <NombresFeriado fs={feriados?.[iso]} />
                  <NombresGestion ms={gestion?.[iso]} max={dias.length === 1 ? 8 : 2} entero={dias.length === 1} />
                </Box>
              )
            })}
            {barras.map((t) => (
              <Box key={t.ev.clave ?? t.ev.id} sx={{ gridColumn: `${t.desde + 2} / ${t.hasta + 3}`, gridRow: t.renglon + 2, px: 0.5, minWidth: 0, zIndex: 1 }}>
                <Barra e={t.ev} sigueAntes={t.sigueAntes} sigueDespues={t.sigueDespues} alAbrir={() => alAbrirEvento(t.ev)} />
              </Box>
            ))}
            {dias.map((_, i) => {
              const iso = isos[i]
              const ts = tareas.filter((t) => t.vence_fecha === iso)
              return (
                <Box key={`t-${iso}`} sx={{ gridColumn: i + 2, gridRow: filaTareas, px: 0.5, pb: 0.5, minWidth: 0, overflow: 'hidden', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 0.75 }}>
                  {ts.slice(0, 4).map((t) => <PastillaTarea key={t.id} t={t} alAbrir={() => alAbrirTarea(t)} />)}
                  {ts.length > 4 && <Typography variant="caption" color="text.secondary" sx={{ px: 0.5 }}>+{ts.length - 4} tareas</Typography>}
                </Box>
              )
            })}
          </Box>
        )
      })()}
      {/* dvh: en el celular, la altura que se ve de verdad (sin la barra del navegador ni el teclado). */}
      <Box ref={cuerpo} sx={{ ...(llenar ? { flex: 1, minHeight: 0 } : { maxHeight: { xs: `calc(62dvh / ${zoom})`, md: `calc(68dvh / ${zoom})` } }), overflowY: 'auto', scrollbarGutter: 'stable' }}>
        <Box ref={rejilla} sx={{ display: 'grid', gridTemplateColumns: columnasRejilla, position: 'relative' }}>
          <Box>
            {horas.map((h, i) => (
              <Box key={h} sx={{ height: altos[i], textAlign: 'right', pr: 0.75, fontSize: 12, color: 'text.secondary', transform: 'translateY(-7px)' }}>
                {h > HORA_INI ? `${String(h).padStart(2, '0')}:00` : ''}
              </Box>
            ))}
          </Box>
          {dias.map((d, columna) => {
            const iso = isoDia(d)
            return (
              <Box key={iso} sx={{ position: 'relative', borderLeft: '1px solid', borderColor: 'divider', bgcolor: iso === hoy ? `color-mix(in srgb, ${PALETA.texto} 3.5%, transparent)` : 'transparent' }}>
                {horas.map((h, i) => (
                  <Box
                    key={h}
                    onPointerDown={(p) => { toqueCelda.current = p.button === 0 ? { x: p.clientX, y: p.clientY } : null }}
                    onPointerUp={(p) => {
                      const desde = toqueCelda.current
                      toqueCelda.current = null
                      if (esToque(desde, { x: p.clientX, y: p.clientY })) alNuevo(iso, `${String(h).padStart(2, '0')}:00`)
                    }}
                    onPointerCancel={() => { toqueCelda.current = null }}
                    sx={{ height: altos[i], borderTop: '1px solid', borderColor: PALETA.borde, cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}
                    title={`Agendar el ${tituloDia(d)} a las ${h}:00`}
                  />
                ))}
                {iso === hoy && minutoAhora > 0 && minutoAhora < (HORA_FIN - HORA_INI) * 60 && (
                  <Box role="img" aria-label={`Ahora: ${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`}
                    sx={{ position: 'absolute', left: 0, right: 0, top: minAPx(minutoAhora) - 1, height: 2, bgcolor: PALETA.error, zIndex: 2, pointerEvents: 'none', transition: 'top 600ms',
                      '&::before': { content: '""', position: 'absolute', left: -4, top: -3, width: 8, height: 8, borderRadius: '50%', bgcolor: PALETA.error },
                      '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }} />
                )}
                {porDia[columna].map(({ ev, carril, de, ancho, desde, alto }) => {
                  // El título va primero y la hora DEBAJO, con el bloque centrado (Edison, 2026-10-19 por la
                  // tarde: «las tarjetas centradas y la hora abajo; solo pedía que la hora aparezca en el
                  // celular»); el título toma las líneas que quedan; cada línea mide unos 16 px (13 px de letra desde el
                  // 2026-11-13: los 11 y 12 no se leían en el celular).
                  const altoPx = Math.max(18, minAPx(desde + alto) - minAPx(desde) - 2)
                  const lineasTotales = Math.max(1, Math.floor((altoPx - 7) / 16))
                  // Hora en su línea (sola, para que quepa en una columna angosta), el lugar en la suya si hay
                  // sitio, y el título con las líneas que quedan.
                  const conHora = lineasTotales >= 2
                  // Lo que antes decía solo el globo (2026-11-13): el lugar, si está por confirmar y si coincide con otro
                  // evento, escrito y tenue; sin nada de eso, el tipo. Lo demás, en el diálogo que abre el toque.
                  const detalle = detalleDe(ev, modo)
                  // Lo por confirmar lo dice en su línea, arriba; en un bloque bajo, junto a la hora o al título.
                  const pend = propuesto(ev)
                  const etiquetaArriba = pend && lineasTotales >= 3
                  const libres = lineasTotales - (etiquetaArriba ? 1 : 0)
                  const conLugar = Boolean(detalle) && libres >= 3
                  // Sin letras ocultas (2026-11-16): en un bloque alto, el lugar toma hasta dos líneas («Sala de sesiones
                  // Miguel Grau…» se cortaba en una aunque sobraba espacio).
                  // Con el ancho medido, el lugar toma las líneas que necesita, mientras el título conserve las suyas.
                  const pide = medido ? lineasDe(ev, anchoTexto(columna, ancho, de), modo) : null
                  const lineasLugar = !conLugar ? 0 : pide ? Math.max(1, Math.min(pide.detalle, libres - pide.hora - pide.titulo)) : libres >= 6 ? 2 : 1
                  const lineas = Math.max(1, libres - (conHora ? (pide?.hora ?? 1) : 0) - lineasLugar)
                  const color = COLOR_TIPO[ev.tipo] ?? PALETA.textoTenue
                  const fondo = FONDO_TIPO[ev.tipo] ?? PALETA.superficieMedia
                  const movible = Boolean(alMover) && sePuedeMover(ev)
                  const corrida = arrastre?.activo && arrastre.clave === (ev.clave ?? String(ev.id)) ? arrastre : null
                  // Mientras se arrastra, la hora dice adónde va a quedar.
                  const destino = corrida ? moverEvento(ev.inicio, ev.fin, corrida.dias, corrida.minutos) : null
                  const textoHora = destino
                    ? `${DIAS_CORTOS[diaSemana(destino.inicio)]} ${horaDe(destino.inicio.toISOString())}${destino.fin ? `–${horaDe(destino.fin.toISOString())}` : ''}`
                    : `${horaDe(ev.inicio)}${ev.fin ? `–${horaDe(ev.fin)}` : ''}`
                  return (
                    <Tooltip key={ev.clave ?? ev.id} title={corrida ? '' : `${NOMBRE_TIPO[ev.tipo] ?? ev.tipo}${ev.lugar ? ` · ${ev.lugar}` : ''}${ev.choque ? ' · coincide con otro evento' : ''}${propuesto(ev) ? POR_CONFIRMAR : ''}${reservadaTexto(ev)}${movible ? ' · arrástrelo para cambiar la hora o el día' : ''}`}>
                      <ButtonBase
                        onClick={() => { if (recienSoltada.current) { recienSoltada.current = false; return } alAbrirEvento(ev) }}
                        onPointerDown={(p) => tomar(p, ev, columna, desde)}
                        onPointerMove={correr}
                        onPointerUp={() => void soltar(ev)}
                        onPointerCancel={() => setArrastre((a) => (a?.guardando ? a : null))}
                        sx={{
                          position: 'absolute', top: minAPx(desde) + 1, height: altoPx,
                          left: `calc(${(carril / de) * 100}% + 2px)`, width: `calc(${(100 * ancho) / de}% - 4px)`,
                          // Columna centrada a media altura, como la agenda de referencia (2026-10-19).
                          display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'center', textAlign: 'left', overflow: 'hidden', borderRadius: 2, px: 0.75, py: 0.4, zIndex: corrida ? 3 : 1,
                          // Tarjeta pastel del tipo, como la agenda de referencia (2026-10-19): sin barra ni contorno.
                          bgcolor: fondo, color: PALETA.texto, boxShadow: `0 0 0 1px ${PALETA.superficie}`,
                          ...(pend ? hueco() : {}),
                          // El tachado va solo en el título y la hora: la palabra «Suspendida» se lee limpia.
                          opacity: tachado(ev) ? 0.6 : 1,
                          ...(movible ? { cursor: 'grab', userSelect: 'none' } : {}),
                          // La tarjeta sigue al puntero de cuarto en cuarto de hora y de columna en columna.
                          ...(corrida ? {
                            transform: `translate(${inicioDe(columna + corrida.dias) - inicioDe(columna)}px, ${minAPx(desde + corrida.minutos) - minAPx(desde)}px)`,
                            cursor: corrida.guardando ? 'progress' : 'grabbing', opacity: corrida.guardando ? 0.7 : 0.92,
                            boxShadow: `0 6px 18px rgba(0,0,0,0.18), 0 0 0 1px ${color}`,
                          } : {}),
                        }}
                      >
                        {/* El cruce: un punto arena en la esquina del bloque (2026-10-19), fuera del título y de la hora. */}
                        {ev.choque && <MarcaCruce forma="esquina" />}
                        {etiquetaArriba && <Box sx={{ mb: 0.25, lineHeight: 0, flexShrink: 0 }}><EtiquetaPorConfirmar parte /></Box>}
                        <Typography sx={{ fontSize: 13, fontWeight: 600, lineHeight: 1.25, display: 'flex', alignItems: 'flex-start', gap: 0.25, textDecoration: tachado(ev) ? 'line-through' : 'none',
                          // En un bloque de una línea manda el título: la etiqueta se ve si cabe a su lado (si no, lo dice el contorno).
                          ...(pend && !conHora ? { flexWrap: 'wrap', height: 16, overflow: 'hidden', columnGap: 0.75, pr: ev.choque ? 1 : 0 } : {}) }}>
                          {ev.privado && <Box component="span" sx={{ mt: '1px', lineHeight: 0 }}><MarcaReservada tamano={12} /></Box>}
                          {ev.recurrencia && <RepeatIcon sx={{ fontSize: 12, color: 'text.secondary', mt: '2px' }} />}
                          <Box component="span" sx={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: lineas, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere', pr: ev.choque ? 1 : 0 }}>{tituloAgenda(ev.titulo)}</Box>
                          {pend && !conHora && <EtiquetaPorConfirmar />}
                        </Typography>
                        {(conHora || corrida) && (
                          <Typography component="div" sx={{ fontSize: 12, fontWeight: 600, color: pend ? PALETA.textoSecundario : color, lineHeight: 1.3, letterSpacing: -0.2, mt: 0.2, overflowWrap: 'anywhere', textDecoration: tachado(ev) ? 'line-through' : 'none', ...(pend && !etiquetaArriba ? { display: 'flex', gap: 0.5, whiteSpace: 'nowrap' } : {}) }}>
                            {pend && !etiquetaArriba && <EtiquetaPorConfirmar />}{pend && !etiquetaArriba && !corrida && dias.length > 3 ? horaDe(ev.inicio) : textoHora}
                          </Typography>
                        )}
                        {conLugar && <Typography sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.3, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: lineasLugar, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }}><Puntos de={puntosSegun(ev, modo)} />{detalle}</Typography>}
                      </ButtonBase>
                    </Tooltip>
                  )
                })}
              </Box>
            )
          })}
        </Box>
      </Box>
    </Box>
    </Box>
  )
}

/** La tarjeta de una actividad, la de la lista del celular, para quien muestra el día fuera del calendario (la vista «Hoy»
 *  de Tareas, 2026-12-15). `ahora`, solo hoy. */
export function TarjetaActividad(p: { e: EventoAgenda; alAbrir: () => void; ahora?: Date }) {
  return <Pastilla {...p} entera />
}

/** La línea de la hora actual entre las tarjetas de hoy (2026-12-15): la hora, su punto y la raya, en el rojo de la franja. */
export function LineaAhora({ ahora }: { ahora: Date }) {
  const hora = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`
  return (
    <Box role="img" aria-label={`Ahora: ${hora}`} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, my: -0.25, px: 0.25 }}>
      <Box component="span" sx={{ width: 50, flexShrink: 0, fontSize: 12, fontWeight: 700, color: PALETA.error, fontVariantNumeric: 'tabular-nums', textAlign: 'right', pr: 0.5 }}>{hora}</Box>
      <Box component="span" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: PALETA.error, flexShrink: 0 }} />
      <Box component="span" sx={{ flex: 1, height: 2, borderRadius: 1, bgcolor: PALETA.error }} />
    </Box>
  )
}

/** La semana como lista por día (celular): tarjetas sobre el fondo y, hoy, la línea de la hora que avanza. */
function ListaSemana({ dias, eventos, tareas, feriados, gestion, alAbrirEvento, alAbrirTarea, alNuevo, tarjeta }: Omit<Props, 'vista' | 'fecha' | 'alIrADia'> & { dias: Date[] }) {
  const ahora = useMinutoActual()
  const hoy = isoDia(ahora)
  return (
    <Box sx={{ display: 'grid', gap: 2, bgcolor: PALETA.fondo, borderRadius: RADIO_REJILLA, border: '1px solid', borderColor: PALETA.borde, p: 1.5 }}>
      {dias.map((d) => {
        const iso = isoDia(d)
        const ev = eventosDelDia(eventos, iso)
        const ts = tareas.filter((t) => t.vence_fecha === iso)
        const esHoy = iso === hoy
        const linea = esHoy ? dondeVaAhora(ev, ahora) : -1
        return (
          // Cada día, su encabezado y sus tarjetas; «+» agenda ese día.
          <Box key={iso}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 0.5, mb: 0.75 }}>
              <Typography sx={{ fontWeight: 700, fontSize: 17, '&::first-letter': { textTransform: 'uppercase' }, color: esHoy ? 'primary.main' : esFeriado(feriados?.[iso]) ? PALETA.error : 'text.primary' }}>{tituloDia(d)}</Typography>
              {/* Hoy lo dice: en tinta, el color del título no lo distingue de los demás días (2026-12-13). */}
              {esHoy && <Box component="span" sx={{ fontSize: 12, fontWeight: 700, lineHeight: '20px', px: 1, borderRadius: 999, bgcolor: 'primary.main', color: 'primary.contrastText' }}>Hoy</Box>}
              <Box sx={{ flex: 1 }} />
              <IconButton size="small" onClick={() => alNuevo(iso)} aria-label={`Agendar el ${tituloDia(d)}`} sx={{ color: 'text.secondary' }}><AddIcon sx={{ fontSize: 20 }} /></IconButton>
            </Box>
            <Box sx={{ px: 0.5 }}><NombresFeriado fs={feriados?.[iso]} /><NombresGestion ms={gestion?.[iso]} max={4} entero /></Box>
            {ev.length + ts.length === 0 && <Typography variant="caption" sx={{ display: 'block', px: 0.5, color: 'text.disabled' }}>Nada agendado</Typography>}
            <Box sx={{ display: 'grid', gap: 1 }}>
              {ev.map((e, n) => (
                <Box key={e.clave ?? e.id} sx={{ display: 'grid', gap: 1 }}>
                  {n === linea && <LineaAhora ahora={ahora} />}
                  <Pastilla e={e} entera modo={tarjeta} ahora={esHoy ? ahora : undefined} alAbrir={() => alAbrirEvento(e)} />
                </Box>
              ))}
              {esHoy && ev.length > 0 && linea === ev.length && <LineaAhora ahora={ahora} />}
              {ts.length > 0 && (
                <Box sx={{ bgcolor: PALETA.superficie, borderRadius: 3, border: '1px solid', borderColor: PALETA.borde, px: 1, py: 0.5 }}>
                  {ts.map((t) => <PastillaTarea key={t.id} t={t} conResponsable alAbrir={() => alAbrirTarea(t)} />)}
                </Box>
              )}
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}

export default function Calendario(p: Props) {
  const tema = useTheme()
  const celular = useMediaQuery(tema.breakpoints.down('sm'))
  if (p.vista === 'mes') return <Box sx={{ zoom: p.zoom ?? 1 }}><Mes {...p} /></Box>
  if (p.vista === 'dia') return <Columnas {...p} dias={[p.fecha]} />
  // «3 días» (2026-10-19): la vista por omisión; en el celular, la misma lista por día que la semana.
  const dias = p.vista === 'tres' ? tresDias(p.fecha) : diasDeLaSemana(p.fecha)
  return celular ? <ListaSemana {...p} dias={dias} /> : <Columnas {...p} dias={dias} />  // la lista del celular no lleva zoom: ya es texto corrido
}
