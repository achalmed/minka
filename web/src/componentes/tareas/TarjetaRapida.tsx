/**
 * EL MARCO DE LA TARJETA RÁPIDA (2026-11-24): el de la Agenda (2026-10-19), común también a las tareas. Tocar algo abre esta
 * tarjeta y no su formulario: cabecera de color, los datos de un vistazo, lo que se hace con ello en una línea y, al pie,
 * el anterior y el siguiente (deslizando, con flechas o con las teclas) y «Abrir formulario».
 *
 * 2026-12-08: con `panel`, la tarjeta se ensancha y le abre una columna a la derecha (el PDF de lo vinculado, en la
 * Agenda). En el celular esa columna va debajo, con su propio alto: no hay «derecha» que valga en una pantalla angosta.
 */
import { useEffect, useRef, useState, type PointerEvent as PointerEventReact, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Dialog from '@mui/material/Dialog'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import CloseIcon from '@mui/icons-material/Close'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import VerticalSplitOutlinedIcon from '@mui/icons-material/VerticalSplitOutlined'
import { Link as RouterLink } from 'react-router'
import { PALETA } from '@qillqa/tiqsi'
import { MESES, desdeIso, pdfDeVinculo, rutaVinculo, vinculoRetirado } from './calendario'
import { useFichasVinculo } from './fichaVinculo'
import { nombreBreve } from './textoBreve'
import RespuestaInvitado, { MarcaRespuesta } from './RespuestaInvitado'
import type { Vinculo } from './tipos'

export default function TarjetaRapida({ abierta, identidad, color, fondo, rotulo, marcas, titulo, tachado = false, dia, children, acciones, pie, panel, alCerrar, alAnterior, alSiguiente, posicion, total, queEs, alFormulario, formularioPrincipal = false }: {
  abierta: boolean
  /** Cambia con cada cosa mostrada (reinicia el deslizamiento). */
  identidad: string
  color: string
  fondo: string
  /** Arriba, en mayúsculas: el tipo, la prioridad. */
  rotulo: string
  marcas?: ReactNode
  titulo: string
  tachado?: boolean
  /** AAAA-MM-DD, el recuadro del día. */
  dia?: string | null
  children: ReactNode
  acciones?: ReactNode
  /** En el pie, antes de «Abrir formulario». */
  pie?: ReactNode
  /** Una columna a la derecha (el documento vinculado); ensancha la tarjeta mientras está abierta. */
  panel?: ReactNode
  alCerrar: () => void
  alAnterior?: () => void
  alSiguiente?: () => void
  /** Desde 1; 0 = fuera de la lista (no se dice). */
  posicion: number
  total: number
  /** «Evento», «Tarea»: para quien usa lector de pantalla. */
  queEs: string
  alFormulario: () => void
  formularioPrincipal?: boolean
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const toque = useRef<{ x: number; y: number; t: number } | null>(null)
  const [dx, setDx] = useState(0)
  useEffect(() => { setDx(0) }, [identidad])
  const alBajar = (ev: PointerEventReact<HTMLDivElement>) => { toque.current = { x: ev.clientX, y: ev.clientY, t: performance.now() } }
  const alMover = (ev: PointerEventReact<HTMLDivElement>) => { const t = toque.current; if (t && Math.abs(ev.clientX - t.x) > Math.abs(ev.clientY - t.y)) setDx(ev.clientX - t.x) }
  const alSoltar = (ev: PointerEventReact<HTMLDivElement>) => {
    const t = toque.current
    toque.current = null
    setDx(0)
    if (!t) return
    const d = ev.clientX - t.x
    const rapido = performance.now() - t.t < 400
    if (Math.abs(d) < Math.abs(ev.clientY - t.y) * 1.5) return
    if (Math.abs(d) >= 80 || (rapido && Math.abs(d) >= 40)) {
      if (d < 0) alSiguiente?.()
      else alAnterior?.()
    }
  }
  return (
    <Dialog
      open={abierta}
      onClose={alCerrar}
      fullWidth
      maxWidth={panel ? 'lg' : 'xs'}
      onKeyDown={(ev) => {
        // Las teclas de la tarjeta, no las de un campo o un botón suyos (escribir la hora, o Intro en «Confirmar»).
        if ((ev.target as HTMLElement).closest('input, textarea, button, a')) return
        if (ev.key === 'ArrowRight') alSiguiente?.()
        else if (ev.key === 'ArrowLeft') alAnterior?.()
        else if (ev.key === 'Enter') alFormulario()
      }}
      PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden', m: celular ? 1.5 : 4, width: celular ? 'calc(100% - 24px)' : undefined } }}
    >
      {abierta && (
        // La tarjeta nunca es más alta que su ventana (2026-12-13, Edison, en un cuarto de la vista dividida: «no puedo
        // scrolear aquí»): apilada, se desliza entera; en dos columnas, cada una se desliza por su cuenta.
        <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, alignItems: 'stretch', minWidth: 0, minHeight: 0, flex: '1 1 auto', overflowY: { xs: 'auto', md: 'hidden' } }}>
        <Box onPointerDown={alBajar} onPointerMove={alMover} onPointerUp={alSoltar} onPointerCancel={() => { toque.current = null; setDx(0) }} sx={{ touchAction: 'pan-y', userSelect: 'none', minWidth: 0, maxWidth: '100%', width: panel ? { xs: '100%', md: 400 } : undefined, flexShrink: 0, minHeight: 0, overflowX: 'hidden', overflowY: { xs: 'visible', md: 'auto' }, transform: dx ? `translateX(${dx * 0.35}px)` : 'none', transition: dx ? 'none' : 'transform .2s ease-out' }}>
          <Box sx={{ bgcolor: fondo, px: 2, pt: 1.5, pb: 1.25, display: 'flex', alignItems: 'flex-start', gap: 1 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 0.5, flexWrap: 'wrap' }}>
                <Typography sx={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color }}>{rotulo}</Typography>
                {marcas}
              </Box>
              <Typography component="h2" sx={{ fontSize: titulo.length > 120 ? 16 : 20, fontWeight: 600, lineHeight: 1.25, color: PALETA.texto, overflowWrap: 'anywhere', textDecoration: tachado ? 'line-through' : 'none' }}>{titulo}</Typography>
            </Box>
            {/* El día, como en un calendario: se lee antes que la línea de la hora. */}
            {dia && (
              <Box sx={{ flexShrink: 0, width: 54, textAlign: 'center', bgcolor: PALETA.superficie, borderRadius: 2, py: 0.5, mt: 0.25 }}>
                <Typography sx={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.5, textTransform: 'uppercase', color, lineHeight: 1.2 }}>{MESES[desdeIso(dia).getMonth()].slice(0, 3)}</Typography>
                <Typography sx={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1, color: PALETA.texto }}>{desdeIso(dia).getDate()}</Typography>
              </Box>
            )}
            <IconButton size="small" onClick={alCerrar} aria-label="Cerrar" sx={{ mt: -0.5, mr: -0.75 }}><CloseIcon fontSize="small" /></IconButton>
          </Box>
          <Box sx={{ px: 2, py: 1.5, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1.1, minWidth: 0 }}>{children}</Box>
          {acciones && <Box onPointerDown={(ev) => ev.stopPropagation()} sx={{ px: 2, pb: 1.5 }}>{acciones}</Box>}
          {/* Pie: anterior y siguiente, la posición y «Abrir formulario». */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 1, pb: 1.25, pt: 0.25 }}>
            <IconButton size="small" onClick={alAnterior} disabled={!alAnterior} aria-label={`${queEs} anterior`}><ChevronLeftIcon /></IconButton>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums', minWidth: 44, textAlign: 'center' }}>{posicion ? `${posicion} de ${total}` : ''}</Typography>
            <IconButton size="small" onClick={alSiguiente} disabled={!alSiguiente} aria-label={`${queEs} siguiente`}><ChevronRightIcon /></IconButton>
            <Box sx={{ flex: 1 }} />
            {pie}
            <Button size="small" variant={formularioPrincipal ? 'contained' : 'outlined'} startIcon={<EditOutlinedIcon />} onClick={alFormulario} aria-label="Abrir formulario" sx={{ ml: 0.5, whiteSpace: 'nowrap' }}>{celular ? 'Formulario' : 'Abrir formulario'}</Button>
          </Box>
        </Box>
        {panel && (
          <Box sx={{ flex: { xs: '0 0 auto', md: 1 }, minWidth: 0, borderLeft: { md: '1px solid' }, borderTop: { xs: '1px solid', md: 'none' }, borderColor: { xs: 'divider', md: 'divider' }, p: 1.25, height: { xs: '58dvh', md: 'auto' }, overflowY: { md: 'auto' }, minHeight: { md: 'min(420px, calc(100dvh - 64px))' } }}>
            {panel}
          </Box>
        )}
        </Box>
      )}
    </Dialog>
  )
}

