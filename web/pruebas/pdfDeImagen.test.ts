// El PDF de una página con la imagen de la agenda (2026-12-21, pdfDeImagen.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pdfDeImagen } from '../src/componentes/tareas/pdfDeImagen.ts'

const latin = (b: Uint8Array) => Buffer.from(b).toString('latin1')

test('una página con la proporción de la imagen y el JPEG intacto', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0x00, 0x80, 0xff, 0xd9])
  const t = latin(pdfDeImagen(jpeg, 2000, 1000))
  assert.ok(t.startsWith('%PDF-1.4'))
  assert.match(t, /\/MediaBox \[0 0 1190\.56 595\.28\]/)
  assert.ok(t.includes(`/Length 6 >>\nstream\n${latin(jpeg)}\nendstream`))
  assert.ok(t.trimEnd().endsWith('%%EOF'))
})

test('la tabla de referencias apunta al inicio de cada objeto', () => {
  const t = latin(pdfDeImagen(new Uint8Array(500).fill(200), 300, 400))
  const xref = Number(/startxref\n(\d+)/.exec(t)![1])
  assert.ok(t.slice(xref).startsWith('xref\n0 6\n'))
  const filas = [...t.slice(xref).matchAll(/(\d{10}) 00000 n \n/g)]
  assert.equal(filas.length, 5)
  filas.forEach((f, i) => assert.ok(t.slice(Number(f[1])).startsWith(`${i + 1} 0 obj`)))
})

test('sin imagen no hay PDF', () => {
  assert.throws(() => pdfDeImagen(new Uint8Array(0), 10, 10))
  assert.throws(() => pdfDeImagen(new Uint8Array(3), 0, 10))
})
