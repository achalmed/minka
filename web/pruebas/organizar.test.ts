// Pruebas de cómo se ordena Tareas y Agenda (2026-10-18): clase del tablero, «Mis tareas» y la
// línea de autoría de un evento. Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  contarClases, esPrioritaria, filtrarClase, gruposPendientes, lineaAutoria, ordenColumna, resumenMias, resumenPlazos, separarTramite, textoCruces, tituloCorto,
} from '../src/componentes/tareas/organizar.ts'
import type { Tarea } from '../src/componentes/tareas/tipos.ts'

const t = (id: number, cambios: Partial<Tarea> = {}): Tarea => ({
  id, titulo: `T${id}`, descripcion: '', estado: 'por_hacer', prioridad: 'normal', responsable_id: 1, responsable: 'Ana',
  vence_en: null, vence_fecha: null, vence_hora: null, con_hora: false, vencida: false, lista_id: null, lista: '', lista_color: '',
  orden: id, etiquetas: [], checklist: [], plantilla: '', entregable: '', entregable_texto: '', vinculos: [], origen: 'qillqa',
  version: 1, creado_por: 1, creado_por_nombre: 'Ana', creado_en: null, cerrada_en: null, clase: 'interna', ...cambios,
})

test('el tablero filtra por clase y deja las automáticas al final', () => {
  const ts = [t(1, { origen: 'automatica', orden: 0 }), t(2, { clase: 'externa', orden: 5 }), t(3, { orden: 9 })]
  assert.deepEqual(filtrarClase(ts, 'externa').map((x) => x.id), [2])
  assert.deepEqual(filtrarClase(ts, 'todas').map((x) => x.id), [1, 2, 3])
  assert.deepEqual(contarClases(ts), { todas: 3, interna: 2, externa: 1 })
  // La automática tiene el orden más bajo, pero va después de las escritas a mano.
  assert.deepEqual(ordenColumna(ts).map((x) => x.id), [2, 3, 1])
})

test('«Mis tareas»: grupos por plazo, lo prioritario primero, y las cuentas', () => {
  const hoy = '2026-10-18'
  const ts = [
    t(1, { vencida: true, vence_fecha: '2026-10-15' }),
    t(2, { vence_fecha: hoy }),
    t(3, { vence_fecha: hoy, prioridad: 'urgente' }),
    t(4, { vence_fecha: '2026-11-02' }),
    t(5),
    t(6, { estado: 'hecha', cerrada_en: '2026-10-17T10:00:00-05:00' }),
    t(7, { importante: true }),
    t(8, { vence_fecha: '2026-10-25' }),
    t(12, { vence_fecha: '2026-10-20', vence_hora: '15:00' }),
    t(13, { vence_fecha: '2026-10-20', vence_hora: '09:00' }),
  ]
  const g = gruposPendientes(ts, hoy)
  assert.deepEqual(g.map((x) => x.titulo), ['Vencidas', 'Hoy', 'Próximos 7 días', 'Después', 'Sin fecha'])
  assert.deepEqual(g[1].tareas.map((x) => x.id), [3, 2])
  // Con fecha, lo que vence antes va primero, y la hora desempata; el séptimo día todavía es de la semana.
  assert.deepEqual(g[2].tareas.map((x) => x.id), [13, 12, 8])
  assert.deepEqual(g[3].tareas.map((x) => x.id), [4])
  assert.deepEqual(g[4].tareas.map((x) => x.id), [7, 5])
  assert.deepEqual(resumenMias(ts), { pendientes: 9, prioritarias: 2, hechas: 1 })
  assert.deepEqual(resumenPlazos(ts, hoy), { pendientes: 9, vencidas: 1, hoy: 2 })
  assert.equal(esPrioritaria(t(9, { prioridad: 'alta' })), true)
  // Una automática nace importante: solo es prioritaria si además apremia.
  assert.equal(esPrioritaria(t(10, { origen: 'automatica', importante: true, cuadrante: 'planificar' })), false)
  assert.equal(esPrioritaria(t(11, { origen: 'automatica', importante: true, cuadrante: 'hacer' })), true)
})

test('la línea de autoría de un evento', () => {
  const base = { creado_por: 1, creado_por_nombre: 'Ana', actualizado_por: 1, actualizado_por_nombre: 'Ana', origen: 'qillqa', version: 1 }
  assert.equal(lineaAutoria(base), 'Creada por Ana')
  assert.equal(lineaAutoria({ ...base, version: 3 }), 'Creada por Ana')
  assert.equal(lineaAutoria({ ...base, version: 2, actualizado_por: 4, actualizado_por_nombre: 'Luis' }), 'Creada por Ana · editada por Luis')
  assert.equal(lineaAutoria({ ...base, origen: 'detectado', creado_por: null, creado_por_nombre: '', actualizado_por: 4, actualizado_por_nombre: 'Luis', version: 2 }),
    'Detectada en un documento · editada por Luis')
  assert.equal(lineaAutoria({ ...base, creado_por: null, creado_por_nombre: '', actualizado_por: null, actualizado_por_nombre: '' }), '')
})

