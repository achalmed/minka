/**
 * La línea que cuenta cómo le fue al buscador de «Vinculada a» (2026-12-09, Edison, señalando ese campo del Nuevo
 * evento: «igual este buscador no es eficiente, mejoremos su capacidad de búsqueda por favor»). Qillqasqa dice en
 * cada resultado cómo lo halló (`modo`) y con qué otras formas buscó (`tambien`); aquí solo se redacta la línea.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { avisaLaBusqueda, notaDeBusqueda } from '../src/componentes/tareas/calendario.ts'

test('la búsqueda exacta y sin formas añadidas no dice nada', () => {
  assert.equal(notaDeBusqueda({ modo: 'exacta' }, 'minedu'), '')
  assert.equal(avisaLaBusqueda({ modo: 'exacta' }), false)
})

test('dice con qué otras formas se buscó', () => {
  assert.equal(notaDeBusqueda({ modo: 'exacta', tambien: ['ministerio de educacion'] }, 'MINEDU'),
    'También se buscó «ministerio de educacion».')
})

test('avisa cuando tuvo que aflojar o buscar por parecido', () => {
  assert.match(notaDeBusqueda({ modo: 'aproximada' }, 'minedu invitacion'), /^Ninguno tiene todo lo buscado/)
  assert.equal(notaDeBusqueda({ modo: 'parecida' }, ' manrrique '), 'Nada decía «manrrique»: esto se le parece.')
  assert.equal(avisaLaBusqueda({ modo: 'aproximada' }), true)
  assert.equal(avisaLaBusqueda({ modo: 'parecida' }), true)
})

test('con la lista vacía o un anfitrión viejo no inventa nada', () => {
  assert.equal(notaDeBusqueda(undefined, 'minedu'), '')
  assert.equal(notaDeBusqueda({}, 'minedu'), '')
  assert.equal(avisaLaBusqueda(undefined), false)
})
