/**
 * TAREAS (módulo «Tareas y Agenda», 2026-10-06): el lugar donde los encargos dejan de
 * vivir en el chat. Una tarea tiene responsable único, plazo con hora, prioridad, estado
 * y vínculos con lo demás del sistema.
 *
 * Vistas por la dirección (navegacion.ts):
 *   /tareas              Mis tareas: alta rápida y tres pestañas, Pendientes (vencidas, hoy,
 *                        próximas, sin fecha), Prioritarias y Hechas (14 días); `?mis=…`
 *                        (2026-10-18, «hoy abruma»: filas compactas, sin chips de listas)
 *   /tareas?ver=hoy      Hoy: agenda del día y mis tareas de hoy y vencidas
 *   /tareas?ver=tablero  Tablero por estado (al modo de Trello), con Todas · Internas · Externas
 *                        (las solicitudes de reunión por confirmar, del lado externo)
 *   /tareas?ver=todas    Todas las del despacho, con filtros
 *   /tareas?ver=hechas   Las cerradas
 * Otras claves: `?abrir=<id>` abre una tarea (avisos de la campana), `?nueva=1` la elección
 * «formulario o prompt» del alta (con `&vinculo=doc:12&vinculo_texto=…` o `&entrada=<id>` de la
 * Bandeja de entrada; con `&prompt=1`, directo al pegado), `?pegar=<id de mensaje>` (del chat:
 * abre «Pegar tareas» con ese texto ya leído), `?lista=<id>`, `?entidad=doc:12` (las
 * vinculadas), `?plantilla=1`, `?importar=1`.
 * «Nueva tarea» es una entrada doble (fase 9.5): formulario o resultado del prompt `plan-de-tareas`.
 * 2026-11-09 (la secretaria: «no encuentro las mías entre las automáticas»): Mis tareas, Tablero, Matriz y Todas abren
 * en «A mano», con «Automáticas» y «Todas» al lado; la elección se guarda por persona en el servidor. El equipo ofrece
 * «Creadas por mí»; las listas, un desplegable (no una fila de pastillas).
 * 2026-11-24 (Edison: «cuando muestra todo se ve abrumador»): Mis tareas, el Tablero y la Matriz muestran solo los días elegidos (día,
 * tres días, semana, mes o todas), con la barra de fechas de la Agenda (`?dias=…&fecha=…`; la vista elegida se recuerda en el
 * equipo). Una búsqueda o lo vinculado a algo se ve completo.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import MenuItem from '@mui/material/MenuItem'
import InputAdornment from '@mui/material/InputAdornment'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import Tabs from '@mui/material/Tabs'
import Tab from '@mui/material/Tab'
import Alert from '@mui/material/Alert'
import LinearProgress from '@mui/material/LinearProgress'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import SearchIcon from '@mui/icons-material/Search'
import AddIcon from '@mui/icons-material/Add'
import LibraryAddCheckOutlinedIcon from '@mui/icons-material/LibraryAddCheckOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import PlaylistAddIcon from '@mui/icons-material/PlaylistAdd'
import ChecklistOutlinedIcon from '@mui/icons-material/ChecklistOutlined'
import { api, Marco, PALETA, BarraModulo, EstadoVacio, ElegirEntrada, hay, pedirTexto } from '@qillqa/tiqsi'
import { Segmentado } from '@qillqa/tiqsi/estilo'
import AltaRapida, { AltasEnEspera } from '../componentes/tareas/AltaRapida'
import FilaTarea from '../componentes/tareas/FilaTarea'
import Tablero from '../componentes/tareas/Tablero'
import TarjetaTarea from '../componentes/tareas/TarjetaTarea'
import TarjetaEvento, { claveDe } from '../componentes/tareas/TarjetaEvento'
import { cuadranteDeTarea } from '../componentes/tareas/coloresTarea'
import Matriz from '../componentes/tareas/Matriz'
import PanelHoy from '../componentes/tareas/PanelHoy'
import DialogoTarea from '../componentes/tareas/DialogoTarea'
import DialogoPlantilla from '../componentes/tareas/DialogoPlantilla'
import DialogoImportar from '../componentes/tareas/DialogoImportar'
import DialogoEvento from '../componentes/tareas/DialogoEvento'
import DialogoPegarTareas from '../componentes/tareas/DialogoPegarTareas'
import { textoDeMensaje } from '../componentes/tareas/apoyo'
import { avisarCambio, mensajeError, olvidarOpciones, recordarTareas, useAlCambiar, useLecturaNueva, useOpcionesTareas, usePreferenciasTareas, vinculoDeEntrada, viva } from '../componentes/tareas/datos'
import { isoDia } from '../componentes/tareas/calendario'
import NavegarDias from '../componentes/tareas/NavegarDias'
import { diasDeCerradas, fechaDe, moverFecha, rangoDe, tareasEnDias, tituloDe, type VistaDias } from '../componentes/tareas/rangoDias'
import OpcionesVista, { useVistaTareas } from '../componentes/tareas/OpcionesVista'
import { disponer, etiquetasDe, filtrarVista, yaPaso } from '../componentes/tareas/vistaTareas'
import { tocaDias } from '../componentes/tareas/porConfirmarPorDia'
import { contarClases, contarProcedencias, esPrioritaria, estaCerrada, filtrarClase, filtrarProcedencia, gruposPendientes, NOMBRE_PROCEDENCIA, ordenColumna, ordenMatriz, resumenMias, separarTramite, tituloCorto, type FiltroProcedencia, type VistaMias } from '../componentes/tareas/organizar'
import type { BorradorTarea } from '../componentes/tareas/DialogoTarea'
import { CUADRANTES, ESTADOS_TAREA, type EventoAgenda, type Tarea } from '../componentes/tareas/tipos'

type Vista = 'mias' | 'hoy' | 'tablero' | 'matriz' | 'todas' | 'hechas'
// El nombre de cada opción, igual que en el menú: así el marco no lo repite junto a «Tareas y Agenda» (2026-11-24).
const TITULO: Record<Vista, string> = { mias: 'Mis tareas', hoy: 'Hoy', tablero: 'Tablero', matriz: 'Matriz', todas: 'Todas', hechas: 'Hechas' }

/** Agrupa la lista como Todoist: vencidas, hoy, próximos 7 días, más adelante, sin fecha. */
function grupos(tareas: Tarea[]): { titulo: string; tareas: Tarea[] }[] {
  const hoy = isoDia(new Date())
  const semana = isoDia(new Date(Date.now() + 7 * 86_400_000))
  const g: Record<string, Tarea[]> = { Vencidas: [], Hoy: [], 'Próximos 7 días': [], 'Más adelante': [], 'Sin fecha': [], 'Ya pasaron': [], Cerradas: [] }
  for (const t of tareas) {
    if (t.estado === 'hecha' || t.estado === 'cancelada') g.Cerradas.push(t)
    else if (yaPaso(t, hoy)) g['Ya pasaron'].push(t)
    else if (t.vencida) g.Vencidas.push(t)
    else if (!t.vence_fecha) g['Sin fecha'].push(t)
    else if (t.vence_fecha === hoy) g.Hoy.push(t)
    else if (t.vence_fecha <= semana) g['Próximos 7 días'].push(t)
    else g['Más adelante'].push(t)
  }
  return Object.entries(g).filter(([, v]) => v.length).map(([titulo, v]) => ({ titulo, tareas: v }))
}

