/**
 * LA TARJETA RÁPIDA DE UNA TAREA (2026-11-24, Edison: «cuando haga clic que no muestre de frente el formulario, sino que sea
 * como la de Agenda»), con lo propio de una tarea: marcarla hecha de un toque, su estado, su prioridad (el cuadrante), su
 * plazo y sus pasos, que se marcan ahí mismo. Lo demás, en «Abrir formulario». Cada cambio es un `PATCH` de solo ese dato,
 * con la versión (409 si otra persona la cambió). El marco, en `TarjetaRapida.tsx`.
 */
import { useEffect, useState, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import CheckIcon from '@mui/icons-material/Check'
import EventOutlinedIcon from '@mui/icons-material/EventOutlined'
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined'
import LinkOutlinedIcon from '@mui/icons-material/LinkOutlined'
import PersonOutlineIcon from '@mui/icons-material/PersonOutline'
import ReplayIcon from '@mui/icons-material/Replay'
import TaskAltIcon from '@mui/icons-material/TaskAlt'
import { api, avisar, PALETA } from '@qillqa/tiqsi'
import { EN_UNA_LINEA } from './AccionesSolicitud'
import { sxConfirmar } from './AccionesActividad'
import { avisoBreve } from './apoyo'
import { isoDia, mostrarRelacionados, textoPlazo, tituloDia, desdeIso } from './calendario'
import { colorCuadrante, cuadranteDeTarea, fondoCuadrante, nombreCuadrante } from './coloresTarea'
import { avisarCambio, mensajeError } from './datos'
import { cambioPara, esAutomatica, esDeAgenda, partesTitulo } from './organizar'
import TarjetaRapida, { Fila, SX_DESCRIPCION, Vinculados } from './TarjetaRapida'
import { CUADRANTES, ESTADOS_TAREA, NOMBRE_ESTADO, cuadranteDe, type Cuadrante, type EstadoTarea, type Tarea } from './tipos'

function Desplegable({ texto, disabled, children }: { texto: string; disabled: boolean; children: (cerrar: () => void) => ReactNode }) {
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  return (
    <>
      <Button size="small" variant="outlined" color="inherit" endIcon={<ArrowDropDownIcon />} aria-haspopup="menu" disabled={disabled} onClick={(e) => setAncla(e.currentTarget)} sx={{ borderColor: 'divider' }}>{texto}</Button>
      <Menu anchorEl={ancla} open={ancla !== null} onClose={() => setAncla(null)}>{children(() => setAncla(null))}</Menu>
    </>
  )
}

/** «Hoy, », «Mañana, » o «Ayer, » delante de la fecha; las demás, sin nada. */
const cercano = (dia: string): string => {
  const t = textoPlazo(dia, null, isoDia(new Date()))
  return ['Hoy', 'Mañana', 'Ayer'].includes(t) ? `${t}, ` : ''
}

const Punto = ({ color }: { color: string }) => <Box component="span" sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: color, mr: 1, flexShrink: 0 }} />

