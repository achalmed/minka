// A quién corresponde cada documento vinculado (2026-12-15).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// `fichaVinculo.ts` importa el anfitrión web (`@qillqa/tiqsi`), que aquí no existe: se prueba su parte pura.
const fuente = readFileSync(new URL('../src/componentes/tareas/fichaVinculo.ts', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/export function useFichasVinculo[\s\S]*$/, '')
const { stripTypeScriptTypes } = await import('node:module')
const { fichaDeDocumento, fichaDeRecibido } = await import(`data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(fuente))}`)

test('un oficio: la institución primero y la persona debajo', () => {
  assert.deepEqual(fichaDeDocumento({ asunto: 'Invita', campos: { destinatario_nombre: 'Ana Ruiz', destinatario_cargo: 'Jefa', destinatario_institucion: 'INIA' } }), { sentido: 'Para', entidad: 'INIA', persona: 'Ana Ruiz', asunto: 'Invita' })
})
test('sin institución aparte, la dice el cargo; sin nombre, el cargo acompaña', () => {
  const a = fichaDeDocumento({ campos: { destinatario_nombre: 'Ana Ruiz', destinatario_cargo: 'Directora de la UGEL' } })
  assert.deepEqual([a.entidad, a.persona], ['Directora de la UGEL', 'Ana Ruiz'])
  const b = fichaDeDocumento({ campos: { destinatario_cargo: 'Presidente', destinatario_institucion: 'Junta de Usuarios' } })
  assert.deepEqual([b.entidad, b.persona], ['Junta de Usuarios', 'Presidente'])
  const c = fichaDeDocumento({ destinatario: 'Ana Ruiz' })
  assert.deepEqual([c.entidad, c.persona], ['Ana Ruiz', ''])
})
test('varios destinatarios: cuántos son y los primeros', () => {
  assert.deepEqual(fichaDeDocumento({ campos: { destinatario_nombre: 'A\nB' } }).persona, 'A\nB')
  const m = fichaDeDocumento({ campos: { destinatario_nombre: 'A\nB\nC\nD' } })
  assert.deepEqual([m.entidad, m.persona], ['4 destinatarios', 'A\nB\ny 2 más'])
})
test('un recibido: firma la organización, no la institución con que se le relacionó', () => {
  assert.equal(fichaDeRecibido({ remitente: 'Ana', remitente_tipo: 'organizacion', remitente_organizacion: 'Frente', remitente_institucion_nombre: 'Ministerio' }).entidad, 'Frente')
  assert.deepEqual(fichaDeRecibido({ remitente: 'Ana', remitente_cargo: 'Directora', remitente_tipo: 'institucion', remitente_organizacion: 'Frente', remitente_institucion_nombre: 'UGEL' }), { sentido: 'De', entidad: 'UGEL', persona: 'Ana', asunto: '' })
})