type DiasTareas = VistaDias | 'todas'
const DIAS_MENU: [DiasTareas, string][] = [['mes', 'Mes'], ['semana', 'Semana'], ['tres', '3 días'], ['dia', 'Día'], ['todas', 'Todas']]
const CLAVE_DIAS = 'minka_tareas_dias'
const diasGuardados = (): DiasTareas => {
  try {
    const v = localStorage.getItem(CLAVE_DIAS)
    return DIAS_MENU.some(([k]) => k === v) ? (v as DiasTareas) : 'semana'
  } catch {
    return 'semana'
  }
}

const MIS: Record<VistaMias, string> = { pendientes: 'Pendientes', prioritarias: 'Prioritarias', hechas: 'Hechas' }
/** «Creadas por mí» en el selector del equipo (2026-11-09): las que la persona ingresó, sea quien sea su responsable. */
const CREADAS = 'creadas'

/** Un grupo de filas con su título y su cuenta. 2026-10-19 (Edison: «limpio, moderno, minimalista»):
 *  sin caja; el título como rótulo y las filas separadas solo por aire. */
function GrupoFilas({ titulo, n, alerta, children }: { titulo?: string; n?: number; alerta?: boolean; children: React.ReactNode }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      {titulo && (
        <Typography sx={{ mb: 0.25, px: 1, fontSize: 13, fontWeight: 700, letterSpacing: 0.2, color: alerta ? 'error.main' : 'text.primary' }}>
          {titulo} <Typography component="span" sx={{ fontSize: 13, fontWeight: 400, color: 'text.disabled', ml: 0.25 }}>{n}</Typography>
        </Typography>
      )}
      <Box sx={{ '& > div:last-of-type': { borderBottom: 'none' } }}>{children}</Box>
    </Box>
  )
}