function Acciones({ t, cambiar }: { t: Tarea; cambiar: (c: object, local: Partial<Tarea>, aviso: string) => Promise<boolean> }) {
  const [plazo, setPlazo] = useState(false)
  const [fecha, setFecha] = useState(t.vence_fecha ?? isoDia(new Date()))
  const [hora, setHora] = useState(t.vence_hora ?? '')
  const [ocupado, setOcupado] = useState(false)
  const cerrada = t.estado === 'hecha' || t.estado === 'cancelada'
  const aqui = cuadranteDeTarea(t)
  const hacer = async (c: object, local: Partial<Tarea>, aviso: string) => {
    setOcupado(true)
    const bien = await cambiar(c, local, aviso)
    setOcupado(false)
    return bien
  }
  const estado = (e: EstadoTarea) => void hacer({ estado: e }, { estado: e }, e === 'hecha' ? 'Hecha.' : `${NOMBRE_ESTADO[e]}.`)
  const prioridad = async (c: Cuadrante) => {
    const cambio = cambioPara(t, c)
    const queda = cuadranteDe({ ...t, ...cambio })
    if (await hacer(cambio, { ...cambio, cuadrante: queda }, nombreCuadrante(queda)) && queda !== c) void avisar('Vence en menos de dos días: sigue siendo urgente. Cambie su plazo para moverla ahí.')
  }
  if (plazo) {
    return (
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', mt: 0.5 }}>
        <TextField type="date" size="small" label="Vence el" value={fecha} onChange={(x) => setFecha(x.target.value)} InputLabelProps={{ shrink: true }} sx={{ flex: '1 1 140px' }} />
        <TextField type="time" size="small" label="Hora" value={hora} onChange={(x) => setHora(x.target.value)} InputLabelProps={{ shrink: true }} sx={{ flex: '1 1 110px' }} />
        <Box sx={{ display: 'flex', gap: 0.5, ml: 'auto' }}>
          {t.vence_fecha && <Button size="small" color="inherit" disabled={ocupado} onClick={() => void hacer({ quitar_plazo: true }, {}, 'Sin plazo.').then((b) => b && setPlazo(false))} sx={{ color: 'text.secondary' }}>Quitar</Button>}
          <Button size="small" onClick={() => setPlazo(false)}>Cancelar</Button>
          <Button size="small" variant="contained" disabled={ocupado || !fecha} onClick={() => void hacer({ vence_fecha: fecha, vence_hora: hora || null }, {}, 'Plazo cambiado.').then((b) => b && setPlazo(false))}>Guardar</Button>
        </Box>
      </Box>
    )
  }
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', mt: 0.5, ...EN_UNA_LINEA }}>
      {cerrada
        ? <Button size="small" variant="outlined" startIcon={<ReplayIcon fontSize="small" />} disabled={ocupado} onClick={() => estado('por_hacer')}>Reabrir</Button>
        : <Button size="small" variant="contained" disableElevation startIcon={<CheckIcon fontSize="small" />} disabled={ocupado} sx={sxConfirmar()} onClick={() => estado('hecha')}>Hecha</Button>}
      <Desplegable texto="Estado" disabled={ocupado}>
        {(cerrar) => ESTADOS_TAREA.map((e) => [
          e.clave === 'hecha' ? <Divider key="linea" /> : null,
          <MenuItem key={e.clave} disabled={e.clave === t.estado} onClick={() => { cerrar(); estado(e.clave) }}><Punto color={e.color} />{e.nombre}</MenuItem>,
        ])}
      </Desplegable>
      <Desplegable texto="Prioridad" disabled={ocupado || cerrada}>
        {(cerrar) => CUADRANTES.map((c) => (
          <MenuItem key={c.clave} disabled={c.clave === aqui} onClick={() => { cerrar(); void prioridad(c.clave) }}>
            <Punto color={colorCuadrante(c.clave)} />{c.titulo}
            <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>{c.ayuda}</Typography>
          </MenuItem>
        ))}
      </Desplegable>
      <Button size="small" variant="outlined" startIcon={<EventOutlinedIcon fontSize="small" />} disabled={ocupado} onClick={() => setPlazo(true)} sx={{ ml: 'auto' }}>Plazo</Button>
    </Box>
  )
}

