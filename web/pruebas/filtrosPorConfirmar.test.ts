// Pruebas de los filtros de «Por confirmar» (2026-11-23). Correr desde la raíz: npm run web:pruebas
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  SIN_FILTROS, diaLocal, filtrar, origenesPresentes, pastillas, pasa, puestos, remitentes, tiposPresentes,
} from '../src/componentes/tareas/filtrosPorConfirmar.ts'

const local = (dia: string, hora = '10:00') => new Date(`${dia}T${hora}:00`).toISOString()
const lista = [
  { id: 1, inicio: local('2026-11-24'), tipo: 'externa', origen_solicitud: 'mesa', remitente: 'Municipalidad de Huanta', choques: [{}] },
  { id: 2, inicio: local('2026-11-26'), tipo: 'despacho', origen_solicitud: 'reunion', remitente: '', choques: [] },
  { id: 3, inicio: local('2026-11-30'), tipo: 'externa', origen_solicitud: 'documentos', remitente: 'Gobierno Regional' },
  { id: 4, inicio: local('2026-12-02'), tipo: 'medio' },
]

test('sin filtros pasa todo', () => {
  assert.equal(filtrar(lista, SIN_FILTROS).length, 4)
  assert.equal(puestos(SIN_FILTROS), 0)
})

test('origen, remitente y tipo filtran por igualdad; sin origen cuenta como manual', () => {
  assert.deepEqual(filtrar(lista, { ...SIN_FILTROS, origen: 'mesa' }).map((e) => e.id), [1])
  assert.deepEqual(filtrar(lista, { ...SIN_FILTROS, origen: 'manual' }).map((e) => e.id), [4])
  assert.deepEqual(filtrar(lista, { ...SIN_FILTROS, remitente: 'Gobierno Regional' }).map((e) => e.id), [3])
  assert.deepEqual(filtrar(lista, { ...SIN_FILTROS, tipo: 'externa' }).map((e) => e.id), [1, 3])
})

test('el rango de fechas incluye sus dos extremos y se mide en el día local', () => {
  assert.deepEqual(filtrar(lista, { ...SIN_FILTROS, desde: '2026-11-26', hasta: '2026-11-30' }).map((e) => e.id), [2, 3])
  assert.deepEqual(filtrar(lista, { ...SIN_FILTROS, hasta: '2026-11-24' }).map((e) => e.id), [1])
  assert.equal(diaLocal(local('2026-11-24', '23:30')), '2026-11-24')
  assert.ok(!pasa({ inicio: 'no es fecha', tipo: '' }, { ...SIN_FILTROS, desde: '2026-01-01' }))
})

test('choque: con, sin, o da igual', () => {
  assert.deepEqual(filtrar(lista, { ...SIN_FILTROS, choque: 'con' }).map((e) => e.id), [1])
  assert.deepEqual(filtrar(lista, { ...SIN_FILTROS, choque: 'sin' }).map((e) => e.id), [2, 3, 4])
})

test('los filtros se suman', () => {
  const f = { ...SIN_FILTROS, tipo: 'externa', choque: 'sin' as const }
  assert.deepEqual(filtrar(lista, f).map((e) => e.id), [3])
  assert.equal(puestos(f), 2)
})

test('las opciones salen de lo que hay en la lista, en su orden', () => {
  assert.deepEqual(remitentes(lista), ['Gobierno Regional', 'Municipalidad de Huanta'])
  assert.deepEqual(origenesPresentes(lista).map((o) => o.id), ['mesa', 'documentos', 'reunion', 'manual'])
  assert.deepEqual(tiposPresentes(lista, { despacho: 'Despacho', externa: 'Externa', pleno: 'Pleno' }).map((t) => t.id),
    ['despacho', 'externa', 'medio'])
})

test('cada filtro puesto es una pastilla que dice qué quita', () => {
  const p = pastillas({ ...SIN_FILTROS, origen: 'mesa', desde: '2026-11-26', choque: 'con' }, {})
  assert.deepEqual(p, [
    { clave: 'origen', texto: 'Mesa de partes' },
    { clave: 'desde', texto: 'Desde el 26/11' },
    { clave: 'choque', texto: 'Chocan con otra actividad' },
  ])
})

test('en el calendario: solo las puestas, solo las que no, o todas', () => {
  const l = [
    { id: 1, inicio: '2026-12-14T08:30:00-05:00', tipo: 'reunion', puesta_en_calendario: true },
    { id: 2, inicio: '2026-12-14T11:00:00-05:00', tipo: 'reunion', puesta_en_calendario: false },
    { id: 3, inicio: '2026-12-15T09:00:00-05:00', tipo: 'reunion' },
  ]
  assert.deepEqual(filtrar(l, { ...SIN_FILTROS, calendario: 'en' }).map((e) => e.id), [1])
  assert.deepEqual(filtrar(l, { ...SIN_FILTROS, calendario: 'fuera' }).map((e) => e.id), [2, 3])
  assert.equal(filtrar(l, SIN_FILTROS).length, 3)
  assert.equal(puestos({ ...SIN_FILTROS, calendario: 'fuera' }), 1)
  assert.deepEqual(pastillas({ ...SIN_FILTROS, calendario: 'en' }, {}), [{ clave: 'calendario', texto: 'En el calendario' }])
})
