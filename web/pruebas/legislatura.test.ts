// La legislatura y el receso (2026-12-21): cómo se dice cada cosa en la Agenda.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fechaCorta, fechasDe, textoOmitidas } from '../src/componentes/tareas/legislatura.ts'

const p = { clave: '2026-2027-1', nombre: '', desde: '2026-07-27', hasta: '2026-12-15', ampliada_hasta: null, comisiones: false, nota: '', ajustado: false }

test('las fechas de un periodo, con su ampliación', () => {
  assert.equal(fechaCorta('2027-03-01'), '1 mar 2027')
  assert.equal(fechasDe(p), '27 jul 2026 a 15 dic 2026')
  assert.equal(fechasDe({ ...p, ampliada_hasta: '2026-12-21' }), '27 jul 2026 a 15 dic 2026 · ampliada al 21 dic 2026, solo el Pleno')
  assert.equal(fechasDe({ ...p, ampliada_hasta: '2027-01-31', comisiones: true }), '27 jul 2026 a 15 dic 2026 · ampliada al 31 ene 2027')
})

test('la línea dice cuántas se omiten y por qué', () => {
  const receso = { motivo: 'receso' as const, semana: 'Receso parlamentario hasta el 28 de febrero' }
  assert.equal(textoOmitidas([receso, receso, receso]), '3 sesiones ordinarias omitidas: receso parlamentario hasta el 28 de febrero')
  assert.equal(textoOmitidas([{ motivo: 'semana', semana: 'Semana de representación SR-03' }]), 'Una sesión ordinaria omitida: Semana de representación')
  // Una API sin reiniciar no manda el motivo: solo conocía la Semana.
  assert.equal(textoOmitidas([{ semana: 'Semana de representación' }]), 'Una sesión ordinaria omitida: Semana de representación')
  assert.match(textoOmitidas([{ motivo: 'semana' }, receso]), /^2 sesiones ordinarias omitidas: Semana de representación y receso/)
})
