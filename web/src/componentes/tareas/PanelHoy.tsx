/**
 * HOY: la agenda del día (con sus choques) y las tareas de la persona para hoy, incluidas
 * las vencidas, en un solo vistazo. Es la vista «Hoy» del módulo y, en `compacto`, la
 * tarjeta del Inicio (reemplaza al mensaje nocturno «mañana: …» y a los fijados del chat).
 *
 * `compacto` (2026-11-14, Edison: «llevar esas cajas a la parte derecha y organizarlas»): las dos tarjetas una bajo
 * otra para la columna lateral del Inicio (≈ 360 px), con la tarjeta lateral de Tiqsi (`lateral.tsx`), la misma de la
 * Mesa de Partes (Punku) y las Próximas fechas (Qillqa): la hora en un sello, el título y debajo, tenue, el dato.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import ButtonBase from '@mui/material/ButtonBase'
import Alert from '@mui/material/Alert'
import Skeleton from '@mui/material/Skeleton'
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined'
import ChecklistOutlinedIcon from '@mui/icons-material/ChecklistOutlined'
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { api, PALETA, FICHA, FilaLateral, MasLateral, Sello, TarjetaLateral, VacioLateral } from '@qillqa/tiqsi'
import { useAlCambiar } from './datos'
import { textoCruces } from './organizar'
import { horaDe, tituloDia, desdeIso, isoDia, textoPlazo } from './calendario'
import FilaTarea, { CirculoHecha, useHecha } from './FilaTarea'
import MarcaCruce, { LineaAtencion } from './MarcaCruce'
import { tituloAgenda } from './rotuloAgenda'
import { LineaAhora, TarjetaActividad, useMinutoActual } from './Calendario'
import { cuantoFalta, masDias, rutaDeFecha, RUTA_GESTION, textoMarca, type MarcaGestion } from './gestionPublica'
import { MarcaReservada } from './InterruptorReserva'
import { dondeVaAhora } from './lineaAhora'
import { COLOR_TIPO, puedeEscribir, type Choque, type EventoAgenda, type Tarea } from './tipos'

export interface Hoy {
  fecha: string
  eventos: EventoAgenda[]
  choques: Choque[]
  tareas: Tarea[]
  /** Solicitudes que esperan confirmación (no salen en la agenda del día: 2026-10-18). */
  por_confirmar?: number
}

/** Lo de todo el día primero y después por la hora de inicio (el servidor lo entrega con los cruces por delante). */
const enOrden = (eventos: readonly EventoAgenda[]): EventoAgenda[] =>
  [...eventos].sort((a, b) => Number(b.todo_el_dia) - Number(a.todo_el_dia) || a.inicio.localeCompare(b.inicio))

// 2026-10-06: sin `ruta`, el encabezado no es enlace (en la vista «Hoy» de Tareas
// «Mis tareas de hoy» llevaba a la misma página en la que ya se está).
function Encabezado({ icono, texto, n, ruta }: { icono: React.ReactNode; texto: string; n: number; ruta?: string }) {
  const navegar = useNavigate()
  // 2026-10-19 (Edison: «cuadros, líneas… no aportan nada; limpio, moderno, minimalista»): sin relleno.
  const sx = { display: 'flex', width: '100%', justifyContent: 'flex-start', alignItems: 'center', gap: 1, px: 2, pt: 1.5, pb: 0.75 }
  const interior = (
    <>
      <Box sx={{ color: 'primary.main', display: 'flex' }}>{icono}</Box>
      <Typography sx={{ fontWeight: 700, fontSize: 16, flex: 1, textAlign: 'left', letterSpacing: -0.1 }}>{texto}</Typography>
      <Typography variant="caption" color="text.disabled">{n}</Typography>
      {ruta && <ChevronRightIcon sx={{ color: 'text.disabled', fontSize: 20 }} />}
    </>
  )
  return ruta ? (
    <ButtonBase onClick={() => navegar(ruta)} sx={sx}>{interior}</ButtonBase>
  ) : (
    <Box sx={sx}>{interior}</Box>
  )
}

