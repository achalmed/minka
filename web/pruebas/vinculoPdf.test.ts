// Pruebas del PDF de un vínculo y de lo que ya no está (2026-12-08). Correr desde la raíz:
//   node --test --experimental-strip-types web/pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pdfDeVinculo, vinculoRetirado } from '../src/componentes/tareas/calendario.ts'

test('solo lo que es un archivo se lee en la Agenda', () => {
  assert.equal(pdfDeVinculo('doc:386'), '/api/documentos/386/pdf')
  assert.equal(pdfDeVinculo('entrada:268'), '/api/entradas/268/pdf')
  // Un informe de la Semana o un proyecto de ley se compilan: se siguen abriendo en su módulo.
  assert.equal(pdfDeVinculo('sr:3'), null)
  assert.equal(pdfDeVinculo('pl:12'), null)
  assert.equal(pdfDeVinculo('persona:4'), null)
  assert.equal(pdfDeVinculo('evento:9'), null)
  // Nada que adivinar con una clave rara: no se arma una ruta con lo que no es un número.
  assert.equal(pdfDeVinculo('doc:'), null)
  assert.equal(pdfDeVinculo('doc:12a'), null)
  assert.equal(pdfDeVinculo(''), null)
})

test('el nombre del vínculo dice si el documento ya no está', () => {
  assert.equal(vinculoRetirado('Recibido: SO-007-CITACION-24-11-2026 — Citación (en la papelera)'), 'papelera')
  assert.equal(vinculoRetirado('Oficio N° 0270-2026 — Solicita uso de oficinas (eliminado)'), 'eliminado')
  assert.equal(vinculoRetirado('Oficio N° 0270-2026 — Solicita uso de oficinas'), '')
  // Un paréntesis en medio del nombre no es una papelera.
  assert.equal(vinculoRetirado('Oficio (reiterado) N° 0270-2026'), '')
})
