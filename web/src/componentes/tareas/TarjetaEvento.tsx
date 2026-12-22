/**
 * TARJETA RÁPIDA de un evento de la Agenda (2026-10-19 por la tarde; Edison: «al hacer clic en la
 * tarjeta de la agenda me abre el formulario y eso no es productivo: debería abrir una tarjeta bonita
 * con la información necesaria, con la opción de abrir el formulario, y que me permita navegar como
 * el visor rápido»). Lo necesario de un vistazo: tipo, título, día y hora, lugar y modalidad,
 * responsable y participantes, descripción, vínculos, serie, estado. Se pasa al evento siguiente o
 * anterior de la vista deslizando de lado (o con flechas y teclas en el escritorio); «Abrir
 * formulario» lleva al de siempre. Día, tres días, semana y mes la usan por igual.
 *
 * 2026-10-22 (Edison: «copiar como imagen o descargar, y mejorar visualmente esa tarjeta: fácil de entender, con la
 * información necesaria, ordenada; se va a enviar al diputado o por grupos de Telegram»): el día como en un
 * calendario junto al título, los datos con su etiqueta y, en el pie, «Copiar imagen» y «Descargar» (`fichaImagen`).
 *
 * 2026-11-24: lo por confirmar que se puso en el calendario se decide aquí mismo, como en la lista (Confirmar, Mover,
 * Descartar) o se quita del calendario. Toda tarjeta trae «Estado», con Confirmar y Descartar primero y con color; la
 * confirmada, además, Descartar y Mover.
 *
 * 2026-12-08 (Edison, sobre el vínculo a un recibido: «cuando haga clic aquí debe abrir una ventana a la derecha para
 * ver el pdf»): pulsar un oficio o un recibido vinculado abre su PDF en una columna al lado de la tarjeta, sin salir
 * de la Agenda; si el archivo ya no está, esa columna explica por qué (VisorVinculos). Lo que no es un archivo sigue
 * llevando a su módulo.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined'
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined'
import PeopleOutlineIcon from '@mui/icons-material/PeopleOutline'
import LinkOutlinedIcon from '@mui/icons-material/LinkOutlined'
import HowToRegOutlinedIcon from '@mui/icons-material/HowToRegOutlined'
import NotesOutlinedIcon from '@mui/icons-material/NotesOutlined'
import RepeatIcon from '@mui/icons-material/Repeat'
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import Tooltip from '@mui/material/Tooltip'
import { PALETA, avisar } from '@qillqa/tiqsi'
import { MarcaCopiaTelegram } from '@qillqa/tiqsi/estilo'
import { COLOR_TIPO, FONDO_TIPO, NOMBRE_TIPO, type EventoAgenda } from './tipos'
import { desdeIso, horaDe, mostrarRelacionados, textoRecurrencia, tituloDia } from './calendario'
import TarjetaRapida, { Fila, OrigenDetectado, TextoRecogido, Vinculados } from './TarjetaRapida'
import VisorVinculos, { conPdf } from './VisorVinculos'
import { detalleBreve } from './textoBreve'
import { textoAsistencia } from './respuestaInvitado'
import { tituloAgenda } from './rotuloAgenda'
import { copiarFicha, descargarFicha } from './fichaImagen'
import AccionesSolicitud, { EtiquetaPorConfirmar, LineaChoque, ponerEnCalendario } from './AccionesSolicitud'
import { BotonEstado } from './AccionesActividad'
import InterruptorReserva from './InterruptorReserva'
import { temasDelAviso } from './reserva'
import { mensajeError } from './datos'

/** La clave con que se identifica una fila de la vista (una ocurrencia de una serie es una fila propia). */
export const claveDe = (e: EventoAgenda): string => e.clave ?? String(e.id)

/** Los eventos de la vista en el orden en que se navega: por inicio y luego por id. Pura. */
export function ordenados(eventos: readonly EventoAgenda[]): EventoAgenda[] {
  return [...eventos].sort((a, b) => (a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : a.id - b.id))
}

const ESTADO: Record<string, string> = { propuesto: 'Por confirmar', cancelado: 'Cancelado', suspendido: 'Suspendido', realizado: 'Realizado' }

function cuando(e: EventoAgenda): string {
  const dia = tituloDia(desdeIso(e.inicio.slice(0, 10)))
  if (e.todo_el_dia) {
    const fin = e.fin && e.fin.slice(0, 10) !== e.inicio.slice(0, 10) ? ` → ${tituloDia(desdeIso(e.fin.slice(0, 10)))}` : ''
    return `${dia}${fin} · todo el día`
  }
  return `${dia} · ${horaDe(e.inicio)}${e.fin ? `–${horaDe(e.fin)}` : ''}`
}


