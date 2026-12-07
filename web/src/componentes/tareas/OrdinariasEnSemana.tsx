/**
 * SIN SESIONES ORDINARIAS EN LA SEMANA DE REPRESENTACIÓN (2026-10-31). Edison: «dentro de la semana de representación
 * no hay sesión ordinaria». La Agenda omite sola la serie del Pleno o de una comisión en esos días
 * (minka/agenda_reglas.py). Lo automático se muestra y se puede apagar: una línea tenue dice cuántas se omitieron en
 * lo que se ve; su ventana las lista con «Sí hay sesión» (reactivar esa fecha) y deja apagar la regla.
 */
import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api } from '@qillqa/tiqsi'
import { LineaAtencion } from './MarcaCruce'
import { avisarCambio, mensajeError } from './datos'
import type { EventoAgenda } from './tipos'

const cuando = (e: EventoAgenda) => {
  const d = new Date(e.inicio)
  const fecha = d.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' })
  return e.todo_el_dia ? fecha : `${fecha} · ${d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}`
}

export function textoOmitidas(n: number, omitir: boolean): string {
  if (!omitir) return 'Las sesiones ordinarias se muestran también en la Semana de representación'
  return n === 1 ? 'Una sesión ordinaria omitida: Semana de representación' : `${n} sesiones ordinarias omitidas: Semana de representación`
}

export default function OrdinariasEnSemana({ omitidas, reactivadas, omitir, soloLectura, alCambiar, sx }: {
  /** Las ocurrencias que no van (de `omitidas`). */
  omitidas: EventoAgenda[]
  /** Las que caen en la Semana y sí van (reactivadas, o todas con la regla apagada). */
  reactivadas: EventoAgenda[]
  omitir: boolean
  soloLectura: boolean
  alCambiar: () => void
  sx?: object
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [abierta, setAbierta] = useState(false)
  const [ocupado, setOcupado] = useState('')
  const [error, setError] = useState('')
  if (!omitidas.length && !reactivadas.length) return null

  const cambiar = async (clave: string, accion: () => Promise<unknown>) => {
    setOcupado(clave)
    setError('')
    try {
      await accion()
      avisarCambio()
      alCambiar()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado('')
    }
  }
  const enSr = (e: EventoAgenda, activa: boolean) =>
    cambiar(e.clave ?? '', () => api(`/api/agenda/eventos/${e.id}/en-sr`, { method: 'POST', body: JSON.stringify({ fecha: e.ocurrencia, activa }) }))
  const regla = (valor: boolean) =>
    cambiar('regla', () => api('/api/agenda/ordinarias-en-sr', { method: 'PUT', body: JSON.stringify({ omitir: valor }) }))

  const fila = (e: EventoAgenda, omitida: boolean) => (
    <Box key={e.clave} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1, borderTop: '1px solid', borderColor: 'divider' }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600, color: omitida ? 'text.secondary' : 'text.primary', textDecoration: omitida ? 'line-through' : 'none' }} noWrap>
          {e.titulo}
        </Typography>
        <Typography variant="caption" color="text.secondary">{cuando(e)} · {e.semana}</Typography>
      </Box>
      {!soloLectura && omitir && (
        <Button size="small" color="inherit" disabled={!!ocupado} onClick={() => void enSr(e, omitida)} sx={{ flexShrink: 0, color: 'text.secondary' }}>
          {omitida ? 'Sí hay sesión' : 'Omitir'}
        </Button>
      )}
    </Box>
  )

  return (
    <>
      <LineaAtencion texto={textoOmitidas(omitidas.length, omitir)} alPulsar={() => setAbierta(true)} sx={sx} />
      <Dialog open={abierta} onClose={() => setAbierta(false)} fullWidth maxWidth="sm" fullScreen={celular}>
        <DialogTitle>Sesiones ordinarias en la Semana de representación</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            En la Semana de representación no se agendan sesiones ordinarias; marque las que sí haya.
          </Typography>
          {error && <Typography variant="body2" color="error" sx={{ mb: 1 }}>{error}</Typography>}
          {omitidas.map((e) => fila(e, true))}
          {reactivadas.map((e) => fila(e, false))}
          {!soloLectura && (
            <FormControlLabel
              sx={{ mt: 1.5 }}
              control={<Switch checked={omitir} disabled={!!ocupado} onChange={(_, v) => void regla(v)} />}
              label={<Typography variant="body2">Omitir las ordinarias en la Semana de representación</Typography>}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
