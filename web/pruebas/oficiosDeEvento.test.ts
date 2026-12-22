// El número de oficio en la imagen de la agenda (2026-12-21, oficiosDeEvento.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { oficiosDeEvento, sinEtiquetaDeOficio } from '../src/componentes/tareas/oficiosDeEvento.ts'

const doc = (id: number, texto: string) => ({ id: `doc:${id}`, texto })
const of = (id: number, n: string, tipo = 'Oficio') => doc(id, `${tipo} N°${n}-2026-2027-ABC-CD/CRP — Solicita reunión`)

test('uno, varios y de varias clases', () => {
  assert.deepEqual(oficiosDeEvento([of(1, '0282')]), ['Oficio N° 0282'])
  assert.deepEqual(oficiosDeEvento([of(1, '0291'), of(2, '0288'), of(3, '0290')]), ['Oficios N° 0288, 0290 y 0291'])
  assert.deepEqual(oficiosDeEvento([of(1, '0309'), of(2, '0020', 'Oficio Múltiple')]), ['Oficio N° 0309', 'Oficio Múltiple N° 0020'])
  assert.deepEqual(oficiosDeEvento([of(1, '0019', 'Oficio Múltiple'), of(2, '0020', 'Oficio Múltiple')]), ['Oficios Múltiples N° 0019 y 0020'])
})

test('no salen los borradores, lo de la papelera, lo que no es documento ni un rótulo sin resolver', () => {
  assert.deepEqual(oficiosDeEvento([doc(1, 'Oficio (borrador) — Invita a reunión'), doc(2, 'doc:2'), { id: 'persona:4', texto: 'Ana 2' },
    doc(3, 'Oficio N°0100-2026-2027-ABC-CD/CRP — Asunto (en la papelera)')]), [])
  assert.deepEqual(oficiosDeEvento(undefined), [])
})

test('lo recibido, solo si no hay un documento propio, y con número', () => {
  const recibido = { id: 'entrada:5', texto: 'Recibido: Oficio N.º 050-2026/COMITÉ — Mesa de trabajo' }
  assert.deepEqual(oficiosDeEvento([recibido]), ['Recibido: Oficio N.º 050-2026/COMITÉ'])
  assert.deepEqual(oficiosDeEvento([recibido, of(1, '0282')]), ['Oficio N° 0282'])
  assert.deepEqual(oficiosDeEvento([{ id: 'entrada:6', texto: 'Recibido: Oficio Múltiple S/N-2026-ASFAH — Invitación' }]), [])
})

test('el título no repite el número que ya va en su línea', () => {
  assert.equal(sinEtiquetaDeOficio('Visita de trabajo (OF-0272)', ['Oficio N° 0272']), 'Visita de trabajo')
  assert.equal(sinEtiquetaDeOficio('Visita de trabajo (OF-0272)', []), 'Visita de trabajo (OF-0272)')
  assert.equal(sinEtiquetaDeOficio('Unidad ejecutora (PL 11777)', ['Oficio N° 0308']), 'Unidad ejecutora (PL 11777)')
})
