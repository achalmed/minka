/**
 * POR CONFIRMAR (2026-10-18, Edison: «el calendario y la agenda oficial del diputado solo
 * muestran lo confirmado»): lo que se pidió (gremios, instituciones, documentos recibidos, lo
 * detectado en un oficio) espera aquí, fuera del calendario, hasta que alguien lo confirma
 * (pasa al calendario y el tema «Agenda» del chat lo cuenta), le cambia la fecha o la hora (el
 * diputado suele moverlas) o lo descarta (queda con su historia, fuera de la lista).
 * Datos: `GET /api/agenda/por-confirmar`; acciones: `POST /api/agenda/eventos/{id}/confirmar`,
 * `/reprogramar` y `/descartar`. En escritorio va al lado del calendario; en el celular y la
 * tableta, como vista propia de la Agenda (`?vista=por_confirmar`).
 *
 * Filtros (2026-11-23, Edison: «filtros que la secretaria pueda usar»): origen, organización o remitente, tipo, desde y
 * hasta, y si choca con otra actividad. «Filtrar» abre las listas; cada filtro puesto queda como una pastilla que se
 * quita de un toque. Lo puro, en `filtrosPorConfirmar.ts`.
 *
 * En el calendario (2026-11-24, idea de la secretaria): cada tarjeta se marca, y las marcadas se ponen en el calendario
 * como «por confirmar» (tenues y con su etiqueta) o se quitan de él; la que ya está lo dice y, al tocarlo, lleva a su
 * día. Los filtros son los de la página: rigen también lo por confirmar que se ve en el calendario.
 *
 * Ocultar y «en el calendario» (2026-12-11, Edison): junto al calendario, la flecha del encabezado recoge la lista (la
 * página deja una línea con el contador para traerla de vuelta); y el filtro «En el calendario» muestra solo las que ya
 * están puestas en él o solo las que no.
 *
 * Por días (2026-11-24, Edison): agrupada por día, con su encabezado (la casilla marca ese día), y junto al calendario solo
 * lo de los días que se ven («Ver todas» muestra el resto). Cada tarjeta, en orden: la hora, qué es, dónde, el documento.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Checkbox from '@mui/material/Checkbox'
import TextField from '@mui/material/TextField'
import Alert from '@mui/material/Alert'
import Skeleton from '@mui/material/Skeleton'
import Chip from '@mui/material/Chip'
import MenuItem from '@mui/material/MenuItem'
import FilterListIcon from '@mui/icons-material/FilterList'
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import EventAvailableOutlinedIcon from '@mui/icons-material/EventAvailableOutlined'
import { api, PALETA, BotonRecoger } from '@qillqa/tiqsi'
import AccionesSolicitud, { LineaChoque, ponerEnCalendario } from './AccionesSolicitud'
import { mensajeError, useAlCambiar, useCambioSolicitudes, useLecturaNueva, useOpcionesAgenda, viva } from './datos'
import { SIN_FILTROS, filtrar, origenesPresentes, pastillas, puestos, remitentes, tiposPresentes, type Filtros } from './filtrosPorConfirmar'
import { reparto } from './solicitudesEnCalendario'
import { documentoBreve, porDia, rotuloDia, tocaDias } from './porConfirmarPorDia'
import { horaDe, isoDia } from './calendario'
import type { EventoAgenda } from './tipos'
import { tituloAgenda } from './rotuloAgenda'
import { MarcaReservada } from './InterruptorReserva'

/** Con el dedo, la casilla se toca en 44 px aunque se vea pequeña. */
const TOQUE = { '@media (pointer: coarse)': { '& input': { width: 44, height: 44, top: -10, left: -10 } } }

/** Lo por confirmar, leído una vez para la lista y el calendario de la página. */
export function useSolicitudes(): { eventos: EventoAgenda[] | null; error: string } {
  const [eventos, setEventos] = useState<EventoAgenda[] | null>(null)
  const [error, setError] = useState('')
  const turno = useRef(0)
  // Al abrir, lo guardado sirve para ver algo ya; tras un cambio, solo vale el servidor. Gana siempre la última pedida.
  const leer = useCallback((fresca = false) => {
    const mio = ++turno.current
    api<{ eventos: EventoAgenda[] }>('/api/agenda/por-confirmar', fresca ? viva() : undefined)
      .then((r) => { if (mio === turno.current) { setEventos(r.eventos); setError('') } })
      .catch((e) => { if (mio === turno.current) setError(mensajeError(e)) })
  }, [])
  useEffect(() => leer(), [leer])
  useAlCambiar(useCallback(() => leer(true), [leer]))
  useLecturaNueva(['/api/agenda/por-confirmar'], useCallback(() => leer(), [leer]))
  useCambioSolicitudes(useCallback(({ ids, cambio }) => setEventos((l) => l && (cambio
    ? l.map((e) => (ids.includes(e.id) ? { ...e, ...cambio } : e))
    : l.filter((e) => !ids.includes(e.id)))), []))
  return { eventos, error }
}

