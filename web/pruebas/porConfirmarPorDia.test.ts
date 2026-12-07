// La lista «Por confirmar» por días (2026-11-24). Correr desde la raíz: npm run web:pruebas
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { documentoBreve, porDia, rotuloDia, tocaDias } from '../src/componentes/tareas/porConfirmarPorDia.ts'

const local = (d: string, h = '10:00') => new Date(`${d}T${h}:00`).toISOString()
const ev = (id: number, d: string, h = '10:00', mas: object = {}) => ({ id, inicio: local(d, h), fin: null as string | null, todo_el_dia: false, ...mas })

test('solo lo de los días que se ven, incluidos los extremos', () => {
  const l = [ev(1, '2026-11-24'), ev(2, '2026-11-26', '23:30'), ev(3, '2026-11-27'), ev(4, '2026-11-22', '09:00', { fin: local('2026-11-25', '18:00') })]
  assert.deepEqual(l.filter((e) => tocaDias(e, '2026-11-24', '2026-11-26')).map((e) => e.id), [1, 2, 4])
  assert.deepEqual(l.filter((e) => tocaDias(e, '2026-11-27', '2026-11-27')).map((e) => e.id), [3])
})
test('termina a medianoche: no toca el día siguiente', () => {
  assert.ok(!tocaDias(ev(1, '2026-11-24', '20:00', { fin: local('2026-11-25', '00:00') }), '2026-11-25', '2026-11-25'))
})
test('grupos por día y, dentro, por hora; las de todo el día primero', () => {
  const g = porDia([ev(1, '2026-12-02', '10:30'), ev(2, '2026-11-28'), ev(3, '2026-12-02', '08:00'), ev(4, '2026-12-02', '00:00', { todo_el_dia: true })])
  assert.deepEqual(g.map((x) => [x.dia, x.eventos.map((e) => e.id)]), [['2026-11-28', [2]], ['2026-12-02', [4, 3, 1]]])
})
test('el rótulo del día', () => {
  assert.equal(rotuloDia('2026-11-24', '2026-11-24'), 'Hoy, martes 24 de noviembre')
  assert.equal(rotuloDia('2026-11-25', '2026-11-24'), 'Mañana, miércoles 25 de noviembre')
  assert.equal(rotuloDia('2027-01-04', '2026-11-24'), 'Lunes 4 de enero de 2027')
})
test('el documento, sin el asunto', () => {
  assert.equal(documentoBreve('Recibido: Oficio N° 01540-2026-MINDEF/DM — Invitación al Programa'), 'Oficio N° 01540-2026-MINDEF/DM')
  assert.equal(documentoBreve('Oficio N°0224-2026 — Solicita reunión — segunda vez'), 'Oficio N°0224-2026')
})
