/**
 * UNA TAREA EN EL TABLERO Y LA MATRIZ (2026-11-24, Edison: «que estas tarjetas tengan el color o diseño que tiene la de
 * agenda»). Como un bloque de la Agenda: pastel de su prioridad, sin borde; qué hay que hacer en negrita, el asunto en tenue,
 * y abajo el plazo y quién. Lo que crea el sistema va más claro y lo dice; lo hecho, tachado. Se arrastra con ratón; con el
 * dedo, «⋮ Mover a…» (cada vista da sus destinos).
 * Tarea o agenda, de un vistazo (2026-11-24, Edison): una tarea lleva su círculo, que la marca hecha de un toque; una reunión o
 * un evento, el calendario, su rótulo y la fecha y hora resaltadas, como en la Agenda.
 * 2026-12-13 (Edison, con tableros de ejemplo a la vista): al arrastrarla va un poco inclinada y deja en su sitio un hueco
 * punteado; entra a la pantalla tras la anterior y se levanta al pasar el cursor; su plazo se lee («vence mañana») y solo
 * lo vencido y lo próximo llevan color.
 */
import { useState, type DragEvent } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Typography from '@mui/material/Typography'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import EventOutlinedIcon from '@mui/icons-material/EventOutlined'
import ChecklistIcon from '@mui/icons-material/Checklist'
import LinkIcon from '@mui/icons-material/Link'
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined'
import { PALETA, entrada, imagenInclinada } from '@qillqa/tiqsi'
import { iniciales, nombreDePila } from './apoyo'
import { colorCuadrante, cuadranteDeTarea, fondoCuadrante, nombreCuadrante } from './coloresTarea'
import { CirculoHecha, colorTramo, plazoEscrito, useHecha } from './FilaTarea'
import { esAutomatica, esDeAgenda, partesTitulo } from './organizar'
import type { Tarea } from './tipos'

export interface DestinoTarea { clave: string; nombre: string; color: string; alElegir: () => void }

const DATO = { display: 'inline-flex', alignItems: 'center', gap: 0.25 } as const

