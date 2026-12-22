/**
 * Ficha de un EVENTO de la agenda: qué (tipo y estado), cuándo (o todo el día, y si se
 * repite cada semana), dónde (lugar, modalidad, enlace), quién va (cuentas del equipo,
 * personas del directorio o un nombre, cada uno con su papel) y con qué se relaciona.
 * Mientras se llena, avisa si choca con otra cosa de la agenda (dos comisiones a la
 * misma hora, alguien que no puede estar en dos sitios) y, si es nuevo, si ya hay uno parecido
 * ese día (2026-10-18: «Abrir» cambia la ficha a la del que ya está). Lo por confirmar no sale en
 * el calendario hasta confirmarlo. Al pie, en una línea tenue, quién lo creó y quién lo editó.
 * 2026-11-13 (Edison, en el celular: «los formularios no se ajustan a la pantalla»): la cuadrícula es `minmax(0, 1fr)`,
 * como la de la tarea; con la columna `auto`, un vínculo largo la ensanchaba y los campos salían por la derecha.
 * «Qué» crece hacia abajo con el texto, sin guardar saltos.
 * 2026-11-24: en una fecha de una serie, el estado es el de esa fecha (solo ella, o ella y las siguientes); el de la serie
 * entera solo se toca abriéndola sin fecha.
 * 2026-12-08 (Edison: «aquí falta un botón para copiar y pegar resultado de prompt que permita actualizar la
 * información de este formulario»): «Desde el prompt» también en un evento que ya existe. Allí no agenda nada: lee el
 * texto, dice qué cambiaría en esta ficha y vuelca lo marcado al formulario (`PegarEnFicha`); guardar sigue siendo del
 * botón de siempre.
 * 2026-12-15 (el foro del sábado que pasó a ser una reunión magisterial): «Reemplazar por otra reunión» vuelve la ficha
 * el formulario de la reunión nueva, con el motivo y si se avisa; al confirmar nace el evento nuevo, el de ahora queda
 * cancelado y sus documentos pasan al nuevo, donde «Documentos de…» (`DocumentosAlDia`) los pone al día uno por uno.
 * La ficha avisa siempre si un documento vinculado habla de otra fecha o de otro tema, y si reemplaza o fue reemplazada.
 */
import { useEffect, useRef, useState } from 'react'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import TextField from '@mui/material/TextField'
import MenuItem from '@mui/material/MenuItem'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import Autocomplete from '@mui/material/Autocomplete'
import Alert from '@mui/material/Alert'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import EventBusyOutlinedIcon from '@mui/icons-material/EventBusyOutlined'
import ContentPasteOutlinedIcon from '@mui/icons-material/ContentPasteOutlined'
import { api, confirmar, PALETA } from '@qillqa/tiqsi'
import CopiaTelegram from '@qillqa/tiqsi/copia-telegram'
import NotasAdhesivas from '@qillqa/tiqsi/adhesivas'
import { buscarPersonas, sinIntro, sinSaltos, UNA_LINEA_QUE_CRECE } from './apoyo'
import { avisarCambio, mensajeError, useOpcionesAgenda } from './datos'
import { DIAS_CORTOS, diaSemana, horaDe, isoDia, mostrarRelacionados } from './calendario'
import SelectorVinculos from './SelectorVinculos'
import PegarEnFicha from './PegarEnFicha'
import VisorVinculos, { conPdf } from './VisorVinculos'
import AvisoParecido, { useParecido } from './AvisoParecido'
import { lineaAutoria } from './organizar'
import { ESTADOS_DE_FECHA, estadoDeFecha, type Alcance } from './estadoDeFecha'
import type { EventoAgenda, Participante, Recurrencia, Vinculo } from './tipos'
import { ofrecerPublicar, ponerReserva } from './reserva'
import { tituloAgenda } from './rotuloAgenda'
import { AvisosDelEvento, DocumentosAlDia, useDocumentosDelEvento } from './DocumentosAlDia'

interface PersonaDir { id: number; nombre: string; cargo: string }

interface Borrador {
  /** Reservada: solo la ve quien la crea y su responsable, y no sale ningún aviso (2026-12-09). */
  privado: boolean
  titulo: string
  descripcion: string
  tipo: string
  estado: string
  fecha: string
  hora: string
  fecha_fin: string
  hora_fin: string
  todo_el_dia: boolean
  lugar: string
  modalidad: string
  enlace: string
  repetir: Repetir
  dias: number[]
  /** Personalizada: cada `intervalo` días, semanas, meses o años. */
  intervalo: number
  unidad: 'diaria' | 'semanal' | 'mensual' | 'anual'
  /** Mensual personalizada: el mismo día, o el n-ésimo (o el último) día de la semana. */
  modo_mes: 'dia' | 'posicion' | 'ultimo'
  termina: 'nunca' | 'fecha' | 'veces'
  hasta: string
  veces: number
  responsable_id: number | null
  participantes: Participante[]
  vinculos: Vinculo[]
  /** Varios (2026-11-09): ['tipo'] = por omisión del tipo; ['ninguno']; o minutos ('1440', '60', '0' = a la hora). */
  recordatorios: string[]
}

/** «Se repite» (2026-11-09, Edison: «me debe dar más opciones para un control mejor»). */
type Repetir = '' | 'diaria' | 'laborables' | 'semanal' | 'quincenal' | 'mensual_dia' | 'mensual_pos' | 'mensual_ultimo' | 'anual' | 'personalizada'

const DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const ORDINAL: Record<number, string> = { 1: 'primer', 2: 'segundo', 3: 'tercer', 4: 'cuarto', [-1]: 'último' }

/** Qué número de su día de la semana es la fecha en su mes (1 a 4), y si además es el último. */
function posicionEnElMes(fecha: string): { n: number; ultimo: boolean } {
  const d = new Date(`${fecha}T12:00`)
  const ultimo = new Date(d.getTime() + 7 * 86400000).getMonth() !== d.getMonth()
  return { n: Math.min(4, Math.floor((d.getDate() - 1) / 7) + 1), ultimo }
}

/** Recordatorios que ofrece la ficha, en minutos antes (0 = a la hora). */
const RECORDATORIOS: [string, string][] = [
  ['0', 'A la hora'], ['5', '5 minutos antes'], ['10', '10 minutos antes'], ['15', '15 minutos antes'], ['30', '30 minutos antes'],
  ['60', '1 hora antes'], ['120', '2 horas antes'], ['180', '3 horas antes'], ['1440', 'Un día antes'], ['2880', 'Dos días antes'],
  ['10080', 'Una semana antes'],
]
const nombreRecordatorio = (v: string) => (v === 'tipo' ? 'Según el tipo' : v === 'ninguno' ? 'Sin recordatorio' : RECORDATORIOS.find(([m]) => m === v)?.[1] ?? `${v} min antes`)

