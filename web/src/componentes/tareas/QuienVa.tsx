/**
 * QUIÉN VA a una actividad: cuentas del equipo, personas del directorio o un nombre, cada uno con su papel. Salió de
 * `DialogoEvento` el 2026-12-31 para que lo pegado del prompt se corrija con los mismos campos antes de agendarlo.
 */
import { useEffect, useState } from 'react'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { buscarPersonas } from './apoyo'
import type { OpcionesAgenda, Participante } from './tipos'

interface PersonaDir { id: number; nombre: string; cargo: string }

const claveDe = (p: Participante) => (p.usuario_id ? `u:${p.usuario_id}` : p.persona_id ? `p:${p.persona_id}` : `n:${p.nombre.toLowerCase()}`)

export default function QuienVa({ valor, alCambiar, op, soloLectura = false }: {
  valor: Participante[]
  alCambiar: (v: Participante[]) => void
  op: OpcionesAgenda | null
  soloLectura?: boolean
}) {
  const [personas, setPersonas] = useState<PersonaDir[]>([])
  const [buscaPersona, setBuscaPersona] = useState('')
  const [otroNombre, setOtroNombre] = useState('')
  const usuarios = op?.usuarios ?? []

  useEffect(() => {
    const q = buscaPersona.trim()
    if (q.length < 2) return setPersonas([])
    const t = window.setTimeout(() => {
      void buscarPersonas<PersonaDir>(q, 20).then(setPersonas)
    }, 250)
    return () => window.clearTimeout(t)
  }, [buscaPersona])

  const agregar = (p: Participante) => {
    if (!valor.some((x) => claveDe(x) === claveDe(p))) alCambiar([...valor, p])
  }

  return (
    <>
      <Box sx={{ display: 'grid', gap: 0.75, mb: 1 }}>
        {valor.map((p, i) => (
          <Box key={`${p.usuario_id}-${p.persona_id}-${p.nombre}-${i}`} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography sx={{ flex: 1, minWidth: 0, fontSize: 14 }} noWrap>
              {p.nombre || usuarios.find((u) => u.id === p.usuario_id)?.nombre}
              <Typography component="span" variant="caption" color="text.secondary"> · {p.usuario_id ? 'equipo' : p.persona_id ? 'directorio' : 'externo'}</Typography>
            </Typography>
            <TextField select size="small" value={p.rol} onChange={(e) => alCambiar(valor.map((x, j) => (j === i ? { ...x, rol: e.target.value } : x)))} disabled={soloLectura} sx={{ width: 140 }} inputProps={{ 'aria-label': 'Papel' }}>
              {(op?.roles ?? []).map((r) => <MenuItem key={r.clave} value={r.clave}>{r.nombre}</MenuItem>)}
            </TextField>
            {!soloLectura && <IconButton size="small" onClick={() => alCambiar(valor.filter((_, j) => j !== i))} aria-label="Quitar"><CloseIcon fontSize="small" /></IconButton>}
          </Box>
        ))}
      </Box>
      {!soloLectura && (
        <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(3, minmax(0, 1fr))' } }}>
          <Autocomplete
            size="small"
            options={usuarios}
            getOptionLabel={(u) => u.nombre}
            value={null}
            onChange={(_, u) => u && agregar({ usuario_id: u.id, persona_id: null, nombre: u.nombre, rol: 'acompana', confirmado: false })}
            renderInput={(params) => <TextField {...params} label="Del equipo" />}
            blurOnSelect
          />
          <Autocomplete
            size="small"
            options={personas}
            filterOptions={(x) => x}
            getOptionLabel={(p) => p.nombre}
            value={null}
            inputValue={buscaPersona}
            onInputChange={(_, v, motivo) => motivo !== 'reset' && setBuscaPersona(v)}
            onChange={(_, p) => { if (p) { agregar({ usuario_id: null, persona_id: p.id, nombre: p.nombre, rol: 'invitado', confirmado: false }); setBuscaPersona('') } }}
            renderOption={(props, p) => <li {...props} key={p.id}><Box><Typography sx={{ fontSize: 14 }}>{p.nombre}</Typography><Typography variant="caption" color="text.secondary">{p.cargo}</Typography></Box></li>}
            noOptionsText={buscaPersona.trim().length < 2 ? 'Escriba un nombre' : 'Sin resultados'}
            renderInput={(params) => <TextField {...params} label="Del directorio" />}
            blurOnSelect
          />
          <TextField
            size="small"
            label="Otra persona (nombre)"
            value={otroNombre}
            onChange={(e) => setOtroNombre(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && otroNombre.trim()) {
                e.preventDefault()
                agregar({ usuario_id: null, persona_id: null, nombre: otroNombre.trim(), rol: 'invitado', confirmado: false })
                setOtroNombre('')
              }
            }}
            helperText="Enter para agregar"
          />
        </Box>
      )}
    </>
  )
}
