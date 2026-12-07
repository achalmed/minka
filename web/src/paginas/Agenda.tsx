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
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import Alert from '@mui/material/Alert'
import LinearProgress from '@mui/material/LinearProgress'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import ButtonBase from '@mui/material/ButtonBase'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import AddIcon from '@mui/icons-material/Add'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { api, Marco, BarraModulo, PALETA, ElegirEntrada, hay } from '@qillqa/tiqsi'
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
import { SIN_FILTROS, puestos, type Filtros } from '../componentes/tareas/filtrosPorConfirmar'
import { propuestasVisibles } from '../componentes/tareas/solicitudesEnCalendario'
import OrdinariasEnSemana from '../componentes/tareas/OrdinariasEnSemana'
import { textoCruces } from '../componentes/tareas/organizar'
import { tituloAgenda } from '../componentes/tareas/rotuloAgenda'
import { LineaAtencion } from '../componentes/tareas/MarcaCruce'
import { avisoBreve, textoDeMensaje, distritos as traerDistritos, type Distrito } from '../componentes/tareas/apoyo'
import { mensajeError, recordarTareas, useAlCambiar, useCambioSolicitudes, useLecturaNueva, useOpcionesAgenda, vinculoDeEntrada, viva } from '../componentes/tareas/datos'
import { diasEntre, horaDe, isoDia, tituloDia } from '../componentes/tareas/calendario'
import { COLOR_TIPO, FONDO_TIPO, NOMBRE_TIPO, type Choque, type EventoAgenda, type Feriado, type Tarea, type Vinculo } from '../componentes/tareas/tipos'

const VISTAS: VistaCalendario[] = ['mes', 'semana', 'tres', 'dia']