export default function FichaTarea({ t, alAbrir, destinos, arrastrable, alArrastrar, alSoltar, arrastrada = false, orden, conPrioridad = false, conEtiquetas = false }: {
  t: Tarea
  alAbrir: () => void
  /** Adónde se mueve con «⋮» (vacío = solo lectura). */
  destinos: DestinoTarea[]
  arrastrable: boolean
  alArrastrar: (e: DragEvent) => void
  /** El arrastre terminó (se soltó o se canceló con Esc). */
  alSoltar?: () => void
  /** Es la que se está arrastrando: en su sitio queda el hueco. */
  arrastrada?: boolean
  /** Su lugar en la columna: las tarjetas entran una tras otra. */
  orden?: number
  /** Escribe la prioridad (en el Tablero; en la Matriz ya la dice el cuadrante). */
  conPrioridad?: boolean
  conEtiquetas?: boolean
}) {
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  const auto = esAutomatica(t)
  const agenda = esDeAgenda(t)
  const [hecha, alternar] = useHecha(t)
  const c = cuadranteDeTarea(t)
  const color = colorCuadrante(c)
  const { que, asunto } = partesTitulo(t.titulo)
  const hechos = t.checklist.filter((x) => x.hecha).length
  const plazo = plazoEscrito(t)
  return (
    // La entrada va en la caja de fuera: su animación deja fijos la opacidad y el desplazamiento, y dentro la tarjeta
    // tiene que poder atenuarse, vaciarse al arrastrarla y levantarse al pasar el cursor.
    <Box sx={{ minWidth: 0, ...(orden === undefined ? {} : entrada(orden)) }}>
    <Box
      draggable={arrastrable}
      onDragStart={arrastrable ? (e) => { alArrastrar(e); imagenInclinada(e) } : undefined}
      onDragEnd={alSoltar}
      data-tarea={t.id}
      sx={{
        position: 'relative', display: 'flex', alignItems: 'flex-start', borderRadius: '16px', cursor: arrastrable ? 'grab' : 'default', opacity: hecha ? 0.65 : 1,
        bgcolor: auto ? `color-mix(in srgb, ${fondoCuadrante(c)} 55%, ${PALETA.superficie})` : fondoCuadrante(c),
        transition: 'box-shadow 180ms, transform 180ms, opacity 120ms', '&:hover': { boxShadow: PALETA.sombra, opacity: 1, transform: 'translateY(-1px)' },
        '@media (prefers-reduced-motion: reduce)': { transition: 'none', '&:hover': { transform: 'none' } },
        // El hueco que deja la tarjeta mientras viaja: su mismo tamaño, vacío y con borde punteado.
        ...(arrastrada ? { bgcolor: 'transparent', outline: `1.5px dashed color-mix(in srgb, ${PALETA.texto} 32%, transparent)`, outlineOffset: -1, boxShadow: 'none', '& > *': { visibility: 'hidden' }, '&:hover': {} } : {}),
      }}
    >
      {/* El círculo, del color del cuadrante y sobre blanco: el borde tenue de la lista se perdía en el pastel. */}
      <Box sx={{ flexShrink: 0, pl: 1.25, pt: 0.95, ...(hecha ? {} : { '& .MuiIconButton-root': { borderColor: color, bgcolor: PALETA.superficie } }) }}>
        {agenda
          ? <Box aria-hidden sx={{ width: 24, height: 24, borderRadius: 1.25, display: 'grid', placeItems: 'center', bgcolor: PALETA.superficie, color }}><CalendarMonthOutlinedIcon sx={{ fontSize: 16 }} /></Box>
          : <CirculoHecha t={t} hecha={hecha} alternar={alternar} soloLectura={destinos.length === 0} />}
      </Box>
      <ButtonBase onClick={alAbrir} title={t.titulo} sx={{ display: 'block', flex: 1, minWidth: 0, textAlign: 'left', pl: 1, py: 1.1, pr: destinos.length ? 4 : 1.5, borderRadius: '16px' }}>
        {agenda && <Typography sx={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.3, lineHeight: 1.3, textTransform: 'uppercase', color }}>Reunión o evento</Typography>}
        <Typography sx={{ fontSize: 13, fontWeight: 600, lineHeight: 1.35, color: PALETA.texto, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', textDecoration: 'line-through', textDecorationColor: hecha ? 'currentColor' : 'transparent', transition: 'text-decoration-color 180ms', '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }}>{que}</Typography>
        {asunto && <Typography sx={{ fontSize: 12, lineHeight: 1.4, mt: 0.25, color: PALETA.textoSecundario, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{asunto}</Typography>}
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.25, mt: 0.6, fontSize: 12, color: PALETA.textoSecundario }}>
          {plazo && (
            <Box component="span" sx={{ ...DATO, color: hecha ? 'inherit' : agenda ? color : plazo.tramo === 'al_dia' ? PALETA.textoSecundario : colorTramo(plazo.tramo), fontWeight: agenda ? 700 : plazo.tramo === 'al_dia' || hecha ? 400 : 600, ...(agenda ? { bgcolor: PALETA.superficie, borderRadius: 1, px: 0.6, lineHeight: '20px' } : {}) }}>
              <EventOutlinedIcon sx={{ fontSize: 13 }} />{plazo.texto}
            </Box>
          )}
          {t.pasada && !hecha && <Box component="span">ya pasó</Box>}
          {conPrioridad && c !== 'despues' && !hecha && <Box component="span" sx={{ color, fontWeight: 600 }}>{nombreCuadrante(c)}</Box>}
          {t.checklist.length > 0 && <Box component="span" title="Pasos hechos de la lista de verificación" sx={DATO}><ChecklistIcon sx={{ fontSize: 13 }} />{hechos}/{t.checklist.length}</Box>}
          {conEtiquetas && t.vinculos.length > 0 && <Box component="span" sx={DATO}><LinkIcon sx={{ fontSize: 13 }} />{t.vinculos.length}</Box>}
          {conEtiquetas && t.etiquetas.slice(0, 2).map((e) => <Box key={e} component="span">#{e}</Box>)}
          {auto && <Box component="span" sx={DATO}><AutoAwesomeOutlinedIcon sx={{ fontSize: 12 }} />automática</Box>}
          <Box sx={{ flex: 1 }} />
          {/* El responsable, escrito (2026-11-13): en el celular no hay globo que pasar con el ratón. */}
          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
            <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.responsable ? nombreDePila(t.responsable) : 'Sin responsable'}</Box>
            {t.responsable && (
              <Box component="span" aria-hidden sx={{ width: 22, height: 22, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 600, bgcolor: PALETA.superficie, color: PALETA.texto }}>{iniciales(t.responsable)}</Box>
            )}
          </Box>
        </Box>
      </ButtonBase>
      {destinos.length > 0 && (
        <>
          <IconButton size="small" onClick={(e) => setAncla(e.currentTarget)} aria-label={`Mover «${t.titulo}»`} sx={{ position: 'absolute', top: 3, right: 2 }}>
            <MoreVertIcon fontSize="small" />
          </IconButton>
          <Menu anchorEl={ancla} open={Boolean(ancla)} onClose={() => setAncla(null)}>
            <MenuItem disabled sx={{ fontSize: 13 }}>Mover a…</MenuItem>
            {destinos.map((d) => (
              <MenuItem key={d.clave} onClick={() => { setAncla(null); d.alElegir() }}>
                <Box component="span" sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: d.color, mr: 1 }} />{d.nombre}
              </MenuItem>
            ))}
          </Menu>
        </>
      )}
    </Box>
    </Box>
  )
}
