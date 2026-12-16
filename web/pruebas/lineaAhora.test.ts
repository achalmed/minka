// La hora actual en la lista del día (2026-12-15).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { avanceDe, dondeVaAhora, queda, yaPaso } from '../src/componentes/tareas/lineaAhora.ts'

const ev = (inicio: string, fin: string | null, todo = false) => ({ inicio: `2026-12-15T${inicio}:00-05:00`, fin: fin ? `2026-12-15T${fin}:00-05:00` : null, todo_el_dia: todo })
const a = (h: string) => new Date(`2026-12-15T${h}:00-05:00`)
const dia = [ev('00:00', null, true), ev('09:00', null), ev('10:00', '11:00'), ev('14:30', '15:30'), ev('17:00', '18:00')]

test('la línea va antes de lo que aún no empieza, después de lo de todo el día', () => {
  assert.equal(dondeVaAhora(dia, a('07:00')), 1)
  assert.equal(dondeVaAhora(dia, a('11:13')), 3)
  assert.equal(dondeVaAhora(dia, a('14:30')), 4)
  assert.equal(dondeVaAhora(dia, a('20:00')), 5)
})
test('el avance de lo que está en curso', () => {
  assert.equal(avanceDe(dia[3], a('15:00')), 0.5)
  assert.equal(avanceDe(dia[3], a('14:00')), null)
  assert.equal(avanceDe(dia[3], a('15:30')), null)
  assert.equal(avanceDe(dia[1], a('09:15')), 0.25)        // sin fin: una hora
  assert.equal(avanceDe(dia[0], a('12:00')), null)
})
test('lo que ya pasó y cuánto queda', () => {
  assert.ok(yaPaso(dia[2], a('11:13')) && !yaPaso(dia[3], a('11:13')) && !yaPaso(dia[0], a('23:00')))
  assert.equal(queda(dia[3], a('15:05')), 'quedan 25 min')
  assert.equal(queda(ev('10:00', '12:10'), a('11:00')), 'quedan 1 h 10 min')
  assert.equal(queda(ev('10:00', '12:00'), a('11:00')), 'queda 1 h')
  assert.equal(queda(dia[3], a('15:29')), 'queda 1 min')
})
