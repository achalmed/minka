import assert from 'node:assert/strict'
import { test } from 'node:test'
import { comoVa, cuantoFalta, diaCorto, faseActual, loQueSigue, mesDe, periodo, porFase, porMes, porProceso, porSistema, porVenir, proximoDe, punto, renglones, rutaDeFecha, sitio, textoCorto, textoMarca, ventana, type CicloGestion, type FechaGestion } from '../src/componentes/tareas/gestionPublica.ts'

const HOY = '2026-12-21'
const fecha = (clave: string, hasta: string, x: Partial<FechaGestion> = {}): FechaGestion =>
  ({ clave, nombre: clave, hasta, desde: null, responsable: '', alcance: [], certeza: 'norma', fuente: '', nota: '', principal: true, ajustada: false, proceso: '', ...x })
const fase = (clave: string, desde: string, hasta: string) => ({ clave, nombre: clave, desde, hasta, detalle: '', certeza: 'norma' as const })
const ciclo = (x: Partial<CicloGestion>): CicloGestion => ({ clave: 'c', sistema: 'presupuesto', nombre: 'C', resumen: '', desde: '2027-02-09', hasta: '2028-12-31', fases: [], fechas: [], ...x })
const P28 = ciclo({ clave: 'presupuesto-2028', fases: [fase('Programación', '2027-02-09', '2027-05-31'), fase('Formulación', '2027-06-01', '2027-08-30')],
  fechas: [fecha('ingresos', '2027-02-17', { desde: '2027-02-09' }), fecha('menor', '2027-03-10', { principal: false, alcance: ['local'] }), fecha('proyecto', '2027-08-30')] })

test('la ventana son doce meses enteros que suman el cien por ciento', () => {
  const v = ventana(mesDe(HOY))
  assert.deepEqual([v.desde, v.hasta, v.meses.length], ['2026-12-01', '2027-11-30', 12])
  assert.ok(Math.abs(v.meses.reduce((s, m) => s + m.ancho, 0) - 100) < 1e-9)
  assert.deepEqual([mesDe(HOY, 1), mesDe(HOY, -12), mesDe('2027-01-31', 1)], ['2027-01-01', '2025-12-01', '2027-02-01'])
})

test('una fase que sigue fuera de la ventana se corta en su borde', () => {
  const v = ventana('2026-12-01')
  const s = sitio(v, '2026-06-15', '2026-12-31')!
  assert.deepEqual([s.inicio, s.cortaAntes, s.cortaDespues], [0, true, false])
  assert.equal(sitio(v, '2026-01-01', '2026-11-30'), null)
  assert.equal(sitio(v, '2027-11-30', '2028-01-01')!.cortaDespues, true)
  assert.equal(punto(v, '2028-01-01'), null)
  assert.ok(punto(v, HOY)! > 5 && punto(v, HOY)! < 6)
})

test('las fechas se dicen cortas y sin repetir el mes ni el año', () => {
  assert.equal(periodo('2027-02-09', '2027-02-17'), '9 al 17 feb 2027')
  assert.equal(periodo('2027-02-23', '2027-03-06'), '23 feb al 6 mar 2027')
  assert.equal(periodo('2026-12-04', '2027-01-08'), '4 dic 2026 al 8 ene 2027')
  assert.equal(periodo(null, '2027-09-29'), '29 set 2027')
  assert.deepEqual([diaCorto('2026-12-31', HOY), diaCorto('2027-02-09', HOY)], ['31 dic', '9 feb 2027'])
  assert.deepEqual(['2026-12-21', '2026-12-22', '2026-12-31', '2027-08-30', '2026-12-16'].map((d) => cuantoFalta(HOY, d)), ['hoy', 'mañana', 'en 10 días', 'en 8 meses', 'hace 5 días'])
})

test('un ciclo dice en qué va', () => {
  assert.equal(comoVa(P28, HOY), 'Empieza el 9 feb 2027')
  assert.equal(comoVa(P28, '2027-03-01'), 'Programación, hasta el 31 may')
  assert.equal(faseActual(P28, HOY), null)
  assert.equal(comoVa(ciclo({ fases: [fase('A', '2026-01-01', '2026-02-01'), fase('Cartera', '2027-01-01', '2027-02-01')] }), HOY), 'Sigue cartera el 1 ene 2027')
  assert.equal(comoVa(ciclo({ fechas: [fecha('x', '2027-01-30')] }), HOY), 'Lo próximo, el 30 ene 2027')
  assert.equal(comoVa(ciclo({ hasta: '2026-12-10', fases: [fase('A', '2026-01-01', '2026-12-10')] }), HOY), 'Terminó el 10 dic')
})

test('la lista filtra por nivel sin perder lo que es de todos', () => {
  const g = { ciclos: [P28], sistemas: [{ clave: 'presupuesto', nombre: 'Presupuesto público', por_entidad: false }, { clave: 'control', nombre: 'Control', por_entidad: false }] }
  const claves = (f: Parameters<typeof porVenir>[3], hasta = '2027-12-31') => porVenir(g, HOY, hasta, f).map((x) => x.fecha.clave)
  assert.deepEqual(claves({ nivel: '', sistema: '', todas: false }), ['ingresos', 'proyecto'])
  assert.deepEqual(claves({ nivel: 'local', sistema: '', todas: true }), ['ingresos', 'menor', 'proyecto'])
  assert.deepEqual(claves({ nivel: 'regional', sistema: '', todas: true }), ['ingresos', 'proyecto'])
  assert.deepEqual(claves({ nivel: '', sistema: 'control', todas: true }), [])
  assert.deepEqual(claves({ nivel: '', sistema: '', todas: true }, '2027-02-10'), ['ingresos'])
  assert.deepEqual(porMes(porVenir(g, HOY, '2027-12-31', { nivel: '', sistema: '', todas: true })).map((m) => m.rotulo), ['febrero de 2027', 'marzo de 2027', 'agosto de 2027'])
  assert.deepEqual(porSistema(g, ventana('2026-12-01')).map((s) => s.clave), ['presupuesto'])
  assert.deepEqual(porSistema(g, ventana('2025-12-01')), [])
})

