/**
 * EL BOTÓN «ESTADO» DE LA TARJETA (2026-11-24, Edison: «el diputado le dice: a esa reunión no voy a ir; entonces ella
 * rápidamente lo cambia a descartar»). Confirmar y Descartar van primero y con color; debajo, los demás estados. En una
 * fecha de una serie, el cambio es de esa fecha (o de ella y las siguientes) y en lugar de Descartar va Cancelar: la
 * sesión queda tachada, a la vista. Lo descartado sale del calendario, no avisa a nadie y se recupera en «Descartadas».
 */
import { useState, type MouseEvent } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import ListItemIcon from '@mui/material/ListItemIcon'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import CheckIcon from '@mui/icons-material/Check'
import CloseIcon from '@mui/icons-material/Close'
import PauseIcon from '@mui/icons-material/Pause'
import DoneAllIcon from '@mui/icons-material/DoneAll'
import BlockIcon from '@mui/icons-material/Block'
import EventBusyOutlinedIcon from '@mui/icons-material/EventBusyOutlined'
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty'
import { api, PALETA } from '@qillqa/tiqsi'
import { anunciarSolicitudes, avisarCambio, mensajeError } from './datos'
import { ESTADOS_DE_FECHA, type Alcance } from './estadoDeFecha'
import type { EventoAgenda } from './tipos'
import { avisoBreve } from './apoyo'
import { estadosPara } from './estadosDeTarjeta'
import { ofrecerPublicar } from './reserva'

const ICONO: Record<string, React.ReactNode> = {
  confirmado: <CheckIcon fontSize="small" />, descartado: <CloseIcon fontSize="small" />, suspendido: <PauseIcon fontSize="small" />,
  cancelado: <BlockIcon fontSize="small" />, realizado: <DoneAllIcon fontSize="small" />, propuesto: <HourglassEmptyIcon fontSize="small" />,
}
const HECHO: Record<string, string> = {
  confirmado: 'Confirmada.', descartado: 'Descartada: queda en «Descartadas» por si hace falta.', suspendido: 'Suspendida.',
  cancelado: 'Cancelada.', realizado: 'Realizada.', propuesto: 'Vuelve a por confirmar.',
}

/** El verde y el rojo, suaves (2026-11-24, Edison: «el color es muy intenso»): se distinguen sin gritar. Funciones: la paleta
 *  es del anfitrión y se lee al usarla (claro u oscuro), no al importar. */
export const sxConfirmar = () => ({
  bgcolor: `color-mix(in srgb, ${PALETA.exito} 11%, transparent)`, color: PALETA.exito,
  '&:hover': { bgcolor: `color-mix(in srgb, ${PALETA.exito} 18%, transparent)` },
})
export const sxDescartar = () => ({
  bgcolor: `color-mix(in srgb, ${PALETA.error} 6%, transparent)`, color: PALETA.error,
  '&:hover': { bgcolor: `color-mix(in srgb, ${PALETA.error} 12%, transparent)` },
})

/** Cambia el estado: de una fecha de una serie, solo el suyo (o el de las siguientes); lo demás, entero. */
export async function cambiarEstado(e: EventoAgenda, estado: string, alcance: Alcance = 'fecha'): Promise<void> {
  const deFecha = Boolean(e.recurrencia && e.ocurrencia && ESTADOS_DE_FECHA.includes(e.estado))
  if (deFecha) await api(`/api/agenda/eventos/${e.id}/ocurrencia`, { method: 'POST', body: JSON.stringify({ fecha: e.ocurrencia, estado, alcance }) })
  else await api(`/api/agenda/eventos/${e.id}/estado`, { method: 'POST', body: JSON.stringify({ estado }) })
  if (estado !== 'propuesto') anunciarSolicitudes({ ids: [e.id], cambio: null, sale: estado === 'descartado' })
  // Lo simple se deshace desde el propio aviso (2026-12-13): vuelve al estado de antes. Una fecha de una serie, no:
  // su vuelta atrás depende del alcance y se hace desde su menú.
  const antes = e.estado
  const deshacer = !deFecha && antes && antes !== estado ? {
    etiqueta: 'Deshacer',
    alHacer: () => void api(`/api/agenda/eventos/${e.id}/estado`, { method: 'POST', body: JSON.stringify({ estado: antes }) })
      .then(() => { avisoBreve('Deshecho.'); avisarCambio() }, () => avisoBreve('No se pudo deshacer.')),
  } : undefined
  avisoBreve(HECHO[estado] ?? 'Estado cambiado.', deshacer)
  avisarCambio()
  if (estado === 'confirmado' && await ofrecerPublicar(e)) avisarCambio()
}

