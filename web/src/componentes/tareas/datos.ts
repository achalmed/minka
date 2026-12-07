/**
 * Lecturas compartidas del módulo Tareas y Agenda: las opciones (estados, cuentas,
 * listas, plantillas) se piden una vez por página y se comparten entre los diálogos.
 * Un cambio (crear, mover, cerrar) avisa con el evento `qillqa:tareas` para que la
 * tarjeta del Inicio, la lista y el tablero vuelvan a leer sin recargar; al volver a la app, también (sin la barra de carga).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@qillqa/tiqsi'
import { fichaRecibido } from './apoyo'
import type { OpcionesAgenda, OpcionesTareas, Tarea } from './tipos'
import type { FiltroClase, FiltroProcedencia } from './organizar'

// Las tareas de la última lista leída (2026-10-18): sin servidor, abrir una tarea que nunca se
// abrió en este equipo muestra lo que la lista ya sabe de ella, en vez de un formulario vacío.
const vistas = new Map<number, Tarea>()
export const recordarTareas = (ts: Tarea[]): void => ts.forEach((t) => vistas.set(t.id, t))
export const tareaVista = (id: number): Tarea | undefined => vistas.get(id)

export const EVENTO_TAREAS = 'qillqa:tareas'
export const avisarCambio = () => window.dispatchEvent(new Event(EVENTO_TAREAS))

let opcionesTareas: Promise<OpcionesTareas> | null = null
let opcionesAgenda: Promise<OpcionesAgenda> | null = null

export const olvidarOpciones = () => {
  opcionesTareas = null
}

export function useOpcionesTareas(): OpcionesTareas | null {
  const [o, setO] = useState<OpcionesTareas | null>(null)
  useEffect(() => {
    const leer = () => {
      opcionesTareas ??= api<OpcionesTareas>('/api/tareas/opciones')
      opcionesTareas.then(setO).catch(() => {
        opcionesTareas = null
      })
    }
    leer()
    // Tras `olvidarOpciones()` (lista nueva, etiqueta nueva) se vuelven a pedir.
    const alCambiar = () => leer()
    window.addEventListener(EVENTO_TAREAS, alCambiar)
    return () => window.removeEventListener(EVENTO_TAREAS, alCambiar)
  }, [])
  return o
}

export function useOpcionesAgenda(): OpcionesAgenda | null {
  const [o, setO] = useState<OpcionesAgenda | null>(null)
  useEffect(() => {
    opcionesAgenda ??= api<OpcionesAgenda>('/api/agenda/opciones')
    opcionesAgenda.then(setO).catch(() => {
      opcionesAgenda = null
    })
  }, [])
  return o
}

/** Lo que cada persona eligió ver (2026-11-09): a mano, automáticas o todas, y la clase del tablero. Vive en el servidor
 *  (la sigue al celular); la copia del navegador solo evita el parpadeo al abrir. */
export interface PreferenciasTareas { procedencia: FiltroProcedencia; clase: FiltroClase }

const CLAVE_PREFERENCIAS = 'minka_preferencias_tareas'
const OMISION: PreferenciasTareas = { procedencia: 'manuales', clase: 'todas' }

function preferenciasGuardadas(): PreferenciasTareas {
  try {
    return { ...OMISION, ...(JSON.parse(localStorage.getItem(CLAVE_PREFERENCIAS) ?? '{}') as Partial<PreferenciasTareas>) }
  } catch {
    return OMISION
  }
}

export function usePreferenciasTareas(): [PreferenciasTareas, (cambio: Partial<PreferenciasTareas>) => void] {
  const [p, setP] = useState<PreferenciasTareas>(preferenciasGuardadas)
  const recordar = (v: PreferenciasTareas) => {
    try { localStorage.setItem(CLAVE_PREFERENCIAS, JSON.stringify(v)) } catch { /* sin almacenamiento: solo el servidor */ }
  }
  useEffect(() => {
    api<PreferenciasTareas>('/api/tareas/preferencias').then((v) => { setP(v); recordar(v) }).catch(() => {})
  }, [])
  const cambiar = useCallback((cambio: Partial<PreferenciasTareas>) => {
    setP((x) => {
      const v = { ...x, ...cambio }
      recordar(v)
      return v
    })
    void api('/api/tareas/preferencias', { method: 'PUT', body: JSON.stringify(cambio) }).catch(() => {})
  }, [])
  return [p, cambiar]
}