/** «Sala 3 · virtual»: el lugar y la modalidad cuando no es la de siempre (presencial); vacío si no hay nada. */
function lugarYModalidad(e: { lugar?: string | null; modalidad?: string | null }): string {
  return [e.lugar, e.modalidad && e.modalidad !== 'presencial' ? e.modalidad : ''].filter(Boolean).join(' · ')
}
/** «07/12, 09:00» para el detalle de la marca de Telegram: la forma breve con que el chat dice las horas. */
const fechaDeCopia = (iso: string): string => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const dos = (n: number) => String(n).padStart(2, '0')
  return `${dos(d.getDate())}/${dos(d.getMonth() + 1)}, ${dos(d.getHours())}:${dos(d.getMinutes())}`
}

export default function TarjetaEvento({ eventos, clave, alCerrar, alIr, alFormulario, soloLectura = false }: {
  /** Los eventos de la vista (el orden lo pone la tarjeta). */
  eventos: readonly EventoAgenda[]
  /** La fila abierta (null = cerrada). */
  clave: string | null
  alCerrar: () => void
  alIr: (clave: string) => void
  alFormulario: (e: EventoAgenda) => void
  /** Sin él, lo por confirmar se decide desde la tarjeta. */
  soloLectura?: boolean
}) {
  const lista = ordenados(eventos)
  const i = clave === null ? -1 : lista.findIndex((x) => claveDe(x) === clave)
  const e = i >= 0 ? lista[i] : null
  // Qué documento se lee al lado; se cierra al pasar a otra actividad o al cerrar la tarjeta.
  const [leyendo, setLeyendo] = useState<string | null>(null)
  useEffect(() => { setLeyendo(null) }, [clave])
  // Lo vinculado a la actividad (el documento, el recibido, el contacto) se ve en el panel de su módulo.
  const vinculados = (e?.vinculos ?? []).map((v) => v.id).join('|')
  useEffect(() => { if (vinculados) mostrarRelacionados(vinculados.split('|').map((id) => ({ id }))) }, [vinculados])
  const anterior = i > 0 ? lista[i - 1] : null
  const siguiente = i >= 0 && i < lista.length - 1 ? lista[i + 1] : null
  const color = e ? COLOR_TIPO[e.tipo] ?? PALETA.textoTenue : PALETA.textoTenue
  const fondo = e ? FONDO_TIPO[e.tipo] ?? PALETA.superficieMedia : PALETA.superficieMedia
  const sinDecidir = e?.estado === 'propuesto'
  const detalle = e?.descripcion ? detalleBreve(e.descripcion, conPdf(e.vinculos).length > 0) : null
  return (
    <TarjetaRapida
      abierta={e !== null}
      identidad={clave ?? ''}
      color={color}
      fondo={fondo}
      rotulo={e ? NOMBRE_TIPO[e.tipo] ?? e.tipo : ''}
      marcas={e && (
        <>
          {sinDecidir && <EtiquetaPorConfirmar />}
          {/* Reservada (2026-12-09): contorno en tinta, como «por confirmar»; dice que todavía no salió nada. Con el
              interruptor a la vista, la etiqueta sobra (2026-12-15). */}
          {e.privado && soloLectura && <Chip size="small" variant="outlined" label="Reservada" sx={{ height: 18, fontSize: 11, fontWeight: 600, color: 'text.secondary', borderColor: 'divider' }} />}
          {!sinDecidir && ESTADO[e.estado] && <Chip size="small" label={ESTADO[e.estado]} sx={{ height: 18, fontSize: 11, fontWeight: 600, color: 'text.secondary', bgcolor: PALETA.superficie }} />}
          {e.recurrencia && <Chip size="small" icon={<RepeatIcon sx={{ fontSize: '13px !important' }} />} label={e.repeticion || textoRecurrencia(e.recurrencia)} sx={{ height: 18, fontSize: 11, bgcolor: PALETA.superficie, color: 'text.secondary' }} />}
        </>
      )}
      titulo={e ? tituloAgenda(e.titulo) : ''}
      tachado={e?.estado === 'cancelado' || e?.estado === 'suspendido'}
      dia={e ? e.inicio.slice(0, 10) : null}
      alCerrar={alCerrar}
      alAnterior={anterior ? () => alIr(claveDe(anterior)) : undefined}
      alSiguiente={siguiente ? () => alIr(claveDe(siguiente)) : undefined}
      posicion={i + 1}
      total={lista.length}
      queEs="Evento"
      alFormulario={() => e && alFormulario(e)}
      panel={leyendo && e
        ? <VisorVinculos vinculos={e.vinculos} elegido={leyendo} alElegir={setLeyendo} alCerrar={() => setLeyendo(null)} />
        : undefined}
      formularioPrincipal={soloLectura}
      acciones={e && (
        <>
          {sinDecidir && <LineaChoque e={e} />}
          {!soloLectura && <InterruptorReserva e={e} alFallar={(t) => avisar(t)} />}
          {/* Una fecha de una serie no se mueve ni se descarta desde aquí: su «Estado» dice solo esa o las siguientes. */}
          {!soloLectura && (e.recurrencia && !sinDecidir
            ? <Box sx={{ display: 'flex', mt: 0.5 }}><BotonEstado e={e} alFallar={(t) => avisar(t)} /></Box>
            : (
              <AccionesSolicitud key={`${e.id}-${e.version}`} e={e} confirmada={!sinDecidir} alSalir={alCerrar} extra={(
                <BotonEstado e={e} alSalir={alCerrar} alFallar={(t) => avisar(t)}
                  alQuitar={e.puesta_en_calendario ? () => { ponerEnCalendario([e.id], false).then(alCerrar).catch((x) => avisar(mensajeError(x))) } : undefined} />
              )} />
            ))}
        </>
      )}
      pie={e && (
        <>
          <Tooltip title="Copiar como imagen (para pegarla en Telegram, WhatsApp o el chat)">
            <IconButton size="small" aria-label="Copiar como imagen" onClick={() => { copiarFicha(e).then(() => avisar('Imagen copiada: péguela donde quiera enviarla.')).catch((x) => avisar(x instanceof Error ? x.message : 'No se pudo copiar.')) }}>
              <ContentCopyIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Descargar como imagen (PNG)">
            <IconButton size="small" aria-label="Descargar como imagen" onClick={() => { descargarFicha(e).catch((x) => avisar(x instanceof Error ? x.message : 'No se pudo descargar.')) }}>
              <FileDownloadOutlinedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </>
      )}
    >
      {e && (
        <>
          <Fila icono={<ScheduleOutlinedIcon fontSize="small" />} texto={cuando(e)} fuerte />
          {/* Solo con algo que decir: una actividad presencial sin lugar dejaba el icono con la fila vacía (2026-11-14). */}
          {lugarYModalidad(e) && <Fila icono={<PlaceOutlinedIcon fontSize="small" />} texto={lugarYModalidad(e)} />}
          {e.enlace && <Fila icono={<VideocamOutlinedIcon fontSize="small" />} texto={<Box component="a" href={e.enlace} target="_blank" rel="noopener" sx={{ color: 'primary.main', overflowWrap: 'anywhere' }}>{e.enlace.replace(/^https?:\/\//, '')}</Box>} />}
          {(e.responsable || (e.participantes?.length ?? 0) > 0) && (
            <Fila icono={<PeopleOutlineIcon fontSize="small" />} texto={[e.responsable ? `${e.responsable} (responsable)` : '', ...(e.participantes ?? []).map((p) => p.nombre)].filter(Boolean).join(', ')} />
          )}
          {detalle?.origen && <Fila icono={<NotesOutlinedIcon fontSize="small" />} texto={<OrigenDetectado origen={detalle.origen} cita={detalle.cita} />} />}
          {detalle?.texto && <Fila icono={<NotesOutlinedIcon fontSize="small" sx={{ visibility: detalle.origen ? 'hidden' : 'visible' }} />} texto={<TextoRecogido texto={detalle.texto} />} />}
          {textoAsistencia(e.asistencia) && (
            <Fila icono={<HowToRegOutlinedIcon fontSize="small" sx={{ color: e.asistencia?.todos || e.asistencia?.decidido ? PALETA.exito : undefined }} />}
              texto={<Box component="span" sx={{ color: e.asistencia?.todos || e.asistencia?.decidido ? PALETA.exito : 'text.primary', fontWeight: 600 }}>{textoAsistencia(e.asistencia)}</Box>} />
          )}
          {(e.vinculos?.length ?? 0) > 0 && <Fila icono={<LinkOutlinedIcon fontSize="small" />} texto={<Vinculados vinculos={e.vinculos} alVer={setLeyendo} viendo={leyendo} evento={soloLectura ? undefined : e.id} alFallar={(t) => avisar(t)} />} />}
          {/* ¿Su aviso sigue en el grupo de Telegram? (2026-12-07, tras el borrado en lote desde Telegram Desktop): una
              línea tenue, sin acciones —quitar y volver a enviar viven en la ficha, donde se decide. */}
          {/* Reservada y sin copia: lo dice ya el interruptor (2026-12-15). */}
          {!(e.privado && !e.copias_telegram?.length) && (
            <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5, mt: 0.25, fontSize: 12, color: 'text.disabled' }}>
              <MarcaCopiaTelegram copias={e.copias_telegram} fecha={fechaDeCopia} palabras sx={{ fontSize: 12 }} />
              {/* En qué tema está (2026-12-15): el de la solicitud no es el de la actividad confirmada. */}
              {temasDelAviso(e.copias_telegram) && <span>· {temasDelAviso(e.copias_telegram)}</span>}
            </Box>
          )}
        </>
      )}
    </TarjetaRapida>
  )
}
