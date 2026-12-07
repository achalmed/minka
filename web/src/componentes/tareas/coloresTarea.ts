/**
 * El color de una tarea es su PRIORIDAD (el cuadrante de Eisenhower), con los pasteles de la Agenda (2026-11-24): arena, lo de
 * hacer ahora; piedra, lo que se planifica; salvia, lo que se delega; gris, lo de después. El mismo en la Matriz, el Tablero y
 * la tarjeta. Se leen al usarlos (la paleta y el modo son del anfitrión).
 */
import { COLOR_TIPO, CUADRANTES, FONDO_TIPO, cuadranteDe, type Cuadrante, type Tarea } from './tipos'

const TIPO_DE: Record<Cuadrante, string> = { hacer: 'semana_representacion', planificar: 'comision', delegar: 'despacho', despues: 'medio' }

export const cuadranteDeTarea = (t: Tarea): Cuadrante => t.cuadrante ?? cuadranteDe(t)
export const colorCuadrante = (c: Cuadrante): string => COLOR_TIPO[TIPO_DE[c]]
export const fondoCuadrante = (c: Cuadrante): string => FONDO_TIPO[TIPO_DE[c]]
export const nombreCuadrante = (c: Cuadrante): string => CUADRANTES.find((x) => x.clave === c)!.titulo
