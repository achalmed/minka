/**
 * Reemplazar una reunión por otra (2026-12-15): qué se ofrece por cada documento y el texto para el oficio que precisa.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { detalleDelEvento, horaLarga, opcionesDe, type DocumentoDelEvento } from '../src/componentes/tareas/reemplazo.ts'

const doc = (x: Partial<DocumentoDelEvento>): DocumentoDelEvento => ({
  id: 'doc:1', doc_id: 1, mostrado: '', asunto: '', estado: 'BORRADOR', numerado: false, situacion: null, entregado: false,
  revision: { otra_fecha: true, otra_hora: false, otro_tema: false, motivo: '', anuncia: null }, alerta: true,
  accion: 'reescribir', accion_texto: '', reemplazos: [], ...x,
})

test('un borrador se reescribe o se archiva; el sugerido va primero', () => {
  assert.deepEqual(opcionesDe(doc({})), ['reescribir', 'archivar'])
  assert.deepEqual(opcionesDe(doc({ accion: 'archivar' })), ['archivar', 'reescribir'])
})

test('lo numerado se corrige en él mismo; lo entregado se precisa con otro oficio', () => {
  assert.deepEqual(opcionesDe(doc({ numerado: true, accion: 'corregir' })), ['corregir'])
  assert.deepEqual(opcionesDe(doc({ numerado: true, entregado: true, accion: 'dejar_sin_efecto' })), ['dejar_sin_efecto', 'precisar'])
})

test('lo que coincide no sugiere nada, pero deja las opciones de su trámite', () => {
  assert.deepEqual(opcionesDe(doc({ accion: 'mantener', alerta: false })), ['reescribir', 'archivar'])
})

test('la hora y el detalle para el oficio que precisa', () => {
  assert.equal(horaLarga('12:00'), '12:00 m.')
  assert.equal(horaLarga('15:30'), '3:30 p. m.')
  assert.equal(detalleDelEvento({ titulo: 'Reunión magisterial', fecha: '2026-12-19', hora: '10:00', lugar: 'el auditorio del SUTE' }),
    'la reunión magisterial se realizará el sábado 19 de diciembre de 2026, a las 10:00 a. m., en el auditorio del SUTE.')
  assert.equal(detalleDelEvento({ titulo: '', fecha: '2026-12-21', hora: '' }), 'la reunión se realizará el lunes 21 de diciembre de 2026.')
})