export default function PanelHoy({ compacto, alAbrirTarea, alAbrirEvento, alLeer }: {
  compacto?: boolean
  alAbrirTarea?: (t: Tarea) => void
  alAbrirEvento?: (e: EventoAgenda) => void
  /** Cada vez que llega el día (2026-12-13): quien lo muestra cuenta en su franja lo que hay. */
  alLeer?: (h: Hoy) => void
}) {
  const navegar = useNavigate()
  const ahora = useMinutoActual()
  const [hoy, setHoy] = useState<Hoy | null>(null)
  const [error, setError] = useState('')
  const avisarLectura = useRef(alLeer)
  avisarLectura.current = alLeer
  const leer = useCallback(() => {
    api<Hoy>('/api/agenda/hoy').then((h) => { setHoy(h); setError(''); avisarLectura.current?.(h) }).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo leer el día.'))
  }, [])
  useEffect(leer, [leer])
  useAlCambiar(leer)

  // Lo que vence en la gestión pública en las tres semanas que siguen (2026-12-21): solo en la vista «Hoy», no en el Inicio.
  const [gestion, setGestion] = useState<MarcaGestion[]>([])
  const dia = hoy?.fecha
  useEffect(() => {
    if (compacto || !dia) return
    api<MarcaGestion[]>(`/api/agenda/gestion-publica/fechas?desde=${dia}&hasta=${masDias(dia, 21)}`).then(setGestion).catch(() => setGestion([]))
  }, [compacto, dia])

  if (error && !hoy) return compacto ? null : <Alert severity="error">{error}</Alert>
  const abrirT = alAbrirTarea ?? ((t: Tarea) => navegar(`/tareas?abrir=${t.id}`))
  // 2026-10-19 (Edison): tocar un evento de hoy abre el DÍA del calendario, no el formulario del evento.
  const abrirE = alAbrirEvento ?? (() => navegar(`/agenda?vista=dia&fecha=${hoy?.fecha ?? ''}`))
  const vencidas = hoy?.tareas.filter((t) => t.vencida).length ?? 0
  const max = compacto ? 5 : 200
  if (compacto) return <Lateral hoy={hoy} max={max} abrirT={abrirT} abrirE={abrirE} />

  return (
    <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '2fr 3fr' } }}>
      <Box sx={{ display: 'grid', gap: 1.5, alignContent: 'start', minWidth: 0 }}>
      <Box sx={{ ...FICHA, overflow: 'hidden', alignSelf: 'start', pb: 0.75 }}>
        <Encabezado icono={<EventNoteOutlinedIcon fontSize="small" />} texto={hoy ? `Agenda de hoy · ${tituloDia(desdeIso(hoy.fecha))}` : 'Agenda de hoy'} n={hoy?.eventos.length ?? 0} ruta="/agenda?vista=dia" />
        {!hoy && <Box sx={{ p: 2 }}><Skeleton /><Skeleton width="60%" /></Box>}
        {/* 2026-10-19 (Edison: «la notificación en amarillo es muy grande»; el triángulo «se ve feo»): una
            línea tenue con punto arena; el detalle, la pastilla «cruce» en cada evento. */}
        {hoy && hoy.choques.length > 0 && (
          <LineaAtencion texto={`${textoCruces(hoy.choques.length)} · decida quién va`} alPulsar={() => navegar(`/agenda?vista=dia&fecha=${hoy.fecha}`)} sx={{ py: 0.4 }} />
        )}
        {hoy && hoy.eventos.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1.5 }}>Nada agendado para hoy.</Typography>}
        {(hoy?.por_confirmar ?? 0) > 0 && (
          <LineaAtencion texto={`${hoy?.por_confirmar} por confirmar`} alPulsar={() => navegar('/agenda?vista=por_confirmar')} sx={{ py: 0.4 }} />
        )}
        {/* Tarjetas, como la agenda del celular, con la línea de la hora que avanza y la barra de lo que está en curso
            (2026-12-15, Edison: «esta sección falta»). En orden: lo de todo el día primero y después por la hora. */}
        {hoy && hoy.eventos.length > 0 && (
          <Box sx={{ display: 'grid', gap: 1, px: 1.5, pt: 0.75, pb: 0.75 }}>
            {(() => {
              const lista = enOrden(hoy.eventos).slice(0, max)
              const linea = hoy.fecha === isoDia(ahora) ? dondeVaAhora(lista, ahora) : -1
              return (
                <>
                  {lista.map((e, n) => (
                    <Box key={e.clave ?? e.id} sx={{ display: 'grid', gap: 1 }}>
                      {n === linea && <LineaAhora ahora={ahora} />}
                      <TarjetaActividad e={e} ahora={linea >= 0 ? ahora : undefined} alAbrir={() => abrirE(e)} />
                    </Box>
                  ))}
                  {linea === lista.length && <LineaAhora ahora={ahora} />}
                </>
              )
            })()}
          </Box>
        )}
      </Box>
      {gestion.length > 0 && hoy && (
        <Box sx={{ ...FICHA, overflow: 'hidden', pb: 0.75 }}>
          <Encabezado icono={<AccountBalanceOutlinedIcon fontSize="small" />} texto="Calendario del Estado" n={gestion.length} ruta={RUTA_GESTION} />
          {gestion.slice(0, 5).map((m) => (
            <ButtonBase key={`${m.clave}:${m.marca}`} onClick={() => navegar(rutaDeFecha(m))} sx={{ width: '100%', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', columnGap: 1.5, alignItems: 'baseline', textAlign: 'left', px: 2, py: 0.75, '&:hover': { bgcolor: 'action.hover' }, '@media (pointer: coarse)': { minHeight: 44 } }}>
              <Typography component="span" sx={{ fontSize: 14, lineHeight: 1.4 }}>{textoMarca(m)}</Typography>
              <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary', whiteSpace: 'nowrap' }}>{cuantoFalta(hoy.fecha, m.fecha)}</Typography>
            </ButtonBase>
          ))}
        </Box>
      )}
      </Box>
      <Box sx={{ ...FICHA, overflow: 'hidden', alignSelf: 'start', pb: 0.75 }}>
        <Encabezado icono={<ChecklistOutlinedIcon fontSize="small" />} texto={vencidas ? `Mis tareas de hoy · ${vencidas} ${vencidas === 1 ? 'vencida' : 'vencidas'}` : 'Mis tareas de hoy'} n={hoy?.tareas.length ?? 0} />
        {!hoy && <Box sx={{ p: 2 }}><Skeleton /><Skeleton width="70%" /></Box>}
        {hoy && hoy.tareas.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1.5 }}>Nada pendiente para hoy.</Typography>}
        {hoy?.tareas.slice(0, max).map((t) => <FilaTarea key={t.id} t={t} alAbrir={() => abrirT(t)} soloLectura={!puedeEscribir()} conResponsable={false} compacta />)}
        {hoy && hoy.tareas.length > max && (
          <ButtonBase onClick={() => navegar('/tareas?ver=hoy')} sx={{ width: '100%', py: 1, color: 'primary.main', fontSize: 14, fontWeight: 600 }}>Ver las {hoy.tareas.length}</ButtonBase>
        )}
      </Box>
    </Box>
  )
}

