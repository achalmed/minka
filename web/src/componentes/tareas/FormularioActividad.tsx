/**
 * CORREGIR UNA ACTIVIDAD LEÍDA DEL PROMPT antes de agendarla (2026-12-31): los campos de la ficha del evento que la IA
 * puede haber leído mal. Lo que el prompt no trae (repetición, recordatorios) se ajusta después, en la ficha.
 */
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import FormControlLabel from '@mui/material/FormControlLabel'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { sinIntro, sinSaltos, UNA_LINEA_QUE_CRECE } from './apoyo'
import { moverInicio, type Cuando, type CuerpoEvento } from './pegadoAgenda'
import QuienVa from './QuienVa'
import type { OpcionesAgenda } from './tipos'

const PAR = { display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } as const
const FECHA = { size: 'small', InputLabelProps: { shrink: true } } as const

export default function FormularioActividad({ cuerpo, cuando, op, sinCasar, alCampos, alCuando }: {
  cuerpo: CuerpoEvento
  cuando: Cuando
  op: OpcionesAgenda | null
  /** Nombres que no están en el equipo ni en el directorio. */
  sinCasar: string[]
  alCampos: (x: Partial<CuerpoEvento>) => void
  alCuando: (q: Cuando) => void
}) {
  const faltan = sinCasar.filter((n) => !cuerpo.participantes.some((p) => p.nombre.toLowerCase() === n.toLowerCase()))
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1.5 }}>
      <TextField size="small" label="Qué" {...UNA_LINEA_QUE_CRECE} value={cuerpo.titulo} required
        onChange={(e) => alCampos({ titulo: sinSaltos(e.target.value) })} onKeyDown={sinIntro} inputProps={{ maxLength: 300 }} />
      <Box sx={PAR}>
        <TextField select size="small" label="Tipo" value={op ? cuerpo.tipo : ''} onChange={(e) => alCampos({ tipo: e.target.value })}>
          {(op?.tipos ?? []).map((t) => <MenuItem key={t.clave} value={t.clave}>{t.nombre}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Estado" value={op ? cuerpo.estado : ''} onChange={(e) => alCampos({ estado: e.target.value })}>
          {(op?.estados ?? []).map((t) => <MenuItem key={t.clave} value={t.clave}>{t.nombre}</MenuItem>)}
        </TextField>
      </Box>
      <FormControlLabel label="Todo el día" sx={{ my: -0.75 }}
        control={<Switch size="small" checked={cuando.todo_el_dia} onChange={(e) => alCuando({ ...cuando, todo_el_dia: e.target.checked })} />} />
      <Box sx={PAR}>
        <TextField {...FECHA} type="date" label={cuando.todo_el_dia ? 'Desde el' : 'Fecha'} value={cuando.fecha} onChange={(e) => alCuando(moverInicio(cuando, e.target.value))} />
        {!cuando.todo_el_dia && <TextField {...FECHA} type="time" label="Desde" value={cuando.hora} onChange={(e) => alCuando({ ...cuando, hora: e.target.value })} />}
        <TextField {...FECHA} type="date" label={cuando.todo_el_dia ? 'Hasta el' : 'Termina el'} value={cuando.fecha_fin} onChange={(e) => alCuando({ ...cuando, fecha_fin: e.target.value })} />
        {!cuando.todo_el_dia && <TextField {...FECHA} type="time" label="Hasta (opcional)" value={cuando.hora_fin} onChange={(e) => alCuando({ ...cuando, hora_fin: e.target.value })} />}
      </Box>
      <Box sx={PAR}>
        <TextField size="small" label="Lugar" value={cuerpo.lugar} onChange={(e) => alCampos({ lugar: e.target.value })} inputProps={{ maxLength: 300 }} />
        <TextField select size="small" label="Modalidad" value={op ? cuerpo.modalidad : ''} onChange={(e) => alCampos({ modalidad: e.target.value })}>
          {(op?.modalidades ?? []).map((t) => <MenuItem key={t.clave} value={t.clave}>{t.nombre}</MenuItem>)}
        </TextField>
      </Box>
      {(cuerpo.modalidad !== 'presencial' || cuerpo.enlace) && (
        <TextField size="small" label="Enlace de la reunión virtual" value={cuerpo.enlace} onChange={(e) => alCampos({ enlace: e.target.value })} placeholder="https://…" />
      )}
      <TextField size="small" label="Notas" multiline minRows={2} maxRows={8} value={cuerpo.descripcion} onChange={(e) => alCampos({ descripcion: e.target.value })} />
      <TextField select size="small" label="Responsable de organizarlo" value={op ? cuerpo.responsable_id ?? '' : ''}
        onChange={(e) => alCampos({ responsable_id: e.target.value === '' ? null : Number(e.target.value) })}>
        <MenuItem value=""><em>Nadie en particular</em></MenuItem>
        {(op?.usuarios ?? []).map((u) => <MenuItem key={u.id} value={u.id}>{u.nombre}</MenuItem>)}
      </TextField>
      <Box>
        <Typography variant="subtitle2" sx={{ mb: 0.75 }}>Quién va</Typography>
        {faltan.length > 0 && (
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.75 }}>
            No están en el equipo ni en el directorio: {faltan.join(', ')}.{' '}
            <Button size="small" sx={{ p: 0, minWidth: 0, fontSize: 'inherit', verticalAlign: 'baseline' }}
              onClick={() => alCampos({ participantes: [...cuerpo.participantes, ...faltan.map((nombre) => ({ usuario_id: null, persona_id: null, nombre, rol: 'invitado', confirmado: false }))] })}>
              Añadir igual
            </Button>
          </Typography>
        )}
        <QuienVa valor={cuerpo.participantes} alCambiar={(participantes) => alCampos({ participantes })} op={op} />
      </Box>
    </Box>
  )
}