export function Fila({ icono, texto, fuerte }: { icono: ReactNode; texto: ReactNode; fuerte?: boolean }) {
  return (
    <Box sx={{ display: 'flex', gap: 1.25, alignItems: 'flex-start', color: 'text.secondary' }}>
      <Box sx={{ display: 'flex', mt: '1px', flexShrink: 0 }}>{icono}</Box>
      <Typography variant="body2" component="div" sx={{ color: fuerte ? 'text.primary' : 'text.secondary', fontWeight: fuerte ? 600 : 400, overflowWrap: 'anywhere', wordBreak: 'break-word', minWidth: 0, flex: 1 }}>{texto}</Typography>
    </Box>
  )
}

/** El tono de cada situación: los mismos de la bandeja de documentos y de la Mesa de Partes. Se lee al pintar. */
export function tonoSituacion(clave: string): string {
  switch (clave) {
    case 'observado': return PALETA.observado
    case 'en_revision': case 'en_atencion': return PALETA.enRevision
    case 'aprobado': return PALETA.aprobado
    case 'firmado': return PALETA.firmado
    case 'enviado': return PALETA.enviado
    case 'recibido': case 'completo': case 'respondida': return PALETA.exito
    case 'nueva': return PALETA.aviso
    default: return PALETA.borrador
  }
}

