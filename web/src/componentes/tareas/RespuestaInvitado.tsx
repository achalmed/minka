/** Anotar lo que respondió un invitado (2026-12-15): confirmó, pide reprogramar o no asistirá, por qué medio, el día y una
 *  nota; o que no confirmó y se va igual (2026-12-16), que no lleva medio ni día. Se abre desde su fila en la tarjeta de la actividad; quitarla la deja «sin respuesta». */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import MenuItem from '@mui/material/MenuItem'
import Popover from '@mui/material/Popover'
import TextField from '@mui/material/TextField'
import { PALETA } from '@qillqa/tiqsi'
import { avisoBreve } from './apoyo'
import { avisarCambio, mensajeError } from './datos'
import { ESTADOS_RESPUESTA, MEDIOS_RESPUESTA, detalleRespuesta, ponerRespuesta, tonoRespuesta } from './respuestaInvitado'
import type { RespuestaInvitado as Respuesta } from './tipos'

const hoy = () => new Date().toLocaleDateString('sv-SE')

/** La respuesta de un invitado, al borde derecho de su fila: un punto y una palabra en su tono. */
export function MarcaRespuesta({ r }: { r: Respuesta }) {
  const tono = tonoRespuesta(r.estado)
  return (
    <Box component="span" title={detalleRespuesta(r)} aria-label={`Respuesta: ${detalleRespuesta(r)}`}
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, flexShrink: 0, whiteSpace: 'nowrap', fontSize: 11, fontWeight: 700, color: tono }}>
      <Box component="span" aria-hidden sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: tono }} />
      {r.texto}
    </Box>
  )
}

export default function RespuestaInvitado({ evento, destino, nombre, respuesta, alFallar }: {
  evento: number
  destino: string
  /** A quién se le anota (para el lector de pantalla y el título). */
  nombre: string
  respuesta: Respuesta | null
  alFallar: (texto: string) => void
}) {
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  const [estado, setEstado] = useState<Respuesta['estado'] | null>(respuesta?.estado ?? null)
  const [medio, setMedio] = useState(respuesta?.medio ?? 'whatsapp')
  const [fecha, setFecha] = useState(respuesta?.fecha || hoy())
  const [nota, setNota] = useState(respuesta?.nota ?? '')
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    if (!ancla) return
    setEstado(respuesta?.estado ?? null)
    setMedio(respuesta?.medio ?? 'whatsapp')
    setFecha(respuesta?.fecha || hoy())
    setNota(respuesta?.nota ?? '')
  }, [ancla, respuesta])
  const guardar = async (quitar = false) => {
    setOcupado(true)
    try {
      await ponerRespuesta(evento, destino, quitar ? { estado: null, medio: '', fecha: '', nota: '' } : estado === 'va_igual' ? { estado, medio: 'otro', fecha: hoy(), nota } : { estado, medio, fecha, nota })
      avisoBreve(quitar ? 'Quedó sin respuesta.' : 'Respuesta anotada.')
      setAncla(null)
      avisarCambio()
    } catch (x) {
      alFallar(mensajeError(x))
    } finally {
      setOcupado(false)
    }
  }
  return (
    <>
      <ButtonBase onClick={(ev) => setAncla(ev.currentTarget)} aria-haspopup="dialog" aria-label={`Anotar la respuesta de ${nombre}`}
        title={respuesta ? `${detalleRespuesta(respuesta)}. Tocar para cambiarla.` : 'Anotar lo que respondió'}
        sx={{ fontFamily: 'inherit', fontSize: 12, fontWeight: 600, color: 'text.secondary', borderRadius: 1, px: 0.75, minHeight: { xs: 32, sm: 24 }, whiteSpace: 'nowrap', '&:hover': { color: 'text.primary', bgcolor: PALETA.superficie } }}>
        {respuesta ? 'Cambiar' : 'Respuesta'}
      </ButtonBase>
      <Popover open={Boolean(ancla)} anchorEl={ancla} onClose={() => setAncla(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }} PaperProps={{ sx: { borderRadius: 2.5, width: 300, maxWidth: 'calc(100vw - 24px)' } }}
        onPointerDown={(ev) => ev.stopPropagation()}>
        <Box role="dialog" aria-label={`Respuesta de ${nombre}`} sx={{ p: 1.5, display: 'grid', gap: 1.25 }}>
          <Box sx={{ fontSize: 13, fontWeight: 600, color: 'text.primary', overflowWrap: 'anywhere' }}>{nombre}</Box>
          {/* Una lista, no pastillas: cuatro opciones, cada una con su punto en su tono. */}
          <Box role="radiogroup" aria-label="Qué respondió" sx={{ display: 'grid', border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
            {ESTADOS_RESPUESTA.map((x, n) => {
              const elegido = estado === x.clave
              return (
                <ButtonBase key={x.clave} role="radio" aria-checked={elegido} onClick={() => setEstado(x.clave)}
                  sx={{ justifyContent: 'flex-start', gap: 1, px: 1.25, minHeight: 40, fontFamily: 'inherit', fontSize: 14, fontWeight: elegido ? 600 : 400,
                    color: 'text.primary', borderTop: n ? '1px solid' : 'none', borderColor: 'divider', bgcolor: elegido ? PALETA.superficieMedia : 'transparent' }}>
                  <Box component="span" aria-hidden sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: elegido ? tonoRespuesta(x.clave) : 'transparent', boxShadow: `inset 0 0 0 1.5px ${tonoRespuesta(x.clave)}` }} />
                  {x.texto}
                </ButtonBase>
              )
            })}
          </Box>
          {estado !== 'va_igual' && <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
            <TextField select size="small" label="Por" value={medio} onChange={(ev) => setMedio(ev.target.value)}>
              {MEDIOS_RESPUESTA.map((m) => <MenuItem key={m.clave} value={m.clave}>{m.texto}</MenuItem>)}
            </TextField>
            <TextField size="small" type="date" label="El día" value={fecha} onChange={(ev) => setFecha(ev.target.value)} InputLabelProps={{ shrink: true }} />
          </Box>}
          <TextField size="small" label="Nota (opcional)" value={nota} onChange={(ev) => setNota(ev.target.value)} inputProps={{ maxLength: 300 }}
            placeholder={estado === 'reprograma' ? 'Qué fecha propone' : estado === 'cancela' ? 'Por qué, o quién va en su lugar' : estado === 'va_igual' ? 'Por qué vamos sin su confirmación' : 'Quién asistirá'} />
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            {respuesta && <Button size="small" color="inherit" disabled={ocupado} onClick={() => void guardar(true)} sx={{ color: 'text.secondary' }}>Quitar</Button>}
            <Box sx={{ flex: 1 }} />
            <Button size="small" onClick={() => setAncla(null)} disabled={ocupado}>Cancelar</Button>
            <Button size="small" variant="contained" disableElevation disabled={ocupado || !estado} onClick={() => void guardar()}>Guardar</Button>
          </Box>
        </Box>
      </Popover>
    </>
  )
}
