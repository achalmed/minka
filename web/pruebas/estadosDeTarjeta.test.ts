// El botón «Estado» de la tarjeta (2026-11-24): Confirmar y Descartar, siempre primero.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { estadosPara } from '../src/componentes/tareas/estadosDeTarjeta.ts'

test('una actividad suelta: Confirmar y Descartar primero', () => {
  for (const estado of ['propuesto', 'confirmado', 'suspendido']) {
    const r = estadosPara({ estado })
    assert.deepEqual(r.primeros.map((x) => x.estado), ['confirmado', 'descartado'])
    assert.ok(!r.deSerie && r.otros.some((x) => x.estado === 'suspendido'))
  }
})
test('una fecha de una serie no se descarta: se cancela, sola o con las siguientes', () => {
  const r = estadosPara({ estado: 'confirmado', recurrencia: {}, ocurrencia: '2026-11-25' })
  assert.deepEqual(r.primeros.map((x) => x.estado), ['confirmado', 'cancelado'])
  assert.ok(r.deSerie && ![...r.primeros, ...r.otros].some((x) => ['descartado', 'propuesto'].includes(x.estado)))
})
test('una serie por confirmar se decide entera', () => {
  assert.ok(!estadosPara({ estado: 'propuesto', recurrencia: {}, ocurrencia: '2026-11-25' }).deSerie)
})