/** El punto de una situación: relleno en su tono; hueco mientras el documento aún no sale (borrador, por firmar). */
export function PuntoSituacion({ clave, titulo }: { clave: string; titulo?: string }) {
  const tono = tonoSituacion(clave)
  return <Box component="span" aria-hidden title={titulo} sx={{ display: 'inline-block', width: 6, height: 6, flexShrink: 0, borderRadius: '50%', bgcolor: clave === 'por_firmar' || clave === 'borrador' ? 'transparent' : tono, boxShadow: `inset 0 0 0 1.5px ${tono}` }} />
}

/** En qué va un vínculo (2026-12-13): un punto y una palabra en su tono, al borde derecho; lo que falta, en el `title`. */
export function Situacion({ de }: { de: NonNullable<Vinculo['situacion']> }) {
  const tono = tonoSituacion(de.clave)
  return (
    <Box component="span" title={de.ayuda} aria-label={`Estado: ${de.texto}. ${de.ayuda}`}
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, flexShrink: 0, whiteSpace: 'nowrap', fontSize: 11, fontWeight: 600, color: tono }}>
      <PuntoSituacion clave={de.clave} />
      {de.texto}
    </Box>
  )
}

/** Lo vinculado, una fila por cosa (2026-12-15; antes, pastillas con el nombre entero): nombre corto y en qué va, a quién
 *  corresponde (fichaVinculo.ts) y su asunto. El nombre completo, en el `title`. */
