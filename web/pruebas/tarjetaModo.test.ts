// Qué cuenta la tarjeta de una actividad en el calendario (2026-12-13, tarjetaModo.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detalleSegun, faltaDe, modoDe, modoVivo, personasDe, puntosSegun, resumenDocumentos } from '../src/componentes/tareas/tarjetaModo.ts'
import type { EventoAgenda, Vinculo } from '../src/componentes/tareas/tipos.ts'

const doc = (n: number, clave: string): Vinculo => ({ id: `doc:${n}`, texto: `Oficio ${n}`, situacion: { clave, texto: clave, ayuda: '' } })
const evento = (x: Partial<EventoAgenda>): EventoAgenda => ({
  estado: 'confirmado', lugar: 'Auditorio', modalidad: 'presencial', enlace: '', responsable_id: 3, responsable: 'Ana Quispe',
  participantes: [], vinculos: [], descripcion: '', ...x,
} as EventoAgenda)

test('documentos: se cuentan por lo que les falta, en el orden del trámite', () => {
  const r = resumenDocumentos([doc(1, 'enviado'), doc(2, 'firmado'), doc(3, 'firmado'), doc(4, 'por_firmar'), doc(5, 'completo'), { id: 'persona:2', texto: 'Alguien' }])
  assert.equal(r.total, 5)
  assert.equal(r.pendientes, 4)
  assert.equal(r.texto, '1 por firmar · 2 por enviar · 1 espera cargo')
  assert.deepEqual(r.puntos.map((p) => p.clave), ['por_firmar', 'firmado', 'firmado', 'enviado', 'completo'])
  assert.equal(resumenDocumentos([]).texto, 'sin documentos')
  assert.equal(resumenDocumentos([doc(1, 'recibido')]).texto, '1 documento listo')
  assert.equal(resumenDocumentos([doc(1, 'recibido'), doc(2, 'completo')]).texto, '2 documentos listos')
  assert.equal(resumenDocumentos([doc(1, 'borrador'), doc(2, 'en_revision'), doc(3, 'observado')]).texto, '1 observado · 2 en redacción')
})

test('lo que falta: de la actividad y de sus documentos; lo cancelado no pide nada', () => {
  assert.deepEqual(faltaDe(evento({})), [])
  const e = evento({ estado: 'propuesto', lugar: '', responsable_id: null, choque: true, vinculos: [doc(1, 'firmado')] })
  assert.deepEqual(faltaDe(e), ['confirmar', 'resolver el cruce', 'lugar', '1 por enviar', 'responsable'])
  assert.deepEqual(faltaDe(evento({ modalidad: 'virtual', lugar: '' })), ['enlace'])
  assert.deepEqual(faltaDe(evento({ estado: 'cancelado', lugar: '' })), [])
  assert.equal(detalleSegun(e, 'falta', 'x'), 'falta: confirmar · resolver el cruce · lugar · 1 por enviar · responsable')
  assert.equal(detalleSegun(evento({}), 'falta', 'x'), 'todo listo')
  assert.equal(detalleSegun(evento({ estado: 'cancelado' }), 'falta', 'Cancelada'), 'Cancelada')
})

test('personas y nota; el modo de siempre deja la línea como estaba', () => {
  const p = (nombre: string) => ({ usuario_id: null, persona_id: null, nombre, rol: '', confirmado: false })
  assert.equal(personasDe(evento({ participantes: [p('Luis Ramos'), p('Rosa Díaz'), p('Juan Pérez'), p('Eva Luna')] })), 'a cargo: Ana · con Luis, Rosa y 2 más')
  assert.equal(personasDe(evento({ responsable: '', participantes: [p('Luis Ramos')] })), 'sin responsable · con Luis')
  assert.equal(detalleSegun(evento({ descripcion: '\n  Llevar el informe  \nOtra línea' }), 'nota', 'Auditorio'), 'Llevar el informe')
  assert.equal(detalleSegun(evento({}), 'nota', 'Auditorio'), 'Auditorio')
  assert.equal(detalleSegun(evento({ vinculos: [doc(1, 'firmado')] }), 'lugar', 'Auditorio'), 'Auditorio')
  assert.equal(puntosSegun(evento({ vinculos: [doc(1, 'firmado')] }), 'lugar').length, 0)
  assert.equal(puntosSegun(evento({ vinculos: [doc(1, 'firmado')] }), 'documentos').length, 1)
  assert.equal(detalleSegun(evento({ vinculos: [doc(1, 'firmado')] }), 'documentos', 'Auditorio'), '1 por enviar')
  assert.equal(detalleSegun(evento({}), 'documentos', 'Auditorio'), 'Auditorio')
})

test('el modo guardado se sanea y solo algunos se releen solos', () => {
  assert.equal(modoDe('documentos'), 'documentos')
  assert.equal(modoDe('otra cosa'), 'lugar')
  assert.deepEqual(['lugar', 'documentos', 'falta', 'personas', 'nota'].map((m) => modoVivo(modoDe(m))), [false, true, true, false, false])
})