/** «Estado ▾»: Confirmar y Descartar (o Cancelar, en una serie) arriba y con color; debajo, lo demás. */
export function BotonEstado({ e, alSalir, alFallar, alQuitar }: {
  e: EventoAgenda
  alSalir?: () => void
  alFallar: (texto: string) => void
  /** Lo por confirmar puesto en el calendario: también se quita de él. */
  alQuitar?: () => void
}) {
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  const [alcance, setAlcance] = useState<Alcance>('fecha')
  const [ocupado, setOcupado] = useState(false)
  const { primeros, otros, deSerie } = estadosPara(e)
  const diaCorto = e.ocurrencia ? `${e.ocurrencia.slice(8, 10)}/${e.ocurrencia.slice(5, 7)}` : ''
  const elegir = async (estado: string) => {
    setAncla(null)
    setOcupado(true)
    try {
      await cambiarEstado(e, estado, alcance)
      if (estado === 'descartado') alSalir?.()
    } catch (x) {
      alFallar(mensajeError(x))
    } finally {
      setOcupado(false)
    }
  }
  return (
    <>
      <Button size="small" variant="outlined" color="inherit" endIcon={<ArrowDropDownIcon />} disabled={ocupado} aria-haspopup="menu"
        onClick={(ev: MouseEvent<HTMLElement>) => { setAlcance('fecha'); setAncla(ev.currentTarget) }} sx={{ borderColor: 'divider' }}>
        Estado
      </Button>
      <Menu anchorEl={ancla} open={ancla !== null} onClose={() => setAncla(null)}>
        {deSerie && (
          <Box component="li" sx={{ px: 1.5, pb: 1, listStyle: 'none' }}>
            <ToggleButtonGroup size="small" exclusive value={alcance} onChange={(_, v: Alcance | null) => v && setAlcance(v)} aria-label="A qué fechas se aplica">
              <ToggleButton value="fecha" sx={{ textTransform: 'none', px: 1.25 }}>Solo el {diaCorto}</ToggleButton>
              <ToggleButton value="siguientes" sx={{ textTransform: 'none', px: 1.25 }}>Y las siguientes</ToggleButton>
            </ToggleButtonGroup>
          </Box>
        )}
        {primeros.map((x) => {
          const si = x.estado === 'confirmado'
          const color = si ? PALETA.exito : PALETA.error
          return (
            <MenuItem key={x.estado} disabled={x.estado === e.estado} onClick={() => void elegir(x.estado)}
              sx={{ mx: 0.75, mb: 0.5, borderRadius: 1.5, py: 1, fontWeight: 700, color, bgcolor: `color-mix(in srgb, ${color} 12%, transparent)`,
                '&:hover, &.Mui-focusVisible': { bgcolor: `color-mix(in srgb, ${color} 22%, transparent)` } }}>
              <ListItemIcon sx={{ color }}>{ICONO[x.estado]}</ListItemIcon>{x.nombre}
            </MenuItem>
          )
        })}
        <Divider />
        {otros.map((x) => (
          <MenuItem key={x.estado} disabled={x.estado === e.estado} onClick={() => void elegir(x.estado)}>
            <ListItemIcon>{ICONO[x.estado]}</ListItemIcon>{x.nombre}
          </MenuItem>
        ))}
        {alQuitar && (
          <MenuItem onClick={() => { setAncla(null); alQuitar() }}>
            <ListItemIcon><EventBusyOutlinedIcon fontSize="small" /></ListItemIcon>Quitar del calendario
          </MenuItem>
        )}
      </Menu>
    </>
  )
}