export function Vinculados({ vinculos, alVer, viendo, evento, alFallar }: {
  vinculos: Vinculo[]
  /** La actividad (2026-12-15): con ella, cada invitado lleva su respuesta y se anota desde su fila. */
  evento?: number
  alFallar?: (texto: string) => void
  /** Con esto, pulsar un vínculo que sea un archivo lo ABRE AL LADO (2026-12-08) en vez de salir de aquí. */
  alVer?: (id: string) => void
  /** El que se está leyendo en la columna de al lado. */
  viendo?: string | null
}) {
  const fichas = useFichasVinculo(vinculos)
  return (
    <Box onPointerDown={(ev) => ev.stopPropagation()} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', mt: -0.75 }}>
      {vinculos.map((v, n) => {
        const ruta = rutaVinculo(v.id)
        const retirado = vinculoRetirado(v.texto)
        // Lo que es un archivo (un oficio, un recibido) se lee aquí mismo; lo demás sigue llevando a su módulo. Lo
        // retirado también abre el panel: ahí se explica en palabras por qué ya no hay PDF.
        const leible = Boolean(alVer && (pdfDeVinculo(v.id) !== null || retirado !== ''))
        const b = nombreBreve(v.texto)
        const f = fichas[v.id]
        const asunto = f?.asunto || b.asunto
        // Nada se corta con «…» (2026-12-15, Edison: «hay información que se está perdiendo»): a quién corresponde es lo que
        // pesa; el número y el asunto acompañan, en letra menor y completos.
        const contenido = (
          <>
            <Box component="span" sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
              {/* El número, en el tono de los documentos (2026-12-15, Edison: «resaltar el número de documento con otro color»). */}
              <Box component="span" sx={{ flex: 1, minWidth: 0, fontSize: f?.entidad ? 12 : 14, fontWeight: 700, letterSpacing: 0.2, color: PALETA.info, overflowWrap: 'anywhere' }}>{b.nombre}</Box>
              {retirado
                ? <Box component="span" sx={{ fontSize: 11, fontWeight: 600, color: 'text.disabled', flexShrink: 0 }}>{retirado === 'papelera' ? 'En la papelera' : 'Eliminado'}</Box>
                : v.respuesta ? <MarcaRespuesta r={v.respuesta} /> : v.situacion && <Situacion de={v.situacion} />}
            </Box>
            {f?.entidad && (
              // Sin «Para» ni «De» (2026-12-15, Edison: «ocupa espacio y no sirve»): el sentido queda en el `title`.
              <Box component="span" title={f.sentido === 'Para' ? 'Destinatario' : 'Remitente'} sx={{ display: 'block', mt: 0.25, fontSize: 14, lineHeight: 1.35, fontWeight: 600, color: 'text.primary', overflowWrap: 'anywhere' }}>{f.entidad}</Box>
            )}
            {f?.persona && <Box component="span" sx={{ display: 'block', fontSize: 13, lineHeight: 1.4, color: 'text.primary', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{f.persona}</Box>}
            {asunto && <Box component="span" sx={{ display: 'block', mt: f?.entidad ? 0.5 : 0, fontSize: 12, lineHeight: 1.45, color: 'text.secondary', overflowWrap: 'anywhere' }}>{asunto}</Box>}
          </>
        )
        const sx = { flex: 1, minWidth: 0, display: 'block', textAlign: 'left', fontFamily: 'inherit', px: 0.75, py: 0.6, minHeight: { xs: 44, sm: 0 }, borderRadius: 1.5, bgcolor: viendo === v.id ? PALETA.superficieMedia : 'transparent' } as const
        return (
          <Box key={v.id} sx={{ display: 'flex', alignItems: 'center', ml: -0.75, borderTop: n ? '1px solid' : 'none', borderColor: 'divider', py: 0.25 }}>
            {leible
              ? <ButtonBase onClick={() => alVer!(v.id)} title={v.texto} aria-pressed={viendo === v.id} sx={sx}>{contenido}</ButtonBase>
              : ruta
                ? <ButtonBase component={RouterLink} to={ruta} title={v.texto} sx={sx}>{contenido}</ButtonBase>
                : <Box title={v.texto} sx={sx}>{contenido}</Box>}
            {/* «Seguir al lado» (2026-12-13): el documento, en su módulo y en el panel de al lado, para continuar su
                trámite. En el celular no hay «al lado»: se abre desde el visor. */}
            {/* Lo que respondió el invitado (2026-12-15): solo si el servidor ya lo conoce (la clave viene). */}
            {evento !== undefined && 'respuesta' in v && !retirado && (
              <RespuestaInvitado evento={evento} destino={v.id} nombre={f?.entidad || b.nombre} respuesta={v.respuesta ?? null} alFallar={alFallar ?? (() => undefined)} />
            )}
            {leible && ruta && (
              <IconButton size="small" aria-label="Abrirlo al lado, en su módulo" title="Abrirlo al lado, en su módulo, para seguir su trámite" sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
                onClick={() => window.dispatchEvent(new CustomEvent('qillqa:mostrar-relacionado', { detail: { ruta, abrir: true } }))}>
                <VerticalSplitOutlinedIcon sx={{ fontSize: 16 }} />
              </IconButton>
            )}
          </Box>
        )
      })}
    </Box>
  )
}

/** Un texto largo en tres líneas, con «Ver más» solo si algo quedó fuera (2026-12-15): la tarjeta no muestra párrafos. */
export function TextoRecogido({ texto }: { texto: string }) {
  const caja = useRef<HTMLDivElement>(null)
  const [entero, setEntero] = useState(false)
  const [sobra, setSobra] = useState(false)
  useEffect(() => { setEntero(false) }, [texto])
  useEffect(() => {
    const c = caja.current
    if (!c || entero) return
    const medir = () => setSobra(c.scrollHeight > c.clientHeight + 1)
    medir()
    const o = new ResizeObserver(medir)
    o.observe(c)
    return () => o.disconnect()
  }, [texto, entero])
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography ref={caja} variant="body2" component="div"
        sx={{ color: 'text.secondary', overflowWrap: 'anywhere', ...(entero ? { whiteSpace: 'pre-wrap' } : { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }) }}>{texto}</Typography>
      {(sobra || entero) && (
        <ButtonBase onPointerDown={(ev) => ev.stopPropagation()} onClick={() => setEntero(!entero)} aria-expanded={entero}
          sx={{ fontFamily: 'inherit', fontSize: 12, fontWeight: 600, color: 'text.primary', py: 0.5, minHeight: 28 }}>{entero ? 'Ver menos' : 'Ver más'}</ButtonBase>
      )}
    </Box>
  )
}

/** De dónde salió una actividad detectada: solo el documento; la frase, entera, al pedirla (repite el día y el lugar). */
export function OrigenDetectado({ origen, cita }: { origen: string; cita: string }) {
  const [abierta, setAbierta] = useState(false)
  useEffect(() => { setAbierta(false) }, [cita])
  return (
    <Box sx={{ minWidth: 0 }}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
        <span>Detectado en {origen}</span>
        <ButtonBase onPointerDown={(ev) => ev.stopPropagation()} onClick={() => setAbierta(!abierta)} aria-expanded={abierta}
          sx={{ fontFamily: 'inherit', fontSize: 12, fontWeight: 600, color: 'text.primary', minHeight: 24 }}>{abierta ? 'Ocultar' : 'Ver la frase'}</ButtonBase>
      </Box>
      {abierta && <Box sx={{ fontSize: 13, color: 'text.secondary', overflowWrap: 'anywhere' }}>«{cita}»</Box>}
    </Box>
  )
}
