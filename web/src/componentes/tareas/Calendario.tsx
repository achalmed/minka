/**
 * CALENDARIO hecho a mano con MUI (sin librería): vistas de mes, semana y día, al modo
 * de Google Calendar. Los eventos que se superponen se reparten en carriles y los que
 * chocan llevan un borde de aviso. Las tareas con plazo se ven en su día (como en
 * Super Productivity), atenuadas. En el celular la semana se lee como lista por día
 * (siete columnas no caben) y el mes como puntos que llevan al día. Los feriados del Perú
 * marcan su día (número en rojo y su nombre); las fechas cívicas, solo su nombre. En día, tres días y semana,
 * una tarjeta se arrastra a otra hora u otro día (2026-11-01). Lo por confirmar que se puso en el calendario
 * (2026-11-24) va hueco (contorno de tinta, sin relleno) y con la etiqueta «Por confirmar»; se arrastra y se decide igual.
 */
import { useEffect, useRef, useState, type PointerEvent as PointerEventReact } from 'react'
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
import { DIAS_CORTOS, PASO_ARRASTRE, carriles, esToque, cuadriculaMes, diaSemana, diasDeLaSemana, esDeFranja, horaDe, isoDia, moverEvento, posicionEnDia, tituloDia, tramos, tresDias } from './calendario'
import MarcaCruce from './MarcaCruce'
import { EtiquetaPorConfirmar } from './AccionesSolicitud'
import { nombreDePila } from './apoyo'
import { tituloAgenda } from './rotuloAgenda'
import { COLOR_TIPO, FONDO_TIPO, NOMBRE_TIPO, type EventoAgenda, type Feriado, type Tarea } from './tipos'

export type VistaCalendario = 'mes' | 'semana' | 'tres' | 'dia'

const HORA_INI = 7
const HORA_FIN = 22
const ALTO_HORA = 48
const minAPx = (m: number) => (m / 60) * ALTO_HORA

interface Props {
  vista: VistaCalendario
  fecha: Date
  eventos: EventoAgenda[]
  tareas: Tarea[]
  /** Feriados y fechas cívicas del periodo, por día (AAAA-MM-DD). */
  feriados?: Record<string, Feriado[]>
  alAbrirEvento: (e: EventoAgenda) => void
  alAbrirTarea: (t: Tarea) => void
  alNuevo: (fecha: string, hora?: string) => void
  alIrADia: (fecha: string) => void
  /** Arrastrar una tarjeta de día, semana o tres días a otra hora u otro día (2026-11-01). Sin él, no se arrastra. */
  alMover?: (e: EventoAgenda, inicio: Date, fin: Date | null) => Promise<void>
}

/** Se arrastra un evento único con hora: una serie se mueve desde su formulario (moverla de aquí correría toda la serie). */
const sePuedeMover = (e: EventoAgenda) => !e.recurrencia && !e.todo_el_dia

/** La tarjeta que se está arrastrando: dónde la tomó el puntero y cuánto se ha corrido (en días y minutos). */
interface Arrastre { clave: string; x: number; y: number; ancho: number; columna: number; activo: boolean; dias: number; minutos: number; guardando: boolean }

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