test('las tareas del trámite se leen cortas y se agrupan por paso', () => {
  assert.deepEqual(tituloCorto('Registrar en el STD Oficio N°0156-2026-2027-ABC-CD/CRP · Evaluación urgente de riesgos'), { paso: 'Registrar en el STD', documento: 'Oficio N° 0156', asunto: 'Evaluación urgente de riesgos' })
  assert.deepEqual(tituloCorto('Subir el cargo de recepción de Oficio S/N-2026-2027-ABC-CD/CRP · Prueba'), { paso: 'Subir el cargo de recepción', documento: 'Oficio S/N', asunto: 'Prueba' })
  assert.deepEqual(tituloCorto('Llamar a la UGEL'), { paso: '', documento: '', asunto: 'Llamar a la UGEL' })
  const ts = [
    t(1, { origen: 'automatica', titulo: 'Registrar en el STD Oficio N°0001-2026 · A' }),
    t(2, { origen: 'automatica', titulo: 'Firmar y subir el firmado de Oficio N°0002-2026 · B' }),
    t(3, { titulo: 'Llamar a la UGEL' }),
    t(4, { origen: 'automatica', titulo: 'Agendar: invitación' }),
  ]
  const { propias, tramite } = separarTramite(ts)
  assert.deepEqual(propias.map((x) => x.id), [3, 4])
  assert.deepEqual(tramite.map((g) => [g.paso, g.tareas.length]), [['Firmar y subir el firmado', 1], ['Registrar en el STD', 1]])
  assert.equal(textoCruces(0), '')
  assert.equal(textoCruces(1), '1 cruce de horario')
  assert.equal(textoCruces(4), '4 cruces de horario')
})

// --- 2026-11-09: a mano o automáticas, lo nuevo arriba y la ficha en el idioma de la matriz ---------------------------

test('a mano son las que entran por una persona; el campo del servidor manda', async () => {
  const { esAutomatica, filtrarProcedencia, contarProcedencias } = await import('../src/componentes/tareas/organizar.ts')
  const ts = [t(1), t(2, { origen: 'inteligencia' }), t(3, { origen: 'automatica' }), t(4, { origen: 'pegado' }), t(5, { origen: 'regla', automatica: false })]
  assert.deepEqual(filtrarProcedencia(ts, 'manuales').map((x) => x.id), [1, 4, 5])
  assert.deepEqual(filtrarProcedencia(ts, 'automaticas').map((x) => x.id), [2, 3])
  assert.equal(filtrarProcedencia(ts, 'todas').length, 5)
  assert.deepEqual(contarProcedencias(ts), { manuales: 3, automaticas: 2, todas: 5 })
  assert.equal(esAutomatica({ origen: 'inteligencia' }), true)
})

test('una tarea nueva a mano queda arriba de su columna y antes que lo de Yachay', () => {
  const ts = [t(1, { origen: 'inteligencia', orden: 0 }), t(2, { orden: 3 }), t(7, { orden: -1 })]
  assert.deepEqual(ordenColumna(ts).map((x) => x.id), [7, 2, 1])
})

test('la matriz: a mano primero, luego por plazo y lo reciente antes', async () => {
  const { ordenMatriz } = await import('../src/componentes/tareas/organizar.ts')
  const ts = [t(1, { origen: 'automatica', vence_en: '2026-11-01' }), t(2, { vence_en: '2026-11-20' }), t(3), t(4)]
  assert.deepEqual(ordenMatriz(ts).map((x) => x.id), [2, 4, 3, 1])
})

test('la ficha elige un cuadrante y guarda importancia y urgencia', async () => {
  const { cuadranteElegido, valoresDeCuadrante, cambioPara } = await import('../src/componentes/tareas/organizar.ts')
  for (const c of ['hacer', 'planificar', 'delegar', 'despues'] as const) assert.equal(cuadranteElegido(valoresDeCuadrante(c)), c)
  assert.equal(cuadranteElegido({ prioridad: 'alta', importante: false }), 'planificar')
  assert.equal(cuadranteElegido({ prioridad: 'baja', importante: false }), 'despues')
  assert.deepEqual(cambioPara({ prioridad: 'normal', vence_en: null }, 'hacer'), { importante: true, prioridad: 'urgente' })
})

test('el título de una tarjeta: qué hay que hacer y, aparte, el asunto', async () => {
  const { partesTitulo } = await import('../src/componentes/tareas/organizar.ts')
  assert.deepEqual(partesTitulo('Enviar por mesa de partes Oficio N°0251-2026 · Solicita reunión · segunda vez'),
    { que: 'Enviar por mesa de partes Oficio N°0251-2026', asunto: 'Solicita reunión · segunda vez' })
  assert.deepEqual(partesTitulo('chaclacayo'), { que: 'chaclacayo', asunto: '' })
})

test('lo de la agenda se distingue de una tarea', async () => {
  const { esDeAgenda } = await import('../src/componentes/tareas/organizar.ts')
  assert.ok(esDeAgenda({ clase: 'externa' }))                        // «Asistir al foro…», «Reunión con…»
  assert.ok(!esDeAgenda({ clase: 'interna' }))                       // «Enviar por mesa de partes…»
  assert.ok(!esDeAgenda({ clase: 'externa', actividad: false }))     // «Enviar el acta», vinculada a la reunión
})
