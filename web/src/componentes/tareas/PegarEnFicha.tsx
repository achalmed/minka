/**
 * PEGAR EL RESULTADO DEL PROMPT EN LA FICHA QUE YA ESTÁ ABIERTA (2026-12-08, Edison, sobre el formulario
 * de un evento: «aquí falta un botón para copiar y pegar resultado de prompt que permita actualizar la
 * información de este formulario»).
 *
 * El prompt de agenda (bloque `agenda-actividades`) se leía solo para AGENDAR algo nuevo
 * (DialogoPegarAgenda); una actividad que ya estaba en la Agenda había que corregirla campo por campo a
 * mano. Aquí el mismo lector (`POST /api/agenda/pegar` con el cuerpo de la ficha) responde qué cambiaría
 * EN ESTE evento —hora, sala, quién va, notas—, fila por fila y marcable; «Aplicar» vuelca lo marcado al
 * formulario y NO guarda: manda el botón de guardar de siempre, como en el pegado de Gestión documental.
 *
 * Si el texto trae varias actividades, se elige cuál de ellas es esta.
 */
import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import LinearProgress from '@mui/material/LinearProgress'
import Radio from '@mui/material/Radio'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { api, PALETA } from '@qillqa/tiqsi'
import { mensajePegado, type LecturaPegado } from './apoyo'

/** Una cosa que cambiaría en la ficha; `valores` son los campos del cuerpo que toca. */
export interface CambioDePegado {
  clave: string
  etiqueta: string
  ahora: string
  propuesto: string
  valores: Record<string, unknown>
  /** Lo que hay que pensar dos veces antes de aplicarlo (mover una serie entera); sin marcar por omisión. */
  aviso?: string
}

interface ActividadLeida {
  n: number
  evento: { titulo: string; inicio: string; todo_el_dia: boolean }
  cambios: CambioDePegado[]
  participantes_sin_casar: string[]
}

const cuando = (iso: string, todoElDia: boolean) =>
  `${iso.slice(8, 10)}/${iso.slice(5, 7)}${todoElDia ? '' : ` ${iso.slice(11, 16)}`}`

