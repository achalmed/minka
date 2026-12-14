/**
 * Una tarea en la lista (al modo de Todoist): el círculo la marca hecha (su borde lleva
 * el color de la prioridad), debajo el plazo —en vino si venció—, la lista, el
 * responsable, las etiquetas, los vínculos y el avance de su lista de verificación.
 * Pulsar el texto abre la ficha. `compacta` («Mis tareas», 2026-10-18: «hoy abruma»): el título
 * en dos líneas como mucho y debajo solo el plazo, el estado y el avance; lo demás, en la ficha.
 */
import { useEffect, useState, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import Tooltip from '@mui/material/Tooltip'
import IconButton from '@mui/material/IconButton'
import EventOutlinedIcon from '@mui/icons-material/EventOutlined'
import LinkIcon from '@mui/icons-material/Link'
import ChecklistIcon from '@mui/icons-material/Checklist'
import { api, PALETA, avisar, entrada, sinMovimiento, filaVelo } from '@qillqa/tiqsi'
import { avisoBreve, iniciales, nombreDePila } from './apoyo'
import { avisarCambio, mensajeError } from './datos'
import { isoDia, textoPlazo } from './calendario'
import { esDeAgenda } from './organizar'
import { lecturaPlazoTarea, type TramoPlazo } from './plazoTarea'
import { COLOR_ESTADO, COLOR_PRIORIDAD, NOMBRE_ESTADO, type Tarea } from './tipos'

/** El color del plazo de una tarea: solo lo vencido y lo próximo lo llevan (como en la Mesa de Partes). */
export const colorTramo = (tramo: TramoPlazo): string =>
  tramo === 'vencido' ? PALETA.error : tramo === 'pronto' ? PALETA.avisoOscuro : 'inherit'

/** El plazo de una tarea como se escribe en una fila o una tarjeta: «vence mañana», «venció hace 4 días»; una reunión
 *  o un evento, su fecha y su hora (no «vence»: ocurre). */
export function plazoEscrito(t: Tarea, hoy = isoDia(new Date())): { texto: string; tramo: TramoPlazo } | null {
  if (!t.vence_fecha) return null
  // Lo cerrado ya no vence: su fecha, sin más.
  if (esDeAgenda(t) || t.estado === 'hecha' || t.estado === 'cancelada') return { texto: textoPlazo(t.vence_fecha, t.vence_hora, hoy), tramo: 'al_dia' }
  return lecturaPlazoTarea(t, hoy)
}

/** Lo que tarda en dibujarse la marca y tacharse el título: la lista espera eso antes de llevarse la fila. */
const DURA_MARCA = 260

/** Hecha o por hacer, con el cambio optimista y su vuelta atrás si falla (lo usan esta fila y el Inicio, 2026-11-14).
 *  Al marcarla, el aviso de abajo trae «Deshacer», que la devuelve al estado que tenía (2026-12-13). */
export function useHecha(t: Tarea): [boolean, () => Promise<void>] {
  const [hecha, setHecha] = useState(t.estado === 'hecha')
  useEffect(() => setHecha(t.estado === 'hecha'), [t.estado])
  const alternar = async () => {
    const nuevo = hecha ? 'por_hacer' : 'hecha'
    const antes = t.estado === 'hecha' ? 'por_hacer' : t.estado
    setHecha(!hecha)
    try {
      await api(`/api/tareas/${t.id}`, { method: 'PATCH', body: JSON.stringify({ estado: nuevo }) })
      if (nuevo === 'hecha') {
        // El anfitrión puede celebrarlo (la mascota de Qillqa, 2026-11-24).
        window.dispatchEvent(new Event('qillqa:logro'))
        avisoBreve('Hecha.', {
          etiqueta: 'Deshacer',
          alHacer: () => {
            setHecha(false)
            void api(`/api/tareas/${t.id}`, { method: 'PATCH', body: JSON.stringify({ estado: antes }) })
              .then(() => avisoBreve('Deshecho.'), () => avisoBreve('No se pudo deshacer.'))
              .then(avisarCambio)
          },
        })
        // La marca se dibuja y el título se tacha antes de que la lista se lleve la fila.
        if (!sinMovimiento()) await new Promise((r) => window.setTimeout(r, DURA_MARCA))
      }
      avisarCambio()
    } catch (e) {
      setHecha(hecha)
      void avisar(mensajeError(e))
      avisarCambio()
    }
  }
  return [hecha, alternar]
}

/** El círculo para marcar hecha una tarea: 24 px a la vista; con el dedo, 44 px de toque (2026-11-14). */
export function CirculoHecha({ t, hecha, alternar, soloLectura }: {
  t: Tarea; hecha: boolean; alternar: () => Promise<void>; soloLectura?: boolean
}) {
  const color = COLOR_PRIORIDAD[t.prioridad]
  return (
    <Tooltip title={soloLectura ? NOMBRE_ESTADO[t.estado] : hecha ? 'Marcar como pendiente' : 'Marcar como hecha'}>
      <span>
        <IconButton
          size="small"
          onClick={() => void alternar()}
          disabled={soloLectura || t.estado === 'cancelada'}
          aria-label={hecha ? `Reabrir «${t.titulo}»` : `Marcar hecha «${t.titulo}»`}
          sx={{
            // 2026-10-19: el círculo sin relleno; solo el borde dice la prioridad.
            mt: 0.1, width: 24, height: 24, border: '1.5px solid', borderColor: hecha ? PALETA.exito : t.prioridad === 'normal' || t.prioridad === 'baja' ? PALETA.bordeFuerte : color,
            bgcolor: hecha ? PALETA.exito : 'transparent', color: hecha ? PALETA.sobrePrimario : PALETA.exito,
            transition: 'background-color 180ms, border-color 180ms, transform 120ms',
            '& path': { strokeDasharray: 14, strokeDashoffset: hecha ? 0 : 14, opacity: hecha ? 1 : 0, transition: 'stroke-dashoffset 220ms cubic-bezier(.2, .7, .2, 1) 40ms, opacity 120ms' },
            '&:hover': { bgcolor: hecha ? PALETA.exito : `${PALETA.exito}22`, '& path': { strokeDashoffset: 0, opacity: hecha ? 1 : 0.7 } },
            '&:active': { transform: 'scale(.9)' },
            '@media (prefers-reduced-motion: reduce)': { transition: 'none', '& path': { transition: 'none' }, '&:active': { transform: 'none' } },
            // Redondo y de 24 px también con el dedo (el tema sube los botones de icono a 36 px con esquinas de 8): el toque
            // crece a 44 px por fuera, sin agrandar el círculo.
            p: 0, borderRadius: '50%', position: 'relative',
            '@media (pointer: coarse)': { minWidth: 24, minHeight: 24, p: 0, borderRadius: '50%', '&::before': { content: '""', position: 'absolute', inset: -10 } },
          }}
        >
          {/* La marca se dibuja: el trazo corre de su largo a cero (2026-12-13). */}
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
            <path d="M2.5 7.4 5.6 10.4 11.5 3.9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </IconButton>
      </span>
    </Tooltip>
  )
}

export default function FilaTarea({ t, alAbrir, soloLectura, conResponsable = true, compacta = false, titulo, orden }: {
  t: Tarea; alAbrir: () => void; soloLectura?: boolean; conResponsable?: boolean; compacta?: boolean
  /** Su lugar en el grupo: las filas entran una tras otra (sin él, sin entrada). */
  orden?: number
  /** Qué mostrar en vez del título entero (las del trámite se leen cortas, 2026-10-19). */
  titulo?: ReactNode
}) {
  const [hecha, alternar] = useHecha(t)
  const cerrada = t.estado === 'hecha' || t.estado === 'cancelada'

  const hechos = t.checklist.filter((c) => c.hecha).length
  const plazo = plazoEscrito(t)
  const tachada = hecha || cerrada
  return (
    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25, px: { xs: 1.5, sm: 2 }, py: compacta ? 1 : 1.25, borderBottom: '1px solid', borderColor: compacta ? PALETA.borde : 'divider', ...filaVelo, ...(orden === undefined ? {} : entrada(orden)) }}>
      <CirculoHecha t={t} hecha={hecha} alternar={alternar} soloLectura={soloLectura} />
      <ButtonBase onClick={alAbrir} sx={{ flex: 1, minWidth: 0, minHeight: 24, display: 'block', textAlign: 'left', borderRadius: 1 }}>
        <Typography sx={{
          // El tachado llega con transición: la raya siempre está y solo cambia su color (2026-12-13).
          fontSize: 14, lineHeight: 1.4, textDecoration: 'line-through', textDecorationColor: tachada ? 'currentColor' : 'transparent', color: tachada ? 'text.secondary' : 'text.primary', overflowWrap: 'anywhere',
          transition: 'color 180ms, text-decoration-color 180ms', '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
          ...(compacta ? { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : {}),
        }}>
          {titulo ?? t.titulo}
        </Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1.25, rowGap: 0.25, mt: 0.25, fontSize: 12, color: 'text.secondary', '&:empty': { display: 'none' } }}>
          {plazo && (
            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, ...(tachada ? {} : { color: colorTramo(plazo.tramo), fontWeight: plazo.tramo === 'al_dia' ? 400 : 600 }) }}>
              <EventOutlinedIcon sx={{ fontSize: 14 }} />{tachada && t.vence_fecha ? textoPlazo(t.vence_fecha, t.vence_hora, isoDia(new Date())) : plazo.texto}
            </Box>
          )}
          {t.estado !== 'por_hacer' && !hecha && (
            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
              <Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: COLOR_ESTADO[t.estado] }} />{NOMBRE_ESTADO[t.estado]}
            </Box>
          )}
          {t.checklist.length > 0 && (
            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}><ChecklistIcon sx={{ fontSize: 14 }} />{hechos}/{t.checklist.length}</Box>
          )}
          {!compacta && t.vinculos.length > 0 && (
            <Tooltip title={t.vinculos.map((v) => v.texto).join(' · ')}>
              {/* El texto va en su propio span: el «…» no sale sobre un flex (revisión celular 2026-10-12). */}
              <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, maxWidth: { xs: '100%', sm: 260 }, minWidth: 0 }}>
                <LinkIcon sx={{ fontSize: 14, flexShrink: 0 }} />
                <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t.vinculos.length === 1 ? t.vinculos[0].texto : `${t.vinculos.length} vínculos`}
                </Box>
              </Box>
            </Tooltip>
          )}
          {!compacta && t.etiquetas.map((e) => <Box key={e} component="span" sx={{ color: PALETA.dorado }}>#{e}</Box>)}
          {!compacta && t.lista && (
            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
              <Box component="span" sx={{ width: 7, height: 7, borderRadius: 0.5, bgcolor: t.lista_color || PALETA.apagado }} />{t.lista}
            </Box>
          )}
          {/* El responsable, escrito (2026-11-13): en el celular el globo de las iniciales no se ve. */}
          {conResponsable && (
            <Box component="span" sx={{ color: 'text.disabled' }}>{t.responsable ? nombreDePila(t.responsable) : 'Sin responsable'}</Box>
          )}
        </Box>
      </ButtonBase>
      {conResponsable && (
        <Tooltip title={t.responsable ? `Responsable: ${t.responsable}` : 'Sin responsable'}>
          <Box aria-label={t.responsable ? `Responsable: ${t.responsable}` : 'Sin responsable'} sx={{ width: 26, height: 26, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 600, bgcolor: t.responsable ? PALETA.guindaSuave : 'transparent', color: t.responsable ? 'primary.main' : 'text.disabled', border: t.responsable ? 'none' : '1px dashed', borderColor: 'divider' }}>
            {t.responsable ? iniciales(t.responsable) : '?'}
          </Box>
        </Tooltip>
      )}
    </Box>
  )
}
