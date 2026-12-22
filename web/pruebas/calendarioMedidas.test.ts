// La rejilla que cede ante el texto (2026-12-21, calendarioMedidas.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { envolver, escalaElastica, unirNumeros } from '../src/componentes/tareas/calendarioMedidas.ts'

const medir = (t: string) => t.length   // cada letra mide 1

test('la escala: sin bloques apretados, cada hora mide lo mismo', () => {
  const y = escalaElastica([{ ini: 540, fin: 600, alto: 40 }], 8, 20, 56)
  assert.equal(y(8 * 60), 0)
  assert.equal(y(9 * 60 + 30), 84)
  assert.equal(y(20 * 60), 12 * 56)
})

test('la escala: el bloque que no cabe estira solo sus horas, y todos caben', () => {
  const bloques = [
    { ini: 540, fin: 600, alto: 120 },
    { ini: 540, fin: 720, alto: 100 },          // lo largo ya cabe gracias a lo breve
    { ini: 630, fin: 645, alto: 90 },           // un cuarto de hora
    { ini: 1020, fin: 1080, alto: 50 },
  ]
  const y = escalaElastica(bloques, 8, 20, 56)
  for (const b of bloques) assert.ok(y(b.fin) - y(b.ini) >= b.alto - 0.001, JSON.stringify(b))
  assert.ok(Math.abs(y(600) - y(540) - 120) < 0.001)
  assert.equal(y(9 * 60) - y(8 * 60), 56)
  assert.ok(Math.abs(y(18 * 60) - y(17 * 60) - 56) < 0.001)
  let antes = -1
  for (let m = 480; m <= 1200; m += 5) { assert.ok(y(m) > antes); antes = y(m) }
})

test('envolver: todas las palabras, en orden y sin puntos suspensivos', () => {
  const t = 'Reunión con el Gobierno Regional y la DREA'
  const l = envolver(t, 12, medir)
  assert.equal(l.join(' '), t)
  assert.ok(l.every((x) => x.length <= 12))
  assert.deepEqual(envolver('', 12, medir), [])
})

test('envolver: una palabra más ancha que la línea se parte por guion o barra, o por dentro', () => {
  assert.deepEqual(envolver('050-2026/COMITÉ-UNIFICADO', 12, medir), ['050-2026/', 'COMITÉ-', 'UNIFICADO'])
  assert.deepEqual(envolver('ver abcdefghijklmn y ya', 6, medir), ['ver', 'abcdef', 'ghijkl', 'mn y', 'ya'])
})

test('un número no se separa de lo que nombra', () => {
  assert.deepEqual(envolver(unirNumeros('Oficio N° 0282'), 9, medir), ['Oficio', 'N°\u00a00282'])
  assert.equal(unirNumeros('Hospital (PL 14754), Oficio N.º 050-2026'), 'Hospital (PL\u00a014754), Oficio N.º\u00a0050-2026')
  assert.equal(unirNumeros('PLAN 2026'), 'PLAN 2026')
})
