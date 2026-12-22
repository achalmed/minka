/**
 * LEGISLATURA Y RECESO (2026-12-21). Edison: «debemos tener en cuenta los periodos de legislatura… configurar incluso
 * manualmente y que esté configurado automáticamente». Las fechas salen solas del Reglamento del Congreso y de la
 * ampliación publicada (minka/legislatura.py); aquí se ven, se corrigen y se vuelve a las del Reglamento.
 */
import { useCallback, useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import LinearProgress from '@mui/material/LinearProgress'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api } from '@qillqa/tiqsi'
import { avisarCambio, mensajeError, viva } from './datos'
import { fechasDe, type Legislatura, type PeriodoLegislatura } from './legislatura'

const RUTA = '/api/agenda/legislatura'

export default function DialogoLegislatura({ abierto, soloLectura, alCerrar }: { abierto: boolean; soloLectura: boolean; alCerrar: () => void }) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [datos, setDatos] = useState<Legislatura | null>(null)
  const [editando, setEditando] = useState<PeriodoLegislatura | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')

  const leer = useCallback(() => {
    setError('')
    api<Legislatura>(RUTA, viva()).then(setDatos).catch((e) => setError(mensajeError(e)))
  }, [])
  useEffect(() => { if (abierto) { setEditando(null); leer() } }, [abierto, leer])

  const guardar = async (ruta: string, method: 'PUT' | 'DELETE', cuerpo?: object) => {
    setOcupado(true)
    setError('')
    try {
      setDatos(await api<Legislatura>(ruta, { method, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) }))
      setEditando(null)
      avisarCambio()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado(false)
    }
  }
  const poner = (c: Partial<PeriodoLegislatura>) => setEditando((p) => (p ? { ...p, ...c } : p))
  const fecha = (campo: 'desde' | 'hasta' | 'ampliada_hasta', rotulo: string) => (
    <TextField size="small" type="date" label={rotulo} value={editando?.[campo] ?? ''} InputLabelProps={{ shrink: true }} sx={{ flex: '1 1 150px' }}
      onChange={(e) => poner({ [campo]: e.target.value || (campo === 'ampliada_hasta' ? null : '') })} />
  )

  return (
    <Dialog open={abierto} onClose={alCerrar} fullWidth maxWidth="sm" fullScreen={celular}>
      <DialogTitle>Legislatura y receso</DialogTitle>
      <DialogContent>
        {!datos && !error && <LinearProgress />}
        {datos && (
          <>
            <Typography sx={{ fontWeight: 600 }}>{datos.hoy.texto}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 1.5 }}>
              En el receso no hay Pleno ni comisiones ordinarias. La Comisión Permanente, las comisiones investigadoras y las sesiones sueltas se mantienen.
            </Typography>
            {datos.periodos.map((p) => (
              <Box key={p.clave} sx={{ py: 1.25, borderTop: '1px solid', borderColor: 'divider' }}>
                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{p.nombre}</Typography>
                    <Typography variant="body2" color="text.secondary">{fechasDe(p)}{p.ajustado ? ' · corregida a mano' : ''}</Typography>
                    {p.nota && editando?.clave !== p.clave && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{p.nota}</Typography>}
                  </Box>
                  {!soloLectura && editando?.clave !== p.clave && (
                    <Button size="small" color="inherit" disabled={ocupado} onClick={() => { setError(''); setEditando(p) }} aria-label={`Corregir la ${p.nombre}`} sx={{ flexShrink: 0, color: 'text.secondary' }}>Corregir</Button>
                  )}
                </Box>
                {editando?.clave === p.clave && (
                  <Box sx={{ mt: 1.5, display: 'grid', gap: 1.5 }}>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
                      {fecha('desde', 'Empieza')}
                      {fecha('hasta', 'Termina')}
                      {fecha('ampliada_hasta', 'Ampliada hasta')}
                    </Box>
                    {editando.ampliada_hasta && (
                      <FormControlLabel sx={{ ml: 0 }} control={<Switch checked={editando.comisiones} onChange={(_, v) => poner({ comisiones: v })} />}
                        label={<Typography variant="body2">También sesionan las comisiones en los días ampliados</Typography>} />
                    )}
                    <TextField size="small" label="Nota (la norma o el acuerdo)" value={editando.nota} multiline maxRows={3} inputProps={{ maxLength: 300 }} onChange={(e) => poner({ nota: e.target.value })} />
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                      <Button size="small" variant="contained" disabled={ocupado || !editando.desde || !editando.hasta}
                        onClick={() => void guardar(`${RUTA}/${p.clave}`, 'PUT', { desde: editando.desde, hasta: editando.hasta, ampliada_hasta: editando.ampliada_hasta, comisiones: Boolean(editando.ampliada_hasta) && editando.comisiones, nota: editando.nota })}>Guardar</Button>
                      <Button size="small" color="inherit" disabled={ocupado} onClick={() => setEditando(null)}>Cancelar</Button>
                      {p.ajustado && <Button size="small" color="inherit" disabled={ocupado} onClick={() => void guardar(`${RUTA}/${p.clave}`, 'DELETE')}>Volver a las fechas oficiales</Button>}
                    </Box>
                  </Box>
                )}
              </Box>
            ))}
            {!soloLectura && (
              <FormControlLabel sx={{ mt: 1, ml: 0 }} control={<Switch checked={datos.omitir} disabled={ocupado} onChange={(_, v) => void guardar(RUTA, 'PUT', { omitir: v })} />}
                label={<Typography variant="body2">Omitir las sesiones ordinarias en el receso</Typography>} />
            )}
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              Fechas del Reglamento del Congreso, artículos 44 y 48.
            </Typography>
          </>
        )}
        {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions><Button onClick={alCerrar}>Cerrar</Button></DialogActions>
    </Dialog>
  )
}
