/**
 * PEGAR ACTIVIDADES en la Agenda (2026-10-11): el resultado del prompt de agenda (bloque
 * `agenda-actividades`) → `POST /api/agenda/pegar` devuelve cada actividad como evento
 * listo, el evento parecido que ya está, sus choques y quién es cada participante → la
 * persona marca cuáles agendar → `POST /api/agenda/eventos` por cada una (o actualizar la
 * que ya existe). Constancia en `pegados`. Nada se crea sin marcar. Lo que el prompt trae con
 * «Confirmación» (a quién y hasta cuándo responder) entra por confirmar (2026-10-18).
 *
 * VOLVER A PEGAR ACTUALIZA (2026-12-08, Edison: «cuando agendo por segunda vez usando el resultado del
 * prompt, debe actualizarse la información de la agenda existente, o crear nuevo si no había»): la
 * actividad que ya está en la Agenda llega con qué cambiaría —hora, sala, quién va, notas—, fila por fila
 * y marcable; lo marcado se guarda con `PUT /eventos/{id}`, que de paso vincula. Sin nada que cambiar (o
 * sin nada marcado) se queda en vincular, como antes. El estado no se toca aquí: confirmar o descartar
 * sigue siendo una decisión de la persona.
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import Link from '@mui/material/Link'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import LinearProgress from '@mui/material/LinearProgress'
import { api, PALETA } from '@qillqa/tiqsi'
import { mensajePegado, registrarPegado, type LecturaPegado, usePausaTrasLeer } from './apoyo'
import { avisarCambio, mensajeError } from './datos'
import type { Participante } from './tipos'

interface EventoListo {
  titulo: string; descripcion: string; tipo: string; estado: string; inicio: string; fin: string | null; todo_el_dia: boolean
  lugar: string; modalidad: string; enlace: string; responsable_id: number | null; participantes: Participante[]; vinculos: string[]
}
/** Una cosa que cambiaría en el evento que ya está; `valores` son los campos del cuerpo que toca. */
interface Cambio { clave: string; etiqueta: string; ahora: string; propuesto: string; valores: Record<string, unknown>; aviso?: string }
interface Existente {
  id: number; titulo: string; inicio: string
  /** El evento de hoy, tal cual, listo para volver a guardarlo. */
  cuerpo?: Record<string, unknown>
  cambios?: Cambio[]
}
interface Actividad {
  n: number
  evento: EventoListo
  existente: Existente | null
  choques: { titulo: string; gravedad: string }[]
  participantes_sin_casar: string[]
  documento: string
  recordatorio_minutos: number | null
  dudas: Record<string, { valor: string; opciones: string[] }>
  estado: 'nuevo' | 'existente' | 'con_choques'
}

const cuando = (iso: string, todoElDia: boolean) => {
  const d = new Date(iso)
  return d.toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit', month: '2-digit' }) + (todoElDia ? '' : ` ${iso.slice(11, 16)}`)
}

