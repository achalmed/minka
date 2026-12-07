// Pruebas de lo por confirmar dentro del calendario (2026-11-24). Correr desde la raíz: npm run web:pruebas
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SIN_FILTROS } from '../src/componentes/tareas/filtrosPorConfirmar.ts'
import { propuestasVisibles, reparto } from '../src/componentes/tareas/solicitudesEnCalendario.ts'

const sol = (id: number, mas: object = {}) => ({ id, inicio: '2026-11-25T10:00:00-05:00', tipo: 'externa', choques: [], ...mas })
const solicitudes = [
  sol(1, { remitente: 'UNMSM', choques: [{}], puesta_en_calendario: true }),
  sol(2, { tipo: 'medio', puesta_en_calendario: true }),
  sol(3),
]
const propuestas = [{ id: 1, clave: '1:2026-11-25' }, { id: 2, clave: '2:2026-11-25' }]

test('sin filtros se ven todas, con los choques que da la lista', () => {
  const v = propuestasVisibles(propuestas, solicitudes, SIN_FILTROS)
  assert.deepEqual(v.map((p) => p.id), [1, 2])
  assert.equal(v[0].choques?.length, 1)
})

test('los filtros de la lista rigen también en el calendario', () => {
  assert.deepEqual(propuestasVisibles(propuestas, solicitudes, { ...SIN_FILTROS, remitente: 'UNMSM' }).map((p) => p.id), [1])
  assert.deepEqual(propuestasVisibles(propuestas, solicitudes, { ...SIN_FILTROS, choque: 'sin' }).map((p) => p.id), [2])
})

test('sin la lista leída: todo si no hay filtros; con filtros no se adivina', () => {
  assert.equal(propuestasVisibles(propuestas, null, SIN_FILTROS).length, 2)
  assert.equal(propuestasVisibles(propuestas, null, { ...SIN_FILTROS, tipo: 'medio' }).length, 0)
})

test('una que ya no está en la lista (muy pasada) solo se ve sin filtros', () => {
  const vieja = [{ id: 9, clave: '9:2026-01-01' }]
  assert.equal(propuestasVisibles(vieja, solicitudes, SIN_FILTROS).length, 1)
  assert.equal(propuestasVisibles(vieja, solicitudes, { ...SIN_FILTROS, tipo: 'externa' }).length, 0)
})

test('lo marcado se reparte en poner y quitar; lo que el filtro oculta no cuenta', () => {
  const marcadas = new Set([1, 2, 3])
  assert.deepEqual(reparto(solicitudes, marcadas), { poner: [3], quitar: [1, 2] })
  assert.deepEqual(reparto([solicitudes[2]], marcadas), { poner: [3], quitar: [] })
  assert.deepEqual(reparto(solicitudes, new Set()), { poner: [], quitar: [] })
})
