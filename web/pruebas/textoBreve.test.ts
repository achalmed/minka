// Lo largo, en breve (2026-12-15): el nombre corto de un vínculo y el detalle sin lo que la tarjeta ya dice.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detalleBreve, nombreBreve } from '../src/componentes/tareas/textoBreve.ts'

test('el documento de la casa se reconoce por su tipo y su correlativo', () => {
  assert.deepEqual(nombreBreve('Oficio N°0287-2026-2027-SIGLAS-CD/CRP — Solicita reunión'), { nombre: 'Oficio 0287', asunto: 'Solicita reunión', borrador: false })
  assert.equal(nombreBreve('Oficio Múltiple N°0019-2026-2027-SIGLAS — Invita').nombre, 'Oficio Múltiple 0019')
  assert.deepEqual(nombreBreve('Oficio (borrador) — Invita a reunión'), { nombre: 'Oficio', asunto: 'Invita a reunión', borrador: true })
})
test('el número de otra entidad va entero, y lo retirado no ensucia el asunto', () => {
  assert.equal(nombreBreve('Recibido: Oficio N.° 000863-2026-GRA/GR — Invitación').nombre, 'Oficio N.° 000863-2026-GRA/GR')
  assert.deepEqual(nombreBreve('Recibido: REC-2026-00306 — Agenda — Martes (en la papelera)'), { nombre: 'REC-2026-00306', asunto: 'Agenda — Martes', borrador: false })
  assert.equal(nombreBreve('Tarea: Llamar').nombre, 'Tarea: Llamar')
  assert.equal(nombreBreve('').nombre, '')
})
test('lo detectado deja la frase; el asunto se va solo si el documento está vinculado', () => {
  const d = 'Detectado en OF-0287: «La reunión del martes»\nAsunto: Solicita reunión\nRevíselo y confírmelo o bórrelo.'
  assert.deepEqual(detalleBreve(d, true), { origen: 'OF-0287', cita: 'La reunión del martes', texto: '' })
  assert.equal(detalleBreve(d, false).texto, 'Asunto: Solicita reunión')
})
test('lo que escribió una persona no se pierde ni se toca', () => {
  assert.deepEqual(detalleBreve('Coordina: la dirigencia.\nAsunto: libre', true), { origen: '', cita: '', texto: 'Coordina: la dirigencia.\nAsunto: libre' })
  assert.equal(detalleBreve('Detectado en OF-1: «x»\nLlevar el informe', true).texto, 'Llevar el informe')
  assert.equal(detalleBreve('Detectado en el recibido REC-1: «x»\nRemitente: Alguien', true).origen, 'REC-1')
})