/** Lo menos que pasa entre dos relecturas al volver a la app (ms). */
export const PAUSA_AL_VOLVER = 60_000

/** Por qué se relee: un cambio del módulo o la vuelta a la app (la PWA del celular que estaba de fondo). */
export type MotivoLectura = 'cambio' | 'volver'

/**
 * Vuelve a ejecutar `leer` cada vez que algo del módulo cambia y cuando la página vuelve a verse (2026-11-13: la PWA del
 * celular, al volver a ella horas después, mostraba lo de la mañana). Al volver relee como mucho una vez por minuto y le
 * avisa el motivo (`'volver'`), para que lea sin mostrar la carga.
 */
export function useAlCambiar(leer: (motivo?: MotivoLectura) => void): void {
  const ultima = useRef(Date.now())
  useEffect(() => {
    const alCambiar = () => { ultima.current = Date.now(); leer('cambio') }
    const alVolver = () => {
      if (document.visibilityState !== 'visible' || Date.now() - ultima.current < PAUSA_AL_VOLVER) return
      ultima.current = Date.now()
      leer('volver')
    }
    window.addEventListener(EVENTO_TAREAS, alCambiar)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      window.removeEventListener(EVENTO_TAREAS, alCambiar)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [leer])
}

/** Opciones de una lectura VIVA (2026-11-24): con `signal`, el anfitrión no responde con la copia guardada en el equipo. Tras
 *  un cambio hecho aquí hay que ver el cambio: «En el calendario» seguía puesto hasta refrescar la pantalla. */
export const viva = (): RequestInit => ({ signal: new AbortController().signal })

/** El anfitrión mostró una lectura guardada y acaba de llegar otra del servidor, distinta (Qillqa: `EVENTO_LECTURA`, con la
 *  ruta): `leer` de nuevo si es de una de estas rutas. Sin un anfitrión que lo avise, no hace nada. */
export function useLecturaNueva(prefijos: readonly string[], leer: () => void): void {
  const clave = prefijos.join('|')
  useEffect(() => {
    const oir = (ev: Event) => {
      const ruta = (ev as CustomEvent<{ ruta?: string }>).detail?.ruta ?? ''
      if (clave.split('|').some((p) => ruta.startsWith(p))) leer()
    }
    window.addEventListener('qillqa:lectura-nueva', oir)
    return () => window.removeEventListener('qillqa:lectura-nueva', oir)
  }, [clave, leer])
}

/** Lo que se hizo con solicitudes se ve al instante, sin esperar la relectura: `cambio` lo que cambió de ellas, o null si
 *  dejaron de estar por confirmar. */
const EVENTO_SOLICITUDES = 'minka:solicitudes'
export interface CambioSolicitudes {
  ids: number[]
  cambio: { puesta_en_calendario: boolean } | null
  /** Salió también del calendario (descartada); la confirmada sigue en él. */
  sale?: boolean
}
export const anunciarSolicitudes = (d: CambioSolicitudes) => window.dispatchEvent(new CustomEvent(EVENTO_SOLICITUDES, { detail: d }))
export function useCambioSolicitudes(aplicar: (d: CambioSolicitudes) => void): void {
  useEffect(() => {
    const oir = (ev: Event) => aplicar((ev as CustomEvent<CambioSolicitudes>).detail)
    window.addEventListener(EVENTO_SOLICITUDES, oir)
    return () => window.removeEventListener(EVENTO_SOLICITUDES, oir)
  }, [aplicar])
}

/** Mensaje legible de un error de la API. */
export const mensajeError = (e: unknown): string => (e instanceof Error ? e.message : 'No se pudo completar la acción.')

/**
 * Vínculo (y asunto) de una tarea o un evento que nace de un documento RECIBIDO
 * (Bandeja de entrada: `/tareas?nueva=1&entrada=<id>`, `/agenda?nuevo=1&entrada=<id>`).
 * Se lee la ficha del recibido al anfitrión («recibidos.ficha»); si no se puede, queda el vínculo.
 */
export async function vinculoDeEntrada(id: number): Promise<{ vinculo: { id: string; texto: string }; asunto: string }> {
  const e = await fichaRecibido(id)
  if (!e) return { vinculo: { id: `entrada:${id}`, texto: `Recibido ${id}` }, asunto: '' }
  const nombre = e.documento || e.nombre_original || `Recibido ${id}`
  return { vinculo: { id: `entrada:${id}`, texto: `Recibido: ${nombre}` }, asunto: (e.asunto ?? '').trim() }
}
