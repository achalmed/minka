// El color de cada tipo de evento se lee sobre su pastel y sobre los fondos de la página (WCAG 1.4.3, ≥ 4,5:1), en las
// dos paletas (2026-11-13; qillqa/docs/plataforma/rediseno-macos.md §Todas las disciplinas). tipos.ts importa Tiqsi,
// que node --test no resuelve: los tonos se leen del archivo como texto. Correr desde web/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const fuente = readFileSync(new URL('../src/componentes/tareas/tipos.ts', import.meta.url), 'utf8')

function tabla(nombre: string): Record<string, string> {
  const m = fuente.match(new RegExp(`const ${nombre}: Record<string, string> = \\{([^}]*)\\}`))
  assert.ok(m, `no encuentro ${nombre}`)
  return Object.fromEntries([...m[1].matchAll(/(\w+): '(#[0-9A-Fa-f]{6})'/g)].map((x) => [x[1], x[2]]))
}

const lineal = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const luz = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => lineal(parseInt(h.slice(i, i + 2), 16) / 255))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contraste = (a: string, b: string) => {
  const [x, y] = [luz(a), luz(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

// fondo y superficie de qillqa/frontend/src/paleta.ts (clara y oscura).
const CASOS: [string, string, string, string[]][] = [
  ['clara', 'COLOR_TIPO_CLARO', 'FONDO_TIPO_CLARO', ['#F5F5F7', '#FFFFFF']],
  ['oscura', 'COLOR_TIPO_OSCURO', 'FONDO_TIPO_OSCURO', ['#1E1E20', '#2A2A2D']],
]

test('WCAG 1.4.3: el tono de cada tipo de evento da ≥ 4,5:1 sobre su pastel y sobre la página', () => {
  for (const [modo, colores, fondos, pagina] of CASOS) {
    const C = tabla(colores), F = tabla(fondos)
    assert.ok(Object.keys(C).length >= 7, `${modo}: faltan tipos`)
    for (const [tipo, color] of Object.entries(C)) {
      for (const f of [F[tipo], ...pagina]) {
        const c = contraste(color, f)
        assert.ok(c >= 4.5, `${modo} · ${tipo} (${color}) sobre ${f}: ${c.toFixed(2)}:1`)
      }
    }
  }
})