// ── La columna lateral del Inicio ─────────────────────────────────────────────────────────────────────────────────────
// Las cuatro tarjetas de la columna (Agenda, Mis tareas, Mesa de Partes y Próximas fechas) comparten la pieza de Tiqsi
// (`TarjetaLateral`, `FilaLateral`, `Sello`; 2026-12-24): antes cada módulo repetía las medidas a mano.

/** Lo que dice la línea tenue de una tarea de hoy: la hora si la tiene; si venció, desde cuándo. */
function plazoCorto(t: Tarea, hoy: string): string {
  if (t.vencida && t.vence_fecha && t.vence_fecha < hoy) return `Venció ${textoPlazo(t.vence_fecha, null, hoy)}`
  return t.vence_hora ? `Hoy, ${t.vence_hora}` : 'Hoy'
}

function TareaLateral({ t, dia, alAbrir }: { t: Tarea; dia: string; alAbrir: () => void }) {
  const [hecha, alternar] = useHecha(t)
  const vencida = t.vencida && !hecha
  return (
    <FilaLateral alPulsar={alAbrir} texto={t.titulo} tachado={hecha || t.estado === 'cancelada'}
      detalle={<Box component="span" sx={{ color: vencida ? PALETA.error : 'inherit', fontWeight: vencida ? 600 : 400 }}>{plazoCorto(t, dia)}</Box>}
      antes={<CirculoHecha t={t} hecha={hecha} alternar={alternar} soloLectura={!puedeEscribir()} />} />
  )
}

