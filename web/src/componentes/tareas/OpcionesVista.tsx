/**
 * MOSTRAR, AGRUPAR, ORDENAR Y FILTRAR (2026-11-24, Edison), en el Tablero y la Matriz. En el escritorio, tres listas y el botón
 * «Filtros»; en el celular, un solo botón «Vista» con todo. Lo puesto en los filtros se quita de un toque. Lo elegido se recuerda
 * en el equipo, por vista. Lo puro está en vistaTareas.ts.
 */
import { useCallback, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import MenuItem from '@mui/material/MenuItem'
import Popover from '@mui/material/Popover'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import TuneIcon from '@mui/icons-material/Tune'
import type { FiltroClase } from './organizar'
import { CUADRANTES } from './tipos'
import { filtrosPuestos, gruposDe, NOMBRE_GRUPO, NOMBRE_ORDEN, NOMBRE_PLAZO, ordenesDe, VISTA_OMISION, vistaDe, type FiltroPlazo, type VistaTareas } from './vistaTareas'

type Pantalla = 'tablero' | 'matriz'
const clave = (p: Pantalla) => `minka_vista_${p}`

/** La vista elegida de una pantalla, recordada en el equipo. */
export function useVistaTareas(p: Pantalla): [VistaTareas, (cambio: Partial<VistaTareas>) => void] {
  const leer = (x: Pantalla): VistaTareas => {
    try { return vistaDe(JSON.parse(localStorage.getItem(clave(x)) ?? '{}'), x) } catch { return VISTA_OMISION }
  }
  const [todas, setTodas] = useState<Record<Pantalla, VistaTareas>>(() => ({ tablero: leer('tablero'), matriz: leer('matriz') }))
  const cambiar = useCallback((cambio: Partial<VistaTareas>) => {
    setTodas((x) => {
      const v = { ...x[p], ...cambio }
      try { localStorage.setItem(clave(p), JSON.stringify(v)) } catch { /* sin almacenamiento: solo en esta página */ }
      return { ...x, [p]: v }
    })
  }, [p])
  return [todas[p], cambiar]
}

const NOMBRE_MOSTRAR: Record<FiltroClase, string> = { todas: 'Todo', interna: 'Solo tareas', externa: 'Solo reuniones y eventos' }

/** Una lista con su rótulo delante («Agrupar: Plazo»). */
function Lista({ rotulo, valor, opciones, alElegir, ancha, cuentas }: {
  rotulo: string; valor: string; opciones: [string, string][]; alElegir: (v: string) => void; ancha?: boolean; cuentas?: Record<string, number>
}) {
  return (
    <TextField
      select size="small" value={valor} onChange={(e) => alElegir(e.target.value)} fullWidth={ancha}
      inputProps={{ 'aria-label': rotulo }}
      SelectProps={{
        displayEmpty: true,
        renderValue: (v) => <><Box component="span" sx={{ color: 'text.secondary' }}>{rotulo}: </Box>{opciones.find(([k]) => k === v)?.[1] ?? ''}</>,
      }}
      sx={{ '& .MuiInputBase-root': { bgcolor: 'background.paper', fontSize: 14 } }}
    >
      {opciones.map(([k, t]) => (
        <MenuItem key={k} value={k}>
          {t}{cuentas && <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 0.75 }}>{cuentas[k]}</Typography>}
        </MenuItem>
      ))}
    </TextField>
  )
}

