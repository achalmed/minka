// Los días que se ven en la Agenda, la Matriz y el Tablero (2026-11-24). Correr desde la raíz: npm run web:pruebas
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diaDeTarea, diasDeCerradas, fechaDe, moverFecha, rangoDe, tareasEnDias, tituloDe } from '../src/componentes/tareas/rangoDias.ts'
import { isoDia } from '../src/componentes/tareas/calendario.ts'

const martes = new Date(2026, 10, 24)
const local = (d: string) => new Date(`${d}T15:00:00`).toISOString()
const t = (id: number, mas: object) => ({ id, estado: 'por_hacer', vence_fecha: null as string | null, creado_en: local('2026-10-01'), cerrada_en: null as string | null, vencida: false, ...mas })

test('qué días abarca cada vista', () => {
  assert.deepEqual(rangoDe('dia', martes), ['2026-11-24', '2026-11-24'])
  assert.deepEqual(rangoDe('tres', martes), ['2026-11-24', '2026-11-26'])
  assert.deepEqual(rangoDe('semana', martes), ['2026-11-23', '2026-11-29'])
  assert.deepEqual(rangoDe('mes', martes), ['2026-11-01', '2026-11-30'])
  assert.deepEqual(rangoDe('mes', martes, true), ['2026-10-26', '2026-12-06'])   // la cuadrícula del calendario
})
test('las flechas y el título', () => {
  assert.equal(isoDia(moverFecha('tres', martes, 1)), '2026-11-27')
  assert.equal(isoDia(moverFecha('semana', martes, -1)), '2026-11-17')
  assert.equal(isoDia(moverFecha('mes', new Date(2026, 0, 31), 1)), '2026-02-01')
  assert.equal(tituloDe('semana', martes), '23 – 29 de noviembre de 2026')
  assert.equal(isoDia(fechaDe('2026-12-02')), '2026-12-02')
  assert.equal(isoDia(fechaDe('no es fecha')), isoDia(new Date()))
})
test('el día de una tarea: el cierre, el plazo o cuando entró', () => {
  assert.equal(diaDeTarea(t(1, { creado_en: local('2026-11-24') })), '2026-11-24')
  assert.equal(diaDeTarea(t(1, { vence_fecha: '2026-11-30' })), '2026-11-30')
  assert.equal(diaDeTarea(t(1, { estado: 'hecha', vence_fecha: '2026-11-30', cerrada_en: local('2026-11-20') })), '2026-11-20')
})
test('las de esos días, y lo vencido mientras se vea hoy', () => {
  const lista = [t(1, { creado_en: local('2026-11-24') }), t(2, { vence_fecha: '2026-11-25' }), t(3, {}),
    t(4, { vence_fecha: '2026-10-23', vencida: true }), t(5, { estado: 'hecha', vence_fecha: '2026-10-23', vencida: true, cerrada_en: local('2026-10-24') })]
  const en = (r: [string, string]) => tareasEnDias(lista, r, '2026-11-24').map((x) => x.id)
  assert.deepEqual(en(['2026-11-24', '2026-11-26']), [1, 2, 4])
  assert.deepEqual(en(['2026-11-25', '2026-11-27']), [2])        // sin hoy, lo vencido no se arrastra
  assert.deepEqual(en(['2026-10-01', '2026-10-31']), [3, 4, 5])
})
test('una reunión que ya pasó: en su fecha, no en lo de ahora', () => {
  const foro = t(6, { vence_fecha: '2026-11-23', pasada: true })
  const deHoy = t(7, { vence_fecha: '2026-11-24', pasada: true })
  const en = (r: [string, string], con = false) => tareasEnDias([foro, deHoy], r, '2026-11-24', con).map((x) => x.id)
  assert.deepEqual(en(['2026-11-23', '2026-11-29']), [7])            // la semana de hoy: el foro del lunes ya se celebró
  assert.deepEqual(en(['2026-11-16', '2026-11-23']), [6])            // días anteriores: se ve
  assert.deepEqual(en(['2026-11-24', '2026-11-24'], true), [6, 7])   // si se piden
})
test('cuánto de lo cerrado se pide', () => {
  assert.equal(diasDeCerradas('2026-11-23', '2026-11-24'), 14)
  assert.equal(diasDeCerradas('2026-11-01', '2026-11-24'), 24)
  assert.equal(diasDeCerradas('2026-01-01', '2026-11-24'), 90)
  assert.equal(diasDeCerradas(null, '2026-11-24'), 90)
  assert.equal(diasDeCerradas('2026-12-01', '2026-11-24'), 14)
})
