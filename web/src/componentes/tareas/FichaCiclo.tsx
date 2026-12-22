/**
 * LA FICHA DE UN CICLO (2026-12-21): su recorrido de arriba abajo, fase por fase, con las fechas de cada una. Al tocar una fecha se
 * ve a quién obliga, qué dice la norma y su enlace, y desde ahí se crea la tarea, se corrige a mano o se oculta. La de una entidad
 * (un ministerio, un organismo) no tiene fases: sus fechas del año que viene van por proceso, y las pasadas se piden.
 */
import { useEffect, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Collapse from '@mui/material/Collapse'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Link from '@mui/material/Link'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { Recorrido } from './LineaCiclos'
import { ROTULO_CERTEZA, comoVa, cuantoFalta, masDias, periodo, porFase, porProceso, proximoDe, tiempoDe, type CicloGestion, type FechaGestion, type GestionPublica } from './gestionPublica'

export interface Correccion { desde: string | null; hasta: string; nota: string }

export default function FichaCiclo({ g, ciclo, fecha, soloLectura, alCerrar, alCorregir, alOcultar, alRestaurar, alCrearTarea, alLegislatura }: {
  g: GestionPublica
  ciclo: CicloGestion | null
  /** La fecha que se abre a la vista. */
  fecha: string | null
  soloLectura: boolean
  alCerrar: () => void
  alCorregir: (clave: string, c: Correccion) => Promise<void>
  alOcultar: (clave: string) => Promise<void>
  alRestaurar: (clave: string) => Promise<void>
  alCrearTarea: (f: FechaGestion, c: CicloGestion) => void
  alLegislatura: () => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [abierta, setAbierta] = useState<string | null>(null)
  const [pasadas, setPasadas] = useState(false)
  useEffect(() => { setAbierta(fecha); setPasadas(false) }, [fecha, ciclo?.clave])
  if (!ciclo) return null
  const fila = (f: FechaGestion) => (
    <FilaFecha key={f.clave} f={f} g={g} delCongreso={ciclo.sistema === 'legislatura'} abierta={abierta === f.clave} soloLectura={soloLectura}
      alPulsar={() => setAbierta(abierta === f.clave ? null : f.clave)} alCorregir={alCorregir} alOcultar={alOcultar} alRestaurar={alRestaurar}
      alCrearTarea={() => alCrearTarea(f, ciclo)} alLegislatura={alLegislatura} />
  )
  if (g.sistemas.some((s) => s.por_entidad && s.clave === ciclo.sistema)) {
    // Un año por delante: más allá, lo mismo se repite. La fecha con la que se abrió va siempre.
    const tope = masDias(g.hoy, 400)
    const vienen = ciclo.fechas.filter((f) => (f.hasta >= g.hoy && (f.desde ?? f.hasta) <= tope) || f.clave === fecha)
    const antes = ciclo.fechas.filter((f) => f.hasta < g.hoy && f.clave !== fecha)
    return (
      <Dialog open onClose={alCerrar} fullWidth maxWidth="sm" fullScreen={celular}>
        <DialogTitle>{ciclo.nombre}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">{ciclo.resumen}</Typography>
          <Typography sx={{ mt: 1.5, fontWeight: 600 }}>{proximoDe(ciclo, g.hoy)}</Typography>
          {porProceso(vienen).map((p) => (
            <Box key={p.proceso} component="section" sx={{ mt: 2.5 }}>
              <Typography component="h3" sx={{ m: 0, mb: 0.5, fontSize: 16, fontWeight: 600 }}>{p.proceso || 'Fechas añadidas'}</Typography>
              {p.fechas.map(fila)}
            </Box>
          ))}
          {antes.length > 0 && (
            <Box sx={{ mt: 2.5 }}>
              {pasadas && <Typography component="h3" sx={{ m: 0, mb: 0.5, fontSize: 16, fontWeight: 600 }}>Últimos seis meses</Typography>}
              {pasadas ? [...antes].reverse().map(fila) : <Button size="small" color="inherit" sx={{ ml: -0.75 }} onClick={() => setPasadas(true)}>Ver las que ya pasaron ({antes.length})</Button>}
            </Box>
          )}
        </DialogContent>
        <DialogActions><Button onClick={alCerrar}>Cerrar</Button></DialogActions>
      </Dialog>
    )
  }
  return (
    <Dialog open onClose={alCerrar} fullWidth maxWidth="sm" fullScreen={celular}>
      <DialogTitle>{ciclo.nombre}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary">{ciclo.resumen}</Typography>
        <Typography sx={{ mt: 1.5, fontWeight: 600 }}>{comoVa(ciclo, g.hoy)}</Typography>
        {ciclo.fases.length > 0 && <Recorrido c={ciclo} hoy={g.hoy} alto={8} sx={{ mt: 1, mb: 2.5 }} />}
        {porFase(ciclo).map(({ fase, fechas }, i, todas) => {
          const tiempo = fase ? tiempoDe(g.hoy, fase.desde, fase.hasta) : 'futura'
          return (
            // El carril de la izquierda une las fases; el nudo dice en cuál se está.
            <Box key={fase?.clave ?? 'sueltas'} sx={{ position: 'relative', pl: ciclo.fases.length ? 3.5 : 0, pb: i < todas.length - 1 ? 2.5 : 0 }}>
              {ciclo.fases.length > 0 && (
                <>
                  {i < todas.length - 1 && <Box aria-hidden sx={{ position: 'absolute', left: 6, top: 20, bottom: -2, borderLeft: '2px solid', borderColor: 'divider' }} />}
                  <Box aria-hidden sx={{ position: 'absolute', left: 0, top: 5, width: 14, height: 14, boxSizing: 'border-box', borderRadius: '50%', border: '2px solid',
                    borderColor: tiempo === 'actual' ? 'primary.main' : 'text.disabled', bgcolor: tiempo === 'actual' ? 'primary.main' : tiempo === 'pasada' ? 'text.disabled' : 'background.paper' }} />
                </>
              )}
              {fase ? (
                <>
                  <Box sx={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 1 }}>
                    <Typography component="h3" sx={{ m: 0, fontSize: 16, fontWeight: 600, color: tiempo === 'pasada' ? 'text.secondary' : 'text.primary' }}>{fase.nombre}</Typography>
                    <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{periodo(fase.desde, fase.hasta)}{fase.certeza === 'estimada' ? ', estimada' : ''}</Typography>
                  </Box>
                  {fase.detalle && <Typography variant="body2" color="text.secondary">{fase.detalle}</Typography>}
                </>
              ) : ciclo.fases.length > 0 && <Typography component="h3" sx={{ m: 0, fontSize: 16, fontWeight: 600 }}>Otras fechas</Typography>}
              {fechas.length > 0 && (
                <Box sx={{ mt: ciclo.fases.length ? 0.75 : 2 }}>
                  {fechas.map(fila)}
                </Box>
              )}
            </Box>
          )
        })}
      </DialogContent>
      <DialogActions><Button onClick={alCerrar}>Cerrar</Button></DialogActions>
    </Dialog>
  )
}

function FilaFecha({ f, g, delCongreso, abierta, soloLectura, alPulsar, alCorregir, alOcultar, alRestaurar, alCrearTarea, alLegislatura }: {
  f: FechaGestion; g: GestionPublica; delCongreso: boolean; abierta: boolean; soloLectura: boolean; alPulsar: () => void
  alCorregir: (clave: string, c: Correccion) => Promise<void>; alOcultar: (clave: string) => Promise<void>; alRestaurar: (clave: string) => Promise<void>
  alCrearTarea: () => void; alLegislatura: () => void
}) {
  const [editando, setEditando] = useState<Correccion | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const caja = useRef<HTMLDivElement>(null)
  // Abierta desde fuera (el calendario, la lista): se trae a la vista cuando la ventana ya está puesta.
  useEffect(() => {
    if (!abierta) { setEditando(null); setError(''); return }
    const t = window.setTimeout(() => caja.current?.scrollIntoView({ block: 'nearest' }), 320)
    return () => window.clearTimeout(t)
  }, [abierta])
  const paso = f.hasta < g.hoy
  const propia = f.clave.startsWith('propias-')
  const fuente = g.fuentes[f.fuente]
  const hacer = async (accion: () => Promise<void>) => {
    setOcupado(true)
    setError('')
    try { await accion(); setEditando(null) } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.') } finally { setOcupado(false) }
  }
  return (
    <Box ref={caja} sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
      <ButtonBase onClick={alPulsar} aria-expanded={abierta} sx={{ width: '100%', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', columnGap: 1.5, alignItems: 'baseline', textAlign: 'left', py: 0.9, minHeight: 40, borderRadius: '6px', '&:hover': { bgcolor: 'action.hover' } }}>
        <Typography component="span" sx={{ fontSize: 14, lineHeight: 1.4, fontWeight: f.principal && !paso ? 600 : 400, color: paso ? 'text.secondary' : 'text.primary' }}>{f.nombre}</Typography>
        <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary', textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{periodo(f.desde, f.hasta)}</Typography>
      </ButtonBase>
      <Collapse in={abierta} unmountOnExit>
        <Box sx={{ pb: 1.5, display: 'grid', gap: 0.5 }}>
          <Typography variant="body2" color="text.secondary">
            {[ROTULO_CERTEZA[f.certeza], cuantoFalta(g.hoy, f.hasta), f.responsable].filter(Boolean).join(' · ')}
          </Typography>
          {f.nota && <Typography variant="body2">{f.nota}</Typography>}
          {fuente && (
            <Typography variant="caption" color="text.secondary">
              {fuente.url ? <Link href={fuente.url} target="_blank" rel="noreferrer" color="inherit">{fuente.cita}</Link> : fuente.cita}
            </Typography>
          )}
          {editando && (
            <Box sx={{ mt: 1, display: 'grid', gap: 1.5 }}>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
                <TextField size="small" type="date" label="Empieza (si es un periodo)" value={editando.desde ?? ''} InputLabelProps={{ shrink: true }} sx={{ flex: '1 1 170px' }} onChange={(e) => setEditando({ ...editando, desde: e.target.value || null })} />
                <TextField size="small" type="date" label="Vence" value={editando.hasta} InputLabelProps={{ shrink: true }} sx={{ flex: '1 1 170px' }} onChange={(e) => setEditando({ ...editando, hasta: e.target.value })} />
              </Box>
              <TextField size="small" label="Nota (la norma o el comunicado)" value={editando.nota} multiline maxRows={3} inputProps={{ maxLength: 300 }} onChange={(e) => setEditando({ ...editando, nota: e.target.value })} />
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                <Button size="small" variant="contained" disabled={ocupado || !editando.hasta} onClick={() => void hacer(() => alCorregir(f.clave, editando))}>Guardar</Button>
                <Button size="small" color="inherit" disabled={ocupado} onClick={() => setEditando(null)}>Cancelar</Button>
              </Box>
            </Box>
          )}
          {!soloLectura && !editando && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 0.5, ml: -0.75 }}>
              {!paso && <Button size="small" onClick={alCrearTarea}>Crear tarea</Button>}
              {delCongreso ? <Button size="small" color="inherit" onClick={alLegislatura}>Corregir</Button> : (
                <>
                  <Button size="small" color="inherit" disabled={ocupado} onClick={() => setEditando({ desde: f.desde, hasta: f.hasta, nota: f.ajustada || propia ? f.nota : '' })}>Corregir</Button>
                  {f.ajustada && <Button size="small" color="inherit" disabled={ocupado} onClick={() => void hacer(() => alRestaurar(f.clave))}>Volver a la fecha calculada</Button>}
                  {propia ? <Button size="small" color="inherit" disabled={ocupado} onClick={() => void hacer(() => alRestaurar(f.clave))}>Quitar</Button>
                    : <Button size="small" color="inherit" disabled={ocupado} onClick={() => void hacer(() => alOcultar(f.clave))}>Ocultar</Button>}
                </>
              )}
            </Box>
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Box>
      </Collapse>
    </Box>
  )
}
