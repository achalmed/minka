/**
 * LA BARRA DE FECHAS (2026-11-24): «‹ Hoy ›», el título y las vistas (Día, 3 días, Semana, Mes). La misma de la Agenda en la
 * Matriz y el Tablero. En el celular las vistas no caben (Ley de Hick, 2026-11-13): un botón con la actual y su menú.
 */
import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'

export default function NavegarDias<V extends string>({ vista, vistas, titulo, alMover, alHoy, alVista, etiqueta, sinFechas = false, children }: {
  vista: V
  vistas: readonly (readonly [V, string])[]
  titulo: string
  alMover: (n: number) => void
  alHoy: () => void
  alVista: (v: V) => void
  /** Para quien usa lector de pantalla: «Vista del calendario», «Días que se ven». */
  etiqueta: string
  /** Se ve todo: sin flechas ni «Hoy» (no hay días que mover). */
  sinFechas?: boolean
  /** Junto al título: cuántas se ven. */
  children?: React.ReactNode
}) {
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, flex: 1, minWidth: 0, flexBasis: { xs: '100%', sm: 0 } }}>
      <Box sx={{ display: 'flex', alignItems: 'center' }}>
        {!sinFechas && (
          <>
            <IconButton onClick={() => alMover(-1)} aria-label="Anterior"><ChevronLeftIcon /></IconButton>
            <Button size="small" variant="outlined" onClick={alHoy} sx={{ mx: 0.5 }}>Hoy</Button>
            <IconButton onClick={() => alMover(1)} aria-label="Siguiente"><ChevronRightIcon /></IconButton>
          </>
        )}
        <Button
          size="small" color="inherit" endIcon={<ArrowDropDownIcon />} aria-haspopup="menu" aria-label={etiqueta}
          onClick={(e) => setMenu(e.currentTarget)} sx={{ display: { xs: 'inline-flex', sm: 'none' }, ml: 0.5, whiteSpace: 'nowrap' }}
        >
          {vistas.find(([v]) => v === vista)?.[1] ?? 'Vista'}
        </Button>
        <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}>
          {vistas.map(([v, nombre]) => (
            <MenuItem key={v} selected={v === vista} onClick={() => { setMenu(null); alVista(v) }}>{nombre}</MenuItem>
          ))}
        </Menu>
      </Box>
      <Box sx={{ flex: 1, minWidth: 150, flexBasis: { xs: '100%', sm: 'auto' }, order: { xs: 3, sm: 0 }, display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 1 }}>
        <Typography component="h2" sx={{ fontSize: { xs: 16, sm: 20 }, fontWeight: 600, '&::first-letter': { textTransform: 'uppercase' } }}>{titulo}</Typography>
        {children}
      </Box>
      <ToggleButtonGroup size="small" exclusive value={vista} onChange={(_, v: V | null) => v && alVista(v)} aria-label={etiqueta} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>
        {vistas.map(([v, nombre]) => <ToggleButton key={v} value={v} sx={{ textTransform: 'none', px: 1.5, whiteSpace: 'nowrap' }}>{nombre}</ToggleButton>)}
      </ToggleButtonGroup>
    </Box>
  )
}