export default function DialogoPegarAgenda({ abierto, alCerrar, vinculos = [], textoInicial, alCrear }: {
  abierto: boolean
  alCerrar: () => void
  vinculos?: string[]
  /** Texto que llega ya pegado (del chat): se lee solo al abrir. */
  textoInicial?: string
  /** Cada evento NUEVO que se agendó (el chat lo anuncia en el canal, fase 9.6). */
  alCrear?: (id: number) => void
}) {
  const navegar = useNavigate()
  const [texto, setTexto] = useState('')
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState('')
  const [lectura, setLectura] = useState<LecturaPegado | null>(null)
  const [acts, setActs] = useState<Actividad[]>([])
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set())
  // Qué cambios se aplican a la que ya está, por actividad: todos, hasta que alguien destilde uno.
  const [aceptados, setAceptados] = useState<Record<number, Set<string>>>({})
  const [guardando, setGuardando] = useState(false)

  const cerrar = () => { setTexto(''); setLectura(null); setActs([]); setAceptados({}); setError(''); alCerrar() }

  const leer = async (t: string = texto) => {
    setLeyendo(true)
    setError('')
    try {
      const r = await api<{ lectura: LecturaPegado; actividades: Actividad[] }>('/api/agenda/pegar', { method: 'POST', body: JSON.stringify({ texto: t, vinculos }) })
      setLectura(r.lectura)
      setActs(r.actividades)
      // Por omisión se agendan las nuevas (con o sin choques); la que ya existe, si hay algo que
      // vincular o algo que actualizar.
      setMarcadas(new Set(r.actividades
        .filter((a) => a.estado !== 'existente' || vinculos.length > 0 || (a.existente?.cambios?.length ?? 0) > 0)
        .map((a) => a.n)))
      // Lo que lleva aviso (mover una serie entera) se queda sin marcar: que lo decida quien lee.
      setAceptados(Object.fromEntries(r.actividades
        .filter((a) => (a.existente?.cambios?.length ?? 0) > 0)
        .map((a) => [a.n, new Set(a.existente!.cambios!.filter((c) => !c.aviso).map((c) => c.clave))])))
    } catch (e) {
      setError(mensajePegado(e))
    } finally {
      setLeyendo(false)
    }
  }

  const leidoInicial = useRef('')
  useEffect(() => {
    if (!abierto || !textoInicial || leidoInicial.current === textoInicial) return
    leidoInicial.current = textoInicial
    setTexto(textoInicial)
    void leer(textoInicial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, textoInicial])

  const agendar = async () => {
    if (!lectura) return
    setGuardando(true)
    setError('')
    const fallidas: string[] = []
    for (const a of acts) {
      if (!marcadas.has(a.n)) continue
      try {
        let entidad = ''
        let aplicados: Record<string, unknown> = a.evento as unknown as Record<string, unknown>
        if (a.existente) {
          const cambios = (a.existente.cambios ?? []).filter((c) => (aceptados[a.n] ?? new Set()).has(c.clave))
          if (a.existente.cuerpo && cambios.length) {
            // Se reenvía el evento ENTERO (el PUT borra lo que no viaja) con lo marcado encima, y los
            // vínculos de hoy más el de aquí: el mismo camino del formulario, sin duplicar el evento.
            const cuerpo: Record<string, unknown> = { ...a.existente.cuerpo }
            for (const c of cambios) Object.assign(cuerpo, c.valores)
            cuerpo.vinculos = [...new Set([...((cuerpo.vinculos as string[] | undefined) ?? []), ...vinculos])]
            await api(`/api/agenda/eventos/${a.existente.id}`, { method: 'PUT', body: JSON.stringify(cuerpo) })
            aplicados = cuerpo
          } else {
            for (const v of vinculos) await api(`/api/agenda/eventos/${a.existente.id}/vincular`, { method: 'POST', body: JSON.stringify({ destino: v }) })
          }
          entidad = `evento:${a.existente.id}`
        } else {
          const creado = await api<{ id: number }>('/api/agenda/eventos', { method: 'POST', body: JSON.stringify(a.evento) })
          entidad = `evento:${creado.id}`
          alCrear?.(creado.id)
        }
        void registrarPegado({
          tipo: lectura.tipo, version: lectura.version, fuente: lectura.fuente, texto, entidad,
          campos_propuestos: a.evento as unknown as Record<string, unknown>, campos_aplicados: aplicados, rechazados: [],
        })
      } catch (e) {
        fallidas.push(`${a.evento.titulo}: ${mensajeError(e)}`)
      }
    }
    setGuardando(false)
    avisarCambio()
    if (fallidas.length) setError(`No se agendó: ${fallidas.join('; ')}`)
    else cerrar()
  }

  const alternar = (n: number) => setMarcadas((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x })
  const alternarCambio = (n: number, clave: string) => setAceptados((s) => {
    const x = new Set(s[n] ?? [])
    if (x.has(clave)) x.delete(clave); else x.add(clave)
    return { ...s, [n]: x }
  })

  const pausa = usePausaTrasLeer(Boolean(lectura))
  return (
    <Dialog open={abierto} onClose={cerrar} fullWidth maxWidth="sm" scroll="paper">
      <DialogTitle>Pegar actividades</DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        {!lectura && (
          <>
            <Typography variant="body2" color="text.secondary">
              Pegue aquí la respuesta de la IA con las actividades.
            </Typography>
            <TextField multiline minRows={6} maxRows={16} autoFocus size="small" value={texto} onChange={(e) => setTexto(e.target.value)} label="Respuesta de la IA" />
            {leyendo && <LinearProgress />}
          </>
        )}
        {lectura && (
          <>
            {lectura.avisos.map((a) => <Alert key={a} severity="info" sx={{ py: 0 }}>{a}</Alert>)}
            {acts.length === 0 && <Alert severity="warning" sx={{ py: 0 }}>El bloque no trae actividades.</Alert>}
            {acts.map((a) => (
              <Box key={a.n} sx={{ display: 'flex', gap: 0.5, p: 1, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, bgcolor: PALETA.superficieTenue, opacity: marcadas.has(a.n) ? 1 : 0.6 }}>
                <Checkbox size="small" checked={marcadas.has(a.n)} onChange={() => alternar(a.n)} sx={{ p: 0.25, alignSelf: 'flex-start' }} inputProps={{ 'aria-label': `Agendar ${a.evento.titulo}` }} />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{a.evento.titulo}</Typography>
                    <Chip size="small" label={a.estado === 'existente' ? ((a.existente?.cambios?.length ?? 0) > 0 ? 'ya está: se actualiza' : 'ya está en la Agenda') : a.estado === 'con_choques' ? 'cruce de horario' : 'nueva'} sx={{ height: 20, fontSize: 11, bgcolor: a.estado === 'nuevo' ? PALETA.exitoFondo : PALETA.avisoFondo }} />
                    {!a.existente && (
                      // 2026-10-18: lo que espera respuesta va a «Por confirmar» (fuera del calendario); un toque lo cambia.
                      <Chip
                        size="small"
                        variant="outlined"
                        label={a.evento.estado === 'propuesto' ? 'por confirmar' : 'confirmada'}
                        onClick={() => setActs((xs) => xs.map((x) => (x.n === a.n ? { ...x, evento: { ...x.evento, estado: x.evento.estado === 'propuesto' ? 'confirmado' : 'propuesto' } } : x)))}
                        sx={{ height: 20, fontSize: 11, borderColor: a.evento.estado === 'propuesto' ? PALETA.dorado : 'divider' }}
                      />
                    )}
                  </Box>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    {[cuando(a.evento.inicio, a.evento.todo_el_dia), a.evento.tipo, a.evento.lugar, a.evento.modalidad !== 'presencial' ? a.evento.modalidad : ''].filter(Boolean).join(' · ')}
                  </Typography>
                  {a.existente && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      Ya existe «{a.existente.titulo}» ({cuando(a.existente.inicio, false)}): no se duplica{(a.existente.cambios?.length ?? 0) > 0 ? '; se actualiza con lo marcado' : vinculos.length ? '; se vincula' : ''}.{' '}
                      <Link component="button" type="button" variant="caption" onClick={() => { cerrar(); navegar(`/agenda?abrir=${a.existente!.id}`) }}>Abrir</Link>
                    </Typography>
                  )}
                  {/* Qué cambiaría en la que ya está (2026-12-08): una fila por cosa, con lo de hoy tachado y lo
                      que entra; se destilda lo que no se quiera. Sin esto, volver a pegar solo vinculaba. */}
                  {(a.existente?.cambios?.length ?? 0) > 0 && (
                    <Box sx={{ mt: 0.5, display: 'grid', gap: 0.25 }}>
                      {a.existente!.cambios!.map((c) => {
                        const puesto = (aceptados[a.n] ?? new Set<string>()).has(c.clave)
                        return (
                          <Box key={c.clave} sx={{ display: 'flex', gap: 0.5, alignItems: 'flex-start' }}>
                            <Checkbox size="small" checked={puesto} onChange={() => alternarCambio(a.n, c.clave)}
                              sx={{ p: 0.25 }} inputProps={{ 'aria-label': `Actualizar ${c.etiqueta}` }} />
                            <Typography variant="caption" sx={{ color: 'text.secondary', opacity: puesto ? 1 : 0.55 }}>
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
                  {a.choques.map((c) => <Typography key={c.titulo} variant="caption" sx={{ display: 'block', color: PALETA.error }}>Cruza con «{c.titulo}»{c.gravedad === 'alta' ? ' (misma persona o sesión)' : ''}.</Typography>)}
                  {a.evento.participantes.length > 0 && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>Participa: {a.evento.participantes.map((p) => p.nombre).join(', ')}</Typography>}
                  {a.participantes_sin_casar.length > 0 && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>Sin casar con el equipo ni el directorio: {a.participantes_sin_casar.join(', ')} (añádalos después en el evento).</Typography>}
                  {Object.entries(a.dudas).map(([k, d]) => <Typography key={k} variant="caption" sx={{ display: 'block', color: PALETA.dorado }}>{k}: «{d.valor}» no está entre {d.opciones.join(', ')}; queda el valor por omisión.</Typography>)}
                </Box>
              </Box>
            ))}
          </>
        )}
        {error && <Alert severity="error" sx={{ py: 0 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={cerrar}>Cancelar</Button>
        {lectura && <Button color="inherit" onClick={() => { setLectura(null); setActs([]) }}>Volver a pegar</Button>}
        {!lectura
          ? <Button variant="contained" disabled={!texto.trim() || leyendo} onClick={() => void leer()}>Leer</Button>
          : <Button variant="contained" disabled={guardando || marcadas.size === 0 || pausa} onClick={() => void agendar()}>Agendar {marcadas.size ? `(${marcadas.size})` : ''}</Button>}
      </DialogActions>
    </Dialog>
  )
}
