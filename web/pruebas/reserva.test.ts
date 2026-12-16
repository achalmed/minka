// Lo reservado y lo que se confirma (2026-12-15): confirmar no publica; se pregunta, y solo publica si se acepta.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const leer = (f: string) => readFileSync(new URL(`../src/componentes/tareas/${f}`, import.meta.url), 'utf8')

test('toda confirmación de la web ofrece publicar lo reservado', () => {
  for (const f of ['AccionesSolicitud.tsx', 'AccionesActividad.tsx', 'BotonAgendaDocumento.tsx', 'DialogoEvento.tsx']) {
    assert.match(leer(f), /await ofrecerPublicar\(/, f)
  }
})
test('la ruta que publica se llama desde un solo sitio', () => {
  for (const f of ['InterruptorReserva.tsx', 'DialogoEvento.tsx', 'TarjetaEvento.tsx']) assert.doesNotMatch(leer(f), /\/privado`/, f)
  assert.match(leer('reserva.ts'), /\/privado`/)
})
