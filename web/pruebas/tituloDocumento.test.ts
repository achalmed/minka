// El título de una tarea que nombra un documento, en sus partes (2026-12-15).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leerTituloDocumento as leer, vinculoDelTitulo, vinculoRepite } from '../src/componentes/tareas/tituloDocumento.ts'

test('un paso del trámite: acción, número, código y asunto', () => {
  assert.deepEqual(leer('Subir el cargo de recepción de Oficio N°0087-2026-2027-ABC-CD/CRP · Solicitud de visita de trabajo por semana de representación'), {
    accion: 'Subir el cargo de recepción', numero: 'Oficio 0087', codigo: 'Oficio N°0087-2026-2027-ABC-CD/CRP',
    asunto: 'Solicitud de visita de trabajo por semana de representación',
  })
  assert.equal(leer('Registrar en el STD Oficio N°0303-2026-2027-ABC-CD/CRP · Solicita reunión')?.accion, 'Registrar en el STD')
})
test('sin asunto, sin acción, múltiple y S/N', () => {
  assert.deepEqual(leer('Revisar el trámite de Oficio N°0214-2026-2027-ABC-CD/CRP'), { accion: 'Revisar el trámite', numero: 'Oficio 0214', codigo: 'Oficio N°0214-2026-2027-ABC-CD/CRP', asunto: '' })
  assert.equal(leer('Oficio Múltiple N° 0001-2026 — Invitación')?.numero, 'Oficio Múltiple 0001')
  assert.equal(leer('Oficio Múltiple N° 0001-2026 — Invitación')?.accion, '')
  assert.equal(leer('Oficio Múltiple N° 0001-2026 — Invitación')?.asunto, 'Invitación')
  assert.equal(leer('Enviar por mesa de partes Carta S/N-2026 · Pedido')?.numero, 'Carta S/N')
})
test('lo que no nombra un documento queda igual', () => {
  assert.equal(leer('Responder: OF SN 2026 2027 Solicito información'), null)
  assert.equal(leer('Comprar papel para la oficina'), null)
})
test('el vínculo que repite el documento del título', () => {
  const d = leer('Registrar en el STD Oficio N°0303-2026-2027-ABC-CD/CRP · Solicita reunión')!
  assert.ok(vinculoRepite('Oficio N°0303-2026-2027-ABC-CD/CRP — Solicita reunión de trabajo y…', d))
  assert.ok(!vinculoRepite('Oficio N°0304-2026-2027-ABC-CD/CRP — Otro', d))
  assert.ok(!vinculoRepite('REC-2026-00039 — Respuesta', d))
})
test('una clase con más palabras antes del número', () => {
  const d = leer('Subir el cargo de recepción de Informe de Semana de Representación N°03-2026-2027-ABC-CD/CRP · Informe N.° 03')
  assert.equal(d?.accion, 'Subir el cargo de recepción')
  assert.equal(d?.numero, 'Informe de Semana de Representación 03')
  assert.equal(d?.asunto, 'Informe N.° 03')
})
test('el vínculo del título: el que lo nombra o el único documento sin rótulo', () => {
  const d = leer('Registrar en el STD Oficio N°0212-2026 · Solicito')!
  assert.equal(vinculoDelTitulo([{ id: 'doc:487', texto: 'doc:487' }], d)?.id, 'doc:487')
  assert.equal(vinculoDelTitulo([{ id: 'doc:1', texto: 'doc:1' }, { id: 'doc:2', texto: 'doc:2' }], d), undefined)
  assert.equal(vinculoDelTitulo([{ id: 'doc:9', texto: 'Oficio N°0300-2026 — Otro' }], d), undefined)
  assert.equal(vinculoDelTitulo([{ id: 'tarea:4', texto: 'Otra tarea' }, { id: 'doc:5', texto: 'Oficio N°0212-2026 — Solicito' }], d)?.id, 'doc:5')
})