/** «07:30 – 11:00», «10:00» o «Todo el día»: el día lo dice el encabezado del grupo. */
const horario = (e: EventoAgenda) => (e.todo_el_dia ? 'Todo el día' : `${horaDe(e.inicio)}${e.fin ? ` – ${horaDe(e.fin)}` : ''}`)

/** Un renglón de la tarjeta: su icono tenue y el texto en las líneas que se le dan (entero, al pasar y en la ficha). */
function Renglon({ icono, texto, completo, lineas = 1 }: { icono: React.ReactNode; texto: string; completo?: string; lineas?: number }) {
  return (
    <Box title={completo ?? texto} sx={{ display: 'flex', gap: 0.75, alignItems: 'flex-start', color: 'text.secondary', mt: 0.25 }}>
      <Box sx={{ display: 'flex', mt: '2px', flexShrink: 0, opacity: 0.75 }}>{icono}</Box>
      <Typography variant="caption" sx={{ lineHeight: 1.4, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: lineas, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }}>{texto}</Typography>
    </Box>
  )
}

function Solicitud({ e, alAbrir, soloLectura, descartada, marcada, alMarcar, alVerDia }: {
  e: EventoAgenda
  alAbrir: () => void
  soloLectura: boolean
  descartada: boolean
  marcada: boolean
  alMarcar: (marcada: boolean) => void
  alVerDia: (fecha: string) => void
}) {
  const origen = e.vinculos[0]?.texto ?? ''
  const seMarca = !soloLectura && !descartada
  return (
    <Box sx={{ px: 1.5, py: 1.25, borderBottom: '1px solid', borderColor: 'divider', opacity: descartada ? 0.75 : 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start' }}>
      {seMarca && (
        <Checkbox size="small" checked={marcada} onChange={(_, v) => alMarcar(v)} sx={{ p: 0.25, ml: -0.5, mr: 0.75, mt: -0.25, ...TOQUE }}
          inputProps={{ 'aria-label': `Marcar «${tituloAgenda(e.titulo)}»` }} />
      )}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <ButtonBase onClick={alAbrir} sx={{ display: 'block', width: '100%', textAlign: 'left', borderRadius: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', mb: 0.25 }}>
            <Box component="span" sx={{ px: 0.75, borderRadius: 1, bgcolor: PALETA.superficieMedia, color: 'text.primary', fontSize: 13, fontWeight: 700, lineHeight: '20px', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{horario(e)}</Box>
            {e.pasado && <Typography variant="caption" sx={{ color: PALETA.error }}>ya pasó</Typography>}
          </Box>
          <Typography sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35, overflowWrap: 'anywhere' }}>
            {e.privado && <Box component="span" title="Reservada: el equipo no la ve y no se avisó" sx={{ mr: 0.5 }}><MarcaReservada tamano={14} /></Box>}
            {tituloAgenda(e.titulo)}
          </Typography>
          {e.lugar && <Renglon icono={<PlaceOutlinedIcon sx={{ fontSize: 14 }} />} texto={e.lugar} lineas={2} />}
          {origen && <Renglon icono={<DescriptionOutlinedIcon sx={{ fontSize: 14 }} />} texto={documentoBreve(origen)} completo={origen} />}
          <LineaChoque e={e} />
        </ButtonBase>
        {!descartada && e.puesta_en_calendario && (
          <ButtonBase onClick={() => alVerDia(isoDia(new Date(e.inicio)))} title="Ver su día en el calendario"
            sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minHeight: 24, borderRadius: 1, fontSize: 12, color: PALETA.exito, '&:hover': { textDecoration: 'underline' } }}>
            <EventAvailableOutlinedIcon sx={{ fontSize: 14 }} />En el calendario
          </ButtonBase>
        )}
      </Box>
      </Box>
      {!soloLectura && <AccionesSolicitud e={e} descartada={descartada} />}
    </Box>
  )
}

export default function PorConfirmar({ solicitudes, errorLectura, filtros, alFiltrar, alAbrir, alVerDia, soloLectura, dias, rotuloDias, alOcultar }: {
  /** Lo por confirmar (`useSolicitudes`, de la página: lo comparte el calendario). */
  solicitudes: EventoAgenda[] | null
  errorLectura: string
  filtros: Filtros
  alFiltrar: (f: Filtros) => void
  alAbrir: (e: EventoAgenda) => void
  /** Lleva al día (AAAA-MM-DD) en el calendario. */
  alVerDia: (fecha: string) => void
  soloLectura: boolean
  /** Los días que se ven en el calendario ([desde, hasta], AAAA-MM-DD): sin «Ver todas», la lista solo muestra lo suyo. */
  dias?: [string, string]
  /** Cómo se llaman esos días: «24 – 26 de noviembre de 2026». */
  rotuloDias?: string
  /** Junto al calendario: recoge la columna entera, el día de hoy incluido (la página la devuelve). */
  alOcultar?: () => void
}) {
  const [descartadas, setDescartadas] = useState(false)
  const [deBaja, setDeBaja] = useState<EventoAgenda[] | null>(null)
  const [errorBaja, setErrorBaja] = useState('')
  const [todas, setTodas] = useState(false)
  const [abiertos, setAbiertos] = useState(false)
  const [marcadas, setMarcadas] = useState<ReadonlySet<number>>(new Set())
  const [poniendo, setPoniendo] = useState(false)
  const [errorPoner, setErrorPoner] = useState('')
  const op = useOpcionesAgenda()
  const eventos = descartadas ? deBaja : solicitudes
  const error = errorPoner || (descartadas ? errorBaja : errorLectura)
  const nombresTipo = useMemo(() => Object.fromEntries((op?.tipos ?? []).map((t) => [t.clave, t.nombre])), [op])
  // Un «desde» o «hasta» puestos a mano mandan sobre los días del calendario.
  const recorta = Boolean(dias) && !todas && !descartadas && !filtros.desde && !filtros.hasta
  const [desdeVista, hastaVista] = dias ?? ['', '']
  const vistos = useMemo(() => {
    if (!eventos) return null
    const pasan = filtrar(eventos, filtros)
    return recorta ? pasan.filter((e) => tocaDias(e, desdeVista, hastaVista)) : pasan
  }, [eventos, filtros, recorta, desdeVista, hastaVista])
  const grupos = useMemo(() => porDia(vistos ?? []), [vistos])
  const fueraDeVista = eventos ? filtrar(eventos, filtros).length - (vistos?.length ?? 0) : 0
  const hoy = isoDia(new Date())
  const poner = (k: keyof Filtros, v: string) => alFiltrar({ ...filtros, [k]: v })
  const leer = useCallback(() => {
    if (!descartadas) return
    api<{ eventos: EventoAgenda[] }>('/api/agenda/por-confirmar?descartadas=true', viva())
      .then((r) => { setDeBaja(r.eventos); setErrorBaja('') })
      .catch((e) => setErrorBaja(mensajeError(e)))
  }, [descartadas])
  useEffect(leer, [leer])
  useAlCambiar(leer)

  // Solo cuenta lo marcado que está a la vista: un filtro puesto después no arrastra lo que ya no se ve.
  const aLaVista = !descartadas && vistos ? vistos : []
  const { poner: porPoner, quitar: porQuitar } = reparto(aLaVista, marcadas)
  const nMarcadas = porPoner.length + porQuitar.length
  const marcar = (id: number, v: boolean) => setMarcadas((m) => { const n = new Set(m); if (v) n.add(id); else n.delete(id); return n })
  const enCalendario = async (ids: number[], puesta: boolean) => {
    setPoniendo(true)
    setErrorPoner('')
    try {
      await ponerEnCalendario(ids, puesta)
      setMarcadas(new Set())
    } catch (x) {
      setErrorPoner(mensajeError(x))
    } finally {
      setPoniendo(false)
    }
  }

  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '16px', bgcolor: 'background.paper', overflow: 'clip' }}>
      {/* El encabezado y lo que se hace con lo marcado se quedan a la vista al bajar por la lista. */}
      <Box sx={{ position: 'sticky', top: 0, zIndex: 2, bgcolor: PALETA.superficieTenue, borderBottom: '1px solid', borderColor: 'divider' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 1 }}>
        {!soloLectura && !descartadas && aLaVista.length > 0 && (
          <Checkbox size="small" checked={nMarcadas === aLaVista.length} indeterminate={nMarcadas > 0 && nMarcadas < aLaVista.length}
            onChange={(_, v) => setMarcadas(v ? new Set(aLaVista.map((e) => e.id)) : new Set())} sx={{ p: 0.25, ml: -0.5, mr: -0.25, ...TOQUE }}
            inputProps={{ 'aria-label': 'Marcar todas' }} />
        )}
        <Typography sx={{ fontWeight: 600, fontSize: 14, flex: 1 }}>
          {descartadas ? 'Descartadas' : 'Por confirmar'}
          {recorta && rotuloDias && <Typography component="span" variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 400 }}>{rotuloDias}</Typography>}
        </Typography>
        {eventos && <Typography variant="caption" color="text.secondary">{vistos && vistos.length !== eventos.length ? `${vistos.length} de ${eventos.length}` : eventos.length}</Typography>}
        {eventos && eventos.length > 0 && (
          <Button size="small" color="inherit" startIcon={<FilterListIcon fontSize="small" />} aria-expanded={abiertos}
            onClick={() => setAbiertos((a) => !a)} sx={{ color: 'text.secondary', fontSize: 13, minWidth: 0, ml: 0.5 }}>
            Filtrar{puestos(filtros) ? ` (${puestos(filtros)})` : ''}
          </Button>
        )}
        {alOcultar && (
          <BotonRecoger lado="derecha" rotulo="Ocultar el panel de hoy y por confirmar" alPulsar={alOcultar} sx={{ mr: -0.75 }} />
        )}
      </Box>
      {nMarcadas > 0 && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', px: 1.5, pb: 1 }}>
          {porPoner.length > 0 && (
            <Button size="small" variant="contained" startIcon={<EventAvailableOutlinedIcon fontSize="small" />} disabled={poniendo} onClick={() => void enCalendario(porPoner, true)}>
              Poner en el calendario ({porPoner.length})
            </Button>
          )}
          {porQuitar.length > 0 && (
            <Button size="small" variant="outlined" disabled={poniendo} onClick={() => void enCalendario(porQuitar, false)}>
              Quitar del calendario ({porQuitar.length})
            </Button>
          )}
        </Box>
      )}
      </Box>
      {abiertos && eventos && (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 1, px: 1.5, py: 1.25, borderBottom: '1px solid', borderColor: 'divider' }}>
          <TextField select size="small" label="Origen" value={filtros.origen} onChange={(x) => poner('origen', x.target.value)}>
            <MenuItem value="">Todos</MenuItem>
            {origenesPresentes(eventos).map((o) => <MenuItem key={o.id} value={o.id}>{o.nombre}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Organización o remitente" value={filtros.remitente} onChange={(x) => poner('remitente', x.target.value)}
            disabled={remitentes(eventos).length === 0} SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 360 } } } }}>
            <MenuItem value="">Todos</MenuItem>
            {remitentes(eventos).map((r) => <MenuItem key={r} value={r} sx={{ whiteSpace: 'normal' }}>{r}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Tipo de actividad" value={filtros.tipo} onChange={(x) => poner('tipo', x.target.value)}>
            <MenuItem value="">Todos</MenuItem>
            {tiposPresentes(eventos, nombresTipo).map((t) => <MenuItem key={t.id} value={t.id}>{t.nombre}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Choques" value={filtros.choque} onChange={(x) => poner('choque', x.target.value)}>
            <MenuItem value="">Da igual</MenuItem>
            <MenuItem value="con">Chocan con otra actividad</MenuItem>
            <MenuItem value="sin">Sin choques</MenuItem>
          </TextField>
          <TextField select size="small" label="En el calendario" value={filtros.calendario} onChange={(x) => poner('calendario', x.target.value)}>
            <MenuItem value="">Da igual</MenuItem>
            <MenuItem value="en">Solo las que están</MenuItem>
            <MenuItem value="fuera">Solo las que no están</MenuItem>
          </TextField>
          <TextField type="date" size="small" label="Desde" value={filtros.desde} onChange={(x) => poner('desde', x.target.value)} InputLabelProps={{ shrink: true }} />
          <TextField type="date" size="small" label="Hasta" value={filtros.hasta} onChange={(x) => poner('hasta', x.target.value)} InputLabelProps={{ shrink: true }} />
        </Box>
      )}
      {puestos(filtros) > 0 && (
        <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center', px: 1.5, py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
          {pastillas(filtros, nombresTipo).map((p) => (
            <Chip key={p.clave} size="small" label={p.texto} onDelete={() => poner(p.clave, '')} sx={{ maxWidth: '100%' }} />
          ))}
          <Button size="small" color="inherit" onClick={() => alFiltrar(SIN_FILTROS)} sx={{ color: 'text.secondary', fontSize: 13, ml: 'auto' }}>Quitar filtros</Button>
        </Box>
      )}
      {error && <Alert severity="error" sx={{ borderRadius: 0, py: 0 }}>{error}</Alert>}
      {!eventos && !error && <Box sx={{ p: 1.5 }}><Skeleton /><Skeleton width="60%" /></Box>}
      {eventos?.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ px: 1.5, py: 1.5 }}>
          {descartadas ? 'Nada descartado en los últimos 60 días.' : 'Nada por confirmar.'}
        </Typography>
      )}
      {eventos && eventos.length > 0 && vistos?.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ px: 1.5, py: 1.5 }}>
          {recorta && fueraDeVista > 0 ? 'Nada por confirmar en estos días.' : 'Nada con estos filtros.'}
        </Typography>
      )}
      {grupos.map((g) => (
        <Box key={g.dia} component="section" aria-label={rotuloDia(g.dia, hoy)}>
          <Box sx={{ display: 'flex', alignItems: 'center', px: 1.5, py: 0.75, bgcolor: g.dia === hoy ? PALETA.avisoFondo : PALETA.superficieMedia, borderBottom: '1px solid', borderColor: 'divider' }}>
            {!soloLectura && !descartadas && (
              <Checkbox size="small" checked={g.eventos.every((e) => marcadas.has(e.id))} indeterminate={g.eventos.some((e) => marcadas.has(e.id)) && !g.eventos.every((e) => marcadas.has(e.id))}
                onChange={(_, v) => setMarcadas((m) => { const n = new Set(m); g.eventos.forEach((e) => (v ? n.add(e.id) : n.delete(e.id))); return n })}
                sx={{ p: 0.25, ml: -0.5, mr: 0.75, ...TOQUE }} inputProps={{ 'aria-label': `Marcar las del ${rotuloDia(g.dia, hoy)}` }} />
            )}
            <Typography component="h3" sx={{ flex: 1, fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>{rotuloDia(g.dia, hoy)}</Typography>
            <Typography variant="caption" color="text.secondary">{g.eventos.length}</Typography>
          </Box>
          {g.eventos.map((e) => (
            <Solicitud key={`${e.id}-${e.version}`} e={e} alAbrir={() => alAbrir(e)} soloLectura={soloLectura} descartada={descartadas}
              marcada={marcadas.has(e.id)} alMarcar={(v) => marcar(e.id, v)} alVerDia={alVerDia} />
          ))}
        </Box>
      ))}
      {dias && !descartadas && (fueraDeVista > 0 || todas) && !filtros.desde && !filtros.hasta && (
        <Box sx={{ px: 1.5, py: 1, borderBottom: '1px solid', borderColor: 'divider', textAlign: 'center' }}>
          <Button size="small" color="inherit" onClick={() => setTodas((x) => !x)} sx={{ color: 'text.secondary', fontSize: 13 }}>
            {todas ? 'Solo los días del calendario' : `Ver todas (${fueraDeVista} más en otros días)`}
          </Button>
        </Box>
      )}
      <Box sx={{ px: 1.5, py: 0.75, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography variant="caption" color="text.disabled">{descartadas ? 'Recuperar la devuelve al calendario.' : 'Marque las que quiera ver en el calendario.'}</Typography>
        <Button size="small" color="inherit" sx={{ color: 'text.secondary', fontSize: 13 }} onClick={() => { setDeBaja(null); setMarcadas(new Set()); setDescartadas((d) => !d) }}>
          {descartadas ? 'Volver' : 'Descartadas'}
        </Button>
      </Box>
    </Box>
  )
}