export default function OpcionesVista({ pantalla, vista, alCambiar, clase, alClase, cuentas, etiquetas }: {
  pantalla: Pantalla
  vista: VistaTareas
  alCambiar: (cambio: Partial<VistaTareas>) => void
  clase: FiltroClase
  alClase: (c: FiltroClase) => void
  cuentas: Record<FiltroClase, number>
  etiquetas: string[]
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  const puestos = filtrosPuestos(vista)
  const cambiado = vista.orden !== 'propio' || vista.grupo !== 'ninguno' || clase !== 'todas'
  const mostrar = <Lista key="m" ancha={celular} rotulo="Mostrar" valor={clase} cuentas={cuentas} opciones={(Object.keys(NOMBRE_MOSTRAR) as FiltroClase[]).map((c) => [c, NOMBRE_MOSTRAR[c]])} alElegir={(v) => alClase(v as FiltroClase)} />
  const grupo = <Lista key="g" ancha={celular} rotulo="Agrupar" valor={vista.grupo} opciones={gruposDe(pantalla).map((g) => [g, NOMBRE_GRUPO[g]])} alElegir={(v) => alCambiar({ grupo: v as VistaTareas['grupo'] })} />
  const orden = <Lista key="o" ancha={celular} rotulo="Ordenar" valor={vista.orden} opciones={ordenesDe(pantalla).map((o) => [o, pantalla === 'matriz' && o === 'propio' ? 'Recomendado' : NOMBRE_ORDEN[o]])} alElegir={(v) => alCambiar({ orden: v as VistaTareas['orden'] })} />
  return (
    <>
      {!celular && <>{mostrar}{grupo}{orden}</>}
      <Button
        variant="outlined" color="inherit" startIcon={<TuneIcon />} onClick={(e) => setAncla(e.currentTarget)} aria-haspopup="dialog"
        sx={{ bgcolor: 'background.paper', fontWeight: puestos.length || (celular && cambiado) ? 700 : 400 }}
      >
        {celular ? 'Vista' : 'Filtros'}{puestos.length ? ` ${puestos.length}` : ''}
      </Button>
      {puestos.map((f) => <Chip key={f.clave} label={f.texto} onDelete={() => alCambiar({ [f.clave]: '' })} />)}
      <Popover open={Boolean(ancla)} anchorEl={ancla} onClose={() => setAncla(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} slotProps={{ paper: { sx: { mt: 0.75, p: 1.5, width: 300, maxWidth: '92vw', borderRadius: 2.5 } } }}>
        <Box sx={{ display: 'grid', gap: 1.25 }}>
          {celular && <>{mostrar}{grupo}{orden}<Divider /></>}
          {pantalla === 'tablero' && <Lista ancha rotulo="Prioridad" valor={vista.prioridad} opciones={[['', 'Cualquiera'], ...CUADRANTES.map((c): [string, string] => [c.clave, c.titulo])]} alElegir={(v) => alCambiar({ prioridad: v as VistaTareas['prioridad'] })} />}
          <Lista ancha rotulo="Plazo" valor={vista.plazo} opciones={Object.entries(NOMBRE_PLAZO)} alElegir={(v) => alCambiar({ plazo: v as FiltroPlazo })} />
          {(etiquetas.length > 0 || vista.etiqueta) && (
            <Lista ancha rotulo="Etiqueta" valor={vista.etiqueta} opciones={[['', 'Cualquiera'], ...[...new Set([...etiquetas, ...(vista.etiqueta ? [vista.etiqueta] : [])])].map((e): [string, string] => [e, `#${e}`])]} alElegir={(v) => alCambiar({ etiqueta: v })} />
          )}
          {(puestos.length > 0 || cambiado) && (
            <Button size="small" color="inherit" sx={{ justifySelf: 'start', color: 'text.secondary' }} onClick={() => { alCambiar(VISTA_OMISION); alClase('todas'); setAncla(null) }}>Volver a lo normal</Button>
          )}
        </Box>
      </Popover>
    </>
  )
}

/** El título de un grupo dentro de una columna o un cuadrante. */
export function RotuloGrupo({ titulo, n }: { titulo: string; n: number }) {
  return (
    <Typography component="h4" sx={{ fontSize: 12, fontWeight: 600, color: 'text.secondary', px: 0.5, pt: 0.5, lineHeight: 1.4 }}>
      {titulo} <Box component="span" sx={{ fontWeight: 400 }}>{n}</Box>
    </Typography>
  )
}
