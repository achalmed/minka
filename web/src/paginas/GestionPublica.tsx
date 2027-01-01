/**
 * GESTIÓN PÚBLICA (2026-12-21, Edison: «hay fechas importantes como la del proyecto de presupuesto anual, sus periodos, fechas y
 * fases; igual el ciclo de inversión de Invierte.pe y otros… que sea muy elegante su visualización»): los ciclos del Estado en
 * una línea de doce meses, lo que vence a continuación y, al tocar un ciclo, su recorrido fase por fase. «Por entidad» (Edison:
 * «fechas de cada ministerio, de cada organización autónoma, de municipios, de gobiernos regionales») pone un carril por cada una.
 *
 *   /gestion-publica                              la línea de tiempo y las fechas que vienen
 *   /gestion-publica?ver=entidades                la línea de tiempo, por ministerio, organismo y nivel de gobierno
 *   /gestion-publica?ciclo=presupuesto-2028       la ficha de un ciclo (con `&fecha=<clave>`, esa fecha a la vista)
 *
 * De arriba abajo: la franja del módulo; lo próximo, en tinta (cuántos días faltan y qué sigue); la línea de tiempo, y la lista de
 * fechas por mes con lo que se repite cada mes al lado. Nada de aquí avisa a nadie: ni Telegram, ni chat, ni campana.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Container from '@mui/material/Container'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import AddIcon from '@mui/icons-material/Add'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { api, avisoBreve, BarraModulo, Cuenta, entrada, FICHA, FranjaTitulo, Marco, PALETA, TINTA } from '@qillqa/tiqsi'
import { Segmentado } from '@qillqa/tiqsi/estilo'
import { DialogoAnadirFecha, DialogoEnAgenda, opcionesDe, type FechaPropia } from '../componentes/tareas/AjustesGestion'
import DialogoLegislatura from '../componentes/tareas/DialogoLegislatura'
import DialogoTarea from '../componentes/tareas/DialogoTarea'
import FichaCiclo, { type Correccion } from '../componentes/tareas/FichaCiclo'
import LineaCiclos from '../componentes/tareas/LineaCiclos'
import { mensajeError, useAlCambiar, useOpcionesTareas, viva } from '../componentes/tareas/datos'
import { AYUDA_CERTEZA, MES_LARGO, ROTULO_CERTEZA, cuantoFalta, hito, diasHasta, masDias, mesDe, periodo, porMes, porVenir, ventana, type Certeza, type CicloGestion, type FechaGestion, type FiltroGestion, type GestionPublica as Datos, type ModoCalendario } from '../componentes/tareas/gestionPublica'

const RUTA = '/api/agenda/gestion-publica'
const TODO: FiltroGestion = { nivel: '', sistema: '', todas: false }
const VELO_TINTA = 'rgba(127, 127, 127, .22)'
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

export default function GestionPublica() {
  const [consulta, setConsulta] = useSearchParams()
  const navegar = useNavigate()
  const ancho = useMediaQuery('(min-width:1000px)')
  const op = useOpcionesTareas()
  const soloLectura = op ? !op.puede_escribir : true
  const [g, setG] = useState<Datos | null>(null)
  const [error, setError] = useState('')
  const [corrido, setCorrido] = useState(0)
  const entidades = consulta.get('ver') === 'entidades'
  const [filtro, setFiltro] = useState<FiltroGestion>(TODO)
  const [mesesLista, setMesesLista] = useState(3)
  const [anadir, setAnadir] = useState(false)
  const [enAgenda, setEnAgenda] = useState(false)
  const [legislatura, setLegislatura] = useState(false)
  const [tarea, setTarea] = useState<{ titulo: string; vence_fecha: string; descripcion: string } | null>(null)

  const leer = useCallback(() => api<Datos>(RUTA, viva()).then((x) => { setG(x); setError('') }).catch((e) => setError(mensajeError(e))), [])
  useEffect(() => { void leer() }, [leer])
  useAlCambiar(useCallback(() => void leer(), [leer]))

  const escribir = useCallback(async (ruta: string, method: 'PUT' | 'POST' | 'DELETE', cuerpo?: object) => {
    setG(await api<Datos>(ruta, { method, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) }))
  }, [])
  const deFecha = (clave: string) => `${RUTA}/fechas/${encodeURIComponent(clave)}`

  const v = useMemo(() => (g ? ventana(mesDe(g.hoy, corrido)) : null), [g, corrido])
  const proximas = useMemo(() => (g ? porVenir(g, g.hoy, masDias(g.hoy, 400), TODO) : []), [g])
  const lista = useMemo(() => (g ? porVenir(g, g.hoy, masDias(mesDe(g.hoy, mesesLista), -1), filtro) : []), [g, filtro, mesesLista])
  const ciclo = g?.ciclos.find((c) => c.clave === consulta.get('ciclo')) ?? null

  const vista = entidades ? { ver: 'entidades' } : undefined
  const abrir = (c: CicloGestion, fecha?: string) => setConsulta({ ...vista, ciclo: c.clave, ...(fecha ? { fecha } : {}) })
  const cerrar = () => setConsulta({ ...vista }, { replace: true })
  const crearTarea = (f: FechaGestion, c: CicloGestion) => {
    const fuente = g?.fuentes[f.fuente]
    setTarea({ titulo: f.nombre, vence_fecha: f.hasta, descripcion: [`${c.nombre}: ${periodo(f.desde, f.hasta)}${f.certeza === 'estimada' ? ' (fecha estimada)' : ''}.`, f.nota, fuente?.cita].filter(Boolean).join('\n') })
  }

  const primera = proximas[0]
  const faltan = g && primera ? diasHasta(g.hoy, primera.fecha.hasta) : 0
  const [m1, m2] = v ? [v.meses[0], v.meses[v.meses.length - 1]] : []
  const tituloVentana = m1 && m2 ? `${mayuscula(MES_LARGO[Number(m1.iso.slice(5, 7)) - 1])} de ${m1.anio} a ${MES_LARGO[Number(m2.iso.slice(5, 7)) - 1]} de ${m2.anio}` : ''
  // La API entrega medio año atrás y dos adelante: la línea no se corre más allá.
  const tope = { atras: corrido <= -6, adelante: corrido >= 12 }

  const elegirVista = (
    <Segmentado valor={entidades ? 'entidades' : 'sistemas'} etiqueta="Cómo se ve la línea de tiempo" alElegir={(x) => setConsulta(x === 'entidades' ? { ver: 'entidades' } : {}, { replace: true })}
      opciones={[{ v: 'sistemas', t: 'Por sistema' }, { v: 'entidades', t: 'Por entidad' }]} />
  )

  return (
    <Marco modulo="tareas" titulo="Calendario del Estado" fondo={PALETA.fondo}>
      <Container maxWidth="xl" sx={{ py: { xs: 1.5, sm: 2.5 }, px: { xs: 1.5, sm: 3 } }}>
        <FranjaTitulo titulo="Calendario del Estado" nota="Los ciclos del Estado y los plazos de cada entidad" sx={{ mb: 1.5 }}>
          <BarraModulo alActualizar={leer} mb={0}
            principal={!soloLectura && g && <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAnadir(true)}>Añadir fecha</Button>}
            mas={[
              { etiqueta: 'Abrir la Agenda', icono: <CalendarMonthOutlinedIcon fontSize="small" />, alPulsar: () => navegar('/agenda') },
              !soloLectura && !!g && { etiqueta: 'Qué se ve en la Agenda', icono: <CalendarMonthOutlinedIcon fontSize="small" />, alPulsar: () => setEnAgenda(true) },
            ]} />
        </FranjaTitulo>
        {!g && !error && <LinearProgress />}
        {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}

        {g && v && (
          <>
            {/* LO PRÓXIMO, en tinta: cuántos días faltan, para qué, y las tres que siguen. */}
            {primera && (
              <Box component="section" aria-label="Lo próximo" sx={{ ...TINTA, mb: 1.5, p: { xs: 2, md: 3 }, display: 'grid', columnGap: 5, rowGap: 2, alignItems: 'center', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 5fr) minmax(0, 6fr)' }, ...entrada(1) }}>
                <ButtonBase onClick={() => abrir(primera.ciclo, primera.fecha.clave)} sx={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', columnGap: 2.5, alignItems: 'center', justifyContent: 'start', textAlign: 'left', color: 'inherit', borderRadius: '12px' }}>
                  <Box sx={{ textAlign: 'center', minWidth: 64 }}>
                    <Box sx={{ fontSize: { xs: 44, md: 60 }, fontWeight: 600, lineHeight: 1, letterSpacing: '-0.04em', fontVariantNumeric: 'tabular-nums' }}>{faltan > 0 ? <Cuenta n={faltan} /> : 'Hoy'}</Box>
                    {faltan > 0 && <Box sx={{ fontSize: 13, opacity: 0.72 }}>{faltan === 1 ? 'día' : 'días'}</Box>}
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontSize: { xs: 16, md: 18 }, fontWeight: 600, lineHeight: 1.3 }}>{primera.fecha.nombre}</Typography>
                    <Typography sx={{ mt: 0.5, fontSize: 13, opacity: 0.72 }}>{periodo(primera.fecha.desde, primera.fecha.hasta)}{primera.fecha.responsable ? ` · ${primera.fecha.responsable}` : ''}</Typography>
                  </Box>
                </ButtonBase>
                <Box sx={{ minWidth: 0 }}>
                  {proximas.slice(1, 4).map(({ fecha: f, ciclo: c }) => (
                    <ButtonBase key={f.clave} onClick={() => abrir(c, f.clave)} sx={{ width: '100%', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', columnGap: 2, alignItems: 'baseline', textAlign: 'left', color: 'inherit', px: 1, mx: -1, py: 0.75, borderRadius: '10px', '&:hover': { bgcolor: VELO_TINTA }, '@media (pointer: coarse)': { minHeight: 44 } }}>
                      <Box component="span" sx={{ fontSize: 14, lineHeight: 1.35 }}>{f.nombre}</Box>
                      <Box component="span" sx={{ fontSize: 13, opacity: 0.72, whiteSpace: 'nowrap' }}>{cuantoFalta(g.hoy, hito(f, g.hoy))}</Box>
                    </ButtonBase>
                  ))}
                </Box>
              </Box>
            )}

            {/* LA LÍNEA DE TIEMPO. En lo angosto, un ciclo por fila. */}
            {!ancho && <Box sx={{ mb: 1.5 }}>{elegirVista}</Box>}
            {ancho ? (
              <Box sx={{ ...FICHA, mb: 1.5, pr: 2.5, pt: 2, pb: 1, ...entrada(2) }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pl: 2.5, mb: 1.5 }}>
                  <Typography component="h2" sx={{ m: 0, flex: 1, fontSize: 16, fontWeight: 600 }}>{tituloVentana}</Typography>
                  <Box sx={{ mr: 1.5 }}>{elegirVista}</Box>
                  <IconButton size="small" aria-label="Tres meses antes" disabled={tope.atras} onClick={() => setCorrido(corrido - 3)}><ChevronLeftIcon /></IconButton>
                  <Button size="small" color="inherit" disabled={corrido === 0} onClick={() => setCorrido(0)}>Hoy</Button>
                  <IconButton size="small" aria-label="Tres meses después" disabled={tope.adelante} onClick={() => setCorrido(corrido + 3)}><ChevronRightIcon /></IconButton>
                </Box>
                <LineaCiclos g={g} v={v} estrecha={false} entidades={entidades} alAbrir={abrir} />
              </Box>
            ) : <Box sx={{ mb: 2 }}><LineaCiclos g={g} v={v} estrecha entidades={entidades} alAbrir={abrir} /></Box>}

            <Box sx={{ display: 'grid', gap: 1.5, alignItems: 'start', gridTemplateColumns: ancho ? 'minmax(0, 1fr) 340px' : 'minmax(0, 1fr)' }}>
              <Box component="section" aria-label="Fechas que vienen" sx={{ ...FICHA, p: { xs: 2, md: 2.5 }, ...entrada(3) }}>
                <Typography component="h2" sx={{ m: 0, fontSize: 16, fontWeight: 600 }}>Fechas que vienen</Typography>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.25, mt: 1.25 }}>
                  <Segmentado valor={filtro.nivel || 'todos'} etiqueta="Nivel de gobierno" alElegir={(n) => setFiltro({ ...filtro, nivel: n === 'todos' ? '' : n })}
                    opciones={[{ v: 'todos', t: 'Todos' }, { v: 'nacional', t: 'Nacional' }, { v: 'regional', t: 'Regional' }, { v: 'local', t: 'Local' }]} />
                  <Segmentado valor={filtro.todas ? 'todas' : 'principales'} etiqueta="Cuáles" alElegir={(x) => setFiltro({ ...filtro, todas: x === 'todas' })}
                    opciones={[{ v: 'principales', t: 'Principales' }, { v: 'todas', t: 'Todas' }]} />
                  <TextField select size="small" value={filtro.sistema} onChange={(e) => setFiltro({ ...filtro, sistema: e.target.value })} SelectProps={{ displayEmpty: true, MenuProps: { PaperProps: { sx: { maxHeight: 460 } } } }} inputProps={{ 'aria-label': 'Sistema o entidad' }} sx={{ minWidth: 190, maxWidth: { sm: 320 }, flex: { xs: '1 1 100%', sm: '0 1 auto' } }}>
                    <MenuItem value="">Todos los sistemas y entidades</MenuItem>
                    {opcionesDe(g)}
                  </TextField>
                </Box>
                {lista.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>Nada vence en estos meses con esos filtros.</Typography>}
                {porMes(lista).map((m) => (
                  <Box key={m.mes} sx={{ mt: 2.25 }}>
                    <Typography component="h3" sx={{ m: 0, mb: 0.5, fontSize: 13, color: 'text.secondary' }}>{mayuscula(m.rotulo)}</Typography>
                    {m.filas.map(({ fecha: f, ciclo: c }) => (
                      <ButtonBase key={f.clave} onClick={() => abrir(c, f.clave)} sx={{ width: '100%', display: 'grid', gridTemplateColumns: { xs: '40px minmax(0, 1fr)', sm: '40px minmax(0, 1fr) auto' }, columnGap: 1.5, alignItems: 'start', textAlign: 'left', borderTop: '1px solid', borderColor: 'divider', py: 1, '&:hover': { bgcolor: 'action.hover' } }}>
                        <Box component="span" sx={{ fontSize: 20, fontWeight: 600, lineHeight: 1.15, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{Number(f.hasta.slice(8))}</Box>
                        <Box component="span" sx={{ minWidth: 0 }}>
                          <Box component="span" sx={{ display: 'block', fontSize: 14, lineHeight: 1.4, fontWeight: f.principal && filtro.todas ? 600 : 400 }}>{f.nombre}</Box>
                          <Box component="span" sx={{ display: 'block', fontSize: 12.5, lineHeight: 1.45, color: 'text.secondary' }}>
                            {[c.nombre, f.desde ? `desde el ${periodo(null, f.desde)}` : '', f.certeza === 'estimada' ? 'estimada' : f.certeza === 'propia' ? 'puesta a mano' : ''].filter(Boolean).join(' · ')}
                            <Box component="span" sx={{ display: { sm: 'none' }, whiteSpace: 'nowrap' }}> · {cuantoFalta(g.hoy, f.hasta)}</Box>
                          </Box>
                        </Box>
                        <Box component="span" sx={{ display: { xs: 'none', sm: 'block' }, fontSize: 13, lineHeight: 1.5, color: 'text.secondary', whiteSpace: 'nowrap' }}>{cuantoFalta(g.hoy, f.hasta)}</Box>
                      </ButtonBase>
                    ))}
                  </Box>
                ))}
                {mesesLista < 24 && <Button size="small" sx={{ mt: 1.5, ml: -0.5 }} onClick={() => setMesesLista(mesesLista + (mesesLista < 6 ? 3 : 6))}>Ver más meses</Button>}
              </Box>

              <Box sx={{ display: 'grid', gap: 1.5 }}>
                <Box component="section" aria-label="Cada mes" sx={{ ...FICHA, p: { xs: 2, md: 2.5 }, ...entrada(4) }}>
                  <Typography component="h2" sx={{ m: 0, mb: 0.75, fontSize: 16, fontWeight: 600 }}>Cada mes</Typography>
                  {g.mensuales.map((x) => (
                    <Box key={x.nombre} sx={{ py: 0.9, borderTop: '1px solid', borderColor: 'divider' }}>
                      <Typography sx={{ fontSize: 14, lineHeight: 1.4 }}>{x.nombre}</Typography>
                      <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
                        {x.cuando}{g.fuentes[x.fuente]?.url && <> · <Link href={g.fuentes[x.fuente].url} target="_blank" rel="noreferrer" color="inherit">fuente</Link></>}
                      </Typography>
                    </Box>
                  ))}
                </Box>
                <Box component="section" aria-label="Qué tan firme es cada fecha" sx={{ px: { xs: 2, md: 2.5 }, py: 1, ...entrada(5) }}>
                  {(['oficial', 'norma', 'estimada', 'propia'] as Certeza[]).map((c) => (
                    <Typography key={c} sx={{ fontSize: 12.5, lineHeight: 1.45, color: 'text.secondary', mb: 0.75 }}>
                      <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{ROTULO_CERTEZA[c]}.</Box> {AYUDA_CERTEZA[c]}
                    </Typography>
                  ))}
                </Box>
              </Box>
            </Box>

            <FichaCiclo g={g} ciclo={ciclo} fecha={consulta.get('fecha')} soloLectura={soloLectura} alCerrar={cerrar} alCrearTarea={crearTarea} alLegislatura={() => setLegislatura(true)}
              alCorregir={(clave, c: Correccion) => escribir(deFecha(clave), 'PUT', c)}
              alOcultar={async (clave) => { await escribir(deFecha(clave), 'PUT', { oculta: true }); avisoBreve('Fecha oculta.', { etiqueta: 'Deshacer', alHacer: () => void escribir(deFecha(clave), 'DELETE') }) }}
              alRestaurar={(clave) => escribir(deFecha(clave), 'DELETE')} />
            <DialogoAnadirFecha abierto={anadir} g={g} alCerrar={() => setAnadir(false)} alGuardar={(f: FechaPropia) => escribir(`${RUTA}/fechas`, 'POST', f)} />
            <DialogoEnAgenda abierto={enAgenda} g={g} alCerrar={() => setEnAgenda(false)} alModo={(m: ModoCalendario) => escribir(RUTA, 'PUT', { en_calendario: m })} alRestaurar={(clave) => escribir(deFecha(clave), 'DELETE')} />
            <DialogoLegislatura abierto={legislatura} soloLectura={soloLectura} alCerrar={() => setLegislatura(false)} />
            <DialogoTarea abierto={!!tarea} inicial={tarea ?? undefined} alCerrar={() => setTarea(null)} />
          </>
        )}
      </Container>
    </Marco>
  )
}
