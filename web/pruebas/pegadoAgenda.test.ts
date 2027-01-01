// Lo pegado antes de agendarlo (2026-12-31). Correr desde la raíz: npm run web:pruebas
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cuandoDe, cuerpoDe, enPalabras, falta, momentosDe, moverInicio, otroDocumento, type Actividad, type CuerpoEvento } from '../src/componentes/tareas/pegadoAgenda.ts'

const evento = (x: Partial<CuerpoEvento> = {}): CuerpoEvento => ({
  titulo: 'Semana de Representación', descripcion: '', tipo: 'semana_representacion', estado: 'confirmado', inicio: '2027-01-25T00:00:00',
  fin: '2027-01-29T00:00:00', todo_el_dia: true, lugar: '', modalidad: 'presencial', enlace: '', responsable_id: null, participantes: [], vinculos: [], ...x,
})
const actividad = (x: Partial<Actividad> = {}): Actividad => ({
  n: 1, evento: evento(), existente: null, choques: [], participantes_sin_casar: [], documento: '', dudas: {}, estado: 'nuevo', ...x,
})

test('un periodo se lee con su último día y cuántos días son', () => {
  assert.match(enPalabras(cuandoDe(evento())), /25\/01 a .*29\/01 · 5 días$/)
  assert.match(enPalabras(cuandoDe(evento({ fin: null }))), /25\/01 · todo el día$/)
  assert.match(enPalabras(cuandoDe(evento({ todo_el_dia: false, inicio: '2027-02-03T10:00:00-05:00', fin: '2027-02-03T12:00:00-05:00' }))), /03\/02 10:00 a 12:00$/)
  assert.equal(enPalabras({ fecha: '', hora: '', fecha_fin: '', hora_fin: '', todo_el_dia: true }), 'Sin fecha')
})
test('de los campos al cuerpo y de vuelta, sin perder el último día', () => {
  assert.deepEqual(momentosDe(cuandoDe(evento())), { inicio: '2027-01-25T00:00:00', fin: '2027-01-29T00:00:00', todo_el_dia: true })
  assert.equal(momentosDe({ ...cuandoDe(evento()), fecha_fin: '2027-01-25' }).fin, null)
})
test('mover el inicio conserva la duración', () => {
  const q = moverInicio(cuandoDe(evento()), '2027-02-01')
  assert.deepEqual([q.fecha, q.fecha_fin], ['2027-02-01', '2027-02-05'])
})
test('qué falta para guardar', () => {
  const q = cuandoDe(evento())
  assert.equal(falta('Semana', q), '')
  assert.match(falta(' ', q), /nombre/)
  assert.match(falta('Semana', { ...q, fecha: '' }), /fecha/)
  assert.match(falta('Semana', { ...q, fecha_fin: '2027-01-20' }), /antes/)
  assert.match(falta('Semana', { ...q, todo_el_dia: false }), /hora/)
})
test('en la que ya está: solo lo aceptado, lo corregido manda y nada de lo demás se pierde', () => {
  const a = actividad({
    existente: {
      id: 7, titulo: 'Semana', inicio: '2027-01-25T00:00:00-05:00',
      cuerpo: evento({ fin: null, vinculos: ['doc:3'], version: 2, recurrencia: null }),
      cambios: [{ clave: 'cuando', etiqueta: 'Cuándo', ahora: '', propuesto: '', valores: { fin: '2027-01-29T00:00:00' } },
        { clave: 'lugar', etiqueta: 'Lugar', ahora: '', propuesto: '', valores: { lugar: 'Huamanga' } }],
    },
  })
  const c = cuerpoDe(a, new Set(['cuando']), { campos: { titulo: 'Semana de enero' } }, ['entrada:9', 'doc:3'])
  assert.deepEqual([c.titulo, c.fin, c.lugar, c.version], ['Semana de enero', '2027-01-29T00:00:00', '', 2])
  assert.deepEqual(c.vinculos, ['doc:3', 'entrada:9'])
  assert.deepEqual(a.existente!.cuerpo!.vinculos, ['doc:3'])
})
test('el número del archivo y el de la respuesta', () => {
  assert.equal(otroDocumento('Oficio Circular N.º 011-2026-2027-ABC-OM/CR', '11-2026-2027-ABC-OM-CR'), false)
  assert.equal(otroDocumento('011-2026-2027-ABC-OM/CR', '004-2026-2027-DEGRL-DGSE-OM-CR'), true)
  assert.equal(otroDocumento('', '004-2026'), false)
})
