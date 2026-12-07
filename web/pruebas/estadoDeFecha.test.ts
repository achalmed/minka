// El estado de una fecha de una serie (2026-11-24): la misma regla que tests/test_estado_por_fecha.py.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { estadoDeFecha } from '../src/componentes/tareas/estadoDeFecha.ts'

const serie = (ocurrencias: Record<string, { estado?: string; estado_desde?: string }>, estado = 'confirmado') => ({ estado, ocurrencias })
const F = ['2026-11-18', '2026-11-25', '2026-12-02']
const en = (e: ReturnType<typeof serie>) => F.map((f) => estadoDeFecha(e, f))

test('solo una fecha', () => {
  assert.deepEqual(en(serie({ '2026-11-25': { estado: 'suspendido' } })), ['confirmado', 'suspendido', 'confirmado'])
})
test('esa y las siguientes, con una que sí va', () => {
  assert.deepEqual(en(serie({ '2026-11-25': { estado_desde: 'suspendido' }, '2026-12-02': { estado: 'confirmado' } })), ['confirmado', 'suspendido', 'confirmado'])
  assert.deepEqual(en(serie({ '2026-11-25': { estado_desde: 'suspendido' } })), ['confirmado', 'suspendido', 'suspendido'])
})
test('sin nada propio, el de la serie; una solicitud lo es entera', () => {
  assert.deepEqual(en(serie({}, 'cancelado')), ['cancelado', 'cancelado', 'cancelado'])
  assert.equal(estadoDeFecha(serie({ '2026-11-25': { estado: 'suspendido' } }, 'propuesto'), '2026-11-25T15:00'), 'propuesto')
})
