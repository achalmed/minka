/**
 * Lo que se decide de una SOLICITUD (por confirmar o descartada): Confirmar, Mover (fecha y hora) y Descartar. Una sola
 * pieza para la lista «Por confirmar» y para la tarjeta del calendario (2026-11-24): se decide igual en las dos. Confirmar
 * y Descartar, primero en la tarjeta. Dos formas: en la lista, Confirmar en tinta, Mover y Descartar; en la tarjeta, todo
 * en una línea con el color suave de cada decisión.
 */
import { useState, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Alert from '@mui/material/Alert'
import CheckIcon from '@mui/icons-material/Check'
import CloseIcon from '@mui/icons-material/Close'
import ScheduleIcon from '@mui/icons-material/Schedule'
import { api, PALETA } from '@qillqa/tiqsi'
import { anunciarSolicitudes, avisarCambio, mensajeError } from './datos'
import { sxConfirmar, sxDescartar } from './AccionesActividad'
import { horaDe, isoDia } from './calendario'
import type { EventoAgenda } from './tipos'
import { avisoBreve } from './apoyo'
import { ofrecerPublicar } from './reserva'

/** La etiqueta de lo que se ve en el calendario sin estar decidido. */
export function EtiquetaPorConfirmar({ parte = false }: { /** En una columna angosta pasa a dos líneas en vez de cortarse. */ parte?: boolean }) {
  return (
    <Box component="span" sx={{ flexShrink: 0, display: 'inline-block', px: 0.75, borderRadius: 1, bgcolor: PALETA.texto, color: PALETA.superficie, fontSize: 11, fontWeight: 600, lineHeight: '16px', letterSpacing: -0.1, whiteSpace: parte ? 'normal' : 'nowrap' }}>
      Por confirmar
    </Box>
  )
}

/** «Coincide con «Pleno» 10:00 y 1 más»: lo que ya ocupa esa hora en lo confirmado. */
export function LineaChoque({ e }: { e: EventoAgenda }) {
  const choque = e.choques?.[0]
  if (!choque) return null
  return (
    <Box component="span" sx={{ display: 'block', fontSize: 12, lineHeight: 1.5, overflowWrap: 'anywhere', color: choque.gravedad === 'alta' ? PALETA.error : PALETA.aviso }}>
      Coincide a las {horaDe(choque.desde)} con {choque.titulo}{(e.choques?.length ?? 0) > 1 ? ` y ${(e.choques?.length ?? 1) - 1} más` : ''}
    </Box>
  )
}

/** Los cuatro botones de la tarjeta en una línea, también en el celular (sin iconos ahí). */
export const EN_UNA_LINEA = {
  flexWrap: 'nowrap', gap: { xs: 0.5, sm: 0.75 },
  '& .MuiButton-root': { minWidth: 0, px: { xs: 0.9, sm: 1.1 }, whiteSpace: 'nowrap' },
  '& .MuiButton-startIcon': { display: { xs: 'none', sm: 'inherit' } },
} as const

/** Pone o quita solicitudes del calendario y avisa a las vistas abiertas. */
export async function ponerEnCalendario(ids: number[], puesta: boolean): Promise<void> {
  const r = await api<{ ids: number[] }>('/api/agenda/por-confirmar/calendario', { method: 'POST', body: JSON.stringify({ ids, puesta }) })
  anunciarSolicitudes({ ids: r.ids, cambio: { puesta_en_calendario: puesta } })
  const n = r.ids.length
  avisoBreve(n === 0 ? 'Ya no estaban por confirmar.'
    : puesta ? (n === 1 ? 'En el calendario, por confirmar.' : `${n} en el calendario, por confirmar.`)
      : (n === 1 ? 'Fuera del calendario: sigue por confirmar.' : `${n} fuera del calendario: siguen por confirmar.`))
  avisarCambio()
}

export default function AccionesSolicitud({ e, descartada = false, alSalir, extra, confirmada = false }: {
  e: EventoAgenda
  descartada?: boolean
  /** Ya está en el calendario: solo Descartar y Mover (y lo `extra`). */
  confirmada?: boolean
  /** Tras descartarla (la tarjeta del calendario se cierra). */
  alSalir?: () => void
  /** En la tarjeta del calendario: una línea, con Descartar al lado de Confirmar y esto (el botón «Estado») después. */
  extra?: ReactNode
}) {
  const [mover, setMover] = useState(false)
  const [fecha, setFecha] = useState(isoDia(new Date(e.inicio)))
  const [hora, setHora] = useState(e.todo_el_dia ? '' : horaDe(e.inicio))
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')

  const accion = async (ruta: string, cuerpo: object | undefined, aviso: string) => {
    setOcupado(true)
    setError('')
    try {
      await api(`/api/agenda/eventos/${e.id}/${ruta}`, { method: 'POST', body: cuerpo ? JSON.stringify(cuerpo) : undefined })
      avisoBreve(aviso)
      setMover(false)
      // Antes de soltar la fila: confirmar algo reservado no avisa a nadie, y hay que decirlo (2026-12-15).
      if (ruta === 'confirmar') await ofrecerPublicar(e)
      if (ruta !== 'reprogramar') anunciarSolicitudes({ ids: [e.id], cambio: null, sale: ruta !== 'confirmar' })
      if (ruta !== 'confirmar' && ruta !== 'reprogramar') alSalir?.()
      avisarCambio()
    } catch (x) {
      setError(mensajeError(x))
    } finally {
      setOcupado(false)
    }
  }
  const reprogramar = () => {
    if (!fecha) return
    const inicio = new Date(`${fecha}T${hora || '00:00'}`)
    void accion('reprogramar', { inicio: inicio.toISOString(), todo_el_dia: !hora, version: e.version }, 'Fecha cambiada.')
  }
  const descartar = () => void accion(confirmada ? 'estado' : 'descartar', confirmada ? { estado: 'descartado' } : undefined, 'Descartada: queda en «Descartadas» por si hace falta.')
  return (
    <>
      {mover ? (
        <Box sx={{ display: 'flex', gap: 1, mt: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          <TextField type="date" size="small" label="Fecha" value={fecha} onChange={(x) => setFecha(x.target.value)} InputLabelProps={{ shrink: true }} sx={{ flex: '1 1 140px' }} />
          <TextField type="time" size="small" label="Hora" value={hora} onChange={(x) => setHora(x.target.value)} InputLabelProps={{ shrink: true }} helperText={hora ? ' ' : 'Sin hora: todo el día'} sx={{ flex: '1 1 110px' }} />
          <Box sx={{ display: 'flex', gap: 0.5, ml: 'auto' }}>
            <Button size="small" onClick={() => setMover(false)}>Cancelar</Button>
            <Button size="small" variant="contained" disabled={ocupado || !fecha} onClick={reprogramar}>Guardar</Button>
          </Box>
        </Box>
      ) : (
        <Box sx={{ display: 'flex', mt: 1, alignItems: 'center', ...(extra ? EN_UNA_LINEA : { gap: 0.75, flexWrap: 'wrap' }) }}>
          {!confirmada && (
            <Button size="small" variant="contained" disableElevation startIcon={<CheckIcon fontSize="small" />} disabled={ocupado} sx={extra ? sxConfirmar() : undefined}
              onClick={() => void accion('confirmar', undefined, descartada ? 'Recuperada en el calendario.' : 'Confirmada: ya está en el calendario.')}>
              {descartada ? 'Recuperar' : 'Confirmar'}
            </Button>
          )}
          {!descartada && extra && <Button size="small" startIcon={<CloseIcon fontSize="small" />} disabled={ocupado} sx={sxDescartar()} onClick={descartar}>Descartar</Button>}
          {!descartada && extra}
          {!descartada && (
            <Button size="small" variant="outlined" startIcon={<ScheduleIcon fontSize="small" />} disabled={ocupado} onClick={() => setMover(true)} sx={extra ? { ml: 'auto' } : undefined}>Mover</Button>
          )}
          {!descartada && !extra && <Button size="small" color="inherit" disabled={ocupado} onClick={descartar} sx={{ color: 'text.secondary', ml: 'auto' }}>Descartar</Button>}
        </Box>
      )}
      {error && <Alert severity="error" sx={{ mt: 1, py: 0 }}>{error}</Alert>}
    </>
  )
}