export default function Tareas() {
  const [consulta, setConsulta] = useSearchParams()
  const op = useOpcionesTareas()
  const ver = (consulta.get('ver') as Vista) || 'mias'
  const vista: Vista = TITULO[ver] ? ver : 'mias'
  const listaId = consulta.get('lista') ? Number(consulta.get('lista')) : null
  const entidad = consulta.get('entidad') ?? ''
  // La búsqueda vive en la dirección (`?q=`, 2026-11-13): volver de una tarea o de otra app no la pierde. El campo
  // escribe en su estado (la dirección se actualiza en transición y un campo atado a ella perdería letras) y la
  // dirección se pone al día tras una pausa, con replace.
  const qDireccion = consulta.get('q') ?? ''
  const [q, setQ] = useState(qDireccion)
  const qEscrita = useRef(qDireccion)
  useEffect(() => {
    if (qDireccion === qEscrita.current) return
    qEscrita.current = qDireccion
    setQ(qDireccion)
  }, [qDireccion])
  useEffect(() => {
    if (q === qEscrita.current) return
    const t = window.setTimeout(() => {
      qEscrita.current = q
      setConsulta((previa) => {
        const p = new URLSearchParams(previa)
        if (q) p.set('q', q)
        else p.delete('q')
        return p
      }, { replace: true })
    }, 400)
    return () => window.clearTimeout(t)
  }, [q, setConsulta])
  // En «Mis tareas» del celular el buscador es una lupa que despliega el campo (la alta rápida queda sola arriba).
  const [buscando, setBuscando] = useState(false)
  // El campo ya está montado (oculto): `autoFocus` no vuelve a correr al mostrarlo, así que se enfoca a mano en el
  // cuadro siguiente; si no, lo primero que se escribe tras tocar la lupa se pierde (2026-11-13, prueba en vivo).
  const campoBusqueda = useRef<HTMLInputElement | null>(null)
  useEffect(() => { if (buscando) requestAnimationFrame(() => campoBusqueda.current?.focus()) }, [buscando])
  const [responsable, setResponsable] = useState<number | '' | typeof CREADAS>('')
  const [tareas, setTareas] = useState<Tarea[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [abierta, setAbierta] = useState<number | null>(null)
  const [nueva, setNueva] = useState<Partial<BorradorTarea> | null>(null)
  const [evento, setEvento] = useState<{ id: number; ocurrencia?: string | null } | null>(null)
  const [plantilla, setPlantilla] = useState(false)
  const [importar, setImportar] = useState(false)
  // Entrada doble del alta: la elección anclada al botón y el pegado del prompt.
  const refNueva = useRef<HTMLButtonElement | null>(null)
  const [anclaNueva, setAnclaNueva] = useState<HTMLElement | null>(null)
  const [inicialNueva, setInicialNueva] = useState<Partial<BorradorTarea>>({})
  const [pegar, setPegar] = useState<{ texto: string; vinculo: string } | null>(null)
  // Sin «formulario o prompt» en el anfitrión (sola), la elección es el formulario.
  useEffect(() => {
    if (anclaNueva && !hay('ElegirEntrada')) {
      setNueva(inicialNueva)
      setAnclaNueva(null)
    }
  }, [anclaNueva, inicialNueva])
  const soloLectura = op ? !op.puede_escribir : false
  const mis: VistaMias = (consulta.get('mis') as VistaMias) in MIS ? (consulta.get('mis') as VistaMias) : 'pendientes'
  const [preferencias, cambiarPreferencias] = usePreferenciasTareas()
  const clase = preferencias.clase
  const procedencia = preferencias.procedencia
  const [solicitudes, setSolicitudes] = useState<EventoAgenda[] | null>(null)

  // Los días que se ven en Mis tareas, el Tablero y la Matriz. Lo que se busca, o lo vinculado a algo, se muestra entero.
  const conDias = vista === 'mias' || vista === 'tablero' || vista === 'matriz'
  const diasUrl = consulta.get('dias') as DiasTareas | null
  const dias: DiasTareas = DIAS_MENU.some(([k]) => k === diasUrl) ? diasUrl! : diasGuardados()
  const fecha = useMemo(() => fechaDe(consulta.get('fecha')), [consulta])
  const recorta = conDias && dias !== 'todas' && !q.trim() && !entidad
  const rango = useMemo<[string, string] | null>(() => (recorta ? rangoDe(dias as VistaDias, fecha) : null), [recorta, dias, fecha])
  // «Mis tareas» trae lo cerrado de dos semanas, o de lo que pidan los días que se ven (hasta 90, el tope del servidor).
  const cerradasDias = diasDeCerradas(dias === 'todas' || (conDias && !recorta) ? null : rango?.[0] ?? null, isoDia(new Date()))

  const leer = useCallback(async (fresca = false) => {
    if (vista === 'hoy') return setCargando(false)
    const p = new URLSearchParams()
    p.set('vista', vista === 'tablero' || vista === 'matriz' ? 'todas' : vista)
    if (vista === 'tablero') p.set('incluir_cerradas', 'true')
    if (vista === 'mias') p.set('cerradas_dias', String(cerradasDias))
    if (q.trim()) p.set('q', q.trim())
    if (listaId) p.set('lista_id', String(listaId))
    if (entidad) p.set('entidad', entidad)
    if (responsable === CREADAS && op) p.set('creado_por', String(op.yo))
    else if (responsable !== '' && responsable !== CREADAS && vista !== 'mias') p.set('responsable_id', String(responsable))
    try {
      const [r, sol] = await Promise.all([
        api<{ tareas: Tarea[] }>(`/api/tareas?${p}`, fresca ? viva() : undefined),
        // Las solicitudes de reunión van del lado externo del tablero (2026-10-18).
        vista === 'tablero' ? api<{ eventos: EventoAgenda[] }>('/api/agenda/por-confirmar').then((x) => x.eventos).catch(() => null) : Promise.resolve(null),
      ])
      recordarTareas(r.tareas)
      setTareas(r.tareas)
      setSolicitudes(sol)
      setError('')
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setCargando(false)
    }
  }, [vista, q, listaId, entidad, responsable, op, cerradasDias])

  useEffect(() => {
    setCargando(true)
    const t = window.setTimeout(() => void leer(), q ? 250 : 0)
    return () => window.clearTimeout(t)
  }, [leer, q])
  useAlCambiar(useCallback(() => void leer(true), [leer]))
  useLecturaNueva(['/api/tareas?'], useCallback(() => void leer(), [leer]))

  // Lo que pide la dirección: abrir una tarea, el alta (con su vínculo), plantilla, importar.
  useEffect(() => {
    const abrir = Number(consulta.get('abrir') ?? '')
    if (abrir) setAbierta(abrir)
    if (consulta.get('nueva') === '1') {
      const entrada = Number(consulta.get('entrada') ?? '')
      const vinculo = consulta.get('vinculo')
      // `&prompt=1`: directo al pegado; si no, la elección anclada al botón (sin botón, el formulario).
      const abrirAlta = (inicial: Partial<BorradorTarea>) => {
        if (consulta.get('prompt') === '1') return setPegar({ texto: '', vinculo: inicial.vinculos?.[0]?.id ?? '' })
        setInicialNueva(inicial)
        if (refNueva.current) setAnclaNueva(refNueva.current)
        else setNueva(inicial)
      }
      if (entrada) {
        // Solo el vínculo, que se muestra vigente; el asunto ya no se precarga como título (2026-11-12, «Todo vinculado»).
        void vinculoDeEntrada(entrada).then(({ vinculo: v }) => abrirAlta({ vinculos: [v] }))
      } else {
        abrirAlta(vinculo ? { vinculos: [{ id: vinculo, texto: consulta.get('vinculo_texto') || vinculo }] } : {})
      }
    }
    const mid = Number(consulta.get('pegar') ?? '')
    if (mid) {
      textoDeMensaje(mid)
        .then((t) => setPegar({ texto: t, vinculo: '' }))
        .catch(() => { setError('No se pudo traer el mensaje del chat; pegue el texto a mano.'); setPegar({ texto: '', vinculo: '' }) })
    }
    if (consulta.get('plantilla') === '1') setPlantilla(true)
    if (consulta.get('importar') === '1') setImportar(true)
    if (abrir || consulta.get('nueva') || consulta.get('pegar') || consulta.get('plantilla') || consulta.get('importar')) {
      const limpia = new URLSearchParams(consulta)
      ;['abrir', 'nueva', 'entrada', 'vinculo', 'vinculo_texto', 'prompt', 'pegar', 'plantilla', 'importar'].forEach((k) => limpia.delete(k))
      setConsulta(limpia, { replace: true })
    }
  }, [consulta, setConsulta])

  // A mano, automáticas o todas (2026-11-09): se filtra aquí y cada vista recibe solo lo elegido.
  const conProcedencia = vista === 'mias' || vista === 'tablero' || vista === 'matriz' || vista === 'todas'
  // Las reuniones que ya pasaron se apartan de lo de ahora (2026-11-24); se ven en su fecha, al buscarlas o con el filtro.
  const esVista = vista === 'tablero' || vista === 'matriz'
  const [vistaTareas, cambiarVista] = useVistaTareas(vista === 'matriz' ? 'matriz' : 'tablero')
  const delRango = useMemo(() => {
    const hoy = isoDia(new Date())
    const deDias = rango ? tareasEnDias(tareas, rango, hoy, esVista && vistaTareas.plazo === 'pasadas') : tareas
    return esVista ? filtrarVista(deDias, vistaTareas, hoy, (rango ? rango[1] < hoy : false) || Boolean(q.trim() || entidad)) : deDias
  }, [tareas, rango, esVista, vistaTareas, q, entidad])
  const solicitudesVistas = useMemo(() => (solicitudes && rango ? solicitudes.filter((e) => tocaDias(e, rango[0], rango[1])) : solicitudes), [solicitudes, rango])
  const irDias = (cambios: Record<string, string>) => {
    const p = new URLSearchParams(consulta)
    Object.entries(cambios).forEach(([k, v]) => p.set(k, v))
    setConsulta(p, { replace: true })
  }
  const elegirDias = (v: DiasTareas) => {
    try { localStorage.setItem(CLAVE_DIAS, v) } catch { /* sin almacenamiento: queda en la dirección */ }
    irDias({ dias: v })
  }
  const cuentaProcedencias = useMemo(() => contarProcedencias(delRango.filter((t) => t.estado !== 'cancelada')), [delRango])
  const visibles = useMemo(() => (conProcedencia ? filtrarProcedencia(delRango, procedencia) : delRango), [delRango, procedencia, conProcedencia])
  // En Mis tareas, las de la pestaña que se mira.
  const enOtrosDias = useMemo(() => {
    if (!rango) return 0
    const contar = (l: Tarea[]) => (vista === 'mias' ? resumenMias(l)[mis] : l.filter((t) => t.estado !== 'cancelada').length)
    const todas = esVista ? filtrarVista(tareas, vistaTareas, isoDia(new Date()), rango[1] < isoDia(new Date())) : tareas.filter((t) => !yaPaso(t, isoDia(new Date())) || visibles.includes(t))
    return contar(filtrarProcedencia(todas, procedencia)) - contar(visibles)
  }, [rango, tareas, procedencia, visibles, vista, mis, esVista, vistaTareas])
  const cambiarLocal = (id: number, cambio: Partial<Tarea>) => setTareas((ts) => ts.map((t) => (t.id === id ? { ...t, ...cambio } : t)))
  const lista = op?.listas.find((l) => l.id === listaId)
  const nuevaLista = async () => {
    const nombre = (await pedirTexto('Nombre de la lista (p. ej. «Comisión de Educación», «Campaña de cartas»):', { inicial: '', etiqueta: 'Nombre', aceptar: 'Crear' }))?.trim()
    if (!nombre) return
    try {
      const l = await api<{ id: number }>('/api/tareas/listas', { method: 'POST', body: JSON.stringify({ nombre }) })
      olvidarOpciones()
      avisarCambio()
      const p = new URLSearchParams(consulta)
      p.set('lista', String(l.id))
      setConsulta(p)
    } catch (e) {
      setError(mensajeError(e))
    }
  }
  const quitarFiltro = (k: string) => {
    const p = new URLSearchParams(consulta)
    p.delete(k)
    setConsulta(p)
  }
  const agrupadas = useMemo(() => grupos(visibles), [visibles])
  const hoy = isoDia(new Date())
  const cuentaMias = useMemo(() => resumenMias(visibles), [visibles])
  // En la Matriz solo cuentan las abiertas, que son las que muestra.
  const cuentaClases = useMemo(() => contarClases(visibles.filter((t) => (vista === 'matriz' ? !estaCerrada(t) : t.estado !== 'cancelada'))), [visibles, vista])
  const etiquetas = useMemo(() => etiquetasDe(tareas), [tareas])
  const irMis = (m: VistaMias) => {
    const p = new URLSearchParams(consulta)
    if (m === 'pendientes') p.delete('mis')
    else p.set('mis', m)
    setConsulta(p, { replace: true })
  }
  // La tarjeta rápida (2026-11-24): tocar una tarea del Tablero o la Matriz la abre; el formulario, desde ella.
  const [tarjeta, setTarjeta] = useState<number | null>(null)
  const [solicitud, setSolicitud] = useState<string | null>(null)
  const enTablero = useMemo(() => filtrarClase(visibles.filter((t) => t.estado !== 'cancelada'), clase), [visibles, clase])
  const enOrden = useMemo(() => {
    const dia = isoDia(new Date())
    if (vista === 'matriz') {
      const abiertas = enTablero.filter((t) => !estaCerrada(t))
      return CUADRANTES.flatMap((c) => disponer(abiertas.filter((t) => cuadranteDeTarea(t) === c.clave), vistaTareas, ordenMatriz, dia).flatMap((g) => g.tareas))
    }
    return vista === 'tablero' ? ESTADOS_TAREA.flatMap((e) => disponer(enTablero.filter((t) => t.estado === e.clave), vistaTareas, ordenColumna, dia).flatMap((g) => g.tareas)) : []
  }, [vista, enTablero, vistaTareas])
  // Con un filtro de prioridad, plazo o etiqueta, las solicitudes (que no los tienen) no se muestran.
  const filtrada = Boolean(vistaTareas.prioridad || vistaTareas.plazo || vistaTareas.etiqueta)
  const solicitudesDe = clase === 'interna' || filtrada ? null : solicitudesVistas
  const nSolicitudes = filtrada ? 0 : solicitudesVistas?.length ?? 0
  // La que dejó de estar a la vista (se marcó hecha en la Matriz) cierra su tarjeta.
  useEffect(() => { if (tarjeta !== null && !enOrden.some((t) => t.id === tarjeta)) setTarjeta(null) }, [tarjeta, enOrden])
  const vinculoEntidad = entidad ? [{ id: entidad, texto: entidad }] : []

  return (
    <Marco
      modulo="tareas"
      titulo={TITULO[vista]}
      fondo={PALETA.fondo}
    >
      <Container maxWidth={vista === 'tablero' || vista === 'matriz' ? 'xl' : 'lg'} sx={{ py: { xs: 2, sm: 3 }, px: { xs: 1.5, sm: 3 } }}>
        {/* 2026-10-06: el título grande solo con una lista elegida; el de la vista ya está en la barra. */}
        {lista && (
          <Typography component="h2" sx={{ fontSize: { xs: 20, sm: 20 }, fontWeight: 600, mb: 1 }}>
            {lista.nombre}
          </Typography>
        )}
        <BarraModulo
          alActualizar={() => leer(true)}
          principal={!soloLectura && vista !== 'hoy' && (
            <Button ref={refNueva} variant="contained" startIcon={<AddIcon />} onClick={(e) => { setInicialNueva(entidad ? { vinculos: vinculoEntidad } : lista ? { lista_id: lista.id } : {}); setAnclaNueva(e.currentTarget) }}>Nueva tarea</Button>
          )}
          mas={soloLectura ? [] : [
            { etiqueta: 'Desde una plantilla', icono: <LibraryAddCheckOutlinedIcon fontSize="small" />, alPulsar: () => setPlantilla(true) },
            { etiqueta: 'Nueva lista', icono: <PlaylistAddIcon fontSize="small" />, alPulsar: () => void nuevaLista() },
            { etiqueta: 'Importar de Super Productivity', icono: <UploadFileOutlinedIcon fontSize="small" />, alPulsar: () => setImportar(true) },
          ]}
        >
          {vista === 'mias' && !buscando && !q && (
            <IconButton aria-label="Buscar" onClick={() => setBuscando(true)} sx={{ display: { xs: 'inline-flex', sm: 'none' } }}>
              <SearchIcon />
            </IconButton>
          )}
          {vista !== 'hoy' && (
            <TextField
              size="small"
              placeholder="Buscar"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              inputRef={campoBusqueda}
              onBlur={() => { if (!q) setBuscando(false) }}
              InputProps={{
                startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
                endAdornment: q ? (
                  <InputAdornment position="end">
                    <IconButton size="small" edge="end" aria-label="Borrar la búsqueda" onClick={() => { setQ(''); setBuscando(false) }}>
                      <CloseIcon fontSize="small" />
                    </IconButton>
                  </InputAdornment>
                ) : undefined,
                sx: { bgcolor: 'background.paper' },
              }}
              // En «Mis tareas» del celular el campo aparece al tocar la lupa (o si ya hay una búsqueda).
              sx={{ width: { xs: '100%', sm: 220 }, display: { xs: vista === 'mias' && !buscando && !q ? 'none' : 'inline-flex', sm: 'inline-flex' } }}
            />
          )}
          {(vista === 'todas' || vista === 'tablero' || vista === 'matriz' || vista === 'hechas') && (
            <TextField select size="small" value={responsable} onChange={(e) => { const v = String(e.target.value); setResponsable(v === '' ? '' : v === CREADAS ? CREADAS : Number(v)) }} sx={{ minWidth: 170, bgcolor: 'background.paper' }} SelectProps={{ displayEmpty: true }} inputProps={{ 'aria-label': 'Responsable' }}>
              <MenuItem value="">Todo el equipo</MenuItem>
              <MenuItem value={CREADAS}>Creadas por mí</MenuItem>
              <MenuItem value={0}>Sin responsable</MenuItem>
              <Divider />
              {op?.usuarios.map((u) => <MenuItem key={u.id} value={u.id}>{u.nombre}</MenuItem>)}
            </TextField>
          )}
          {(op?.listas.filter((l) => !l.archivada).length ?? 0) > 0 && vista !== 'hoy' && vista !== 'mias' && (
            <TextField
              select size="small" value={listaId ?? ''} sx={{ minWidth: 150, maxWidth: 260, bgcolor: 'background.paper' }}
              SelectProps={{ displayEmpty: true }} inputProps={{ 'aria-label': 'Lista' }}
              onChange={(e) => { const p = new URLSearchParams(consulta); if (e.target.value === '') p.delete('lista'); else p.set('lista', String(e.target.value)); setConsulta(p) }}
            >
              <MenuItem value="">Todas las listas</MenuItem>
              {op?.listas.filter((l) => !l.archivada).map((l) => <MenuItem key={l.id} value={l.id}>{l.nombre}</MenuItem>)}
            </TextField>
          )}
          {/* El alta rápida, en la misma barra (2026-11-24): ocupa lo que quede; si no cabe, y en el celular, su propia línea. */}
          {!soloLectura && vista !== 'hechas' && (
            <Box sx={{ flex: { xs: '1 1 100%', sm: '1 1 300px' }, minWidth: 0 }}>
              <AltaRapida listaId={vista === 'hoy' ? null : listaId} vinculos={entidad && vista !== 'hoy' ? [entidad] : []} />
            </Box>
          )}
        </BarraModulo>
        {!soloLectura && vista !== 'hechas' && <AltasEnEspera />}

        {entidad && <Chip label={`Vinculadas a ${entidad}`} onDelete={() => quitarFiltro('entidad')} sx={{ mb: 1.5 }} />}

        {vista === 'hoy' ? (
          <>
            <PanelHoy alAbrirTarea={(t) => setAbierta(t.id)} alAbrirEvento={(e: EventoAgenda) => setEvento({ id: e.id, ocurrencia: e.ocurrencia })} />
          </>
        ) : (
          <>
            {cargando && <LinearProgress sx={{ mb: 1 }} />}
            {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
            {conDias && (
              <Box sx={{ display: 'flex', mb: 1.5 }}>
                <NavegarDias<DiasTareas>
                  vista={dias} vistas={DIAS_MENU} etiqueta="Días que se ven" sinFechas={!recorta}
                  titulo={dias === 'todas' ? 'Todas las fechas' : !recorta ? (q.trim() ? 'Lo que se busca, de todas las fechas' : 'De todas las fechas') : tituloDe(dias as VistaDias, fecha)}
                  alMover={(n) => irDias({ dias, fecha: isoDia(moverFecha(dias as VistaDias, fecha, n)) })}
                  alHoy={() => irDias({ dias, fecha: isoDia(new Date()) })}
                  alVista={elegirDias}
                >
                  {enOtrosDias > 0 && (
                    <Button size="small" color="inherit" onClick={() => elegirDias('todas')} sx={{ color: 'text.secondary', fontWeight: 400, fontSize: 13, px: 0.5, minWidth: 0 }}>
                      {enOtrosDias} más en otros días
                    </Button>
                  )}
                </NavegarDias>
              </Box>
            )}
            {conProcedencia && (
              <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
                <Segmentado<FiltroProcedencia>
                  etiqueta="Quién creó las tareas"
                  valor={procedencia}
                  alElegir={(v) => cambiarPreferencias({ procedencia: v })}
                  opciones={(['manuales', 'automaticas', 'todas'] as FiltroProcedencia[]).map((v) => ({
                    v, t: `${NOMBRE_PROCEDENCIA[v]} ${cuentaProcedencias[v]}`,
                    titulo: v === 'manuales' ? 'Las que escribió una persona' : v === 'automaticas' ? 'Las que creó el sistema: trámite, Yachay, reglas' : undefined,
                  }))}
                />
                {esVista && (
                  <OpcionesVista
                    pantalla={vista === 'matriz' ? 'matriz' : 'tablero'} vista={vistaTareas} alCambiar={cambiarVista}
                    clase={clase} alClase={(c) => cambiarPreferencias({ clase: c })} etiquetas={etiquetas}
                    cuentas={{ interna: cuentaClases.interna, externa: cuentaClases.externa + nSolicitudes, todas: cuentaClases.todas + nSolicitudes }}
                  />
                )}
              </Box>
            )}
            {vista === 'mias' && (
              // Pestañas de texto, sin marco (2026-10-19): la elegida lleva la raya; las demás, tenues.
              <Tabs value={mis} onChange={(_, v) => irMis(v)} aria-label="Mis tareas" variant="fullWidth" sx={{ mb: 1.5, minHeight: 40, maxWidth: { sm: 460 }, '& .MuiTab-root': { minHeight: 40, textTransform: 'none', fontSize: 14, fontWeight: 600, px: 1 } }}>
                {(Object.keys(MIS) as VistaMias[]).map((m) => (
                  <Tab key={m} value={m} label={<Box component="span">{MIS[m]} <Box component="span" sx={{ fontWeight: 400, color: m === 'prioritarias' && cuentaMias[m] ? 'primary.main' : 'text.disabled', ml: 0.25 }}>{cuentaMias[m]}</Box></Box>} />
                ))}
              </Tabs>
            )}
            {vista === 'matriz' ? (
              <Matriz tareas={enTablero} vista={vistaTareas} alAbrir={(t) => setTarjeta(t.id)} soloLectura={soloLectura} alCambiarLocal={cambiarLocal} />
            ) : vista === 'tablero' ? (
              <Tablero
                tareas={enTablero}
                vista={vistaTareas}
                alAbrir={(t) => setTarjeta(t.id)}
                soloLectura={soloLectura}
                alCambiarLocal={cambiarLocal}
                solicitudes={solicitudesDe}
                alAbrirEvento={(e) => setSolicitud(claveDe(e))}
              />
            ) : vista === 'mias' ? (
              <MisTareas tareas={visibles} mis={mis} hoy={hoy} cargando={cargando} soloLectura={soloLectura} alAbrir={(id) => setAbierta(id)} hayEnOtrosDias={enOtrosDias > 0} />
            ) : !cargando && visibles.length === 0 ? (
              // 2026-10-06: sin la sintaxis de alta: la repite la ayuda de AltaRapida.
              <EstadoVacio
                icono={<ChecklistOutlinedIcon />}
                titulo={vista === 'hechas' ? 'Aún no hay tareas cerradas' : 'Nada pendiente'}
              />
            ) : (
              // `minmax(0,1fr)` + minWidth 0: un vínculo largo (nowrap) no ensancha el grupo más allá del celular.
              <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2 }}>
                {(vista === 'hechas' ? [{ titulo: 'Cerradas', tareas: visibles }] : agrupadas).map((g) => (
                  <Box key={g.titulo} sx={{ minWidth: 0 }}>
                    <Typography variant="subtitle2" sx={{ mb: 0.5, color: g.titulo === 'Vencidas' ? 'error.main' : 'text.primary' }}>
                      {g.titulo} <Typography component="span" variant="caption" color="text.secondary">{g.tareas.length}</Typography>
                    </Typography>
                    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2.5, bgcolor: 'background.paper', overflow: 'hidden', '& > div:last-of-type': { borderBottom: 'none' } }}>
                      {g.tareas.map((t) => <FilaTarea key={t.id} t={t} alAbrir={() => setAbierta(t.id)} soloLectura={soloLectura} />)}
                    </Box>
                  </Box>
                ))}
              </Box>
            )}
          </>
        )}
      </Container>

      <TarjetaTarea tareas={enOrden} id={tarjeta} alCerrar={() => setTarjeta(null)} alIr={setTarjeta} alCambiarLocal={cambiarLocal} soloLectura={soloLectura}
        alFormulario={(t) => { setTarjeta(null); setAbierta(t.id) }} />
      <TarjetaEvento eventos={solicitudesVistas ?? []} clave={solicitud} alCerrar={() => setSolicitud(null)} alIr={setSolicitud} soloLectura={soloLectura}
        alFormulario={(e) => { setSolicitud(null); setEvento({ id: e.id }) }} />
      <DialogoTarea abierto={abierta !== null} tareaId={abierta} alCerrar={() => setAbierta(null)} />
      <DialogoTarea abierto={nueva !== null} inicial={nueva ?? undefined} alCerrar={() => setNueva(null)} />
      <ElegirEntrada
        ancla={anclaNueva}
        alCerrar={() => setAnclaNueva(null)}
        tipo="plan-de-tareas"
        alManual={() => setNueva(inicialNueva)}
        alPrompt={() => setPegar({ texto: '', vinculo: inicialNueva.vinculos?.[0]?.id ?? '' })}
      />
      <DialogoPegarTareas
        abierto={pegar !== null}
        textoInicial={pegar?.texto || undefined}
        vinculo={pegar?.vinculo || undefined}
        alCerrar={() => setPegar(null)}
        alRegistrado={() => void leer()}
      />
      <DialogoPlantilla abierto={plantilla} alCerrar={() => setPlantilla(false)} vinculosIniciales={vinculoEntidad} />
      <DialogoImportar abierto={importar} que="superproductivity" alCerrar={() => setImportar(false)} />
      <DialogoEvento abierto={evento !== null} eventoId={evento?.id} ocurrencia={evento?.ocurrencia} alCerrar={() => setEvento(null)} />
    </Marco>
  )
}

