// El plazo de una tarea en palabras (2026-12-13): las mismas de la Mesa de Partes. Correr: npm run web:pruebas
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { enDias, lecturaPlazoTarea } from '../src/componentes/tareas/plazoTarea.ts'

const HOY = '2026-12-13'  // domingo

test('el plazo se lee en palabras y solo lo vencido y lo próximo cambian de tramo', () => {
  const de = (vence_fecha: string | null, mas: { vence_hora?: string; vencida?: boolean } = {}) => lecturaPlazoTarea({ vence_fecha, ...mas }, HOY)
  assert.equal(de(null), null)
  assert.deepEqual(de('2026-12-13'), { texto: 'vence hoy', tramo: 'pronto', dias: 0 })
  assert.equal(de('2026-12-13', { vence_hora: '15:00' })?.texto, 'vence hoy, 15:00')
  // Hoy, pero su hora ya pasó: lo dice el servidor.
  assert.deepEqual(de('2026-12-13', { vence_hora: '09:00', vencida: true }), { texto: 'venció hoy, 09:00', tramo: 'vencido', dias: 0 })
  assert.deepEqual(de('2026-12-14'), { texto: 'vence mañana', tramo: 'pronto', dias: 1 })
  assert.equal(de('2026-12-15')?.tramo, 'pronto')
  assert.deepEqual(de('2026-12-16'), { texto: 'vence en 3 días', tramo: 'al_dia', dias: 3 })
  assert.deepEqual(de('2026-12-12', { vencida: true }), { texto: 'venció ayer', tramo: 'vencido', dias: -1 })
  assert.deepEqual(de('2026-12-09', { vencida: true }), { texto: 'venció hace 4 días', tramo: 'vencido', dias: -4 })
  // Sin la marca del servidor, lo pasado es vencido.
  assert.equal(de('2026-12-09')?.tramo, 'vencido')
  // Lejos, la fecha; con el año si es otro.
  assert.equal(de('2027-03-03')?.texto, 'vence el 3 mar 2027')
  assert.equal(de('2026-10-01', { vencida: true })?.texto, 'venció el 1 oct')
})

test('«Próximos 7 días» se cuenta desde hoy', () => {
  assert.equal(enDias('2026-12-13', 7), '2026-12-20')
  assert.equal(enDias('2026-12-28', 7), '2027-01-04')
})