export default function TarjetaTarea({ tareas, id, alCerrar, alIr, alFormulario, alCambiarLocal, soloLectura }: {
  /** Las de la vista, en el orden en que se ven. */
  tareas: readonly Tarea[]
  id: number | null
  alCerrar: () => void
  alIr: (id: number) => void
  alFormulario: (t: Tarea) => void
  /** La página cambia su lista antes de que responda el servidor. */
  alCambiarLocal: (id: number, cambio: Partial<Tarea>) => void
  soloLectura: boolean
}) {
  const i = id === null ? -1 : tareas.findIndex((x) => x.id === id)
  const t = i >= 0 ? tareas[i] : null
  const c = t ? cuadranteDeTarea(t) : 'despues'
  // Lo vinculado a la tarea (el documento, el recibido, el contacto) se ve en el panel de su módulo.
  const vinculados = (t?.vinculos ?? []).map((v) => v.id).join('|')
  useEffect(() => { if (vinculados) mostrarRelacionados(vinculados.split('|').map((id) => ({ id }))) }, [vinculados])
  const { que, asunto } = partesTitulo(t?.titulo ?? '')
  const cambiar = async (cuerpo: object, local: Partial<Tarea>, aviso: string): Promise<boolean> => {
    if (!t) return false
    const antes = t
    alCambiarLocal(t.id, local)
    try {
      const nueva = await api<Tarea>(`/api/tareas/${t.id}`, { method: 'PATCH', body: JSON.stringify({ ...cuerpo, version: t.version }) })
      alCambiarLocal(t.id, nueva)
      // El cambio se deshace desde el aviso (2026-12-13): los mismos campos, con el valor de antes.
      const atras = Object.fromEntries(Object.keys(cuerpo).filter((k) => k in antes).map((k) => [k, (antes as unknown as Record<string, unknown>)[k]]))
      if (aviso) avisoBreve(aviso, Object.keys(atras).length ? {
        etiqueta: 'Deshacer',
        alHacer: () => {
          alCambiarLocal(antes.id, atras as Partial<Tarea>)
          void api<Tarea>(`/api/tareas/${antes.id}`, { method: 'PATCH', body: JSON.stringify({ ...atras, version: nueva.version }) })
            .then((vuelta) => { alCambiarLocal(antes.id, vuelta); avisoBreve('Deshecho.'); avisarCambio() },
              () => { alCambiarLocal(antes.id, nueva); avisoBreve('No se pudo deshacer.') })
        },
      } : undefined)
      avisarCambio()
      return true
    } catch (e) {
      alCambiarLocal(antes.id, antes)
      void avisar(mensajeError(e))
      avisarCambio()
      return false
    }
  }
  const marcar = (pid: string, hecha: boolean) => {
    if (!t) return
    const checklist = t.checklist.map((x) => (x.id === pid ? { ...x, hecha } : x))
    void cambiar({ checklist }, { checklist }, '')
  }
  const cerrada = t?.estado === 'hecha' || t?.estado === 'cancelada'
  return (
    <TarjetaRapida
      abierta={t !== null}
      identidad={String(id ?? '')}
      color={colorCuadrante(c)}
      fondo={fondoCuadrante(c)}
      rotulo={nombreCuadrante(c)}
      marcas={t && (
        <>
          {esDeAgenda(t) && <Chip size="small" icon={<CalendarMonthOutlinedIcon sx={{ fontSize: '13px !important' }} />} label="Reunión o evento" sx={{ height: 18, fontSize: 11, fontWeight: 600, bgcolor: PALETA.superficie, color: 'text.secondary' }} />}
          <Chip size="small" label={NOMBRE_ESTADO[t.estado]} sx={{ height: 18, fontSize: 11, fontWeight: 600, color: 'text.secondary', bgcolor: PALETA.superficie }} />
          {t.pasada && !cerrada && <Chip size="small" label="Ya pasó" sx={{ height: 18, fontSize: 11, fontWeight: 600, color: 'text.secondary', bgcolor: PALETA.superficie }} />}
          {t.vencida && !cerrada && <Chip size="small" label="Vencida" sx={{ height: 18, fontSize: 11, fontWeight: 600, color: PALETA.error, bgcolor: PALETA.superficie }} />}
        </>
      )}
      titulo={que}
      tachado={cerrada}
      dia={t?.vence_fecha}
      alCerrar={alCerrar}
      alAnterior={i > 0 ? () => alIr(tareas[i - 1].id) : undefined}
      alSiguiente={i >= 0 && i < tareas.length - 1 ? () => alIr(tareas[i + 1].id) : undefined}
      posicion={i + 1}
      total={tareas.length}
      queEs="Tarea"
      alFormulario={() => t && alFormulario(t)}
      formularioPrincipal={soloLectura}
      acciones={t && !soloLectura && <Acciones key={`${t.id}-${t.version}`} t={t} cambiar={cambiar} />}
    >
      {t && (
        <>
          {asunto && <Typography variant="body2" sx={{ ...SX_DESCRIPCION, maxHeight: '7em' }}>{asunto}</Typography>}
          <Fila
            icono={<EventOutlinedIcon fontSize="small" />} fuerte={Boolean(t.vence_fecha)}
            texto={t.vence_fecha
              ? <Box component="span" sx={{ color: t.vencida && !cerrada ? PALETA.error : 'inherit' }}>{cercano(t.vence_fecha)}{tituloDia(desdeIso(t.vence_fecha))}{t.vence_hora ? ` · ${t.vence_hora}` : ''}</Box>
              : 'Sin plazo'}
          />
          <Fila icono={<PersonOutlineIcon fontSize="small" />} texto={t.responsable || 'Sin responsable'} />
          {(t.lista || t.etiquetas.length > 0) && <Fila icono={<FolderOutlinedIcon fontSize="small" />} texto={[t.lista, ...t.etiquetas.map((e) => `#${e}`)].filter(Boolean).join(' · ')} />}
          {t.checklist.length > 0 && (
            <Box onPointerDown={(ev) => ev.stopPropagation()} sx={{ maxHeight: '11em', overflowY: 'auto' }}>
              {t.checklist.map((p) => (
                <Box key={p.id} component="label" sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.75, cursor: soloLectura ? 'default' : 'pointer', py: 0.15 }}>
                  <Checkbox size="small" checked={p.hecha} disabled={soloLectura} onChange={(_, v) => marcar(p.id, v)} sx={{ p: 0.25, ml: -0.25 }} />
                  <Typography variant="body2" sx={{ pt: 0.25, color: p.hecha ? 'text.secondary' : 'text.primary', textDecoration: p.hecha ? 'line-through' : 'none', overflowWrap: 'anywhere' }}>{p.texto}</Typography>
                </Box>
              ))}
            </Box>
          )}
          {t.descripcion && <Typography variant="body2" sx={SX_DESCRIPCION}>{t.descripcion}</Typography>}
          {t.vinculos.length > 0 && <Fila icono={<LinkOutlinedIcon fontSize="small" />} texto={<Vinculados vinculos={t.vinculos} />} />}
          {t.entregable_texto && <Fila icono={<TaskAltIcon fontSize="small" />} texto={t.entregable_texto} />}
          <Typography variant="caption" color="text.secondary">
            {[esAutomatica(t) ? 'La creó el sistema' : t.creado_por_nombre ? `La creó ${t.creado_por_nombre}` : '', t.creado_en ? `el ${new Date(t.creado_en).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })}` : ''].filter(Boolean).join(' ')}
          </Typography>
        </>
      )}
    </TarjetaRapida>
  )
}