const MUESTRA_TRAMITE = 5

/** Un paso del trámite con sus oficios (2026-10-19): cortos, los primeros cinco y «Ver las N». */
function GrupoTramite({ paso, tareas, soloLectura, alAbrir }: { paso: string; tareas: Tarea[]; soloLectura: boolean; alAbrir: (id: number) => void }) {
  const [todas, setTodas] = useState(false)
  const lista = todas ? tareas : tareas.slice(0, MUESTRA_TRAMITE)
  return (
    <GrupoFilas titulo={paso} n={tareas.length}>
      {lista.map((t) => {
        const c = tituloCorto(t.titulo)
        return (
          <FilaTarea
            key={t.id}
            t={t}
            alAbrir={() => alAbrir(t.id)}
            soloLectura={soloLectura}
            conResponsable={false}
            compacta
            titulo={<><Box component="span" sx={{ fontWeight: 600 }}>{c.documento}</Box>{c.asunto ? <Box component="span" sx={{ color: 'text.secondary' }}> · {c.asunto}</Box> : null}</>}
          />
        )
      })}
      {tareas.length > MUESTRA_TRAMITE && (
        <Box sx={{ px: 1, py: 0.25 }}>
          <Button size="small" onClick={() => setTodas((v) => !v)} sx={{ textTransform: 'none', px: 0.5, color: 'text.secondary', fontWeight: 400 }}>{todas ? 'Ver menos' : `Ver las ${tareas.length}`}</Button>
        </Box>
      )}
    </GrupoFilas>
  )
}