function Pastilla({ e, alAbrir, compacta, entera, columnaCruce }: { e: EventoAgenda; alAbrir: () => void; compacta?: boolean; entera?: boolean; columnaCruce?: boolean }) {
  const color = COLOR_TIPO[e.tipo] ?? PALETA.textoTenue
  const fondo = FONDO_TIPO[e.tipo] ?? PALETA.superficieMedia
  // `entera` (la semana del celular, 2026-10-19): el título completo en varias líneas, la hora de
  // fin y el lugar debajo; nada cortado con «…». La del mes sigue en una línea (no hay sitio).
  // Sin caja, sin barra ni relleno (2026-10-19, «limpio, moderno, minimalista»): la hora lleva el
  // color del tipo; lo por confirmar, hueco y con su etiqueta; el cruce, su icono.
  if (entera) {
    return (
      <ButtonBase
        onClick={(ev) => { ev.stopPropagation(); alAbrir() }}
        sx={{
          display: 'flex', alignItems: 'flex-start', gap: 1.5, width: '100%', justifyContent: 'flex-start', textAlign: 'left',
          px: 0.5, py: 0.75, borderRadius: 1.5, textDecoration: tachado(e) ? 'line-through' : 'none', opacity: tachado(e) ? 0.6 : 1,
          ...(propuesto(e) ? hueco() : {}),
          '&:hover': { bgcolor: 'action.hover' },
        }}
      >
        {/* Título primero y la hora debajo (Edison, 2026-10-19 por la tarde). */}
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography sx={{ fontSize: 14, lineHeight: 1.35, overflowWrap: 'anywhere', color: 'text.primary' }}>
            {tituloAgenda(e.titulo)}{propuesto(e) && <>{' '}<EtiquetaPorConfirmar /></>}
          </Typography>
          {/* Columnas fijas (Edison, 2026-10-19: «alineadas en la misma columna sin moverse»): la hora,
              la marca de cruce (si algún evento de la lista la lleva) y el lugar; nada se parte. */}
          <Typography variant="caption" component="div" sx={{ display: 'grid', gridTemplateColumns: columnaCruce ? '88px 46px minmax(0, 1fr)' : '88px minmax(0, 1fr)', columnGap: 0.75, alignItems: 'start', lineHeight: 1.3, mt: 0.15, color: 'text.secondary' }}>
            <Box component="span" sx={{ fontWeight: 700, whiteSpace: 'nowrap', color: propuesto(e) ? PALETA.textoSecundario : color }}>{e.todo_el_dia ? 'Todo el día' : `${horaDe(e.inicio)}${e.fin ? `–${horaDe(e.fin)}` : ''}`}</Box>
            {columnaCruce && <Box component="span">{e.choque && <MarcaCruce />}</Box>}
            <Box component="span" sx={{ overflowWrap: 'anywhere' }}>{e.lugar}</Box>
          </Typography>
        </Box>
      </ButtonBase>
    )
  }
  return (
    <ButtonBase
      onClick={(ev) => { ev.stopPropagation(); alAbrir() }}
      title={`${e.todo_el_dia ? 'Todo el día' : `${horaDe(e.inicio)}${e.fin ? `–${horaDe(e.fin)}` : ''}`} · ${e.titulo}${e.lugar ? ` · ${e.lugar}` : ''}${propuesto(e) ? POR_CONFIRMAR : ''}`}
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
      title={`${e.titulo}${e.lugar ? ` · ${e.lugar}` : ''}${propuesto(e) ? POR_CONFIRMAR : ''}`}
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

function Mes({ fecha, eventos, tareas, feriados, alAbrirEvento, alAbrirTarea, alNuevo, alIrADia }: Omit<Props, 'vista'>) {
  const tema = useTheme()
  const celular = useMediaQuery(tema.breakpoints.down('sm'))
  const hoy = isoDia(new Date())
  const dias = cuadriculaMes(fecha)
  const mes = fecha.getMonth()
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden', bgcolor: 'background.paper' }}>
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
              const max = Math.max(1, (fs?.length ? 2 : 3) - renglones)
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
function Columnas({ dias, eventos, tareas, feriados, alAbrirEvento, alAbrirTarea, alNuevo, alIrADia, alMover }: Omit<Props, 'vista' | 'fecha'> & { dias: Date[] }) {
  const hoy = isoDia(new Date())
  const horas = Array.from({ length: HORA_FIN - HORA_INI }, (_, i) => HORA_INI + i)
  const ahora = new Date()
  const minutoAhora = ahora.getHours() * 60 + ahora.getMinutes() - HORA_INI * 60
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
  const tomar = (ev: PointerEventReact<HTMLElement>, e: EventoAgenda, columna: number) => {
    if (!alMover || !sePuedeMover(e) || ev.button !== 0 || ev.pointerType === 'touch' || arrastre?.guardando) return
    const ancho = ev.currentTarget.parentElement?.getBoundingClientRect().width ?? 0
    ev.currentTarget.setPointerCapture(ev.pointerId)
    setArrastre({ clave: e.clave ?? String(e.id), x: ev.clientX, y: ev.clientY, ancho, columna, activo: false, dias: 0, minutos: 0, guardando: false })
  }
  const correr = (ev: PointerEventReact<HTMLElement>) => {
    if (!arrastre || arrastre.guardando) return
    const dx = ev.clientX - arrastre.x
    const dy = ev.clientY - arrastre.y
    if (!arrastre.activo && Math.hypot(dx, dy) < 6) return
    const d = arrastre.ancho ? Math.round(dx / arrastre.ancho) : 0
    const diasCorridos = Math.max(-arrastre.columna, Math.min(dias.length - 1 - arrastre.columna, d))
    const minutos = Math.round(((dy / ALTO_HORA) * 60) / PASO_ARRASTRE) * PASO_ARRASTRE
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
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden', bgcolor: 'background.paper' }}>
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
          <Box sx={{ overflowY: 'hidden', scrollbarGutter: 'stable', display: 'grid', gridTemplateColumns: `44px repeat(${dias.length}, minmax(0, 1fr))`, gridTemplateRows: `auto ${renglones ? `repeat(${renglones}, ${ALTO_BARRA}px)` : ''} 4px auto`, borderBottom: '1px solid', borderColor: 'divider' }}>
            {isos.map((iso, i) => (
              <Box key={`linea-${iso}`} sx={{ gridColumn: i + 2, gridRow: '1 / -1', borderLeft: '1px solid', borderColor: 'divider' }} />
            ))}
            {dias.map((d, i) => {
              const iso = isos[i]
              return (
                <Box key={iso} sx={{ gridColumn: i + 2, gridRow: 1, p: 0.5, pb: 0.25, minWidth: 0 }}>
                  <ButtonBase onClick={() => alIrADia(iso)} sx={{ display: 'flex', gap: 0.5, alignItems: 'baseline', mb: 0.25, borderRadius: 1, px: 0.5 }}>
                    <Typography variant="caption" sx={{ textTransform: 'uppercase', color: 'text.secondary', fontSize: 11 }}>{DIAS_CORTOS[(d.getDay() + 6) % 7]}</Typography>
                    <Typography sx={{ fontWeight: 700, fontSize: 16, color: iso === hoy ? 'primary.main' : esFeriado(feriados?.[iso]) ? PALETA.error : 'text.primary' }}>{d.getDate()}</Typography>
                  </ButtonBase>
                  <NombresFeriado fs={feriados?.[iso]} />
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
      <Box sx={{ maxHeight: { xs: '62dvh', md: '68dvh' }, overflowY: 'auto', scrollbarGutter: 'stable' }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: `44px repeat(${dias.length}, minmax(0, 1fr))`, position: 'relative' }}>
          <Box>
            {horas.map((h) => (
              <Box key={h} sx={{ height: ALTO_HORA, textAlign: 'right', pr: 0.75, fontSize: 12, color: 'text.secondary', transform: 'translateY(-7px)' }}>
                {h > HORA_INI ? `${String(h).padStart(2, '0')}:00` : ''}
              </Box>
            ))}
          </Box>
          {dias.map((d, columna) => {
            const iso = isoDia(d)
            // Los de varios días ya están arriba como barra.
            const conHora = eventosDelDia(eventos, iso).filter((e) => !esDeFranja(e))
            return (
              <Box key={iso} sx={{ position: 'relative', borderLeft: '1px solid', borderColor: 'divider', bgcolor: iso === hoy ? 'rgba(29,29,31,0.025)' : 'transparent' }}>
                {horas.map((h) => (
                  <Box
                    key={h}
                    onPointerDown={(p) => { toqueCelda.current = p.button === 0 ? { x: p.clientX, y: p.clientY } : null }}
                    onPointerUp={(p) => {
                      const desde = toqueCelda.current
                      toqueCelda.current = null
                      if (esToque(desde, { x: p.clientX, y: p.clientY })) alNuevo(iso, `${String(h).padStart(2, '0')}:00`)
                    }}
                    onPointerCancel={() => { toqueCelda.current = null }}
                    sx={{ height: ALTO_HORA, borderTop: '1px solid', borderColor: PALETA.borde, cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}
                    title={`Agendar el ${tituloDia(d)} a las ${h}:00`}
                  />
                ))}
                {iso === hoy && minutoAhora > 0 && minutoAhora < (HORA_FIN - HORA_INI) * 60 && (
                  <Box sx={{ position: 'absolute', left: 0, right: 0, top: minAPx(minutoAhora), height: 2, bgcolor: PALETA.error, zIndex: 2, pointerEvents: 'none' }} />
                )}
                {carriles(conHora).map(({ ev, carril, de, ancho }) => {
                  const { desde, alto } = posicionEnDia(ev.inicio, ev.fin, iso, HORA_INI, HORA_FIN)
                  // El título va primero y la hora DEBAJO, con el bloque centrado (Edison, 2026-10-19 por la
                  // tarde: «las tarjetas centradas y la hora abajo; solo pedía que la hora aparezca en el
                  // celular»); el título toma las líneas que quedan; cada línea mide unos 16 px (13 px de letra desde el
                  // 2026-11-13: los 11 y 12 no se leían en el celular).
                  const altoPx = Math.max(18, minAPx(alto) - 2)
                  const lineasTotales = Math.max(1, Math.floor((altoPx - 7) / 16))
                  // Hora en su línea (sola, para que quepa en una columna angosta), el lugar en la suya si hay
                  // sitio, y el título con las líneas que quedan.
                  const conHora = lineasTotales >= 2
                  // Lo que antes decía solo el globo (2026-11-13): el lugar, si está por confirmar y si coincide con otro
                  // evento, escrito y tenue; sin nada de eso, el tipo. Lo demás, en el diálogo que abre el toque.
                  const detalle = [ev.lugar, ev.choque ? 'coincide con otro' : ''].filter(Boolean).join(' · ') || (NOMBRE_TIPO[ev.tipo] ?? '')
                  // Lo por confirmar lo dice en su línea, arriba; en un bloque bajo, junto a la hora o al título.
                  const pend = propuesto(ev)
                  const etiquetaArriba = pend && lineasTotales >= 3
                  const libres = lineasTotales - (etiquetaArriba ? 1 : 0)
                  const conLugar = Boolean(detalle) && libres >= 3
                  // Sin letras ocultas (2026-11-16): en un bloque alto, el lugar toma hasta dos líneas («Sala de sesiones
                  // Miguel Grau…» se cortaba en una aunque sobraba espacio).
                  const lineasLugar = conLugar ? (libres >= 6 ? 2 : 1) : 0
                  const lineas = Math.max(1, libres - (conHora ? 1 : 0) - lineasLugar)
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
                    <Tooltip key={ev.clave ?? ev.id} title={corrida ? '' : `${NOMBRE_TIPO[ev.tipo] ?? ev.tipo}${ev.lugar ? ` · ${ev.lugar}` : ''}${ev.choque ? ' · coincide con otro evento' : ''}${propuesto(ev) ? POR_CONFIRMAR : ''}${movible ? ' · arrástrelo para cambiar la hora o el día' : ''}`}>
                      <ButtonBase
                        onClick={() => { if (recienSoltada.current) { recienSoltada.current = false; return } alAbrirEvento(ev) }}
                        onPointerDown={(p) => tomar(p, ev, columna)}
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
                          textDecoration: tachado(ev) ? 'line-through' : 'none', opacity: tachado(ev) ? 0.6 : 1,
                          ...(movible ? { cursor: 'grab', userSelect: 'none' } : {}),
                          // La tarjeta sigue al puntero de cuarto en cuarto de hora y de columna en columna.
                          ...(corrida ? {
                            transform: `translate(${corrida.dias * corrida.ancho}px, ${minAPx(corrida.minutos)}px)`,
                            cursor: corrida.guardando ? 'progress' : 'grabbing', opacity: corrida.guardando ? 0.7 : 0.92,
                            boxShadow: `0 6px 18px rgba(0,0,0,0.18), 0 0 0 1px ${color}`,
                          } : {}),
                        }}
                      >
                        {/* El cruce: un punto arena en la esquina del bloque (2026-10-19), fuera del título y de la hora. */}
                        {ev.choque && <MarcaCruce forma="esquina" />}
                        {etiquetaArriba && <Box sx={{ mb: 0.25, lineHeight: 0, flexShrink: 0 }}><EtiquetaPorConfirmar parte /></Box>}
                        <Typography sx={{ fontSize: 13, fontWeight: 600, lineHeight: 1.25, display: 'flex', alignItems: 'flex-start', gap: 0.25,
                          // En un bloque de una línea manda el título: la etiqueta se ve si cabe a su lado (si no, lo dice el contorno).
                          ...(pend && !conHora ? { flexWrap: 'wrap', height: 16, overflow: 'hidden', columnGap: 0.75, pr: ev.choque ? 1 : 0 } : {}) }}>
                          {ev.recurrencia && <RepeatIcon sx={{ fontSize: 12, color: 'text.secondary', mt: '2px' }} />}
                          <Box component="span" sx={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: lineas, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere', pr: ev.choque ? 1 : 0 }}>{tituloAgenda(ev.titulo)}</Box>
                          {pend && !conHora && <EtiquetaPorConfirmar />}
                        </Typography>
                        {(conHora || corrida) && (
                          <Typography component="div" sx={{ fontSize: 12, fontWeight: 600, color: pend ? PALETA.textoSecundario : color, lineHeight: 1.3, letterSpacing: -0.2, mt: 0.2, overflowWrap: 'anywhere', ...(pend && !etiquetaArriba ? { display: 'flex', gap: 0.5, whiteSpace: 'nowrap' } : {}) }}>
                            {pend && !etiquetaArriba && <EtiquetaPorConfirmar />}{pend && !etiquetaArriba && !corrida && dias.length > 3 ? horaDe(ev.inicio) : textoHora}
                          </Typography>
                        )}
                        {conLugar && <Typography sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.3, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: lineasLugar, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }}>{detalle}</Typography>}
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
  )
}

/** La semana como lista por día (celular). */
function ListaSemana({ dias, eventos, tareas, feriados, alAbrirEvento, alAbrirTarea, alNuevo }: Omit<Props, 'vista' | 'fecha' | 'alIrADia'> & { dias: Date[] }) {
  const hoy = isoDia(new Date())
  // La columna del cruce se reserva en toda la lista si algún evento la necesita: así no se mueve.
  const hayCruce = eventos.some((e) => e.choque)
  return (
    <Box sx={{ display: 'grid', gap: 1.25, bgcolor: 'background.paper', borderRadius: 3, border: '1px solid', borderColor: PALETA.borde, p: 1.25 }}>
      {dias.map((d) => {
        const iso = isoDia(d)
        const ev = eventosDelDia(eventos, iso)
        const ts = tareas.filter((t) => t.vence_fecha === iso)
        return (
          // Cada día es un encabezado y sus filas, sin caja (2026-10-19); «+» agenda ese día.
          <Box key={iso} sx={{ pb: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 0.5, mb: 0.25 }}>
              <Typography sx={{ fontWeight: 700, fontSize: 16, flex: 1, '&::first-letter': { textTransform: 'uppercase' }, color: iso === hoy ? 'primary.main' : esFeriado(feriados?.[iso]) ? PALETA.error : 'text.primary' }}>{tituloDia(d)}</Typography>
              <IconButton size="small" onClick={() => alNuevo(iso)} aria-label={`Agendar el ${tituloDia(d)}`} sx={{ color: 'text.disabled' }}><AddIcon sx={{ fontSize: 18 }} /></IconButton>
            </Box>
            <Box sx={{ px: 0.5 }}><NombresFeriado fs={feriados?.[iso]} /></Box>
            {ev.length + ts.length === 0 && <Typography variant="caption" sx={{ display: 'block', px: 0.5, color: 'text.disabled' }}>Nada agendado</Typography>}
            <Box sx={{ display: 'grid', gap: 0.75 }}>
              {ev.map((e) => <Pastilla key={e.clave ?? e.id} e={e} entera columnaCruce={hayCruce} alAbrir={() => alAbrirEvento(e)} />)}
              {ts.map((t) => <PastillaTarea key={t.id} t={t} conResponsable alAbrir={() => alAbrirTarea(t)} />)}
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
  if (p.vista === 'mes') return <Mes {...p} />
  if (p.vista === 'dia') return <Columnas {...p} dias={[p.fecha]} />
  // «3 días» (2026-10-19): la vista por omisión; en el celular, la misma lista por día que la semana.
  const dias = p.vista === 'tres' ? tresDias(p.fecha) : diasDeLaSemana(p.fecha)
  return celular ? <ListaSemana {...p} dias={dias} /> : <Columnas {...p} dias={dias} />
}