export default function PegarEnFicha({ abierto, cuerpo, alCerrar, alAplicar }: {
  abierto: boolean
  /** El evento tal como está en el formulario ahora (lo que se compara). */
  cuerpo: Record<string, unknown>
  alCerrar: () => void
  /** Los campos del cuerpo que la persona aceptó: van al formulario, no al servidor. */
  alAplicar: (valores: Record<string, unknown>) => void
}) {
  const [texto, setTexto] = useState('')
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState('')
  const [lectura, setLectura] = useState<LecturaPegado | null>(null)
  const [acts, setActs] = useState<ActividadLeida[]>([])
  const [cual, setCual] = useState(0)
  const [puestos, setPuestos] = useState<Set<string>>(new Set())

  const cerrar = () => { setTexto(''); setLectura(null); setActs([]); setPuestos(new Set()); setError(''); alCerrar() }

  const elegir = (a: ActividadLeida) => { setCual(a.n); setPuestos(new Set(a.cambios.filter((c) => !c.aviso).map((c) => c.clave))) }

  const leer = async () => {
    setLeyendo(true)
    setError('')
    try {
      const r = await api<{ lectura: LecturaPegado; actividades: ActividadLeida[] }>('/api/agenda/pegar', {
        method: 'POST', body: JSON.stringify({ texto, evento: cuerpo }),
      })
      setLectura(r.lectura)
      setActs(r.actividades)
      if (r.actividades.length) elegir(r.actividades[0])
    } catch (e) {
      setError(mensajePegado(e))
    } finally {
      setLeyendo(false)
    }
  }

  const alternar = (clave: string) => setPuestos((s) => {
    const x = new Set(s)
    if (x.has(clave)) x.delete(clave); else x.add(clave)
    return x
  })

  const act = acts.find((a) => a.n === cual) ?? null
  const marcados = (act?.cambios ?? []).filter((c) => puestos.has(c.clave))
  const aplicar = () => {
    const valores: Record<string, unknown> = {}
    for (const c of marcados) Object.assign(valores, c.valores)
    alAplicar(valores)
    cerrar()
  }

  return (
    <Dialog open={abierto} onClose={cerrar} fullWidth maxWidth="sm" scroll="paper">
      <DialogTitle>Actualizar desde el prompt</DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        {!lectura && (
          <>
            <Typography variant="body2" color="text.secondary">
              Pegue aquí la respuesta de la IA con la actividad. Se le dirá qué cambia en esta ficha antes de tocar nada.
            </Typography>
            <TextField multiline minRows={6} maxRows={16} autoFocus size="small" label="Respuesta de la IA"
              value={texto} onChange={(e) => setTexto(e.target.value)} />
            {leyendo && <LinearProgress />}
          </>
        )}
        {lectura && (
          <>
            {lectura.avisos.map((a) => <Alert key={a} severity="info" sx={{ py: 0 }}>{a}</Alert>)}
            {acts.length === 0 && <Alert severity="warning" sx={{ py: 0 }}>El bloque no trae actividades.</Alert>}
            {/* Con más de una actividad en el texto, cuál de ellas es esta ficha. */}
            {acts.length > 1 && (
              <Box sx={{ display: 'grid', gap: 0.25 }}>
                {acts.map((a) => (
                  <Box key={a.n} sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5 }}>
                    <Radio size="small" checked={a.n === cual} onChange={() => elegir(a)} sx={{ p: 0.25 }}
                      inputProps={{ 'aria-label': `Usar ${a.evento.titulo}` }} />
                    <Typography variant="body2" sx={{ fontWeight: a.n === cual ? 600 : 400 }}>
                      {a.evento.titulo}
                      <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>
                        {` · ${cuando(a.evento.inicio, a.evento.todo_el_dia)} · ${a.cambios.length ? `${a.cambios.length} cambio${a.cambios.length === 1 ? '' : 's'}` : 'nada que cambiar'}`}
                      </Box>
                    </Typography>
                  </Box>
                ))}
              </Box>
            )}
            {act && act.cambios.length === 0 && (
              <Alert severity="success" sx={{ py: 0 }}>La ficha ya dice lo mismo que el texto pegado: no hay nada que cambiar.</Alert>
            )}
            {act && act.cambios.length > 0 && (
              <Box sx={{ display: 'grid', gap: 0.25 }}>
                {act.cambios.map((c) => {
                  const puesto = puestos.has(c.clave)
                  return (
                    <Box key={c.clave} sx={{ display: 'flex', gap: 0.5, alignItems: 'flex-start', p: 0.5, borderRadius: 1.5, bgcolor: PALETA.superficieTenue }}>
                      <Checkbox size="small" checked={puesto} onChange={() => alternar(c.clave)} sx={{ p: 0.25 }}
                        inputProps={{ 'aria-label': `Cambiar ${c.etiqueta}` }} />
                      <Typography variant="body2" sx={{ color: 'text.secondary', opacity: puesto ? 1 : 0.55, minWidth: 0, overflowWrap: 'anywhere' }}>
                        <Box component="span" sx={{ fontWeight: 600 }}>{c.etiqueta}: </Box>
                        {c.ahora && <Box component="span" sx={{ textDecoration: 'line-through', bgcolor: `${PALETA.error}24` }}>{c.ahora}</Box>}
                        {c.ahora ? ' → ' : ''}
                        <Box component="span" sx={{ bgcolor: `${PALETA.exito}2E`, color: 'text.primary' }}>{c.propuesto}</Box>
                        {c.aviso && <Box component="span" sx={{ color: PALETA.dorado }}>{` · ${c.aviso}`}</Box>}
                      </Typography>
                    </Box>
                  )
                })}
              </Box>
            )}
            {(act?.participantes_sin_casar.length ?? 0) > 0 && (
              <Typography variant="caption" color="text.secondary">
                Sin casar con el equipo ni el directorio: {act!.participantes_sin_casar.join(', ')} (añádalos a mano en «Quién va»).
              </Typography>
            )}
          </>
        )}
        {error && <Alert severity="error" sx={{ py: 0 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={cerrar}>Cancelar</Button>
        {lectura && <Button color="inherit" onClick={() => { setLectura(null); setActs([]) }}>Volver a pegar</Button>}
        {!lectura
          ? <Button variant="contained" disabled={!texto.trim() || leyendo} onClick={() => void leer()}>Leer</Button>
          : <Button variant="contained" disabled={marcados.length === 0} onClick={aplicar}>Aplicar {marcados.length ? `(${marcados.length})` : ''}</Button>}
      </DialogActions>
    </Dialog>
  )
}
