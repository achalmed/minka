/** Los ajustes del calendario de la gestión pública (2026-12-21): qué se ve en la Agenda, lo oculto y añadir una fecha a mano; y las
 *  opciones de un selector con los sistemas y las entidades. */
import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import ListSubheader from '@mui/material/ListSubheader'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { Segmentado } from '@qillqa/tiqsi/estilo'
import { mensajeError } from './datos'
import { periodo, type GestionPublica, type ModoCalendario } from './gestionPublica'

export interface FechaPropia { sistema: string; nombre: string; desde: string | null; hasta: string; nota: string }
const VACIA: FechaPropia = { sistema: '', nombre: '', desde: null, hasta: '', nota: '' }

/** Los sistemas del Estado y, bajo el nombre de su grupo, cada entidad. Es una lista, no un componente: un `select` lee sus hijos. */
export function opcionesDe(g: Pick<GestionPublica, 'sistemas' | 'ciclos'>) {
  const subtitulo = (clave: string, t: string) => <ListSubheader key={`grupo-${clave}`} sx={{ lineHeight: '32px', fontSize: 12.5, bgcolor: 'background.paper' }}>{t}</ListSubheader>
  return [
    subtitulo('sistemas', 'Sistemas del Estado'),
    ...g.sistemas.filter((s) => !s.por_entidad).map((s) => <MenuItem key={s.clave} value={s.clave}>{s.nombre}</MenuItem>),
    ...g.sistemas.filter((s) => s.por_entidad).flatMap((s) => [
      subtitulo(s.clave, s.nombre),
      ...g.ciclos.filter((c) => c.sistema === s.clave).map((c) => <MenuItem key={c.clave} value={c.clave}>{c.nombre}</MenuItem>),
    ]),
  ]
}

export function DialogoAnadirFecha({ abierto, g, alCerrar, alGuardar }: { abierto: boolean; g: GestionPublica; alCerrar: () => void; alGuardar: (f: FechaPropia) => Promise<void> }) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [f, setF] = useState(VACIA)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { if (abierto) { setF(VACIA); setError('') } }, [abierto])
  const poner = (c: Partial<FechaPropia>) => setF((x) => ({ ...x, ...c }))
  const guardar = async () => {
    setOcupado(true)
    setError('')
    try { await alGuardar(f); alCerrar() } catch (e) { setError(mensajeError(e)) } finally { setOcupado(false) }
  }
  return (
    <Dialog open={abierto} onClose={alCerrar} fullWidth maxWidth="xs" fullScreen={celular}>
      <DialogTitle>Añadir una fecha</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gap: 2, pt: 1 }}>
          <TextField size="small" label="Qué vence" value={f.nombre} autoFocus inputProps={{ maxLength: 160 }} onChange={(e) => poner({ nombre: e.target.value })} />
          <TextField size="small" select label="Sistema o entidad" value={f.sistema} onChange={(e) => poner({ sistema: e.target.value })} SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 420 } } } }}>
            {opcionesDe(g)}
          </TextField>
          <TextField size="small" type="date" label="Vence" value={f.hasta} InputLabelProps={{ shrink: true }} onChange={(e) => poner({ hasta: e.target.value })} />
          <TextField size="small" type="date" label="Empieza (si es un periodo)" value={f.desde ?? ''} InputLabelProps={{ shrink: true }} onChange={(e) => poner({ desde: e.target.value || null })} />
          <TextField size="small" label="Nota (la norma o el comunicado)" value={f.nota} multiline maxRows={3} inputProps={{ maxLength: 300 }} onChange={(e) => poner({ nota: e.target.value })} />
          {error && <Alert severity="error">{error}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={alCerrar}>Cancelar</Button>
        <Button variant="contained" disabled={ocupado || !f.nombre.trim() || !f.sistema || !f.hasta} onClick={() => void guardar()}>Añadir</Button>
      </DialogActions>
    </Dialog>
  )
}

export function DialogoEnAgenda({ abierto, g, alCerrar, alModo, alRestaurar }: {
  abierto: boolean; g: GestionPublica; alCerrar: () => void; alModo: (m: ModoCalendario) => Promise<void>; alRestaurar: (clave: string) => Promise<void>
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [error, setError] = useState('')
  const hacer = (p: Promise<void>) => { setError(''); p.catch((e) => setError(mensajeError(e))) }
  return (
    <Dialog open={abierto} onClose={alCerrar} fullWidth maxWidth="xs" fullScreen={celular}>
      <DialogTitle>Qué se ve en la Agenda</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Las fechas de la gestión pública van bajo el número del día y en «Hoy», para todo el equipo. No envían avisos.
        </Typography>
        <Segmentado valor={g.en_calendario} etiqueta="Fechas en la Agenda" alElegir={(m) => hacer(alModo(m))}
          opciones={[{ v: 'principales', t: 'Principales' }, { v: 'todas', t: 'Todas' }, { v: 'ninguna', t: 'Ninguna' }]} />
        {g.ocultas.length > 0 && (
          <Box sx={{ mt: 3 }}>
            <Typography component="h3" sx={{ m: 0, mb: 0.5, fontSize: 14, fontWeight: 600 }}>Fechas ocultas</Typography>
            {g.ocultas.map((f) => (
              <Box key={f.clave} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, borderTop: '1px solid', borderColor: 'divider' }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2">{f.nombre}</Typography>
                  <Typography variant="caption" color="text.secondary">{periodo(f.desde, f.hasta)}</Typography>
                </Box>
                <Button size="small" color="inherit" onClick={() => hacer(alRestaurar(f.clave))}>Mostrar</Button>
              </Box>
            ))}
          </Box>
        )}
        {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions><Button onClick={alCerrar}>Cerrar</Button></DialogActions>
    </Dialog>
  )
}
