/**
 * AGENDA (módulo «Tareas y Agenda», 2026-10-06): calendario del despacho en mes, semana y
 * día, al modo de Google Calendar, con las tareas con plazo en su día y los choques de
 * horario a la vista. Se suscribe desde otro calendario (ICS) y se importa un .ics.
 *
 * Lo CONFIRMADO va al calendario (2026-10-18); lo solicitado espera en «Por confirmar»
 * (componentes/tareas/PorConfirmar.tsx), al lado del calendario desde 1200 px y, más angosto,
 * como vista propia (`?vista=por_confirmar`) a la que lleva una franja con el contador. De lo que espera, lo que se
 * pone en el calendario (2026-11-24) se ve en él tenue y con la etiqueta «Por confirmar», según los filtros de la lista,
 * y sale en la imagen; la programación del día, los avisos y el ICS siguen siendo solo lo confirmado.
 *
 * Dirección: `?vista=mes|semana|dia|por_confirmar`, `?fecha=AAAA-MM-DD`, `?abrir=<id>&ocurrencia=…`,
 * `?nuevo=1` (con `&entrada=<id>` de la Bandeja de entrada, o `&vinculo=doc:12&vinculo_texto=…`;
 * con `&prompt=1`, directo a «Pegar actividades»), `?pegar=<id de mensaje>` (del chat: abre
 * «Pegar actividades» con ese texto ya leído).
 * «Agendar» es una entrada doble (fase 9.5): formulario o resultado del prompt; el «Nuevo evento»
 * que abre un clic en el calendario ofrece también pegar el resultado del prompt.
 * 2026-12-13 (el mosaico de Qillqa en cada módulo): la franja de título dice el periodo que se ve y cuánto hay en él, con
 * «Agendar» y las fechas a la derecha; la pieza en tinta es EL DÍA DE HOY (`HoyEnTinta`): al lado del calendario desde
 * 1200 px, con sus actividades, y más angosto como una franja baja encima; la rejilla va en una ficha de radio grande.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import Alert from '@mui/material/Alert'
import LinearProgress from '@mui/material/LinearProgress'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import AddIcon from '@mui/icons-material/Add'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { api, Marco, BarraModulo, PALETA, ElegirEntrada, hay, BotonRedondo, Cuenta, FranjaTitulo, TINTA, entrada, BotonRecoger, PestanaPanel, usePanelRecogido, type ParteContexto } from '@qillqa/tiqsi'
import OpenInFullIcon from '@mui/icons-material/OpenInFull'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import ZoomInIcon from '@mui/icons-material/ZoomIn'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import ListItemText from '@mui/material/ListItemText'
import { MODOS_TARJETA, modoDe, modoVivo, type ModoTarjeta } from '../componentes/tareas/tarjetaModo'
import ZoomOutIcon from '@mui/icons-material/ZoomOut'
import UnfoldLessIcon from '@mui/icons-material/UnfoldLess'
import UnfoldMoreIcon from '@mui/icons-material/UnfoldMore'
import Calendario, { type VistaCalendario } from '../componentes/tareas/Calendario'
import DialogoEvento from '../componentes/tareas/DialogoEvento'
import { copiarCalendario, descargarCalendario } from '../componentes/tareas/calendarioImagen'
import TarjetaEvento, { claveDe } from '../componentes/tareas/TarjetaEvento'
import DialogoTarea from '../componentes/tareas/DialogoTarea'
import DialogoImportar from '../componentes/tareas/DialogoImportar'
import DialogoSuscripcion from '../componentes/tareas/DialogoSuscripcion'
import DialogoPegarAgenda from '../componentes/tareas/DialogoPegarAgenda'
import NavegarDias from '../componentes/tareas/NavegarDias'
import { fechaDe, moverFecha, rangoDe, tituloDe } from '../componentes/tareas/rangoDias'
import PorConfirmar, { useSolicitudes } from '../componentes/tareas/PorConfirmar'
import type { Hoy } from '../componentes/tareas/PanelHoy'
import { SIN_FILTROS, puestos, type Filtros } from '../componentes/tareas/filtrosPorConfirmar'
import { propuestasVisibles } from '../componentes/tareas/solicitudesEnCalendario'
import OrdinariasEnSemana from '../componentes/tareas/OrdinariasEnSemana'
import type { MarcaGestion } from '../componentes/tareas/gestionPublica'
import DialogoLegislatura from '../componentes/tareas/DialogoLegislatura'
import { textoCruces } from '../componentes/tareas/organizar'
import { tituloAgenda } from '../componentes/tareas/rotuloAgenda'
import { LineaAtencion } from '../componentes/tareas/MarcaCruce'
import { avisoBreve, textoDeMensaje, distritos as traerDistritos, type Distrito } from '../componentes/tareas/apoyo'
import { mensajeError, recordarTareas, useAlCambiar, useCambioSolicitudes, useLecturaNueva, useOpcionesAgenda, vinculoDeEntrada, viva } from '../componentes/tareas/datos'
import { diasEntre, horaDe, isoDia, tituloDia } from '../componentes/tareas/calendario'
import { COLOR_TIPO, FONDO_TIPO, NOMBRE_TIPO, type Choque, type EventoAgenda, type Feriado, type Tarea, type Vinculo } from '../componentes/tareas/tipos'

const VISTAS: VistaCalendario[] = ['mes', 'semana', 'tres', 'dia']

/** Los tamaños del calendario, del más chico al más grande. */
const ZOOMS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25]
const VISTAS_MENU: [VistaCalendario, string][] = [['mes', 'Mes'], ['semana', 'Semana'], ['tres', '3 días'], ['dia', 'Día']]

const VELO_TINTA = 'rgba(127, 127, 127, .22)'
const FLECHA = <Box component="svg" viewBox="0 0 24 24" aria-hidden sx={{ width: 20, height: 20, fill: 'currentColor' }}><path d="M6 6v2h8.59L5 17.59 6.41 19 16 9.41V18h2V6z" /></Box>

/**
 * EL DÍA DE HOY, la pieza en tinta de la Agenda (2026-12-13): qué día es, cuántas actividades confirmadas tiene y cuáles
 * (las que ya pasaron, tenues), con las tareas de la persona para hoy al pie. `lateral`: la tarjeta alta junto al
 * calendario; si no, una franja baja a todo el ancho con lo que sigue. Lee lo mismo que el «Hoy» del Inicio.
 */