function Lateral({ hoy, max, abrirT, abrirE }: { hoy: Hoy | null; max: number; abrirT: (t: Tarea) => void; abrirE: (e: EventoAgenda) => void }) {
  const navegar = useNavigate()
  const dia = isoDia(new Date())
  return (
    <Box sx={{ display: 'grid', gap: { xs: 1.5, sm: 2 } }}>
      <TarjetaLateral titulo="Agenda de hoy" n={hoy?.eventos.length ?? 0} alAbrir={() => navegar('/agenda?vista=dia')} ruta="/agenda?vista=dia">
        {!hoy && <Box sx={{ px: 2, pb: 1 }}><Skeleton /><Skeleton width="60%" /></Box>}
        {hoy && hoy.choques.length > 0 && (
          <LineaAtencion texto={`${textoCruces(hoy.choques.length)} · decida quién va`} alPulsar={() => navegar(`/agenda?vista=dia&fecha=${hoy.fecha}`)} sx={{ py: 0.4 }} />
        )}
        {(hoy?.por_confirmar ?? 0) > 0 && (
          <LineaAtencion texto={`${hoy?.por_confirmar} por confirmar`} alPulsar={() => navegar('/agenda?vista=por_confirmar')} sx={{ py: 0.4 }} />
        )}
        {hoy && hoy.eventos.length === 0 && <VacioLateral texto="Nada agendado para hoy." />}
        {hoy?.eventos.slice(0, max).map((e) => {
          const detalle = [e.fin && !e.todo_el_dia ? `hasta ${horaDe(e.fin)}` : '', e.lugar ?? '', e.privado ? 'reservada' : ''].filter(Boolean).join(' · ')
          return (
            <FilaLateral key={e.clave ?? e.id} alPulsar={() => abrirE(e)} texto={tituloAgenda(e.titulo)} titulo={detalle ? `${tituloAgenda(e.titulo)} · ${detalle}` : undefined}
              sello={<Sello arriba={e.todo_el_dia ? 'Día' : horaDe(e.inicio)} color={COLOR_TIPO[e.tipo]} />}
              detalle={detalle || e.choque ? <>{e.privado && <MarcaReservada tamano={12} />}{e.choque && <><MarcaCruce forma="punto" />{' '}</>}{detalle}</> : undefined}
              tachado={e.estado === 'cancelado' || e.estado === 'suspendido'} />
          )
        })}
        {hoy && hoy.eventos.length > max && <MasLateral texto={`Ver los ${hoy.eventos.length}`} alPulsar={() => navegar('/agenda?vista=dia')} />}
      </TarjetaLateral>
      <TarjetaLateral titulo="Mis tareas de hoy" n={hoy?.tareas.length ?? 0} alAbrir={() => navegar('/tareas?ver=hoy')} ruta="/tareas?ver=hoy">
        {!hoy && <Box sx={{ px: 2, pb: 1 }}><Skeleton /><Skeleton width="70%" /></Box>}
        {hoy && hoy.tareas.length === 0 && <VacioLateral texto="Nada pendiente para hoy." />}
        {/* Marcar hecha de un toque, como en Tareas (revisión del 2026-11-14: la versión compacta lo había perdido). */}
        {hoy?.tareas.slice(0, max).map((t) => <TareaLateral key={t.id} t={t} dia={dia} alAbrir={() => abrirT(t)} />)}
        {hoy && hoy.tareas.length > max && <MasLateral texto={`Ver las ${hoy.tareas.length}`} alPulsar={() => navegar('/tareas?ver=hoy')} />}
      </TarjetaLateral>
    </Box>
  )
}