const masHora = (h: string, minutos: number) => {
  const [a, b] = h.split(':').map(Number)
  const t = Math.min(23 * 60 + 59, a * 60 + b + minutos)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

const nuevo = (fecha: string, hora: string): Borrador => ({
  // «Hasta» nace vacío (2026-12-02): antes se rellenaba con una hora más, y esa hora inventada salía en las imágenes
  // que se comparten. Sin hora de fin, la agenda cuenta una hora para los choques y el ICS (`DURACION_POR_OMISION`).
  privado: false,
  titulo: '', descripcion: '', tipo: 'despacho', estado: 'confirmado', fecha, hora, fecha_fin: fecha, hora_fin: '',
  todo_el_dia: false, lugar: '', modalidad: 'presencial', enlace: '', repetir: '', dias: [diaSemana(new Date(`${fecha}T00:00`))],
  intervalo: 1, unidad: 'semanal', modo_mes: 'dia', termina: 'nunca', hasta: '', veces: 10,
  responsable_id: null, participantes: [], vinculos: [], recordatorios: ['tipo'],
})

/** La recurrencia guardada → lo que muestra «Se repite»: una opción de la lista o «Personalizada». */
function repetirDe(r: Recurrencia | null, fecha: string): Pick<Borrador, 'repetir' | 'intervalo' | 'unidad' | 'modo_mes'> {
  const base = { intervalo: r?.intervalo ?? 1, unidad: (r?.frecuencia ?? 'semanal') as Borrador['unidad'], modo_mes: 'dia' as Borrador['modo_mes'] }
  if (!r) return { ...base, repetir: '' }
  const n = r.intervalo ?? 1
  const dias = r.dias ?? []
  if (r.frecuencia === 'mensual') {
    const pos = posicionEnElMes(fecha)
    const modo_mes = r.modo !== 'posicion' ? 'dia' : r.posicion === -1 ? 'ultimo' : 'posicion'
    const enLista = n === 1 && (modo_mes === 'dia' || (modo_mes === 'ultimo' && pos.ultimo) || (modo_mes === 'posicion' && (r.posicion ?? pos.n) === pos.n))
    return { ...base, modo_mes, repetir: !enLista ? 'personalizada' : modo_mes === 'dia' ? 'mensual_dia' : modo_mes === 'ultimo' ? 'mensual_ultimo' : 'mensual_pos' }
  }
  if (r.frecuencia === 'anual') return { ...base, repetir: n === 1 ? 'anual' : 'personalizada' }
  if (r.frecuencia === 'diaria' || dias.length === 7) return { ...base, unidad: 'diaria', repetir: n === 1 ? 'diaria' : 'personalizada' }
  if (n === 1 && dias.join() === '0,1,2,3,4') return { ...base, repetir: 'laborables' }
  return { ...base, repetir: n === 1 ? 'semanal' : n === 2 ? 'quincenal' : 'personalizada' }
}

const deEvento = (e: EventoAgenda): Borrador => {
  const r = e.recurrencia
  return {
    privado: Boolean(e.privado),
    titulo: e.titulo, descripcion: e.descripcion, tipo: e.tipo, estado: e.estado,
    fecha: isoDia(new Date(e.inicio)), hora: horaDe(e.inicio),
    fecha_fin: e.fin ? isoDia(new Date(e.fin)) : isoDia(new Date(e.inicio)), hora_fin: e.fin ? horaDe(e.fin) : '',
    todo_el_dia: e.todo_el_dia, lugar: e.lugar, modalidad: e.modalidad, enlace: e.enlace,
    ...repetirDe(r, isoDia(new Date(e.inicio))),
    dias: r?.dias?.length && r.dias.length < 7 ? r.dias : [diaSemana(new Date(e.inicio))],
    termina: r?.veces ? 'veces' : r?.hasta ? 'fecha' : 'nunca', hasta: r?.hasta ?? '', veces: r?.veces ?? 10,
    responsable_id: e.responsable_id, participantes: e.participantes, vinculos: e.vinculos,
    recordatorios: recordatoriosDe(e),
  }
}

/** «Según el tipo» y «Sin recordatorio» van solos: elegir uno de ellos quita lo demás, y elegir una hora los quita. */
function elegirRecordatorios(antes: string[], ahora: string[]): string[] {
  const nuevo = ahora.find((v) => !antes.includes(v))
  if (nuevo === 'tipo' || nuevo === 'ninguno') return [nuevo]
  const horas = ahora.filter((v) => v !== 'tipo' && v !== 'ninguno').sort((x, y) => Number(y) - Number(x))
  return horas.length ? horas : ['tipo']
}

function recordatoriosDe(e: EventoAgenda): string[] {
  const lista = e.recordatorios !== undefined ? e.recordatorios : e.recordatorio_minutos == null ? null : e.recordatorio_minutos === 0 ? [] : [e.recordatorio_minutos]
  if (lista == null) return ['tipo']
  return lista.length ? lista.map(String) : ['ninguno']
}

/** Lo que eligió «Se repite» → la recurrencia que guarda el servidor (minka/agenda_reglas.py::limpiar_recurrencia). */
function recurrenciaDe(b: Borrador): Recurrencia | null {
  if (!b.repetir) return null
  const fin = b.termina === 'veces' ? { veces: Math.max(1, b.veces || 1), hasta: null } : { hasta: b.termina === 'fecha' && b.hasta ? b.hasta : null }
  const pos = posicionEnElMes(b.fecha)
  switch (b.repetir) {
    case 'diaria': return { frecuencia: 'diaria', intervalo: 1, ...fin }
    case 'laborables': return { frecuencia: 'semanal', intervalo: 1, dias: [0, 1, 2, 3, 4], ...fin }
    case 'semanal': return { frecuencia: 'semanal', intervalo: 1, dias: b.dias, ...fin }
    case 'quincenal': return { frecuencia: 'semanal', intervalo: 2, dias: b.dias, ...fin }
    case 'mensual_dia': return { frecuencia: 'mensual', intervalo: 1, modo: 'dia', ...fin }
    case 'mensual_pos': return { frecuencia: 'mensual', intervalo: 1, modo: 'posicion', posicion: pos.n, ...fin }
    case 'mensual_ultimo': return { frecuencia: 'mensual', intervalo: 1, modo: 'posicion', posicion: -1, ...fin }
    case 'anual': return { frecuencia: 'anual', intervalo: 1, ...fin }
    default: {
      const intervalo = Math.max(1, Math.min(99, b.intervalo || 1))
      if (b.unidad === 'semanal') return { frecuencia: 'semanal', intervalo, dias: b.dias, ...fin }
      if (b.unidad === 'mensual') {
        return b.modo_mes === 'dia'
          ? { frecuencia: 'mensual', intervalo, modo: 'dia', ...fin }
          : { frecuencia: 'mensual', intervalo, modo: 'posicion', posicion: b.modo_mes === 'ultimo' ? -1 : pos.n, ...fin }
      }
      return { frecuencia: b.unidad, intervalo, ...fin }
    }
  }
}

function cuerpo(b: Borrador) {
  const inicio = b.todo_el_dia ? new Date(`${b.fecha}T00:00`) : new Date(`${b.fecha}T${b.hora || '00:00'}`)
  const fin = b.todo_el_dia
    ? (b.fecha_fin && b.fecha_fin > b.fecha ? new Date(`${b.fecha_fin}T00:00`) : null)
    : b.hora_fin ? new Date(`${b.fecha_fin || b.fecha}T${b.hora_fin}`) : null
  const recurrencia = recurrenciaDe(b)
  return {
    privado: b.privado,
    titulo: b.titulo.trim(), descripcion: b.descripcion, tipo: b.tipo, estado: b.estado, inicio: inicio.toISOString(),
    fin: fin ? fin.toISOString() : null, todo_el_dia: b.todo_el_dia, lugar: b.lugar, modalidad: b.modalidad, enlace: b.enlace,
    recurrencia, responsable_id: b.responsable_id,
    participantes: b.participantes.map((p) => ({ usuario_id: p.usuario_id, persona_id: p.persona_id, nombre: p.nombre, rol: p.rol, confirmado: p.confirmado })),
    vinculos: b.vinculos.map((v) => v.id),
    recordatorio_minutos: null,
    recordatorios: b.recordatorios.includes('tipo') ? null : b.recordatorios.includes('ninguno') ? [] : b.recordatorios.map(Number),
  }
}

/** Los campos del CUERPO que aceptó el pegado → el borrador del formulario (2026-12-08). Pura. */
function conValores(b: Borrador, v: Record<string, unknown>): Borrador {
  const x = { ...b }
  if (typeof v.titulo === 'string') x.titulo = v.titulo
  if (typeof v.descripcion === 'string') x.descripcion = v.descripcion
  if (typeof v.tipo === 'string') x.tipo = v.tipo
  if (typeof v.lugar === 'string') x.lugar = v.lugar
  if (typeof v.modalidad === 'string') x.modalidad = v.modalidad
  if (typeof v.enlace === 'string') x.enlace = v.enlace
  if ('todo_el_dia' in v) x.todo_el_dia = Boolean(v.todo_el_dia)
  if (typeof v.inicio === 'string') {
    x.fecha = v.inicio.slice(0, 10)
    x.hora = v.inicio.slice(11, 16)
  }
  if ('fin' in v) {
    const f = typeof v.fin === 'string' ? v.fin : ''
    x.fecha_fin = f ? f.slice(0, 10) : x.fecha
    x.hora_fin = f ? f.slice(11, 16) : ''
  }
  if ('responsable_id' in v) x.responsable_id = typeof v.responsable_id === 'number' ? v.responsable_id : null
  if (Array.isArray(v.participantes)) x.participantes = v.participantes as Participante[]
  return x
}

interface ChoqueVerificado { clave: string; titulo: string; desde: string; hasta: string; gravedad: string; comparten: string[] }

export default function DialogoEvento({ abierto, eventoId, ocurrencia, inicial, alCerrar, alPegar, alCrear }: {
  abierto: boolean
  eventoId?: number | null
  /** Fecha de la ocurrencia pulsada (para «omitir solo esta fecha» en una serie). */
  ocurrencia?: string | null
  /** Para un evento nuevo: fecha y hora pulsadas en el calendario y otros valores. */
  inicial?: { fecha?: string; hora?: string; vinculos?: Vinculo[]; titulo?: string; tipo?: string }
  alCerrar: () => void
  /** Evento nuevo: la otra entrada (fase 9.5), pegar el resultado del prompt de agenda. */
  alPegar?: () => void
  /** Evento nuevo ya creado (el chat lo anuncia en el canal, fase 9.6). */
  alCrear?: (id: number) => void
}) {
  const tema = useTheme()
  const celular = useMediaQuery(tema.breakpoints.down('sm'))
  const op = useOpcionesAgenda()
  const [b, setB] = useState<Borrador>(nuevo(isoDia(new Date()), '09:00'))
  const [evento, setEvento] = useState<EventoAgenda | null>(null)
  // Lo vinculado a la actividad abierta se ve en el panel de su módulo (vista dividida, 2026-12-13).
  const vinculados = abierto ? (evento?.vinculos ?? []).map((v) => v.id).join('|') : ''
  useEffect(() => { if (vinculados) mostrarRelacionados(vinculados.split('|').map((id) => ({ id }))) }, [vinculados])
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [choques, setChoques] = useState<ChoqueVerificado[]>([])
  const [personas, setPersonas] = useState<PersonaDir[]>([])
  const [buscaPersona, setBuscaPersona] = useState('')
  const [otroNombre, setOtroNombre] = useState('')
  const [pegarEnFicha, setPegarEnFicha] = useState(false)
  // Qué documento vinculado se está leyendo al lado (2026-12-08); se cierra al cambiar de ficha.
  const [leyendo, setLeyendo] = useState<string | null>(null)
  const turno = useRef(0)
  const soloLectura = op ? !op.puede_escribir : false
  // «Abrir» lo parecido que ya está: la ficha nueva pasa a ser la de ese evento.
  const [otroId, setOtroId] = useState<number | null>(null)
  const idActual = otroId ?? eventoId ?? null
  const cerrar = () => { setOtroId(null); alCerrar() }
  // Una fecha de una serie que no es la primera (2026-11-11, Edison: «el responsable… cada día se cambia manualmente»):
  // su responsable es solo de ese día; la serie no lo hereda a las demás semanas.
  const fechaPropia = evento?.recurrencia && ocurrencia && ocurrencia.slice(0, 10) !== isoDia(new Date(evento.inicio)) ? ocurrencia.slice(0, 10) : null
  const respGuardado = fechaPropia ? evento?.ocurrencias?.[fechaPropia]?.responsable_id ?? null : null
  const [respDia, setRespDia] = useState<number | null>(null)
  useEffect(() => { setRespDia(respGuardado) }, [respGuardado, abierto])
  // El estado de la fecha que se abrió (2026-11-24): vale para cualquier fecha de la serie, también la primera.
  const fechaSerie = evento?.recurrencia && ocurrencia && ESTADOS_DE_FECHA.includes(evento.estado) ? ocurrencia.slice(0, 10) : null
  const estadoGuardado = evento && fechaSerie ? estadoDeFecha(evento, fechaSerie) : ''
  const [estadoDia, setEstadoDia] = useState('')
  const [alcance, setAlcance] = useState<Alcance>('fecha')
  useEffect(() => { setEstadoDia(estadoGuardado); setAlcance('fecha') }, [estadoGuardado, abierto])
  const cambiaEstadoDia = Boolean(fechaSerie) && estadoDia !== '' && estadoDia !== estadoGuardado
  const diaCorto = fechaSerie ? `${fechaSerie.slice(8, 10)}/${fechaSerie.slice(5, 7)}` : ''
  // Reemplazar por otra reunión (2026-12-15): la ficha pasa a ser la de la reunión nueva hasta confirmarlo.
  const [reemplazando, setReemplazando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [avisarReemplazo, setAvisarReemplazo] = useState(true)
  const [alDia, setAlDia] = useState(false)
  const [avisarAlDia, setAvisarAlDia] = useState<boolean | undefined>(undefined)
  const [docsEvento, leerDocs] = useDocumentosDelEvento(idActual, abierto)
  const puedeReemplazar = Boolean(evento && !evento.recurrencia && !['cancelado', 'realizado', 'descartado'].includes(evento.estado)
    && !docsEvento?.reemplazo.reemplazado_por)

  // ¿Alguien eligió el tipo (a mano, al pegar o al abrir con uno)? Entonces la Semana ya no lo cambia.
  const tipoElegido = useRef(false)
  useEffect(() => {
    if (!abierto) return
    setError('')
    setChoques([])
    setLeyendo(null)
    setReemplazando(false)
    setMotivo('')
    if (idActual) {
      setEvento(null)
      api<EventoAgenda>(`/api/agenda/eventos/${idActual}`).then((e) => { setEvento(e); setB(deEvento(e)) }).catch((e) => setError(mensajeError(e)))
    } else {
      setEvento(null)
      const base = nuevo(inicial?.fecha ?? isoDia(new Date()), inicial?.hora ?? '09:00')
      setB({ ...base, vinculos: inicial?.vinculos ?? [], titulo: inicial?.titulo ?? '', tipo: inicial?.tipo ?? base.tipo })
    }
    tipoElegido.current = Boolean(idActual || inicial?.tipo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, idActual])

  // Dentro de la Semana de representación, lo nuevo nace de ese tipo (2026-12-16, Edison: «cuando estamos en semana de
  // representación, en el tipo poner predeterminada la semana de representación, solo cuando estamos dentro»). Lo decide
  // la fecha elegida, no la de hoy, y solo mientras nadie eligió el tipo a mano. Sin respuesta de la API, queda el de siempre.
  useEffect(() => {
    if (!abierto || idActual || tipoElegido.current || !/^\d{4}-\d{2}-\d{2}$/.test(b.fecha)) return
    let vigente = true
    api<{ semana: string }>(`/api/agenda/semana?fecha=${b.fecha}`)
      .then((r) => {
        if (!vigente || tipoElegido.current) return
        const tipo = r.semana ? 'semana_representacion' : 'despacho'
        setB((x) => (x.tipo === tipo || !['despacho', 'semana_representacion'].includes(x.tipo) ? x : { ...x, tipo }))
      })
      .catch(() => {})
    return () => { vigente = false }
  }, [abierto, idActual, b.fecha])

  const parecido = useParecido('/api/agenda/parecido', abierto && !idActual && b.titulo.trim().length >= 6 && b.fecha
    ? { titulo: b.titulo.trim(), inicio: `${b.fecha}T${b.todo_el_dia ? '00:00' : b.hora || '00:00'}:00`, todo_el_dia: b.todo_el_dia }
    : null)

  // Choques mientras se llena (con pausa: no una consulta por tecla).
  useEffect(() => {
    const estado = fechaSerie ? estadoDia : b.estado
    if (!abierto || !b.fecha || b.todo_el_dia || estado === 'cancelado' || estado === 'suspendido') {
      setChoques([])
      return
    }
    const mio = ++turno.current
    const t = window.setTimeout(() => {
      const c = cuerpo(b)
      api<{ choques: ChoqueVerificado[] }>('/api/agenda/verificar', {
        method: 'POST',
        body: JSON.stringify({ inicio: c.inicio, fin: c.fin, todo_el_dia: c.todo_el_dia, tipo: c.tipo, recurrencia: c.recurrencia, participantes: c.participantes, excluir_id: idActual }),
      }).then((r) => mio === turno.current && setChoques(r.choques)).catch(() => {})
    }, 400)
    return () => window.clearTimeout(t)
  }, [abierto, idActual, b, fechaSerie, estadoDia])

  useEffect(() => {
    const q = buscaPersona.trim()
    if (q.length < 2) return setPersonas([])
    const t = window.setTimeout(() => {
      void buscarPersonas<PersonaDir>(q, 20).then(setPersonas)
    }, 250)
    return () => window.clearTimeout(t)
  }, [buscaPersona])

  const poner = <K extends keyof Borrador>(k: K, v: Borrador[K]) => setB((x) => ({ ...x, [k]: v }))
  const posicion = posicionEnElMes(b.fecha)
  const agregar = (p: Participante) => {
    const clave = p.usuario_id ? `u:${p.usuario_id}` : p.persona_id ? `p:${p.persona_id}` : `n:${p.nombre.toLowerCase()}`
    const ya = b.participantes.some((x) => (x.usuario_id ? `u:${x.usuario_id}` : x.persona_id ? `p:${x.persona_id}` : `n:${x.nombre.toLowerCase()}`) === clave)
    if (!ya) poner('participantes', [...b.participantes, p])
  }

  const guardar = async () => {
    if (!b.titulo.trim()) return setError('Escriba el nombre del evento.')
    if (!b.todo_el_dia && b.hora_fin && `${b.fecha_fin}T${b.hora_fin}` < `${b.fecha}T${b.hora}`) return setError('El fin no puede ser antes del inicio.')
    setOcupado(true)
    setError('')
    try {
      const datos = cuerpo(b)
      if (evento) {
        // En una fecha propia de la serie, la serie se guarda solo si cambió algo de ella; el responsable, solo del día.
        const cambioSerie = !(fechaPropia || fechaSerie) || JSON.stringify(datos) !== JSON.stringify(cuerpo(deEvento(evento)))
        if (cambioSerie) await api(`/api/agenda/eventos/${evento.id}`, { method: 'PUT', body: JSON.stringify({ ...datos, version: evento.version }) })
        if (cambioSerie && evento.estado === 'propuesto' && datos.estado === 'confirmado') await ofrecerPublicar(evento)
        const delDia = { ...(fechaPropia && respDia !== respGuardado ? { responsable_id: respDia } : {}), ...(cambiaEstadoDia ? { estado: estadoDia, alcance } : {}) }
        if (Object.keys(delDia).length) {
          await api(`/api/agenda/eventos/${evento.id}/ocurrencia`, { method: 'POST', body: JSON.stringify({ fecha: fechaPropia ?? fechaSerie, ...delDia }) })
        }
      } else {
        const creado = await api<{ id: number }>('/api/agenda/eventos', { method: 'POST', body: JSON.stringify(datos) })
        alCrear?.(creado.id)
      }
      avisarCambio()
      cerrar()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado(false)
    }
  }

  const empezarReemplazo = () => {
    if (!evento) return
    setMotivo('')
    setAvisarReemplazo(!evento.privado)
    setReemplazando(true)
  }

  const cancelarReemplazo = () => {
    if (evento) setB(deEvento(evento))
    setReemplazando(false)
  }

  const reemplazar = async () => {
    if (!evento) return
    if (!b.titulo.trim()) return setError('Escriba el tema de la reunión nueva.')
    if (!motivo.trim()) return setError('Escriba el motivo del cambio: queda en el historial de los dos eventos.')
    if (!(await confirmar(`¿Reemplazar «${evento.titulo}» por «${b.titulo.trim()}»? La de ahora queda cancelada y sus documentos pasan a la nueva.`
      + (avisarReemplazo && !evento.privado ? ' Se avisa en el chat y en Telegram.' : ' No se avisa a nadie.'), { aceptar: 'Reemplazar' }))) return
    setOcupado(true)
    setError('')
    try {
      // Los vínculos no viajan: el servidor pasa los documentos y recibidos de la de ahora a la nueva.
      const nuevoEvento = await api<{ id: number }>(`/api/agenda/eventos/${evento.id}/reemplazar`, {
        method: 'POST',
        body: JSON.stringify({ evento: { ...cuerpo(b), vinculos: [] }, motivo: motivo.trim(), avisar: avisarReemplazo && !evento.privado, version: evento.version }),
      })
      setAvisarAlDia(avisarReemplazo && !evento.privado)
      setReemplazando(false)
      setOtroId(nuevoEvento.id)
      setAlDia(true)
      avisarCambio()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado(false)
    }
  }

  const descartar = async () => {
    if (!evento) return
    try {
      await api(`/api/agenda/eventos/${evento.id}/descartar`, { method: 'POST' })
      avisarCambio()
      cerrar()
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  // Reservar o publicar (2026-12-09). Va por su propio endpoint, no por «Guardar»: así un guardado corriente nunca
  // publica sin querer, y publicar es el único momento en que sale el aviso.
  const cambiarReserva = async (privado: boolean) => {
    if (!evento) return
    if (!privado && !(await confirmar('¿Publicar la actividad? Desde ahora la ve todo el equipo y se avisa en el chat y en el grupo.', { aceptar: 'Publicar' }))) return
    setOcupado(true)
    try {
      await ponerReserva(evento.id, privado)
      poner('privado', privado)
      setEvento({ ...evento, privado })
      avisarCambio()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado(false)
    }
  }

  const omitir = async () => {
    if (!evento || !ocurrencia) return
    if (!(await confirmar(`¿Quitar solo la del ${ocurrencia.slice(8, 10)}/${ocurrencia.slice(5, 7)}? La serie sigue las demás semanas.`, { aceptar: 'Quitar', peligro: true }))) return
    try {
      await api(`/api/agenda/eventos/${evento.id}/omitir`, { method: 'POST', body: JSON.stringify({ fecha: ocurrencia }) })
      avisarCambio()
      cerrar()
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  const eliminar = async () => {
    if (!evento) return
    if (!(await confirmar(`¿Eliminar «${evento.titulo}»${evento.recurrencia ? ' y TODA su serie' : ''}? Si no se hará, márquelo cancelado.`, { aceptar: 'Eliminar', peligro: true }))) return
    try {
      await api(`/api/agenda/eventos/${evento.id}`, { method: 'DELETE' })
      avisarCambio()
      cerrar()
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  const usuarios = op?.usuarios ?? []
  return (
    <Dialog open={abierto} onClose={cerrar} maxWidth={leyendo && !celular ? 'lg' : 'md'} fullWidth fullScreen={celular} aria-labelledby="titulo-dialogo-evento">
      <DialogTitle component="div" sx={{ display: 'flex', alignItems: 'center', pr: 1 }}>
        <Box component="h2" id="titulo-dialogo-evento" sx={{ flex: 1, m: 0, font: 'inherit' }}>{idActual ? 'Evento' : 'Nuevo evento'}</Box>
        {/* Nuevo: el prompt agenda (la otra entrada de «Agendar»). Ya existente: el prompt ACTUALIZA esta ficha. */}
        {!soloLectura && (idActual ? true : Boolean(alPegar)) && (
          <Button size="small" startIcon={<ContentPasteOutlinedIcon fontSize="small" />}
            onClick={() => (idActual ? setPegarEnFicha(true) : alPegar?.())}
            sx={{ mr: 0.5, color: 'text.secondary', fontWeight: 400 }}>Desde el prompt</Button>
        )}
        <IconButton onClick={cerrar} aria-label="Cerrar"><CloseIcon /></IconButton>
      </DialogTitle>
      {ocupado && <LinearProgress />}
      <DialogContent dividers sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
        <Box sx={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2 }}>
        {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
        {reemplazando && evento ? (
          <Box sx={{ display: 'grid', gap: 1.5, p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
            <Typography variant="body2">
              Reemplazar «{evento.titulo}» por otra reunión. Cambie abajo el tema, los convocados, la hora y el lugar: la de ahora
              queda cancelada y sus documentos pasan a la nueva, donde se ponen al día uno por uno.
            </Typography>
            <TextField label="Motivo del cambio" value={motivo} onChange={(e) => setMotivo(e.target.value)} required size="small"
              placeholder="El diputado cambió el foro por una reunión magisterial" inputProps={{ maxLength: 500 }} />
            <FormControlLabel
              control={<Switch checked={avisarReemplazo && !evento.privado} disabled={evento.privado} onChange={(e) => setAvisarReemplazo(e.target.checked)} />}
              label={evento.privado ? 'Reservada: no se avisa en el chat ni en Telegram' : 'Avisar en el chat y en Telegram'}
              sx={{ '& .MuiFormControlLabel-label': { fontSize: 14, color: 'text.secondary' } }}
            />
          </Box>
        ) : (
          <AvisosDelEvento datos={docsEvento} alAbrirEvento={(id) => setOtroId(id)} alPonerAlDia={() => { setAvisarAlDia(undefined); setAlDia(true) }} />
        )}
        <AvisoParecido p={parecido} alAbrir={(p) => setOtroId(p.id)} />
        {/* Una SOLICITUD (por confirmar, 2026-10-18; o agendada SOLO desde un documento,
            servicios/agenda_detectada.py): no sale en el calendario hasta confirmarla. */}
        {evento && b.privado && !soloLectura && (
          <Alert
            severity="info"
            action={<Button color="inherit" size="small" disabled={ocupado} onClick={() => void cambiarReserva(false)}>Publicar</Button>}
          >
            Reservada: solo usted la ve. Mientras lo esté, no se avisa de ningún cambio suyo, ni al chat ni al grupo.
          </Alert>
        )}
        {evento?.estado === 'propuesto' && b.estado === 'propuesto' && !soloLectura && (
          <Alert
            severity="info"
            action={<Button color="inherit" size="small" onClick={() => poner('estado', 'confirmado')}>Confirmar</Button>}
          >
            {evento.origen === 'detectado' ? 'Detectada en un documento: revise la fecha y la hora.' : 'Por confirmar: aún no sale en el calendario.'}
          </Alert>
        )}
        {/* Coincidencias (2026-10-19, Edison: «ordenar, que no sea abrumador ni distractivo»): una línea
            con punto arena y, debajo, cada cruce en gris: hora primero, título corto, quién va también. */}
        {choques.length > 0 && (
          <Box sx={{ px: 0.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: 13, color: 'text.primary', fontWeight: 600 }}>
              <Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: choques.some((c) => c.gravedad === 'alta') ? PALETA.dorado : PALETA.apagado, flexShrink: 0 }} />
              {choques.length === 1 ? 'Coincide con otra cosa de la agenda' : `Coincide con ${choques.length} cosas de la agenda`}
            </Box>
            <Box component="ul" sx={{ m: 0, mt: 0.5, pl: '15px', display: 'grid', gap: 0.25 }}>
              {choques.slice(0, 4).map((c) => (
                <Typography key={c.clave} component="li" variant="caption" sx={{ color: 'text.secondary', lineHeight: 1.35 }}>
                  <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums', color: 'text.primary' }}>{horaDe(c.desde)}–{horaDe(c.hasta)}</Box>
                  {' · '}{tituloAgenda(c.titulo)}
                  {c.comparten.length > 0 && <Box component="span" sx={{ color: 'text.disabled' }}>{` · también ${c.comparten.join(', ')}`}</Box>}
                </Typography>
              ))}
              {choques.length > 4 && <Typography component="li" variant="caption" sx={{ color: 'text.disabled' }}>y {choques.length - 4} más</Typography>}
            </Box>
          </Box>
        )}
        <TextField label="Qué" {...UNA_LINEA_QUE_CRECE} value={b.titulo} onChange={(e) => poner('titulo', sinSaltos(e.target.value))} onKeyDown={sinIntro} required autoFocus={!idActual} disabled={soloLectura} placeholder="Sesión de la comisión, reunión con un gremio, entrevista…" />
        {!idActual && (
          <FormControlLabel
            control={<Switch checked={b.privado} onChange={(e) => poner('privado', e.target.checked)} />}
            label="Reservada: solo yo la veo, y no se avisa a nadie hasta publicarla"
            sx={{ mt: -0.5, '& .MuiFormControlLabel-label': { fontSize: 14, color: 'text.secondary' } }}
          />
        )}
        {/* Cuatro columnas solo desde md: entre 600 y 900 px cada una quedaba en ~120 px y cortaba la fecha («11/05/20») y
            la hora bajo su icono (2026-11-14). */}
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' } }}>
          <TextField select label="Tipo" value={b.tipo} onChange={(e) => { tipoElegido.current = true; poner('tipo', e.target.value) }} disabled={soloLectura}>
            {(op?.tipos ?? []).map((t) => <MenuItem key={t.clave} value={t.clave}>{t.nombre}</MenuItem>)}
          </TextField>
          {fechaSerie ? (
            <TextField select label={`Estado del ${diaCorto}`} value={estadoDia || estadoGuardado} onChange={(e) => setEstadoDia(e.target.value)} disabled={soloLectura}>
              {(op?.estados ?? []).filter((t) => ESTADOS_DE_FECHA.includes(t.clave)).map((t) => <MenuItem key={t.clave} value={t.clave}>{t.nombre}</MenuItem>)}
            </TextField>
          ) : (
            <TextField select label={evento?.recurrencia ? 'Estado de toda la serie' : 'Estado'} value={b.estado} onChange={(e) => poner('estado', e.target.value)} disabled={soloLectura}>
              {(op?.estados ?? []).map((t) => <MenuItem key={t.clave} value={t.clave}>{t.nombre}</MenuItem>)}
            </TextField>
          )}
          <FormControlLabel control={<Switch checked={b.todo_el_dia} onChange={(e) => poner('todo_el_dia', e.target.checked)} disabled={soloLectura} />} label="Todo el día" sx={{ gridColumn: { xs: '1 / -1', md: 'span 2' } }} />
          <TextField type="date" label="Fecha" value={b.fecha} onChange={(e) => setB((x) => ({ ...x, fecha: e.target.value, fecha_fin: x.fecha_fin < e.target.value ? e.target.value : x.fecha_fin }))} InputLabelProps={{ shrink: true }} disabled={soloLectura} />
          {!b.todo_el_dia && <TextField type="time" label="Desde" value={b.hora} onChange={(e) => setB((x) => ({ ...x, hora: e.target.value, hora_fin: x.hora_fin && x.fecha_fin === x.fecha && x.hora_fin <= e.target.value ? masHora(e.target.value, 60) : x.hora_fin }))} InputLabelProps={{ shrink: true }} disabled={soloLectura} />}
          <TextField type="date" label={b.todo_el_dia ? 'Hasta el' : 'Termina el'} value={b.fecha_fin} onChange={(e) => poner('fecha_fin', e.target.value)} InputLabelProps={{ shrink: true }} disabled={soloLectura} />
          {!b.todo_el_dia && <TextField type="time" label="Hasta (opcional)" value={b.hora_fin} onChange={(e) => poner('hora_fin', e.target.value)} InputLabelProps={{ shrink: true }} disabled={soloLectura} />}
        </Box>
        {cambiaEstadoDia && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Typography variant="body2" color="text.secondary">{(op?.estados ?? []).find((t) => t.clave === estadoDia)?.nombre ?? estadoDia}:</Typography>
            <ToggleButtonGroup size="small" exclusive value={alcance} onChange={(_, v: Alcance | null) => v && setAlcance(v)} aria-label="A qué fechas se aplica">
              <ToggleButton value="fecha" sx={{ textTransform: 'none', px: 1.5 }}>Solo el {diaCorto}</ToggleButton>
              <ToggleButton value="siguientes" sx={{ textTransform: 'none', px: 1.5 }}>El {diaCorto} y las siguientes</ToggleButton>
            </ToggleButtonGroup>
          </Box>
        )}

        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
          <TextField select size="small" label="Se repite" value={b.repetir} onChange={(e) => poner('repetir', e.target.value as Repetir)} disabled={soloLectura} sx={{ minWidth: 220, maxWidth: '100%' }}
            SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}>
            <MenuItem value="">No se repite</MenuItem>
            <MenuItem value="diaria">Todos los días</MenuItem>
            <MenuItem value="laborables">De lunes a viernes</MenuItem>
            <MenuItem value="semanal">Cada semana</MenuItem>
            <MenuItem value="quincenal">Cada dos semanas</MenuItem>
            <MenuItem value="mensual_dia">Cada mes, el día {Number(b.fecha.slice(8, 10))}</MenuItem>
            <MenuItem value="mensual_pos">Cada mes, el {ORDINAL[posicion.n]} {DIAS_LARGOS[diaSemana(new Date(`${b.fecha}T12:00`))]}</MenuItem>
            {posicion.ultimo && <MenuItem value="mensual_ultimo">Cada mes, el último {DIAS_LARGOS[diaSemana(new Date(`${b.fecha}T12:00`))]}</MenuItem>}
            <MenuItem value="anual">Cada año, el {Number(b.fecha.slice(8, 10))} de {MESES_LARGOS[Number(b.fecha.slice(5, 7)) - 1]}</MenuItem>
            <MenuItem value="personalizada">Personalizada…</MenuItem>
          </TextField>
          {b.repetir === 'personalizada' && (
            <>
              <TextField type="number" size="small" label="Cada" value={b.intervalo} onChange={(e) => poner('intervalo', Math.max(1, Math.min(99, Number(e.target.value) || 1)))} disabled={soloLectura} inputProps={{ min: 1, max: 99 }} sx={{ width: 80 }} />
              <TextField select size="small" label="Unidad" value={b.unidad} onChange={(e) => poner('unidad', e.target.value as Borrador['unidad'])} disabled={soloLectura} sx={{ minWidth: 120 }}>
                <MenuItem value="diaria">{b.intervalo === 1 ? 'día' : 'días'}</MenuItem>
                <MenuItem value="semanal">{b.intervalo === 1 ? 'semana' : 'semanas'}</MenuItem>
                <MenuItem value="mensual">{b.intervalo === 1 ? 'mes' : 'meses'}</MenuItem>
                <MenuItem value="anual">{b.intervalo === 1 ? 'año' : 'años'}</MenuItem>
              </TextField>
              {b.unidad === 'mensual' && (
                <TextField select size="small" label="Qué día" value={b.modo_mes} onChange={(e) => poner('modo_mes', e.target.value as Borrador['modo_mes'])} disabled={soloLectura} sx={{ minWidth: 170 }}>
                  <MenuItem value="dia">El día {Number(b.fecha.slice(8, 10))}</MenuItem>
                  <MenuItem value="posicion">El {ORDINAL[posicion.n]} {DIAS_LARGOS[diaSemana(new Date(`${b.fecha}T12:00`))]}</MenuItem>
                  {posicion.ultimo && <MenuItem value="ultimo">El último {DIAS_LARGOS[diaSemana(new Date(`${b.fecha}T12:00`))]}</MenuItem>}
                </TextField>
              )}
            </>
          )}
          {(b.repetir === 'semanal' || b.repetir === 'quincenal' || (b.repetir === 'personalizada' && b.unidad === 'semanal')) && (
            <ToggleButtonGroup size="small" value={b.dias} sx={{ flexWrap: 'wrap', maxWidth: '100%' }} onChange={(_, v: number[]) => v.length && poner('dias', v.sort())} aria-label="Días de la semana" disabled={soloLectura}>
              {DIAS_CORTOS.map((d, i) => <ToggleButton key={d} value={i} sx={{ px: 1, textTransform: 'none' }} aria-label={d}>{d}</ToggleButton>)}
            </ToggleButtonGroup>
          )}
          {b.repetir && (
            <TextField select size="small" label="Termina" value={b.termina} onChange={(e) => poner('termina', e.target.value as Borrador['termina'])} disabled={soloLectura} sx={{ minWidth: 130 }}>
              <MenuItem value="nunca">Nunca</MenuItem>
              <MenuItem value="fecha">Un día</MenuItem>
              <MenuItem value="veces">Tras unas veces</MenuItem>
            </TextField>
          )}
          {b.repetir && b.termina === 'fecha' && <TextField type="date" size="small" label="El" value={b.hasta} onChange={(e) => poner('hasta', e.target.value)} InputLabelProps={{ shrink: true }} disabled={soloLectura} />}
          {b.repetir && b.termina === 'veces' && <TextField type="number" size="small" label="Veces" value={b.veces} onChange={(e) => poner('veces', Math.max(1, Math.min(999, Number(e.target.value) || 1)))} disabled={soloLectura} inputProps={{ min: 1, max: 999 }} sx={{ width: 90 }} />}
        </Box>

        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 2fr) minmax(0, 1fr)' } }}>
          <TextField label="Lugar" value={b.lugar} onChange={(e) => poner('lugar', e.target.value)} disabled={soloLectura} placeholder="Sala, edificio, dirección o distrito" />
          <TextField select label="Modalidad" value={b.modalidad} onChange={(e) => poner('modalidad', e.target.value)} disabled={soloLectura}>
            {(op?.modalidades ?? []).map((t) => <MenuItem key={t.clave} value={t.clave}>{t.nombre}</MenuItem>)}
          </TextField>
          {b.modalidad !== 'presencial' && <TextField label="Enlace de la reunión virtual" value={b.enlace} onChange={(e) => poner('enlace', e.target.value)} disabled={soloLectura} sx={{ gridColumn: '1 / -1' }} placeholder="https://…" />}
          <TextField
            select size="small" label="Recordatorios" value={b.recordatorios} disabled={soloLectura}
            onChange={(e) => poner('recordatorios', elegirRecordatorios(b.recordatorios, e.target.value as unknown as string[]))}
            SelectProps={{ multiple: true, renderValue: (v) => (v as string[]).map(nombreRecordatorio).join(', ') }}
            helperText={b.recordatorios.includes('tipo')
              ? (b.todo_el_dia ? 'Todo el día: se avisa la víspera a las 18:00.' : 'Pleno y comisión: 2 h antes; el resto: 30 min a 1 h 30.')
              : b.todo_el_dia ? 'Todo el día: se cuentan desde las 08:00 del día.' : 'Aviso en la campana a quien va y en el tema Agenda; el nuevo reemplaza al anterior.'}
          >
            <MenuItem value="tipo">Según el tipo</MenuItem>
            <MenuItem value="ninguno">Sin recordatorio</MenuItem>
            {RECORDATORIOS.map(([m, t]) => <MenuItem key={m} value={m}>{t}</MenuItem>)}
          </TextField>
        </Box>

        <Box>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>Quién va</Typography>
          <Box sx={{ display: 'grid', gap: 0.75, mb: 1 }}>
            {b.participantes.map((p, i) => (
              <Box key={`${p.usuario_id}-${p.persona_id}-${p.nombre}-${i}`} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography sx={{ flex: 1, minWidth: 0, fontSize: 14 }} noWrap>
                  {p.nombre || usuarios.find((u) => u.id === p.usuario_id)?.nombre}
                  <Typography component="span" variant="caption" color="text.secondary"> · {p.usuario_id ? 'equipo' : p.persona_id ? 'directorio' : 'externo'}</Typography>
                </Typography>
                <TextField select size="small" value={p.rol} onChange={(e) => poner('participantes', b.participantes.map((x, j) => (j === i ? { ...x, rol: e.target.value } : x)))} disabled={soloLectura} sx={{ width: 140 }} inputProps={{ 'aria-label': 'Papel' }}>
                  {(op?.roles ?? []).map((r) => <MenuItem key={r.clave} value={r.clave}>{r.nombre}</MenuItem>)}
                </TextField>
                {!soloLectura && <IconButton size="small" onClick={() => poner('participantes', b.participantes.filter((_, j) => j !== i))} aria-label="Quitar"><CloseIcon fontSize="small" /></IconButton>}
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
          <TextField
            select size="small" disabled={soloLectura} sx={{ mt: 1.5, minWidth: { xs: '100%', sm: 260 }, maxWidth: '100%' }}
            label={fechaPropia ? `Responsable del ${fechaPropia.slice(8, 10)}/${fechaPropia.slice(5, 7)}` : 'Responsable de organizarlo'}
            value={(fechaPropia ? respDia : b.responsable_id) ?? ''}
            onChange={(e) => {
              const v = e.target.value === '' ? null : Number(e.target.value)
              if (fechaPropia) setRespDia(v)
              else poner('responsable_id', v)
            }}
          >
            <MenuItem value=""><em>Nadie en particular</em></MenuItem>
            {usuarios.map((u) => <MenuItem key={u.id} value={u.id}>{u.nombre}</MenuItem>)}
          </TextField>
        </Box>
        <Box sx={{ display: 'grid', gap: 0.5 }}>
          <SelectorVinculos valor={b.vinculos} alCambiar={(v) => poner('vinculos', v)} deshabilitado={soloLectura} alVer={setLeyendo} />
          {/* El PDF de lo vinculado, sin salir de la ficha: pulsar el vínculo hace lo mismo. */}
          {conPdf(b.vinculos).length > 0 && !leyendo && (
            <Link component="button" type="button" variant="caption" onClick={() => setLeyendo(conPdf(b.vinculos)[0].id)}
              sx={{ justifySelf: 'start', color: 'text.secondary' }}>
              Ver el documento vinculado
            </Link>
          )}
        </Box>
        <TextField label="Notas" value={b.descripcion} onChange={(e) => poner('descripcion', e.target.value)} multiline minRows={2} maxRows={8} disabled={soloLectura} placeholder="Agenda de la sesión, qué llevar, punto de encuentro…" />
        {/* Lo que la actividad dice en el grupo de Telegram, gobernado desde aquí (2026-12-07): el tema y desde
            cuándo, quitar la copia del grupo (sin tocar la Agenda) y volver a enviar el aviso con los datos de hoy. */}
        {idActual && <CopiaTelegram base={`/api/agenda/eventos/${idActual}`} que="el aviso de la actividad" puedeEscribir={!soloLectura} />}
        {/* Las notas adhesivas de la actividad (2026-12-13): apuntes de cada quien o compartidos, fuera de la descripción.
            Las guarda el anfitrión; sin él (la Agenda sola), no aparecen. */}
        {idActual && <NotasAdhesivas entidad={`evento:${idActual}`} rotulo={b.titulo} />}
        {evento && lineaAutoria(evento) && (
          <Typography
            variant="caption"
            title={[evento.creado_en && `Creada: ${new Date(evento.creado_en).toLocaleString('es-PE')}`, evento.actualizado_en && `Última edición: ${new Date(evento.actualizado_en).toLocaleString('es-PE')}`].filter(Boolean).join('\n')}
            sx={{ color: 'text.disabled', fontSize: 12, mt: -0.5 }}
          >
            {lineaAutoria(evento)}
          </Typography>
        )}
        </Box>
        {/* La columna del documento: en el escritorio, al lado; en el celular va a pantalla completa (abajo). */}
        {leyendo && !celular && (
          <Box sx={{ flex: '1 1 44%', minWidth: 0, position: 'sticky', top: 0, height: 'min(70dvh, 620px)' }}>
            <VisorVinculos vinculos={b.vinculos} elegido={leyendo} alElegir={setLeyendo} alCerrar={() => setLeyendo(null)} />
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 2, flexWrap: 'wrap', gap: 1 }}>
        {evento && !soloLectura && !reemplazando && (
          <Box sx={{ mr: 'auto', display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button color="error" startIcon={<DeleteOutlineIcon />} onClick={() => void eliminar()}>Eliminar</Button>
            {evento.estado === 'propuesto' && <Button color="inherit" onClick={() => void descartar()} sx={{ color: 'text.secondary' }}>Descartar</Button>}
            {!b.privado && <Button color="inherit" disabled={ocupado} onClick={() => void cambiarReserva(true)} sx={{ color: 'text.secondary' }}>Reservar</Button>}
            {evento.recurrencia && ocurrencia && <Button startIcon={<EventBusyOutlinedIcon />} onClick={() => void omitir()}>Omitir solo esta fecha</Button>}
            {puedeReemplazar && <Button color="inherit" disabled={ocupado} onClick={empezarReemplazo} sx={{ color: 'text.secondary' }}>Reemplazar por otra reunión</Button>}
            {(docsEvento?.documentos.length ?? 0) > 0 && (
              <Button color="inherit" onClick={() => { setAvisarAlDia(undefined); setAlDia(true) }} sx={{ color: 'text.secondary' }}>Documentos</Button>
            )}
          </Box>
        )}
        {!soloLectura && reemplazando && <Button onClick={cancelarReemplazo}>Volver</Button>}
        {!soloLectura && reemplazando && (
          <Button variant="contained" onClick={() => void reemplazar()} disabled={ocupado || !b.titulo.trim() || !motivo.trim()}>Reemplazar</Button>
        )}
        {!soloLectura && !reemplazando && <Button onClick={cerrar}>Cancelar</Button>}
        {!soloLectura && !reemplazando && (
          <Button variant="contained" onClick={() => void guardar()} disabled={ocupado || !b.titulo.trim()}>
            {idActual
              ? evento?.estado === 'propuesto' && b.estado === 'confirmado' ? 'Confirmar' : evento?.recurrencia && !fechaPropia && !cambiaEstadoDia ? 'Guardar la serie' : 'Guardar'
              : b.estado === 'propuesto' ? 'Guardar por confirmar' : 'Agendar'}
          </Button>
        )}
      </DialogActions>
      {/* El prompt sobre la ficha abierta: compara con lo que se ve y vuelca lo marcado; guardar es del botón. */}
      <PegarEnFicha abierto={pegarEnFicha} cuerpo={cuerpo(b)} alCerrar={() => setPegarEnFicha(false)}
        alAplicar={(v) => { if (typeof v.tipo === 'string') tipoElegido.current = true; setB((x) => conValores(x, v)) }} />
      {idActual && (
        <DocumentosAlDia abierto={alDia} eventoId={idActual} avisarInicial={avisarAlDia ?? !b.privado}
          evento={{ titulo: b.titulo, fecha: b.fecha, hora: b.todo_el_dia ? '' : b.hora, lugar: b.lugar }}
          alCerrar={() => { setAlDia(false); leerDocs() }} />
      )}
      {/* Celular: no hay «derecha» que valga, el documento ocupa la pantalla y se vuelve a la ficha al cerrarlo. */}
      <Dialog open={Boolean(leyendo) && celular} onClose={() => setLeyendo(null)} fullScreen>
        <Box sx={{ height: '100dvh', p: 1, minHeight: 0 }}>
          <VisorVinculos vinculos={b.vinculos} elegido={leyendo} alElegir={setLeyendo} alCerrar={() => setLeyendo(null)} />
        </Box>
      </Dialog>
    </Dialog>
  )
}