/** «Mis tareas» (2026-10-18): lo pendiente por cuándo vence, lo prioritario y lo hecho, en filas compactas.
 *  2026-10-19 (Edison: «sigue muy saturado»): lo que crea el trámite de los oficios va aparte, al
 *  final, agrupado por paso y con el título corto; arriba quedan solo las tareas propias. */
function MisTareas({ tareas, mis, hoy, cargando, soloLectura, alAbrir, hayEnOtrosDias }: {
  tareas: Tarea[]; mis: VistaMias; hoy: string; cargando: boolean; soloLectura: boolean; alAbrir: (id: number) => void
  /** Hay más fuera de los días que se ven: lo vacío lo dice. */
  hayEnOtrosDias: boolean
}) {
  const enEstos = hayEnOtrosDias ? ' en estos días' : ''
  const fila = (t: Tarea) => <FilaTarea key={t.id} t={t} alAbrir={() => alAbrir(t.id)} soloLectura={soloLectura} conResponsable={false} compacta />
  if (mis === 'pendientes') {
    const { propias, tramite } = separarTramite(tareas.filter((t) => !estaCerrada(t)))
    const grupos = gruposPendientes(propias, hoy)
    if (!cargando && grupos.length === 0 && tramite.length === 0) return <EstadoVacio icono={<ChecklistOutlinedIcon />} titulo={`Nada pendiente${enEstos}`} />
    return (
      <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2 }}>
        {grupos.map((g) => <GrupoFilas key={g.clave} titulo={g.titulo} n={g.tareas.length} alerta={g.clave === 'vencidas'}>{g.tareas.map(fila)}</GrupoFilas>)}
        {tramite.length > 0 && (
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ display: 'block', px: 1, color: 'text.disabled', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.6, mb: 0.75 }}>Trámite de los oficios</Typography>
            <Box sx={{ display: 'grid', gap: 1.5 }}>
              {tramite.map((g) => <GrupoTramite key={g.paso} paso={g.paso} tareas={g.tareas} soloLectura={soloLectura} alAbrir={alAbrir} />)}
            </Box>
          </Box>
        )}
      </Box>
    )
  }
  const lista = mis === 'prioritarias'
    ? tareas.filter((t) => !estaCerrada(t) && esPrioritaria(t))
    : tareas.filter((t) => t.estado === 'hecha').sort((a, b) => (b.cerrada_en ?? '').localeCompare(a.cerrada_en ?? ''))
  if (!cargando && lista.length === 0) {
    return <EstadoVacio icono={<ChecklistOutlinedIcon />} titulo={mis === 'prioritarias' ? `Nada urgente ni importante${enEstos}` : 'Nada cerrado en estos días'} />
  }
  return <GrupoFilas>{lista.map(fila)}</GrupoFilas>
}
