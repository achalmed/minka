/** El interruptor «Reservada» de la tarjeta de una actividad (2026-12-15, Edison: «en la tarjeta debe estar una opción
 *  para desactivar o activar»): dice en qué está y lo cambia ahí mismo. Publicar pregunta antes, porque avisa al grupo. */
import { useState } from 'react'
import Box from '@mui/material/Box'
import Switch from '@mui/material/Switch'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import { confirmar } from '@qillqa/tiqsi'
import { avisoBreve } from './apoyo'
import { avisarCambio, mensajeError } from './datos'
import { ponerReserva } from './reserva'
import type { EventoAgenda } from './tipos'

export default function InterruptorReserva({ e, alFallar }: { e: EventoAgenda; alFallar: (texto: string) => void }) {
  const [ocupado, setOcupado] = useState(false)
  const reservada = Boolean(e.privado)
  const cambiar = async (privado: boolean) => {
    if (!privado && !(await confirmar('¿Publicar la actividad? Desde ahora la ve todo el equipo y se avisa en el chat y en el grupo.', { aceptar: 'Publicar' }))) return
    setOcupado(true)
    try {
      await ponerReserva(e.id, privado)
      avisoBreve(privado ? 'Reservada: sus cambios ya no se avisan.' : 'Publicada: se avisa al equipo.')
      avisarCambio()
    } catch (x) {
      alFallar(mensajeError(x))
    } finally {
      setOcupado(false)
    }
  }
  return (
    <Box component="label" sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1, minHeight: 32, cursor: ocupado ? 'default' : 'pointer' }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box component="span" sx={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'text.primary' }}>Reservada</Box>
        <Box component="span" sx={{ display: 'block', fontSize: 12, lineHeight: 1.4, color: 'text.secondary' }}>
          {reservada ? 'No se avisa al equipo ni a Telegram' : 'Publicada: la ve el equipo y se avisa'}
        </Box>
      </Box>
      <Switch size="small" checked={reservada} disabled={ocupado} onChange={(_, v) => void cambiar(v)} inputProps={{ 'aria-label': 'Reservada' }} />
    </Box>
  )
}

/** La marca de lo reservado (2026-12-16, Edison: «un indicativo sutil en las tarjetas del calendario o la agenda, que
 *  rápidamente y visualmente me pueda dar cuenta cuáles están reservadas, para que no se nos pase»): un candado pequeño en
 *  tinta tenue junto al título. No compite con «por confirmar» (contorno y etiqueta) ni con el color del tipo: dice solo que
 *  el equipo no la ve y que no se avisó. Quien lee con lector de pantalla lo oye en la etiqueta de la tarjeta. */
export function MarcaReservada({ tamano = 13 }: { tamano?: number }) {
  return <LockOutlinedIcon aria-hidden sx={{ fontSize: tamano, color: 'text.secondary', flexShrink: 0, verticalAlign: '-2px' }} />
}

/** La palabra para títulos y etiquetas accesibles. Pura. */
export const reservadaTexto = (e: { privado?: boolean }, separador = ' · '): string => (e.privado ? `${separador}reservada` : '')
