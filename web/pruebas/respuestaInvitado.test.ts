// La respuesta de cada invitado y la línea de la asistencia (2026-12-15).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// `respuestaInvitado.ts` importa el anfitrión web (`@qillqa/tiqsi`), que aquí no existe: se prueba su parte pura.
const fuente = readFileSync(new URL('../src/componentes/tareas/respuestaInvitado.ts', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '')
  .concat('\nconst PALETA = { exito: "v", aviso: "a", error: "r", info: "i" }; const api = () => null')
const { stripTypeScriptTypes } = await import('node:module')
const m = await import(`data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(fuente))}`)

const a = (o: object) => ({ invitados: 4, confirma: 0, reprograma: 0, cancela: 0, sin_respuesta: 4, todos: false, ...o })

test('la asistencia: cuántos confirmaron y qué falta', () => {
  assert.equal(m.textoAsistencia(a({ confirma: 1, sin_respuesta: 3 })), '1 de 4 confirmó · 3 sin respuesta')
  assert.equal(m.textoAsistencia(a({ confirma: 2, reprograma: 1, cancela: 1, sin_respuesta: 0 })), '2 de 4 confirmaron · 1 pide reprogramar · 1 no asistirá')
  assert.equal(m.textoAsistencia(a({ confirma: 4, sin_respuesta: 0, todos: true })), 'Los 4 invitados confirmaron')
})
test('sin invitados, o uno solo que no respondió, no hay línea', () => {
  assert.equal(m.textoAsistencia(undefined), '')
  assert.equal(m.textoAsistencia(a({ invitados: 0, sin_respuesta: 0 })), '')
  assert.equal(m.textoAsistencia(a({ invitados: 1, sin_respuesta: 1 })), '')
  assert.equal(m.textoAsistencia(a({ invitados: 1, confirma: 1, sin_respuesta: 0, todos: true })), 'El invitado confirmó')
})
test('el detalle dice cómo, cuándo y quién', () => {
  const r = { estado: 'confirma', medio: 'whatsapp', fecha: '2026-12-15', nota: 'Va el director', origen: 'manual', texto: 'Confirmó', medio_texto: 'WhatsApp', por_nombre: 'Ana' }
  assert.equal(m.detalleRespuesta(r), 'Confirmó por WhatsApp el 15/12. Va el director. Lo anotó Ana')
  assert.equal(m.detalleRespuesta({ ...r, medio: 'documento', medio_texto: 'Documento', nota: '', origen: 'documento' }), 'Confirmó por documento el 15/12. Lo leyó el sistema del recibido')
  assert.equal(m.tonoRespuesta('cancela'), 'r')
})
test('no confirmó, vamos igual (2026-12-16)', () => {
  assert.equal(m.textoAsistencia(a({ invitados: 2, va_igual: 2, sin_respuesta: 0, decidido: true })), '2 sin confirmar, vamos igual')
  assert.equal(m.textoAsistencia(a({ invitados: 2, confirma: 1, va_igual: 1, sin_respuesta: 0, decidido: true })), '1 confirmó · 1 sin confirmar, vamos igual')
  assert.equal(m.textoAsistencia(a({ invitados: 1, va_igual: 1, sin_respuesta: 0, decidido: true })), 'No confirmó, vamos igual')
  assert.equal(m.textoAsistencia(a({ invitados: 3, va_igual: 1, sin_respuesta: 2 })), '0 de 3 confirmaron · 1 sin confirmar, vamos igual · 2 sin respuesta')
  const r = { estado: 'va_igual', medio: 'otro', fecha: '2026-12-16', nota: 'La reunión sigue en pie', origen: 'manual', texto: 'No confirmó, vamos igual', medio_texto: 'Otro medio', por_nombre: 'Edison' }
  assert.equal(m.detalleRespuesta(r), 'No confirmó, vamos igual. La reunión sigue en pie. Lo anotó Edison')
})