const VISTAS_MENU: [VistaCalendario, string][] = [['mes', 'Mes'], ['semana', 'Semana'], ['tres', '3 días'], ['dia', 'Día']]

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
  const vista: VistaCalendario = VISTAS.includes(consulta.get('vista') as VistaCalendario) ? (consulta.get('vista') as VistaCalendario) : 'tres'
  const fecha = useMemo(() => fechaDe(consulta.get('fecha')), [consulta])
  const [eventos, setEventos] = useState<EventoAgenda[]>([])
  const [propuestas, setPropuestas] = useState<EventoAgenda[]>([])
  const [choques, setChoques] = useState<Choque[]>([])
  // Las ordinarias que no van por la Semana de representación (2026-10-31) y si la regla rige.
  const [omitidas, setOmitidas] = useState<EventoAgenda[]>([])
  const [omitirEnSr, setOmitirEnSr] = useState(true)
  const [tareas, setTareas] = useState<Tarea[]>([])
  const [feriados, setFeriados] = useState<Record<string, Feriado[]>>({})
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

  const [desde, hasta] = useMemo(() => rangoDe(vista, fecha, true), [vista, fecha])

  // Los distritos se piden una vez (para los aniversarios de cada vista).
  const distritos = useRef<Distrito[] | null>(null)
  // `silencioso` (al volver a la app): relee sin la barra de carga.
  const turno = useRef(0)
  const leer = useCallback(async (opciones?: { silencioso?: boolean; fresca?: boolean }) => {
    const mio = ++turno.current
    if (opciones?.silencioso !== true) setCargando(true)
    try {
      const [ev, ts, fs, ds] = await Promise.all([
        api<{ eventos: EventoAgenda[]; choques: Choque[]; propuestas?: EventoAgenda[]; por_confirmar?: number; omitidas?: EventoAgenda[]; ordinarias_en_sr?: { omitir: boolean } }>(`/api/agenda/eventos?desde=${desde}&hasta=${hasta}`, opciones?.fresca ? viva() : undefined),
        api<{ tareas: Tarea[] }>('/api/tareas?vista=mias'),
        api<Feriado[]>(`/api/agenda/feriados?desde=${desde}&hasta=${hasta}`).catch(() => [] as Feriado[]),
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
      setEventos(ev.eventos)
      setChoques(ev.choques)
      setOmitidas(ev.omitidas ?? [])
      setOmitirEnSr(ev.ordinarias_en_sr?.omitir ?? true)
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
  useEffect(() => void leer(), [leer])

  // Arrastrar una tarjeta a otra hora u otro día (2026-11-01): solo la fecha y la hora, por «reprogramar» (lo demás
  // no viaja); con la versión, para no pisar a quien la cambió mientras tanto. Se relee antes de soltar la tarjeta.
  const reprogramarArrastrada = useCallback(async (e: EventoAgenda, inicio: Date, fin: Date | null) => {
    try {
      await api(`/api/agenda/eventos/${e.id}/reprogramar`, {
        method: 'POST',
        body: JSON.stringify({ inicio: inicio.toISOString(), fin: fin?.toISOString() ?? null, todo_el_dia: false, version: e.version }),
      })
      avisoBreve(`«${tituloAgenda(e.titulo)}» pasó al ${tituloDia(inicio)}, ${horaDe(inicio.toISOString())}.`)
      await leer({ fresca: true })
    } catch (x) {
      await leer({ fresca: true })  // la versión vigente (409: otra persona la cambió) y, después, el porqué
      setError(mensajeError(x))
    }
  }, [leer])
  useAlCambiar(useCallback((motivo) => void leer({ silencioso: motivo === 'volver', fresca: true }), [leer]))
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
  const lista = (
    <PorConfirmar solicitudes={solicitudes} errorLectura={errorSolicitudes} filtros={filtros} alFiltrar={setFiltros} soloLectura={soloLectura}
      // Junto al calendario, solo lo de los días que se ven; en el celular la lista es una vista propia, con todo.
      dias={enLista ? undefined : [desde, hasta]} rotuloDias={(titulo.charAt(0).toUpperCase() + titulo.slice(1)).replace(/ de \d{4}$/, '')}
      alAbrir={(e) => setAbierto({ id: e.id })}
      // En el escritorio se queda en la vista que se está usando; desde la lista del celular, al calendario.
      alVerDia={(f) => ir(enLista ? { vista: 'dia', fecha: f } : { fecha: f })} />
  )

  return (
    <Marco
      modulo="tareas"
      titulo="Agenda"
      fondo={PALETA.fondo}
    >
      <Container maxWidth="xl" sx={{ py: { xs: 1.5, sm: 2.5 }, px: { xs: 1.5, sm: 3 } }}>
        {/* La navegación de fechas va en la misma barra que «Agendar» (2026-10-22, Edison: «encabezados limpios, como
            Google»): una fila menos sobre el calendario. */}
        <BarraModulo
          alActualizar={() => leer({ fresca: true })}
          mb={1.5}
          principal={!soloLectura && (
            <Button variant="contained" startIcon={<AddIcon />} onClick={(e) => agendar(e.currentTarget)}>Agendar</Button>
          )}
          mas={[
            // La vista entera como imagen (2026-11-01): la semana, el mes, los tres días o el día que se está viendo.
            !enLista && { etiqueta: 'Descargar como imagen', icono: <ImageOutlinedIcon fontSize="small" />, alPulsar: () => { descargarCalendario(imagen).catch((x) => setError(mensajeError(x))) } },
            !enLista && { etiqueta: 'Copiar como imagen', icono: <ContentCopyIcon fontSize="small" />, alPulsar: () => { copiarCalendario(imagen).then(() => avisoBreve('Imagen copiada: péguela donde quiera enviarla.')).catch((x) => setError(mensajeError(x))) } },
            { etiqueta: 'Ver en otro calendario (ICS)', icono: <CalendarMonthOutlinedIcon fontSize="small" />, alPulsar: () => setSuscribir(true) },
            !soloLectura && { etiqueta: 'Importar un .ics', icono: <UploadFileOutlinedIcon fontSize="small" />, alPulsar: () => setImportar(true) },
          ]}
        >
          {!enLista && (
            <NavegarDias vista={vista} vistas={VISTAS_MENU} titulo={titulo} etiqueta="Vista del calendario"
              alMover={mover} alHoy={() => ir({ fecha: isoDia(new Date()) })} alVista={(v) => ir({ vista: v })} />
          )}
        </BarraModulo>
        {!ancho && (porConfirmar > 0 || enLista) && (
          <ButtonBase
            onClick={() => ir({ vista: enLista ? 'tres' : 'por_confirmar' })}
            // Una línea, sin caja (2026-10-19): el punto dorado dice «por confirmar».
            sx={{ display: 'flex', width: '100%', justifyContent: 'flex-start', alignItems: 'center', gap: 1, px: 0.5, py: 0.5, mb: 1, borderRadius: 1.5, color: enLista ? 'text.secondary' : 'text.primary' }}
          >
            {enLista ? <ChevronLeftIcon sx={{ fontSize: 20, color: 'text.secondary' }} /> : <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: PALETA.dorado, mx: 0.5 }} />}
            <Typography sx={{ fontSize: 14, fontWeight: 600, flex: 1, textAlign: 'left' }}>
              {enLista ? 'Volver al calendario' : `${porConfirmar} por confirmar${puestos(filtros) ? ' · con filtros' : ''}`}
            </Typography>
            {!enLista && <ChevronRightIcon sx={{ fontSize: 20, color: 'text.secondary' }} />}
          </ButtonBase>
        )}
        {enLista ? (
          // Abajo, el espacio del botón flotante del celular: no tapa la última tarjeta.
          <Box sx={{ pb: 9 }}>
            {lista}
          </Box>
        ) : (
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: ancho && porConfirmar > 0 ? 'minmax(0, 1fr) 320px' : 'minmax(0, 1fr)', alignItems: 'start' }}>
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
                soloLectura={soloLectura}
                alCambiar={() => void leer()}
                sx={{ mb: 1, px: 0.5, py: 0.25, borderRadius: 1, width: 'auto' }}
              />
              <Calendario
                vista={vista}
                fecha={fecha}
                eventos={visibles}
                tareas={tareas}
                feriados={feriados}
                alAbrirEvento={(e) => setTarjeta(claveDe(e))}
                alAbrirTarea={(t) => setTarea(t.id)}
                alNuevo={(f, h) => !soloLectura && setNuevo({ fecha: f, hora: h })}
                alIrADia={(f) => ir({ vista: 'dia', fecha: f })}
                alMover={soloLectura ? undefined : reprogramarArrastrada}
              />
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 1.5 }}>
                {Object.entries(NOMBRE_TIPO).map(([k, v]) => (
                  <Box key={k} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, fontSize: 12, color: 'text.secondary' }}>
                    <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: FONDO_TIPO[k], border: `1.5px solid ${COLOR_TIPO[k]}` }} />{v}
                  </Box>
                ))}
                {hayPropuestas && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, fontSize: 12, color: 'text.secondary' }}>
                    <Box sx={{ width: 18, height: 11, borderRadius: 1, bgcolor: 'background.paper', border: `1.5px solid color-mix(in srgb, ${PALETA.texto} 55%, ${PALETA.superficie})` }} />Por confirmar
                  </Box>
                )}
              </Box>
            </Box>
            {ancho && porConfirmar > 0 && (
              <Box sx={{ position: 'sticky', top: 12, maxHeight: 'calc(100dvh - 120px)', overflowY: 'auto' }}>
                {lista}
              </Box>
            )}
          </Box>
        )}
      </Container>
      <TarjetaEvento eventos={visibles} clave={tarjeta} soloLectura={soloLectura} alCerrar={() => setTarjeta(null)} alIr={setTarjeta} alFormulario={(e) => { setTarjeta(null); setAbierto({ id: e.id, ocurrencia: e.ocurrencia }) }} />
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
      />
      <DialogoPegarAgenda abierto={pegar} vinculos={vinculosPegar} textoInicial={textoPegar || undefined} alCerrar={() => { setPegar(false); setTextoPegar(''); setVinculosPegar([]) }} />
      <DialogoTarea abierto={tarea !== null} tareaId={tarea} alCerrar={() => setTarea(null)} />
      <DialogoImportar abierto={importar} que="ics" alCerrar={() => setImportar(false)} />
      <DialogoSuscripcion abierto={suscribir} alCerrar={() => setSuscribir(false)} />
    </Marco>
  )
}