function HoyEnTinta({ lateral, alVerDia, alAbrirEvento, alRecoger }: { lateral: boolean; alVerDia: (fecha: string) => void; alAbrirEvento: (e: EventoAgenda, delDia: EventoAgenda[]) => void; alRecoger?: () => void }) {
  const navegar = useNavigate()
  const [hoy, setHoy] = useState<Hoy | null>(null)
  const leer = useCallback(() => { api<Hoy>('/api/agenda/hoy').then(setHoy).catch(() => { /* sin el día, la tarjeta dice solo la fecha */ }) }, [])
  useEffect(leer, [leer])
  useAlCambiar(leer)
  const ahora = new Date()
  const fecha = hoy?.fecha ?? isoDia(ahora)
  // «domingo 13 de diciembre»: el día de la semana va de rótulo y el resto, en grande.
  const [semana, , , mes] = tituloDia(ahora).split(' ')
  const paso = (e: EventoAgenda) => !e.todo_el_dia && new Date(e.fin ?? e.inicio).getTime() < ahora.getTime()
  const eventos = hoy?.eventos ?? []
  // En la franja baja, solo lo que falta (dos como mucho); en la tarjeta alta, el día entero.
  const lista = lateral ? eventos.slice(0, 7) : eventos.filter((e) => !paso(e)).slice(0, 2)
  const resto = eventos.length - lista.length
  const vencidas = hoy?.tareas.filter((t) => t.vencida).length ?? 0
  const filaEvento = (e: EventoAgenda) => (
    <ButtonBase key={e.clave ?? e.id} onClick={() => alAbrirEvento(e, eventos)} title={e.lugar ? `${tituloAgenda(e.titulo)} · ${e.lugar}` : tituloAgenda(e.titulo)}
      sx={{ display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr)', columnGap: 1.25, alignItems: 'start', textAlign: 'left', width: '100%', minHeight: 32, px: 1, py: 0.6, mx: -1, borderRadius: '10px', color: 'inherit',
        opacity: paso(e) ? 0.55 : 1, '&:hover': { bgcolor: VELO_TINTA }, '@media (pointer: coarse)': { minHeight: 44 } }}>
      <Box component="span" sx={{ fontSize: 13, fontWeight: 600, lineHeight: 1.4, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{e.todo_el_dia ? 'Día' : horaDe(e.inicio)}</Box>
      <Box component="span" sx={{ minWidth: 0 }}>
        <Box component="span" sx={{ fontSize: 13, lineHeight: 1.4, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: lateral ? 2 : 1, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere', textDecoration: e.estado === 'cancelado' || e.estado === 'suspendido' ? 'line-through' : 'none' }}>{tituloAgenda(e.titulo)}</Box>
        {lateral && e.lugar && <Box component="span" sx={{ display: 'block', fontSize: 12, lineHeight: 1.35, opacity: 0.72, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.lugar}</Box>}
      </Box>
    </ButtonBase>
  )
  const cifras = (
    <Typography component="p" sx={{ m: 0, fontSize: 13, lineHeight: 1.45, opacity: 0.72 }}>
      {!hoy ? 'Leyendo el día…' : eventos.length === 0 ? 'Nada agendado para hoy' : <><Cuenta n={eventos.length} /> {eventos.length === 1 ? 'actividad' : 'actividades'}{hoy.choques.length > 0 ? ` · ${textoCruces(hoy.choques.length)}` : ''}</>}
    </Typography>
  )
  const tareasDeHoy = hoy && hoy.tareas.length > 0 && (
    <ButtonBase onClick={() => navegar('/tareas?ver=hoy')} title="Ver mis tareas de hoy"
      sx={{ justifyContent: 'flex-start', textAlign: 'left', minHeight: 32, px: 1, mx: -1, borderRadius: '10px', fontSize: 13, color: 'inherit', '&:hover': { bgcolor: VELO_TINTA }, '@media (pointer: coarse)': { minHeight: 44 } }}>
      <Box component="span" sx={{ fontWeight: 600, mr: 0.5 }}>{hoy.tareas.length}</Box>{hoy.tareas.length === 1 ? 'tarea para hoy' : 'tareas para hoy'}
      {vencidas > 0 && <Box component="span" sx={{ opacity: 0.72 }}>{` · ${vencidas} ${vencidas === 1 ? 'vencida' : 'vencidas'}`}</Box>}
    </ButtonBase>
  )
  const cabeza = (
    <Box sx={{ minWidth: 0 }}>
      <Typography component="p" sx={{ m: 0, fontSize: 12, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', opacity: 0.72 }}>Hoy · {semana}</Typography>
      <Typography component="h3" sx={{ m: 0, mt: 0.25, fontSize: lateral ? 30 : { xs: 24, sm: 28 }, fontWeight: 600, lineHeight: 1.1, letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>
        {ahora.getDate()} <Box component="span" sx={{ fontSize: '0.55em', fontWeight: 500, letterSpacing: '-0.01em', opacity: 0.72 }}>de {mes}</Box>
      </Typography>
    </Box>
  )
  const verDia = <BotonRedondo titulo="Ver el día de hoy" alPulsar={() => alVerDia(fecha)} relleno sobreTinta tamano={lateral ? 40 : 36}>{FLECHA}</BotonRedondo>
  if (lateral) {
    return (
      <Box component="section" aria-label="Hoy" sx={{ ...TINTA, p: 2.5, display: 'grid', gap: 1.25, ...entrada(1) }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>{cabeza}</Box>{verDia}
          {/* Sin la lista de por confirmar debajo, la columna se recoge desde aquí. */}
          {alRecoger && <BotonRecoger lado="derecha" rotulo="Ocultar el panel de hoy y por confirmar" alPulsar={alRecoger} sx={{ color: 'inherit', opacity: 0.72, mr: -1, mt: 0.5 }} />}
        </Box>
        {cifras}
        {lista.length > 0 && <Box sx={{ display: 'grid', gap: 0.25 }}>{lista.map(filaEvento)}</Box>}
        {resto > 0 && <Typography sx={{ fontSize: 12, opacity: 0.72 }}>y {resto} más</Typography>}
        {tareasDeHoy && <Box sx={{ display: 'grid', borderTop: '1px solid', borderColor: 'rgba(127, 127, 127, .35)', pt: 0.75 }}>{tareasDeHoy}</Box>}
      </Box>
    )
  }
  return (
    <Box component="section" aria-label="Hoy"
      sx={{ ...TINTA, borderRadius: '20px', px: 2, py: 1.5, mb: 1.5, display: 'grid', columnGap: 2.5, rowGap: 0.75, alignItems: 'center', gridTemplateColumns: { xs: 'minmax(0, 1fr) auto', sm: 'auto minmax(0, 1fr) auto' }, ...entrada(1) }}>
      {cabeza}
      <Box sx={{ order: { xs: 3, sm: 0 }, gridColumn: { xs: '1 / -1', sm: 'auto' }, minWidth: 0, display: 'grid', gap: 0.25 }}>
        {cifras}
        {lista.map(filaEvento)}
        {tareasDeHoy}
      </Box>
      {verDia}
    </Box>
  )
}

export default function Agenda() {
  const [consulta, setConsulta] = useSearchParams()
  const op = useOpcionesAgenda()
  const ancho = useMediaQuery(useTheme().breakpoints.up('lg'))
  // Más angosto que 1200 px la lista es una vista propia; en escritorio va al lado del calendario.
  const enLista = consulta.get('vista') === 'por_confirmar' && !ancho
  const [cuantasEsperan, setCuantasEsperan] = useState(0)
  // Lo por confirmar y sus filtros son de la página: los comparten la lista y el calendario (2026-11-24).
  const { eventos: solicitudes, error: errorSolicitudes } = useSolicitudes()
  const porConfirmar = solicitudes ? solicitudes.length : cuantasEsperan
  const [filtros, setFiltros] = useState<Filtros>(SIN_FILTROS)
  // Junto al calendario la COLUMNA entera (el día de hoy y lo por confirmar) se recoge (2026-12-11, «opción para ocultar
  // esto»; 2026-12-16, Edison: «el uno no está aplicando para la dos»: recoger solo la lista dejaba la tarjeta de hoy y el
  // calendario igual de angosto). Se recuerda; quien ya había ocultado la lista la encuentra recogida.
  const [ladoOculto, , ocultarLado] = usePanelRecogido('agenda_lateral', (() => { try { return localStorage.getItem('qillqa_agenda_por_confirmar') === 'oculta' } catch { return false } })())
  const conLado = ancho && !ladoOculto
  const alLado = conLado && porConfirmar > 0
  const [completas, setCompletas] = useState(() => { try { return localStorage.getItem('qillqa_agenda_tarjetas') !== 'compactas' } catch { return true } })
  const ponerCompletas = (v: boolean) => { setCompletas(v); try { localStorage.setItem('qillqa_agenda_tarjetas', v ? 'completas' : 'compactas') } catch { /* sin almacenamiento */ } }
  // El tamaño del calendario (2026-12-13, Edison, con la semana en un cuarto de la vista dividida: «opción de zoom solo
  // para calendario, así reducimos el tamaño de letra y elementos»). Se recuerda por separado donde hay poco ancho (un
  // panel) y donde hay mucho; en lo angosto nace al 80 %.
  const conZoom = useMediaQuery('(min-width:600px)')
  const claveZoom = window.innerWidth < 1100 ? 'qillqa_agenda_zoom_angosto' : 'qillqa_agenda_zoom'
  const [zoom, setZoom] = useState(() => {
    try { const v = Number(localStorage.getItem(claveZoom)); if (ZOOMS.includes(v)) return v } catch { /* sin almacenamiento */ }
    return window.innerWidth < 1100 ? 0.8 : 1
  })
  const ponerZoom = (v: number) => { setZoom(v); try { localStorage.setItem(claveZoom, String(v)) } catch { /* sin almacenamiento */ } }
  // Qué cuenta la línea tenue de cada tarjeta (2026-12-13, tarjetaModo.ts): se elige en la barra y se recuerda en el equipo.
  const [modoTarjeta, setModoTarjeta] = useState<ModoTarjeta>(() => { try { return modoDe(localStorage.getItem('qillqa_agenda_tarjeta_modo')) } catch { return 'lugar' } })
  const [anclaModo, setAnclaModo] = useState<HTMLElement | null>(null)
  const ponerModo = (m: ModoTarjeta) => { setAnclaModo(null); setModoTarjeta(m); try { localStorage.setItem('qillqa_agenda_tarjeta_modo', m) } catch { /* sin almacenamiento */ } }
  const pasoZoom = (d: number) => { const i = ZOOMS.indexOf(zoom) + d; if (i >= 0 && i < ZOOMS.length) ponerZoom(ZOOMS[i]) }
  // SOLO EL CALENDARIO, EN UNA VENTANA FLOTANTE (2026-12-16, Edison: «visualizar en modo Zen Browser, solo ver el
  // calendario»; y luego: «me refería a una ventana flotante, no a una pantalla completa»): la rejilla en el vistazo de
  // Zen de Tiqsi (`ventanaZen`, del tema): grande, encima de la página atenuada, con las fechas, las vistas y el zoom en
  // su barra; se cierra con la X, con Esc o con un clic fuera. Una tarjeta abierta desde la rejilla va encima de ella.
  const [solo, setSolo] = useState(false)
  const vista: VistaCalendario = VISTAS.includes(consulta.get('vista') as VistaCalendario) ? (consulta.get('vista') as VistaCalendario) : 'tres'
  const fecha = useMemo(() => fechaDe(consulta.get('fecha')), [consulta])
  const [eventos, setEventos] = useState<EventoAgenda[]>([])
  const [propuestas, setPropuestas] = useState<EventoAgenda[]>([])
  const [choques, setChoques] = useState<Choque[]>([])
  // Las ordinarias que no van por la Semana de representación (2026-10-31) y si la regla rige.
  const [omitidas, setOmitidas] = useState<EventoAgenda[]>([])
  const [omitirEnSr, setOmitirEnSr] = useState(true)
  // Y las del receso parlamentario (2026-12-21), con sus fechas en «Legislatura y receso».
  const [omitirEnReceso, setOmitirEnReceso] = useState(true)
  const [verLegislatura, setVerLegislatura] = useState(false)
  const [tareas, setTareas] = useState<Tarea[]>([])
  const [feriados, setFeriados] = useState<Record<string, Feriado[]>>({})
  // Las fechas de la gestión pública (2026-12-21): tenues bajo el número del día. No van en la imagen ni en los avisos.
  const [gestion, setGestion] = useState<Record<string, MarcaGestion[]>>({})
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [abierto, setAbierto] = useState<{ id: number; ocurrencia?: string | null } | null>(null)
  // La tarjeta rápida (2026-10-19): tocar un evento la abre; el formulario, desde ella.
  const [tarjeta, setTarjeta] = useState<string | null>(null)
  const [pegar, setPegar] = useState(false)
  const [textoPegar, setTextoPegar] = useState('')
  const [vinculosPegar, setVinculosPegar] = useState<string[]>([])
  const [anclaNuevo, setAnclaNuevo] = useState<HTMLElement | null>(null)
  const [nuevo, setNuevo] = useState<{ fecha?: string; hora?: string; vinculos?: Vinculo[]; titulo?: string } | null>(null)
  // Sin «formulario o prompt» en el anfitrión (sola), la elección es el formulario.
  const agendar = (ancla: HTMLElement) =>
    hay('ElegirEntrada') ? setAnclaNuevo(ancla) : setNuevo({ fecha: vista === 'dia' ? isoDia(fecha) : isoDia(new Date()) })
  const [tarea, setTarea] = useState<number | null>(null)
  const [importar, setImportar] = useState(false)
  const [suscribir, setSuscribir] = useState(false)
  const soloLectura = op ? !op.puede_escribir : false
  // El interruptor del despacho (2026-12-14): muestra en el calendario, para todo el equipo, lo que está reservado, SIN
  // publicarlo ni avisar a Telegram. Lo prende o apaga quien puede escribir; su estado vive en el servidor (`opciones`).
  const [reservadasVisibles, setReservadasVisibles] = useState(false)
  // La API vieja no trae el campo (undefined): hasta que se reinicie no se ofrece el interruptor, para no dejar un ítem
  // que daría 404 entre publicar la web y reiniciar la API.
  const soportaReservadas = op ? op.reservadas_visibles !== undefined : false
  const leerRef = useRef<((o?: { silencioso?: boolean; fresca?: boolean }) => Promise<void>) | null>(null)
  useEffect(() => { if (op) setReservadasVisibles(Boolean(op.reservadas_visibles)) }, [op])
  const cambiarReservadasVisibles = useCallback(async () => {
    const activo = !reservadasVisibles
    setReservadasVisibles(activo)  // la UI reacciona ya; si el servidor falla, se revierte
    try {
      await api('/api/agenda/reservadas-visibles', { method: 'PUT', body: JSON.stringify({ activo }) })
      avisoBreve(activo
        ? 'Las actividades reservadas ahora las ve todo el equipo en el calendario. No se publican ni se avisa a Telegram.'
        : 'Las actividades reservadas vuelven a verse solo tú (y su responsable).')
      await leerRef.current?.({ fresca: true })
    } catch (x) {
      setReservadasVisibles(!activo)
      setError(mensajeError(x))
    }
  }, [reservadasVisibles])

  const [desde, hasta] = useMemo(() => rangoDe(vista, fecha, true), [vista, fecha])

  // Los distritos se piden una vez (para los aniversarios de cada vista).
  const distritos = useRef<Distrito[] | null>(null)
  // `silencioso` (al volver a la app): relee sin la barra de carga.
  const turno = useRef(0)
  const leer = useCallback(async (opciones?: { silencioso?: boolean; fresca?: boolean }) => {
    const mio = ++turno.current
    if (opciones?.silencioso !== true) setCargando(true)
    try {
      const [ev, ts, fs, gs, ds] = await Promise.all([
        api<{ eventos: EventoAgenda[]; choques: Choque[]; propuestas?: EventoAgenda[]; por_confirmar?: number; omitidas?: EventoAgenda[]; ordinarias_en_sr?: { omitir: boolean }; ordinarias_en_receso?: { omitir: boolean } }>(`/api/agenda/eventos?desde=${desde}&hasta=${hasta}`, opciones?.fresca ? viva() : undefined),
        api<{ tareas: Tarea[] }>('/api/tareas?vista=mias'),
        api<Feriado[]>(`/api/agenda/feriados?desde=${desde}&hasta=${hasta}`).catch(() => [] as Feriado[]),
        api<MarcaGestion[]>(`/api/agenda/gestion-publica/fechas?desde=${desde}&hasta=${hasta}`).catch(() => [] as MarcaGestion[]),
        distritos.current ?? traerDistritos(),
      ])
      if (mio !== turno.current) return  // llegó después de una lectura más nueva
      recordarTareas(ts.tareas)
      if (!distritos.current && ds.length) distritos.current = ds
      const porDia: Record<string, Feriado[]> = {}
      fs.forEach((f) => (porDia[f.fecha] ??= []).push(f))
      // Aniversarios de creación de los distritos (2026-10-08): discretos, como las fechas
      // cívicas, bajo el número del día.
      for (const iso of diasEntre(desde, hasta)) {
        const [, m, d] = iso.split('-').map(Number)
        ds.filter((x) => x.mes === m && x.dia === d).forEach((x) =>
          (porDia[iso] ??= []).push({ fecha: iso, nombre: `Aniv. ${x.distrito}`, tipo: 'civica' }))
      }
      setFeriados(porDia)
      const deGestion: Record<string, MarcaGestion[]> = {}
      gs.forEach((m) => (deGestion[m.fecha] ??= []).push(m))
      setGestion(deGestion)
      setEventos(ev.eventos)
      setChoques(ev.choques)
      setOmitidas(ev.omitidas ?? [])
      setOmitirEnSr(ev.ordinarias_en_sr?.omitir ?? true)
      setOmitirEnReceso(ev.ordinarias_en_receso?.omitir ?? true)
      setPropuestas(ev.propuestas ?? [])
      setCuantasEsperan(ev.por_confirmar ?? 0)
      setTareas(ts.tareas.filter((t) => t.vence_fecha && t.vence_fecha >= desde && t.vence_fecha <= hasta))
      setError('')
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setCargando(false)
    }
  }, [desde, hasta])
  useEffect(() => { leerRef.current = leer }, [leer])
  useEffect(() => void leer(), [leer])

  // Arrastrar una tarjeta a otra hora u otro día (2026-11-01): solo la fecha y la hora, por «reprogramar» (lo demás
  // no viaja); con la versión, para no pisar a quien la cambió mientras tanto. Se relee antes de soltar la tarjeta.
  const reprogramarArrastrada = useCallback(async (e: EventoAgenda, inicio: Date, fin: Date | null) => {
    try {
      const r = await api<{ version?: number }>(`/api/agenda/eventos/${e.id}/reprogramar`, {
        method: 'POST',
        body: JSON.stringify({ inicio: inicio.toISOString(), fin: fin?.toISOString() ?? null, todo_el_dia: false, version: e.version }),
      })
      // Un arrastre equivocado se deshace desde el aviso (2026-12-13): vuelve a su fecha y hora de antes.
      avisoBreve(`«${tituloAgenda(e.titulo)}» pasó al ${tituloDia(inicio)}, ${horaDe(inicio.toISOString())}.`, {
        etiqueta: 'Deshacer',
        alHacer: () => void api(`/api/agenda/eventos/${e.id}/reprogramar`, {
          method: 'POST',
          body: JSON.stringify({ inicio: e.inicio, fin: e.fin, todo_el_dia: e.todo_el_dia, version: r?.version ?? e.version + 1 }),
        }).then(() => avisoBreve('Deshecho.'), () => avisoBreve('No se pudo deshacer: alguien la cambió después.')).then(() => leer({ fresca: true })),
      })
      await leer({ fresca: true })
    } catch (x) {
      await leer({ fresca: true })  // la versión vigente (409: otra persona la cambió) y, después, el porqué
      setError(mensajeError(x))
    }
  }, [leer])
  useAlCambiar(useCallback((motivo) => void leer({ silencioso: motivo === 'volver', fresca: true }), [leer]))
  // Los modos que hablan de documentos dependen de otro módulo (un oficio se firma o se envía en Gestión documental, a
  // veces en el panel de al lado): mientras estén puestos, la Agenda relee sola, sin la barra de carga, cada minuto y al
  // volver el foco a esta ventana (como mucho cada 10 s).
  useEffect(() => {
    if (!modoVivo(modoTarjeta)) return
    let ultima = Date.now()
    const releer = (pausa: number) => {
      if (document.visibilityState !== 'visible' || Date.now() - ultima < pausa) return
      ultima = Date.now()
      void leer({ silencioso: true, fresca: true })
    }
    const reloj = window.setInterval(() => releer(55_000), 60_000)
    const alFoco = () => releer(10_000)
    window.addEventListener('focus', alFoco)
    return () => { window.clearInterval(reloj); window.removeEventListener('focus', alFoco) }
  }, [modoTarjeta, leer])
  useLecturaNueva(['/api/agenda/eventos?'], useCallback(() => void leer({ silencioso: true }), [leer]))
  useCambioSolicitudes(useCallback(({ ids, cambio, sale }) => {
    if (sale || cambio?.puesta_en_calendario === false) setPropuestas((l) => l.filter((e) => !ids.includes(e.id)))
  }, []))

  useEffect(() => {
    const abrir = Number(consulta.get('abrir') ?? '')
    if (abrir) setAbierto({ id: abrir, ocurrencia: consulta.get('ocurrencia') })
    if (consulta.get('nuevo') === '1' && consulta.get('prompt') === '1') {
      // Directo al pegado, con el vínculo que traiga (recibido o documento).
      const entrada = Number(consulta.get('entrada') ?? '')
      const vinculo = consulta.get('vinculo')
      setVinculosPegar(entrada ? [`entrada:${entrada}`] : vinculo ? [vinculo] : [])
      setTextoPegar('')
      setPegar(true)
    } else if (consulta.get('nuevo') === '1') {
      const entrada = Number(consulta.get('entrada') ?? '')
      const vinculo = consulta.get('vinculo')
      // Solo el vínculo, que se muestra vigente; el asunto ya no se precarga como título (2026-11-12, «Todo vinculado»).
      if (entrada) void vinculoDeEntrada(entrada).then(({ vinculo: v }) => setNuevo({ vinculos: [v] }))
      else setNuevo(vinculo ? { vinculos: [{ id: vinculo, texto: consulta.get('vinculo_texto') || vinculo }] } : {})
    }
    const mid = Number(consulta.get('pegar') ?? '')
    if (mid) {
      textoDeMensaje(mid)
        .then((t) => { setTextoPegar(t); setPegar(true) })
        .catch(() => { setError('No se pudo traer el mensaje del chat; pegue el texto a mano.'); setPegar(true) })
    }
    if (abrir || consulta.get('nuevo') || consulta.get('pegar')) {
      const p = new URLSearchParams(consulta)
      ;['abrir', 'ocurrencia', 'nuevo', 'entrada', 'vinculo', 'vinculo_texto', 'pegar', 'prompt'].forEach((k) => p.delete(k))
      setConsulta(p, { replace: true })
    }
  }, [consulta, setConsulta])

  const ir = (cambios: Record<string, string>) => {
    const p = new URLSearchParams(consulta)
    Object.entries(cambios).forEach(([k, v]) => p.set(k, v))
    setConsulta(p)
  }
  const mover = (n: number) => ir({ fecha: isoDia(moverFecha(vista, fecha, n)) })
  const titulo = tituloDe(vista, fecha)
  // Lo que se pinta (y sale en la imagen): lo confirmado y, de lo por confirmar puesto en el calendario, lo que pasa los filtros.
  const visibles = useMemo(
    () => [...eventos, ...propuestasVisibles(propuestas, solicitudes, filtros)].sort((a, b) => a.inicio.localeCompare(b.inicio)),
    [eventos, propuestas, solicitudes, filtros])
  const hayPropuestas = visibles.some((e) => e.estado === 'propuesto')
  const imagen = { vista, fecha, titulo, eventos: visibles, feriados }
  const graves = choques.filter((c) => c.gravedad === 'alta')
  // Lo que cuenta la franja: lo confirmado de los días que se ven y las tareas con plazo en ellos (lo que pinta la rejilla).
  const contexto: ParteContexto[] = enLista
    ? [{ n: porConfirmar, texto: 'esperan confirmación', uno: 'espera confirmación', siempre: true }]
    : [
        { n: eventos.length, texto: 'actividades', uno: 'actividad', siempre: !cargando },
        { n: tareas.length, texto: 'tareas con plazo', uno: 'tarea con plazo' },
      ]
  const lineaEspera = (!ancho && (porConfirmar > 0 || enLista)) || (ancho && porConfirmar > 0 && ladoOculto)
  // Una actividad de hoy abre SIEMPRE su tarjeta rápida (2026-12-16): la del calendario si está entre lo que se ve; si se
  // mira otra semana, la misma tarjeta con las actividades del día (antes, el formulario).
  const [tarjetaHoy, setTarjetaHoy] = useState<{ eventos: EventoAgenda[]; clave: string } | null>(null)
  const abrirDeHoy = (e: EventoAgenda, delDia: EventoAgenda[]) => (visibles.some((x) => claveDe(x) === claveDe(e)) ? setTarjeta(claveDe(e)) : setTarjetaHoy({ eventos: delDia, clave: claveDe(e) }))
  const lista = (
    <PorConfirmar alOcultar={ancho ? () => ocultarLado(true) : undefined} solicitudes={solicitudes} errorLectura={errorSolicitudes} filtros={filtros} alFiltrar={setFiltros} soloLectura={soloLectura}
      // Junto al calendario, solo lo de los días que se ven; en el celular la lista es una vista propia, con todo.
      dias={enLista ? undefined : [desde, hasta]} rotuloDias={(titulo.charAt(0).toUpperCase() + titulo.slice(1)).replace(/ de \d{4}$/, '')}
      alAbrir={(e) => setAbierto({ id: e.id })}
      // En el escritorio se queda en la vista que se está usando; desde la lista del celular, al calendario.
      alVerDia={(f) => ir(enLista ? { vista: 'dia', fecha: f } : { fecha: f })} />
  )

  const navegarDias = (
    <NavegarDias vista={vista} vistas={VISTAS_MENU} titulo={titulo} etiqueta="Vista del calendario" sinTitulo
      alMover={mover} alHoy={() => ir({ fecha: isoDia(new Date()) })} alVista={(v) => ir({ vista: v })} />
  )
  // El zoom del calendario: achicar, el tamaño (un toque lo vuelve al 100 %) y agrandar. En el celular la semana es una lista: no lleva.
  const controlesZoom = conZoom && (
    <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
      <Tooltip title="Achicar el calendario"><span><IconButton size="small" aria-label="Achicar el calendario" disabled={zoom === ZOOMS[0]} onClick={() => pasoZoom(-1)}><ZoomOutIcon fontSize="small" /></IconButton></span></Tooltip>
      <Tooltip title="Tamaño del calendario (un toque: 100 %)">
        <ButtonBase onClick={() => ponerZoom(1)} aria-label={`Tamaño del calendario: ${Math.round(zoom * 100)} %`} sx={{ fontSize: 12, color: 'text.secondary', minWidth: 40, height: 28, borderRadius: 1, fontVariantNumeric: 'tabular-nums' }}>{Math.round(zoom * 100)} %</ButtonBase>
      </Tooltip>
      <Tooltip title="Agrandar el calendario"><span><IconButton size="small" aria-label="Agrandar el calendario" disabled={zoom === ZOOMS[ZOOMS.length - 1]} onClick={() => pasoZoom(1)}><ZoomInIcon fontSize="small" /></IconButton></span></Tooltip>
    </Box>
  )
  const calendario = (llenar: boolean) => (
    <Calendario
      vista={vista}
      fecha={fecha}
      eventos={visibles}
      tareas={tareas}
      feriados={feriados}
      gestion={gestion}
      alAbrirEvento={(e) => setTarjeta(claveDe(e))}
      alAbrirTarea={(t) => setTarea(t.id)}
      alNuevo={(f, h) => !soloLectura && setNuevo({ fecha: f, hora: h })}
      alIrADia={(f) => ir({ vista: 'dia', fecha: f })}
      completas={completas}
      zoom={zoom}
      tarjeta={modoTarjeta}
      alMover={soloLectura ? undefined : reprogramarArrastrada}
      llenar={llenar}
    />
  )

  return (
    <Marco
      modulo="tareas"
      titulo="Agenda"
      fondo={PALETA.fondo}
    >
      <Container maxWidth="xl" sx={{ py: { xs: 1.5, sm: 2.5 }, px: { xs: 1.5, sm: 3 } }}>
        {/* La franja de título (2026-12-13): el periodo que se ve y cuánto hay en él; a la derecha, la barra de siempre
            («Agendar», las fechas y las vistas, actualizar y «⋮»). */}
        <FranjaTitulo
          titulo={enLista ? 'Por confirmar' : 'Agenda'}
          nota={enLista ? undefined : <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>{titulo.charAt(0).toUpperCase() + titulo.slice(1)}</Box>}
          contexto={contexto}
          sx={{ mb: 1.5 }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <BarraModulo
              alActualizar={() => leer({ fresca: true })}
              mb={0}
              principal={!soloLectura && (
                <Button variant="contained" startIcon={<AddIcon />} onClick={(e) => agendar(e.currentTarget)}>Agendar</Button>
              )}
              mas={[
                // La vista entera como imagen (2026-11-01): la semana, el mes, los tres días o el día que se está viendo.
                !enLista && { etiqueta: 'Descargar como imagen', icono: <ImageOutlinedIcon fontSize="small" />, alPulsar: () => { descargarCalendario(imagen).catch((x) => setError(mensajeError(x))) } },
                // Lo mismo en PDF (2026-12-21): como documento, el chat no lo comprime y se imprime en una hoja.
                !enLista && { etiqueta: 'Descargar en PDF', icono: <PictureAsPdfOutlinedIcon fontSize="small" />, alPulsar: () => { descargarCalendario(imagen, 'pdf').catch((x) => setError(mensajeError(x))) } },
                !enLista && { etiqueta: 'Copiar como imagen', icono: <ContentCopyIcon fontSize="small" />, alPulsar: () => { copiarCalendario(imagen).then(() => avisoBreve('Imagen copiada: péguela donde quiera enviarla.')).catch((x) => setError(mensajeError(x))) } },
                // El ajuste a mano de las tarjetas con todo su texto (2026-12-13): quien prefiera la semana baja, la tiene.
                !enLista && vista !== 'mes' && { etiqueta: completas ? 'Semana compacta (tarjetas bajas)' : 'Tarjetas con todo el texto', icono: completas ? <UnfoldLessIcon fontSize="small" /> : <UnfoldMoreIcon fontSize="small" />, alPulsar: () => ponerCompletas(!completas) },
                // El interruptor del despacho (2026-12-14): mostrar u ocultar al equipo lo reservado, sin publicarlo.
                !soloLectura && soportaReservadas && { etiqueta: reservadasVisibles ? 'Ocultar las reservadas al equipo' : 'Mostrar las reservadas al equipo', icono: reservadasVisibles ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />, alPulsar: () => { void cambiarReservadasVisibles() } },
                op?.legislatura !== undefined && { etiqueta: 'Legislatura y receso', icono: <AccountBalanceOutlinedIcon fontSize="small" />, alPulsar: () => setVerLegislatura(true) },
                { etiqueta: 'Ver en otro calendario (ICS)', icono: <CalendarMonthOutlinedIcon fontSize="small" />, alPulsar: () => setSuscribir(true) },
                !soloLectura && !hay('ElegirEntrada') && { etiqueta: 'Importar un .ics', icono: <UploadFileOutlinedIcon fontSize="small" />, alPulsar: () => setImportar(true) },
              ]}
            >
              {!enLista && navegarDias}
            </BarraModulo>
          </Box>
        </FranjaTitulo>
        {/* Bajo la franja, más ligera: lo que espera confirmación (o la vuelta al calendario) y cómo se ve la rejilla. */}
        {(lineaEspera || !enLista) && (
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.5, mb: 1 }}>
        {lineaEspera && (
          <ButtonBase
            onClick={() => (ancho ? ocultarLado(false) : ir({ vista: enLista ? 'tres' : 'por_confirmar' }))}
            title={ancho ? 'Mostrar el panel de hoy y por confirmar' : undefined}
            // Una línea, sin caja (2026-10-19): el punto dorado dice «por confirmar».
            sx={{ display: 'flex', flex: '1 1 220px', justifyContent: 'flex-start', alignItems: 'center', gap: 1, px: 0.5, py: 0.5, minHeight: 32, borderRadius: '10px', color: enLista ? 'text.secondary' : 'text.primary', '&:hover': { bgcolor: 'action.hover' } }}
          >
            {enLista ? <ChevronLeftIcon sx={{ fontSize: 20, color: 'text.secondary' }} /> : <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: PALETA.dorado, mx: 0.5 }} />}
            <Typography sx={{ fontSize: 14, fontWeight: 600, textAlign: 'left' }}>
              {enLista ? 'Volver al calendario' : `${porConfirmar} por confirmar${puestos(filtros) ? ' · con filtros' : ''}`}
            </Typography>
            {!enLista && <ChevronRightIcon sx={{ fontSize: 20, color: 'text.secondary' }} />}
          </ButtonBase>
        )}
          <Box sx={{ flex: 1 }} />
          {/* Qué cuentan las tarjetas: el lugar, los documentos y en qué van, lo que falta, las personas o la nota. El mes no lleva esa línea. */}
          {!enLista && vista !== 'mes' && (
            <>
              <Tooltip title="Qué cuenta cada tarjeta del calendario">
                <ButtonBase onClick={(e) => setAnclaModo(e.currentTarget)} aria-haspopup="menu" aria-label={`Las tarjetas muestran: ${MODOS_TARJETA.find((m) => m.id === modoTarjeta)?.nombre}`}
                  sx={{ flexShrink: 0, height: 28, pl: 1, pr: 0.25, gap: 0.25, borderRadius: 1, fontSize: 13, fontFamily: 'inherit', color: 'text.secondary', whiteSpace: 'nowrap', '&:hover': { bgcolor: 'action.hover' } }}>
                  {/* En un panel angosto de la vista dividida solo va el modo: el rótulo partía el título de las fechas. */}
                  {window.innerWidth >= 1100 && <Box component="span" sx={{ mr: 0.5 }}>Tarjetas:</Box>}
                  <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>{MODOS_TARJETA.find((m) => m.id === modoTarjeta)?.nombre}</Box>
                  <KeyboardArrowDownIcon sx={{ fontSize: 16 }} />
                </ButtonBase>
              </Tooltip>
              <Menu anchorEl={anclaModo} open={Boolean(anclaModo)} onClose={() => setAnclaModo(null)} MenuListProps={{ dense: true }}>
                {MODOS_TARJETA.map((m) => (
                  <MenuItem key={m.id} selected={m.id === modoTarjeta} onClick={() => ponerModo(m.id)}>
                    <ListItemText primary={m.nombre} secondary={m.ayuda} primaryTypographyProps={{ fontSize: 14 }} secondaryTypographyProps={{ fontSize: 12 }} />
                  </MenuItem>
                ))}
              </Menu>
            </>
          )}
          {!enLista && controlesZoom}
          {!enLista && (
            <Tooltip title="Solo el calendario, en una ventana flotante">
              <IconButton size="small" aria-label="Solo el calendario" onClick={() => setSolo(true)}><OpenInFullIcon fontSize="small" /></IconButton>
            </Tooltip>
          )}
          {/* La columna recogida vuelve con la misma flecha, apuntando hacia donde vuelve. */}
          {!enLista && ancho && ladoOculto && <PestanaPanel lado="derecha" flotante={false} rotulo="Mostrar el panel de hoy y por confirmar" alPulsar={() => ocultarLado(false)} sx={{ ml: 0.5 }} />}
        </Box>
        )}
        {!enLista && !ancho && <HoyEnTinta lateral={false} alVerDia={(f) => ir({ vista: 'dia', fecha: f })} alAbrirEvento={abrirDeHoy} />}
        {enLista ? (
          // Abajo, el espacio del botón flotante del celular: no tapa la última tarjeta.
          <Box sx={{ pb: 9 }}>
            {lista}
          </Box>
        ) : (
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: conLado ? 'minmax(0, 1fr) 320px' : 'minmax(0, 1fr)', alignItems: 'start' }}>
            <Box sx={{ minWidth: 0 }}>

              {cargando && <LinearProgress sx={{ mb: 1 }} />}
              {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
              {/* 2026-10-19 (Edison: «muy grande o abrumador»): una línea tenue que lleva al día del
                  primer cruce; el detalle está en cada evento marcado. */}
              {graves.length > 0 && (
                <LineaAtencion
                  texto={`${textoCruces(graves.length)} · ${new Date(graves[0].desde).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric' })} · decida quién va`}
                  alPulsar={() => ir({ vista: 'dia', fecha: graves[0].desde.slice(0, 10) })}
                  sx={{ mb: 1, px: 0.5, py: 0.25, borderRadius: 1, width: 'auto' }}
                />
              )}
              <OrdinariasEnSemana
                omitidas={omitidas}
                reactivadas={eventos.filter((e) => e.semana)}
                omitir={omitirEnSr}
                omitirEnReceso={omitirEnReceso}
                alLegislatura={op?.legislatura !== undefined ? () => setVerLegislatura(true) : undefined}
                soloLectura={soloLectura}
                alCambiar={() => void leer()}
                sx={{ mb: 1, px: 0.5, py: 0.25, borderRadius: 1, width: 'auto' }}
              />
              {calendario(false)}
              {/* La leyenda (2026-12-13): solo los tipos que se ven en estos días, y cómo se lee cada estado. */}
              <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1.5, rowGap: 0.5, mt: 1.5, px: 0.5, fontSize: 12, color: 'text.secondary' }}>
                {Object.entries(NOMBRE_TIPO).filter(([k]) => visibles.some((e) => e.tipo === k)).map(([k, v]) => (
                  <Box key={k} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: FONDO_TIPO[k], border: `1.5px solid ${COLOR_TIPO[k]}` }} />{v}
                  </Box>
                ))}
                {hayPropuestas && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Box sx={{ width: 18, height: 11, borderRadius: 1, bgcolor: 'background.paper', border: `1.5px solid color-mix(in srgb, ${PALETA.texto} 55%, ${PALETA.superficie})` }} />Por confirmar
                  </Box>
                )}
                {visibles.some((e) => e.estado === 'suspendido' || e.estado === 'cancelado') && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Box component="span" sx={{ textDecoration: 'line-through', opacity: 0.7 }}>Abc</Box>Suspendida o cancelada
                  </Box>
                )}
              </Box>
            </Box>
            {/* Al lado del calendario: el día de hoy en tinta y, debajo, lo que espera confirmación. */}
            {conLado && (
              <Box sx={{ position: 'sticky', top: 12, maxHeight: 'calc(100dvh - 120px)', overflowY: 'auto', display: 'grid', gap: 2, alignContent: 'start', scrollbarWidth: 'thin' }}>
                <HoyEnTinta lateral alVerDia={(f) => ir({ vista: 'dia', fecha: f })} alAbrirEvento={abrirDeHoy} alRecoger={alLado ? undefined : () => ocultarLado(true)} />
                {alLado && lista}
              </Box>
            )}
          </Box>
        )}
      </Container>
      <Dialog open={solo && !enLista} onClose={() => setSolo(false)} maxWidth={false} fullWidth aria-label="Solo el calendario"
        PaperProps={{ sx: { height: { sm: 'calc(100dvh - 48px)' }, maxHeight: 'none', width: { sm: 'calc(100vw - 48px)' }, maxWidth: 'none', m: { sm: 3 } } }}>
        <DialogTitle component="div" sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.5 }}>
          <Typography component="h2" sx={{ m: 0, mr: 0.5, fontSize: 16, fontWeight: 600, whiteSpace: 'nowrap' }}>{titulo.charAt(0).toUpperCase() + titulo.slice(1)}</Typography>
          {navegarDias}
          <Box sx={{ flex: 1 }} />
          {cargando && <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Actualizando…</Typography>}
          {controlesZoom}
        </DialogTitle>
        {/* Las horas llenan el alto de la ventana (`llenar`); el mes, que no tiene horas, se desplaza entero. */}
        <DialogContent sx={{ p: { xs: 1, sm: 1.5 }, display: 'flex', flexDirection: 'column', gap: 1, overflowY: vista === 'mes' ? 'auto' : 'hidden' }}>
          {error && <Alert severity="error" sx={{ flexShrink: 0 }}>{error}</Alert>}
          <Box sx={{ flex: vista === 'mes' ? 'none' : 1, minHeight: 0 }}>{calendario(vista !== 'mes')}</Box>
        </DialogContent>
      </Dialog>
      <TarjetaEvento eventos={visibles} clave={tarjeta} soloLectura={soloLectura} alCerrar={() => setTarjeta(null)} alIr={setTarjeta} alFormulario={(e) => { setTarjeta(null); setAbierto({ id: e.id, ocurrencia: e.ocurrencia }) }} />
      <TarjetaEvento eventos={tarjetaHoy?.eventos ?? []} clave={tarjetaHoy?.clave ?? null} soloLectura={soloLectura} alCerrar={() => setTarjetaHoy(null)}
        alIr={(c) => setTarjetaHoy((t) => (t && c ? { ...t, clave: c } : null))} alFormulario={(e) => { setTarjetaHoy(null); setAbierto({ id: e.id, ocurrencia: e.ocurrencia }) }} />
      <DialogoEvento abierto={abierto !== null} eventoId={abierto?.id} ocurrencia={abierto?.ocurrencia} alCerrar={() => setAbierto(null)} />
      <DialogoEvento
        abierto={nuevo !== null}
        inicial={nuevo ?? undefined}
        alCerrar={() => setNuevo(null)}
        alPegar={() => { setVinculosPegar((nuevo?.vinculos ?? []).map((x) => x.id)); setNuevo(null); setTextoPegar(''); setPegar(true) }}
      />
      <ElegirEntrada
        ancla={anclaNuevo}
        alCerrar={() => setAnclaNuevo(null)}
        tipo="agenda-actividades"
        alManual={() => setNuevo({ fecha: vista === 'dia' ? isoDia(fecha) : isoDia(new Date()) })}
        alPrompt={() => { setVinculosPegar([]); setTextoPegar(''); setPegar(true) }}
        otras={[{ titulo: 'Importar un archivo', ayuda: 'Un calendario .ics de Google, Outlook u otro.', icono: <UploadFileOutlinedIcon />, alElegir: () => setImportar(true) }]}
      />
      <DialogoPegarAgenda abierto={pegar} vinculos={vinculosPegar} textoInicial={textoPegar || undefined} alCerrar={() => { setPegar(false); setTextoPegar(''); setVinculosPegar([]) }} />
      <DialogoTarea abierto={tarea !== null} tareaId={tarea} alCerrar={() => setTarea(null)} />
      <DialogoImportar abierto={importar} que="ics" alCerrar={() => setImportar(false)} />
      <DialogoSuscripcion abierto={suscribir} alCerrar={() => setSuscribir(false)} />
      <DialogoLegislatura abierto={verLegislatura} soloLectura={soloLectura} alCerrar={() => setVerLegislatura(false)} />
    </Marco>
  )
}
