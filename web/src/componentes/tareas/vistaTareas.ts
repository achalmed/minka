/**
 * CÓMO SE VE EL TABLERO Y LA MATRIZ (2026-11-24, Edison: «una opción de agrupar, ordenar las fichas en las columnas… otro sería
 * los filtros: solo mostrar tareas, agenda»). Lo puro: qué se muestra, en qué orden y en qué grupos dentro de cada columna o
 * cuadrante; y cuándo una reunión que ya pasó deja de verse. Lo prueba web/pruebas/vistaTareas.test.ts.
 */
import { esAutomatica, esDeAgenda, estaCerrada, separarTramite } from './organizar.ts'
import type { Cuadrante, EstadoTarea, Tarea } from './tipos'

export type Orden = 'propio' | 'plazo' | 'prioridad' | 'recientes' | 'antiguas' | 'titulo' | 'responsable'
export type Grupo = 'ninguno' | 'tipo' | 'plazo' | 'prioridad' | 'estado' | 'responsable' | 'tramite' | 'etiqueta' | 'lista' | 'procedencia'
export type FiltroPlazo = '' | 'vencidas' | 'hoy' | 'proximas' | 'sin_fecha' | 'pasadas'

export interface VistaTareas {
  orden: Orden
  grupo: Grupo
  prioridad: '' | Cuadrante
  plazo: FiltroPlazo
  etiqueta: string
}

export const VISTA_OMISION: VistaTareas = { orden: 'propio', grupo: 'ninguno', prioridad: '', plazo: '', etiqueta: '' }

export const NOMBRE_ORDEN: Record<Orden, string> = {
  propio: 'A mano', plazo: 'Por plazo', prioridad: 'Por prioridad', recientes: 'Más recientes', antiguas: 'Más antiguas',
  titulo: 'Por título', responsable: 'Por responsable',
}
export const NOMBRE_GRUPO: Record<Grupo, string> = {
  ninguno: 'Sin agrupar', tipo: 'Tarea o reunión', plazo: 'Plazo', prioridad: 'Prioridad', estado: 'Estado',
  responsable: 'Responsable', tramite: 'Paso del trámite', etiqueta: 'Etiqueta', lista: 'Lista', procedencia: 'A mano o automática',
}
export const NOMBRE_PLAZO: Record<FiltroPlazo, string> = {
  '': 'Cualquiera', vencidas: 'Vencidas', hoy: 'Hoy', proximas: 'Próximas', sin_fecha: 'Sin fecha', pasadas: 'Reuniones que ya pasaron',
}
/** Los órdenes y los grupos de cada vista: en la Matriz el cuadrante ya es la prioridad; en el Tablero la columna es el estado. */
export const ordenesDe = (vista: 'tablero' | 'matriz'): Orden[] =>
  (Object.keys(NOMBRE_ORDEN) as Orden[]).filter((o) => vista === 'tablero' || o !== 'prioridad')
export const gruposDe = (vista: 'tablero' | 'matriz'): Grupo[] =>
  (Object.keys(NOMBRE_GRUPO) as Grupo[]).filter((g) => g !== (vista === 'tablero' ? 'estado' : 'prioridad'))

const CUADRANTES: [Cuadrante, string][] = [['hacer', 'Hacer ahora'], ['planificar', 'Planificar'], ['delegar', 'Delegar'], ['despues', 'Después']]
const ESTADOS: [EstadoTarea, string][] = [['por_hacer', 'Por hacer'], ['en_curso', 'En curso'], ['en_espera', 'Esperando a otros'], ['hecha', 'Hecha']]
const PLAZOS: [string, string][] = [['vencidas', 'Vencidas'], ['hoy', 'Hoy'], ['proximas', 'Próximas'], ['sin_fecha', 'Sin fecha'], ['pasadas', 'Ya pasaron'], ['cerradas', 'Cerradas']]
const cuadrante = (t: Tarea): Cuadrante => t.cuadrante ?? 'despues'

/** El tramo del plazo de una tarea. Una reunión de hoy que ya pasó sigue siendo de hoy. */
export function tramoDe(t: Tarea, hoy: string): string {
  if (estaCerrada(t)) return 'cerradas'
  if (yaPaso(t, hoy)) return 'pasadas'
  if (t.vencida) return 'vencidas'
  if (!t.vence_fecha) return 'sin_fecha'
  return t.vence_fecha <= hoy ? 'hoy' : 'proximas'
}

/** Una reunión o un evento de un día anterior a hoy, sin cerrar: ya se celebró. El mismo día sigue a la vista. */
export const yaPaso = (t: { pasada?: boolean; vence_fecha: string | null; estado: string }, hoy: string): boolean =>
  Boolean(t.pasada) && t.estado !== 'hecha' && t.estado !== 'cancelada' && Boolean(t.vence_fecha) && t.vence_fecha! < hoy

/** Lo que se ve de una lista según la vista elegida. Lo que ya pasó se aparta, salvo que `conPasadas` (un rango anterior a hoy,
 *  una búsqueda) o el filtro lo pida. */
export function filtrarVista(tareas: Tarea[], v: VistaTareas, hoy: string, conPasadas = false): Tarea[] {
  return tareas.filter((t) => {
    const tramo = tramoDe(t, hoy)
    if (v.plazo ? tramo !== v.plazo : tramo === 'pasadas' && !conPasadas) return false
    if (v.prioridad && cuadrante(t) !== v.prioridad) return false
    return !v.etiqueta || t.etiquetas.includes(v.etiqueta)
  })
}

const porTexto = (a: string, b: string) => Number(!a) - Number(!b) || a.localeCompare(b, 'es', { numeric: true })