test('las fechas se reparten en su fase y las demás quedan aparte', () => {
  const c = { ...P28, fechas: [...P28.fechas, fecha('suelta', '2028-01-31')] }
  assert.deepEqual(porFase(c).map((x) => [x.fase?.clave ?? null, x.fechas.map((f) => f.clave)]), [['Programación', ['ingresos', 'menor']], ['Formulación', ['proyecto']], [null, ['suelta']]])
})

test('una marca del calendario dice si abre o cierra y lleva a su ciclo', () => {
  assert.equal(textoMarca({ marca: 'empieza', nombre: 'Registro de ingresos' }), 'Empieza: registro de ingresos')
  assert.equal(textoMarca({ marca: '', nombre: 'Aprobación del PIA' }), 'Aprobación del PIA')
  assert.deepEqual([textoCorto({ marca: 'cierra', corto: 'Ingresos 2028' }), textoCorto({ marca: 'cierra', corto: 'POI multianual' })], ['Cierra: ingresos 2028', 'Cierra: POI multianual'])
  assert.deepEqual(['Sello Municipal', 'Beca 18: postulación', 'Audiencia pública municipal'].map((corto) => textoCorto({ marca: 'cierra', corto })), ['Cierra: Sello Municipal', 'Cierra: Beca 18, postulación', 'Cierra: audiencia pública municipal'])
  assert.equal(rutaDeFecha({ ciclo: 'presupuesto-2028', clave: 'presupuesto-2028.proyecto' }), '/gestion-publica?ciclo=presupuesto-2028&fecha=presupuesto-2028.proyecto')
})

const MINEDU = ciclo({ clave: 'minedu', sistema: 'ministerios', nombre: 'Educación', fechas: [
  fecha('clases', '2027-03-08', { proceso: 'Año escolar', nombre: 'Inicio de clases' }), fecha('beca', '2027-02-25', { proceso: 'Beca 18', nombre: 'Beca 18-2027: postulación, primer momento', corto: 'Postulación', desde: '2027-01-07', alcance: ['nacional'] }),
  fecha('fin', '2027-12-17', { proceso: 'Año escolar', nombre: 'Fin de clases', principal: false }), fecha('ayer', '2026-12-20', { proceso: 'Beca 18' })] })

test('una entidad dice lo que sigue, por proceso y sin lo que ya pasó', () => {
  assert.deepEqual(loQueSigue(MINEDU, HOY).map((f) => f.clave), ['beca', 'clases', 'fin'])
  assert.equal(proximoDe(MINEDU, HOY), '7 ene 2027: Postulación')
  assert.equal(proximoDe(MINEDU, '2027-02-01'), 'Hasta el 25 feb: Postulación')
  assert.equal(proximoDe(MINEDU, '2028-01-01'), 'Sin fechas por venir')
  // «Durante el primer trimestre» no empieza nada el 1 de enero: cuenta su cierre.
  const ventanaLegal = ciclo({ fechas: [fecha('cine', '2027-03-31', { desde: '2027-01-01', abre: false }), fecha('feria', '2027-04-20', { desde: '2027-02-10' })] })
  assert.equal(proximoDe(ventanaLegal, HOY), '10 feb 2027: feria')
  assert.equal(proximoDe(ventanaLegal, '2027-02-11'), 'Hasta el 31 mar: cine')
  assert.deepEqual(porProceso(loQueSigue(MINEDU, HOY)).map((x) => [x.proceso, x.fechas.map((f) => f.clave)]), [['Beca 18', ['beca']], ['Año escolar', ['clases', 'fin']]])
})

test('los periodos que se cruzan van en renglones distintos', () => {
  const r = renglones([fecha('a', '2027-03-31', { desde: '2027-01-01' }), fecha('b', '2027-02-10', { desde: '2027-02-01' }), fecha('c', '2027-05-01', { desde: '2027-04-01' })])
  assert.deepEqual(r.map((x) => x.map((f) => f.clave)), [['a', 'c'], ['b']])
})

test('los carriles de las entidades van aparte y se filtran por su clave', () => {
  const g = { ciclos: [P28, MINEDU], sistemas: [{ clave: 'presupuesto', nombre: 'Presupuesto público', por_entidad: false }, { clave: 'ministerios', nombre: 'Ministerios', por_entidad: true }] }
  assert.deepEqual(porSistema(g, ventana('2026-12-01')).map((s) => s.clave), ['presupuesto'])
  assert.deepEqual(porSistema(g, ventana('2026-12-01'), true).map((s) => s.clave), ['ministerios'])
  assert.deepEqual(porVenir(g, HOY, '2027-12-31', { nivel: '', sistema: 'minedu', todas: true }).map((x) => x.fecha.clave), ['beca', 'clases', 'fin'])
  assert.deepEqual(porVenir(g, HOY, '2027-12-31', { nivel: '', sistema: 'ministerios', todas: false }).map((x) => x.fecha.clave), ['beca', 'clases'])
})
