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
import Chip from '@mui/material/Chip'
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
            <Button size="small" variant={formularioPrincipal ? 'contained' : 'outlined'} startIcon={<EditOutlinedIcon />} onClick={alFormulario} sx={{ ml: 0.5 }}>Abrir formulario</Button>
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

/** Lo vinculado, con su enlace y, si tiene trámite, en qué va; nada si no hay. */
export function Vinculados({ vinculos, alVer, viendo }: {
  vinculos: Vinculo[]
  /** Con esto, pulsar un vínculo que sea un archivo lo ABRE AL LADO (2026-12-08) en vez de salir de aquí. */
  alVer?: (id: string) => void
  /** El que se está leyendo en la columna de al lado. */
  viendo?: string | null
}) {
  // Con algún estado que mostrar, cada vínculo ocupa el ancho entero: los estados quedan en columna, uno bajo otro.
  const conEstado = vinculos.some((v) => v.situacion)
  const sx = { height: 'auto', minHeight: 24, fontSize: 12, bgcolor: PALETA.superficieMedia, maxWidth: '100%', ...(conEstado ? { width: '100%', justifyContent: 'flex-start' } : {}),
    '& .MuiChip-label': { whiteSpace: 'normal', overflowWrap: 'anywhere', py: 0.25, ...(conEstado ? { display: 'flex', alignItems: 'center', gap: 1, width: '100%' } : {}) } } as const
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
      {vinculos.map((v) => {
        const ruta = rutaVinculo(v.id)
        // Lo que es un archivo (un oficio, un recibido) se lee aquí mismo; lo demás sigue llevando a su módulo. Lo
        // retirado también abre el panel: ahí se explica en palabras por qué ya no hay PDF.
        const leible = alVer && (pdfDeVinculo(v.id) !== null || vinculoRetirado(v.texto) !== '')
        const sxLeyendo = viendo === v.id ? { ...sx, bgcolor: PALETA.superficie, border: '1px solid', borderColor: 'divider' } : sx
        // «Seguir al lado» (2026-12-13): el documento se abre en su módulo, en el panel de al lado, para continuar su
        // trámite (firmarlo, enviarlo) sin salir del calendario. Va en el sitio de la equis de la pastilla.
        const alLado = (r: string | null) => (r && alVer ? {
          onDelete: () => window.dispatchEvent(new CustomEvent('qillqa:mostrar-relacionado', { detail: { ruta: r, abrir: true } })),
          deleteIcon: <VerticalSplitOutlinedIcon titleAccess="Abrirlo al lado, en su módulo, para seguir su trámite" sx={{ fontSize: '16px !important' }} />,
        } : {})
        const rotulo = conEstado
          ? <><Box component="span" sx={{ flex: 1, minWidth: 0 }}>{v.texto}</Box>{v.situacion && <Situacion de={v.situacion} />}</>
          : v.texto
        return leible
          ? <Chip key={v.id} size="small" clickable label={rotulo} onClick={() => alVer!(v.id)} sx={sxLeyendo} {...alLado(ruta)} />
          : ruta
            ? <Chip key={v.id} size="small" clickable component={RouterLink} to={ruta} label={rotulo} sx={sx} />
            : <Chip key={v.id} size="small" label={rotulo} sx={sx} />
      })}
    </Box>
  )
}

/** El texto largo, con su propio desplazamiento. */
export const SX_DESCRIPCION = { color: 'text.primary', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word', minWidth: 0, maxHeight: '12em', overflowY: 'auto' } as const