/** En el orden elegido; `propio` es el de cada vista. Lo que empata conserva ese orden propio. */
export function ordenar(tareas: Tarea[], orden: Orden, propio: (ts: Tarea[]) => Tarea[]): Tarea[] {
  const base = propio(tareas)
  const por: Partial<Record<Orden, (a: Tarea, b: Tarea) => number>> = {
    plazo: (a, b) => (a.vence_en ?? '9999').localeCompare(b.vence_en ?? '9999'),
    prioridad: (a, b) => CUADRANTES.findIndex(([c]) => c === cuadrante(a)) - CUADRANTES.findIndex(([c]) => c === cuadrante(b)),
    recientes: (a, b) => (b.creado_en ?? '').localeCompare(a.creado_en ?? '') || b.id - a.id,
    antiguas: (a, b) => (a.creado_en ?? '').localeCompare(b.creado_en ?? '') || a.id - b.id,
    titulo: (a, b) => porTexto(a.titulo, b.titulo),
    responsable: (a, b) => porTexto(a.responsable, b.responsable),
  }
  return por[orden] ? base.sort(por[orden]) : base
}

export interface GrupoVista { clave: string; titulo: string; tareas: Tarea[] }

const enOrdenFijo = (tareas: Tarea[], claves: [string, string][], de: (t: Tarea) => string): GrupoVista[] =>
  claves.map(([clave, titulo]) => ({ clave, titulo, tareas: tareas.filter((t) => de(t) === clave) })).filter((g) => g.tareas.length)

function porNombre(tareas: Tarea[], de: (t: Tarea) => string, vacio: string): GrupoVista[] {
  const m = new Map<string, Tarea[]>()
  for (const t of tareas) (m.get(de(t)) ?? m.set(de(t), []).get(de(t))!).push(t)
  return [...m.entries()].sort(([a], [b]) => porTexto(a, b)).map(([k, ts]) => ({ clave: k || '-', titulo: k || vacio, tareas: ts }))
}

/** Los grupos de una columna (sin vacíos); sin agrupar, uno sin título. Cada tarea va en un solo grupo. */
export function agrupar(tareas: Tarea[], grupo: Grupo, hoy: string): GrupoVista[] {
  switch (grupo) {
    case 'tipo': return enOrdenFijo(tareas, [['agenda', 'Reuniones y eventos'], ['tarea', 'Tareas']], (t) => (esDeAgenda(t) ? 'agenda' : 'tarea'))
    case 'plazo': return enOrdenFijo(tareas, PLAZOS, (t) => tramoDe(t, hoy))
    case 'prioridad': return enOrdenFijo(tareas, CUADRANTES, cuadrante)
    case 'estado': return enOrdenFijo(tareas, ESTADOS, (t) => t.estado)
    case 'procedencia': return enOrdenFijo(tareas, [['mano', 'A mano'], ['auto', 'Automáticas']], (t) => (esAutomatica(t) ? 'auto' : 'mano'))
    case 'responsable': return porNombre(tareas, (t) => t.responsable, 'Sin responsable')
    case 'lista': return porNombre(tareas, (t) => t.lista, 'Sin lista')
    case 'etiqueta': return porNombre(tareas, (t) => t.etiquetas[0] ?? '', 'Sin etiqueta')
    case 'tramite': {
      const { propias, tramite } = separarTramite(tareas)
      return [...(propias.length ? [{ clave: '-', titulo: 'Fuera del trámite', tareas: propias }] : []), ...tramite.map((g) => ({ clave: g.paso, titulo: g.paso, tareas: g.tareas }))]
    }
    default: return tareas.length ? [{ clave: 'todo', titulo: '', tareas }] : []
  }
}

/** Las tarjetas de una columna como se ven: ordenadas y en grupos. */
export const disponer = (tareas: Tarea[], v: VistaTareas, propio: (ts: Tarea[]) => Tarea[], hoy: string): GrupoVista[] =>
  agrupar(ordenar(tareas, v.orden, propio), v.grupo, hoy)

/** Las etiquetas que aparecen, en orden alfabético. */
export const etiquetasDe = (tareas: Tarea[]): string[] => [...new Set(tareas.flatMap((t) => t.etiquetas))].sort((a, b) => a.localeCompare(b, 'es'))

/** Lo que hay puesto en los filtros, para quitarlo de un toque. */
export function filtrosPuestos(v: VistaTareas): { clave: 'prioridad' | 'plazo' | 'etiqueta'; texto: string }[] {
  const salida: { clave: 'prioridad' | 'plazo' | 'etiqueta'; texto: string }[] = []
  if (v.prioridad) salida.push({ clave: 'prioridad', texto: CUADRANTES.find(([c]) => c === v.prioridad)![1] })
  if (v.plazo) salida.push({ clave: 'plazo', texto: NOMBRE_PLAZO[v.plazo] })
  if (v.etiqueta) salida.push({ clave: 'etiqueta', texto: `#${v.etiqueta}` })
  return salida
}

/** Una vista guardada, saneada: lo que esta vista no ofrece (o no existe) vuelve a lo normal. */
export function vistaDe(guardada: unknown, vista: 'tablero' | 'matriz'): VistaTareas {
  const g = (guardada && typeof guardada === 'object' ? guardada : {}) as Partial<VistaTareas>
  return {
    orden: ordenesDe(vista).includes(g.orden as Orden) ? g.orden! : 'propio',
    grupo: gruposDe(vista).includes(g.grupo as Grupo) ? g.grupo! : 'ninguno',
    prioridad: CUADRANTES.some(([c]) => c === g.prioridad) && vista === 'tablero' ? g.prioridad! : '',
    plazo: g.plazo && g.plazo in NOMBRE_PLAZO ? g.plazo : '',
    etiqueta: typeof g.etiqueta === 'string' ? g.etiqueta : '',
  }
}
