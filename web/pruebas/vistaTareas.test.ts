// Cómo se ve el Tablero y la Matriz: filtrar, ordenar y agrupar; y qué reunión deja de verse (2026-11-24).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agrupar, disponer, etiquetasDe, filtrarVista, filtrosPuestos, gruposDe, ordenar, ordenesDe, tramoDe, VISTA_OMISION, vistaDe, yaPaso } from '../src/componentes/tareas/vistaTareas.ts'
import type { Tarea } from '../src/componentes/tareas/tipos.ts'

const HOY = '2026-11-24'
const t = (id: number, mas: Partial<Tarea> = {}): Tarea => ({
  id, titulo: `T${id}`, descripcion: '', estado: 'por_hacer', prioridad: 'normal', responsable_id: 1, responsable: 'Ana', vence_en: null,
  vence_fecha: null, vence_hora: null, con_hora: false, vencida: false, lista_id: null, lista: '', lista_color: '', orden: id, etiquetas: [],
  checklist: [], plantilla: '', entregable: '', entregable_texto: '', vinculos: [], origen: 'qillqa', version: 1, creado_por: 1,
  creado_por_nombre: 'Ana', creado_en: `2026-11-0${id}T10:00:00-05:00`, cerrada_en: null, clase: 'interna', cuadrante: 'despues', ...mas,
})
const plazo = (d: string) => ({ vence_fecha: d, vence_en: `${d}T10:00:00-05:00` })
const foro = t(1, { ...plazo('2026-10-23'), pasada: true, actividad: true, clase: 'externa' })
const deHoy = t(2, { ...plazo(HOY), pasada: true, actividad: true, clase: 'externa' })
const atrasada = t(3, { ...plazo('2026-11-18'), vencida: true, cuadrante: 'delegar', etiquetas: ['trámite'], responsable: 'Zoe' })
const proxima = t(4, { ...plazo('2026-11-30'), cuadrante: 'hacer', responsable: '' })
const suelta = t(5, { titulo: 'Firmar y subir el firmado de Oficio N°0251-2026 · Agua', origen: 'automatica', automatica: true })
const todas = [foro, deHoy, atrasada, proxima, suelta]
const ids = (ts: Tarea[]) => ts.map((x) => x.id)

test('una reunión de días atrás ya no se ve; la de hoy y lo vencido, sí', () => {
  assert.ok(yaPaso(foro, HOY) && !yaPaso(deHoy, HOY) && !yaPaso(atrasada, HOY) && !yaPaso({ ...foro, estado: 'hecha' }, HOY))
  assert.deepEqual(ids(filtrarVista(todas, VISTA_OMISION, HOY)), [2, 3, 4, 5])
  assert.deepEqual(ids(filtrarVista(todas, VISTA_OMISION, HOY, true)), [1, 2, 3, 4, 5])          // al mirar octubre, o buscarla
  assert.deepEqual(ids(filtrarVista(todas, { ...VISTA_OMISION, plazo: 'pasadas' }, HOY)), [1])   // o al pedirla
  assert.deepEqual(todas.map((x) => tramoDe(x, HOY)), ['pasadas', 'hoy', 'vencidas', 'proximas', 'sin_fecha'])
})
test('los filtros', () => {
  assert.deepEqual(ids(filtrarVista(todas, { ...VISTA_OMISION, plazo: 'vencidas' }, HOY)), [3])
  assert.deepEqual(ids(filtrarVista(todas, { ...VISTA_OMISION, prioridad: 'hacer' }, HOY)), [4])
  assert.deepEqual(ids(filtrarVista(todas, { ...VISTA_OMISION, etiqueta: 'trámite' }, HOY)), [3])
  assert.deepEqual(filtrosPuestos({ ...VISTA_OMISION, plazo: 'vencidas', etiqueta: 'x' }).map((f) => f.texto), ['Vencidas', '#x'])
  assert.deepEqual(etiquetasDe(todas), ['trámite'])
})
test('el orden, y los empates en el orden de la vista', () => {
  const propio = (ts: Tarea[]) => [...ts].sort((a, b) => b.id - a.id)
  assert.deepEqual(ids(ordenar(todas, 'propio', propio)), [5, 4, 3, 2, 1])
  assert.deepEqual(ids(ordenar(todas, 'plazo', propio)), [1, 3, 2, 4, 5])
  assert.deepEqual(ids(ordenar(todas, 'prioridad', propio)), [4, 3, 5, 2, 1])
  assert.deepEqual(ids(ordenar(todas, 'responsable', propio)), [5, 2, 1, 3, 4])   // sin responsable, al final
  assert.deepEqual(ids(ordenar(todas, 'antiguas', propio)), [1, 2, 3, 4, 5])
})
test('los grupos: cada tarea en uno solo, sin grupos vacíos', () => {
  for (const g of [...gruposDe('tablero'), ...gruposDe('matriz')]) {
    assert.deepEqual(agrupar(todas, g, HOY).flatMap((x) => ids(x.tareas)).sort(), [1, 2, 3, 4, 5], g)
    assert.ok(agrupar(todas, g, HOY).every((x) => x.tareas.length), g)
  }
  assert.deepEqual(agrupar(todas, 'tipo', HOY).map((g) => [g.titulo, ids(g.tareas)]), [['Reuniones y eventos', [1, 2]], ['Tareas', [3, 4, 5]]])
  assert.deepEqual(agrupar(todas, 'plazo', HOY).map((g) => g.titulo), ['Vencidas', 'Hoy', 'Próximas', 'Sin fecha', 'Ya pasaron'])
  assert.deepEqual(agrupar(todas, 'responsable', HOY).map((g) => g.titulo), ['Ana', 'Zoe', 'Sin responsable'])
  assert.deepEqual(agrupar(todas, 'tramite', HOY).map((g) => g.titulo), ['Fuera del trámite', 'Firmar y subir el firmado'])
  assert.deepEqual(agrupar([], 'ninguno', HOY), [])
  assert.deepEqual(disponer(todas, VISTA_OMISION, (x) => [...x], HOY).map((g) => g.titulo), [''])
})
test('lo guardado se sanea: lo que la vista no ofrece vuelve a lo normal', () => {
  assert.deepEqual(vistaDe({ orden: 'prioridad', grupo: 'prioridad', prioridad: 'hacer', plazo: 'raro', etiqueta: 3 }, 'matriz'), VISTA_OMISION)
  assert.equal(vistaDe({ grupo: 'prioridad' }, 'tablero').grupo, 'prioridad')
  assert.deepEqual(vistaDe(null, 'tablero'), VISTA_OMISION)
  assert.ok(!ordenesDe('matriz').includes('prioridad') && !gruposDe('tablero').includes('estado'))
})
