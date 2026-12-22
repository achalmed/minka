/**
 * LA LÍNEA DE TIEMPO DE LOS CICLOS (2026-12-21): doce meses a lo ancho y un carril por ciclo del Estado (el presupuesto de un año,
 * las inversiones de un trienio…), con sus fases en barras y sus fechas principales en puntos. Un tono por situación, no por
 * sistema: lo pasado se apaga, lo que corre va teñido, lo que viene va en papel, y lo estimado lleva el borde punteado.
 * En el celular no caben doce meses: cada ciclo es una fila con su recorrido entero en una barra partida por fases.
 * Con `entidades`, un carril por ministerio, organismo o nivel de gobierno: sus procesos se cruzan, así que cada periodo va en el
 * renglón que quedó libre y los vencimientos, en puntos al pie (lleno, el principal; hueco, los demás).
 */
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { alpha, useTheme } from '@mui/material/styles'
import { FICHA } from '@qillqa/tiqsi'
import { breve, comoVa, cuantoFalta, diasHasta, periodo, porSistema, proximoDe, punto, renglones, sitio, tiempoDe, type CicloGestion, type FechaGestion, type GestionPublica, type Ventana } from './gestionPublica'

const COLUMNA = 276
const QUIETO = '@media (prefers-reduced-motion: reduce)'

/** El aspecto de una fase según su tiempo y su certeza. */
function useAspecto() {
  const t = useTheme()
  const acento = t.palette.primary.main
  const tinta = t.palette.text.primary
  const oscuro = t.palette.mode === 'dark'
  // `hecho`: qué parte del tramo visible ya pasó; en la fase que corre va más teñida y su borde cae en el día de hoy.
  return (tiempo: 'pasada' | 'actual' | 'futura', estimada: boolean, hecho: number) => ({
    border: '1px solid',
    borderStyle: estimada ? 'dashed' : 'solid',
    ...(tiempo === 'actual' ? { bgcolor: 'background.paper', backgroundImage: `linear-gradient(90deg, ${alpha(acento, oscuro ? 0.42 : 0.2)} ${hecho}%, ${alpha(acento, oscuro ? 0.16 : 0.06)} ${hecho}%)`, borderColor: alpha(acento, 0.6), color: 'text.primary', fontWeight: 600 }
      : tiempo === 'pasada' ? { bgcolor: alpha(tinta, 0.05), borderColor: 'transparent', color: 'text.disabled' }
        : { bgcolor: 'background.paper', borderColor: alpha(tinta, estimada ? 0.42 : 0.24), color: 'text.secondary' }),
  })
}

export default function LineaCiclos({ g, v, estrecha, entidades = false, alAbrir }: { g: GestionPublica; v: Ventana; estrecha: boolean; entidades?: boolean; alAbrir: (c: CicloGestion, fecha?: string) => void }) {
  const aspecto = useAspecto()
  const grupos = porSistema(g, v, entidades)
  const enQueVa = entidades ? proximoDe : comoVa
  const hoy = punto(v, g.hoy)

  if (estrecha) {
    return (
      <Box sx={{ display: 'grid', gap: 1.5 }}>
        {grupos.map((s) => (
          <Box key={s.clave} component="section" aria-label={s.nombre} sx={{ ...FICHA, borderRadius: '16px', overflow: 'hidden', pb: 0.5 }}>
            <Typography component="h3" sx={{ m: 0, px: 2, pt: 1.5, pb: 0.5, fontSize: 13, color: 'text.secondary' }}>{s.nombre}</Typography>
            {s.ciclos.map((c) => <FilaCiclo key={c.clave} c={c} hoy={g.hoy} texto={enQueVa(c, g.hoy)} alAbrir={() => alAbrir(c)} />)}
          </Box>
        ))}
      </Box>
    )
  }

  return (
    <Box sx={{ position: 'relative' }}>
      {/* Los meses, y sus líneas hasta el pie: detrás de los carriles. */}
      <Box aria-hidden sx={{ position: 'absolute', top: 0, bottom: 0, left: COLUMNA, right: 0, pointerEvents: 'none' }}>
        {v.meses.map((m, i) => (
          <Box key={m.iso} sx={{ position: 'absolute', top: i === 0 || m.rotulo === 'ene' ? 0 : 22, bottom: 0, left: `${m.inicio}%`, borderLeft: '1px solid', borderColor: 'divider' }} />
        ))}
      </Box>
      <Box sx={{ position: 'relative', height: 44, ml: `${COLUMNA}px` }}>
        {v.meses.map((m, i) => (
          <Box key={m.iso} sx={{ position: 'absolute', left: `${m.inicio}%`, width: `${m.ancho}%`, pl: 0.75, top: 0 }}>
            <Typography sx={{ fontSize: 12, fontWeight: 600, lineHeight: '20px', height: 20, whiteSpace: 'nowrap' }}>{i === 0 || m.rotulo === 'ene' ? m.anio : ''}</Typography>
            <Typography sx={{ fontSize: 12, lineHeight: '20px', color: 'text.secondary' }}>{m.rotulo}</Typography>
          </Box>
        ))}
      </Box>
      {/* Hoy, por detrás de las barras: no tacha sus nombres. */}
      {hoy != null && (
        <Box aria-hidden sx={{ position: 'absolute', top: 24, bottom: 0, left: COLUMNA, right: 0, pointerEvents: 'none' }}>
          <Box sx={{ position: 'absolute', top: 0, bottom: 0, left: `${hoy}%`, borderLeft: '1.5px solid', borderColor: 'primary.main' }}>
            <Box sx={{ position: 'absolute', top: -2, left: '-0.75px', transform: 'translateX(-50%)', px: 0.75, borderRadius: 999, bgcolor: 'primary.main', color: 'primary.contrastText', fontSize: 11, fontWeight: 600, lineHeight: '17px' }}>Hoy</Box>
          </Box>
        </Box>
      )}
      {grupos.map((s) => (
        <Box key={s.clave} component="section" aria-label={s.nombre} sx={{ position: 'relative', borderTop: '1px solid', borderColor: 'divider', py: 0.75 }}>
          <Typography component="h3" sx={{ m: 0, pl: 2.5, pt: 0.25, fontSize: 12, lineHeight: '18px', color: 'text.secondary', width: COLUMNA }}>{s.nombre}</Typography>
          {s.ciclos.map((c) => (
            <Box key={c.clave} sx={{ display: 'grid', gridTemplateColumns: `${COLUMNA}px minmax(0, 1fr)`, alignItems: 'stretch', '&:hover .nombre-ciclo': { textDecoration: 'underline' } }}>
              <ButtonBase onClick={() => alAbrir(c)} sx={{ display: 'block', textAlign: 'left', pl: 2.5, pr: 1.5, py: 0.5, borderRadius: '10px', minWidth: 0 }}>
                <Typography className="nombre-ciclo" sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3 }}>{c.nombre}</Typography>
                <Typography sx={{ fontSize: 12, lineHeight: 1.35, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{enQueVa(c, g.hoy)}</Typography>
              </ButtonBase>
              {entidades ? <CarrilEntidad c={c} v={v} hoy={g.hoy} hoyEn={hoy} aspecto={aspecto} alAbrir={(fecha) => alAbrir(c, fecha)} /> : <Box onClick={() => alAbrir(c)} sx={{ position: 'relative', height: 46, cursor: 'pointer', overflow: 'hidden' }}>
                {c.fases.map((f) => {
                  const x = sitio(v, f.desde, f.hasta)
                  if (!x) return null
                  const tiempo = tiempoDe(g.hoy, f.desde, f.hasta)
                  return (
                    <Tooltip key={f.clave} disableInteractive title={<>{f.nombre}<br />{periodo(f.desde, f.hasta)}{f.certeza === 'estimada' ? ' (estimada)' : ''}</>}>
                      <Box sx={{ position: 'absolute', top: 7, height: 24, left: `calc(${x.inicio}% + 1px)`, width: `calc(${x.ancho}% - 2px)`, px: 0.75, boxSizing: 'border-box', containerType: 'inline-size',
                        borderRadius: `${x.cortaAntes ? 0 : 7}px ${x.cortaDespues ? 0 : 7}px ${x.cortaDespues ? 0 : 7}px ${x.cortaAntes ? 0 : 7}px`,
                        fontSize: 12, lineHeight: '22px', overflow: 'hidden', whiteSpace: 'nowrap', ...aspecto(tiempo, f.certeza === 'estimada', hoy == null ? 0 : Math.round(((hoy - x.inicio) / x.ancho) * 100)), ...(x.cortaAntes ? { borderLeftWidth: 0 } : {}), ...(x.cortaDespues ? { borderRightWidth: 0 } : {}) }}>
                        {/* El nombre solo si se lee: una barra angosta no lleva media palabra. */}
                        <Box component="span" sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', [`@container (max-width: ${Math.min(130, Math.round(f.nombre.length * 5.2))}px)`]: { visibility: 'hidden' } }}>{f.nombre}</Box>
                      </Box>
                    </Tooltip>
                  )
                })}
                {c.fechas.filter((f) => f.principal).map((f) => {
                  const p = punto(v, f.hasta)
                  if (p == null) return null
                  const paso = f.hasta < g.hoy
                  return (
                    <Tooltip key={f.clave} disableInteractive title={<>{f.nombre}<br />{periodo(f.desde, f.hasta)}{paso ? '' : `, ${cuantoFalta(g.hoy, f.hasta)}`}</>}>
                      <Box component="button" type="button" aria-label={`${f.nombre}, ${periodo(f.desde, f.hasta)}`} onClick={(ev) => { ev.stopPropagation(); alAbrir(c, f.clave) }}
                        sx={{ position: 'absolute', left: `${p}%`, top: c.fases.length ? 29 : 11, width: 18, height: 18, ml: '-9px', p: 0, border: 0, bgcolor: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center',
                          '&::before': { content: '""', width: 7, height: 7, borderRadius: '50%', bgcolor: paso ? 'text.disabled' : 'text.primary', transition: 'transform .15s' },
                          '&:hover::before, &:focus-visible::before': { transform: 'scale(1.6)' }, [QUIETO]: { '&::before': { transition: 'none' } } }} />
                    </Tooltip>
                  )
                })}
              </Box>}
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  )
}

/** El carril de una entidad: sus periodos en renglones y sus vencimientos en puntos; los del mismo día, en uno solo. */
function CarrilEntidad({ c, v, hoy, hoyEn, aspecto, alAbrir }: { c: CicloGestion; v: Ventana; hoy: string; hoyEn: number | null; aspecto: ReturnType<typeof useAspecto>; alAbrir: (fecha?: string) => void }) {
  const visibles = c.fechas.filter((f) => sitio(v, f.desde ?? f.hasta, f.hasta))
  const filas = renglones(visibles.filter((f) => f.desde && diasHasta(f.desde, f.hasta) >= 6))
  const enBarra = new Set(filas.flat().map((f) => f.clave))
  const dias = new Map<string, FechaGestion[]>()
  for (const f of visibles) if (!enBarra.has(f.clave)) dias.set(f.hasta, [...(dias.get(f.hasta) ?? []), f])
  const pie = 7 + filas.length * 24
  return (
    <Box onClick={() => alAbrir()} sx={{ position: 'relative', minHeight: Math.max(46, pie + (dias.size ? 20 : 4)), cursor: 'pointer', overflow: 'hidden' }}>
      {filas.flatMap((fila, i) => fila.map((f) => {
        const x = sitio(v, f.desde!, f.hasta)!
        const tiempo = tiempoDe(hoy, f.desde!, f.hasta)
        return (
          <Tooltip key={f.clave} disableInteractive title={<>{f.nombre}<br />{periodo(f.desde, f.hasta)}{f.certeza === 'estimada' ? ' (estimada)' : ''}</>}>
            <Box component="button" type="button" aria-label={`${f.nombre}, ${periodo(f.desde, f.hasta)}`} onClick={(ev) => { ev.stopPropagation(); alAbrir(f.clave) }}
              sx={{ position: 'absolute', top: 7 + i * 24, height: 20, left: `calc(${x.inicio}% + 1px)`, width: `max(8px, calc(${x.ancho}% - 2px))`, px: 0.75, py: 0, boxSizing: 'border-box', containerType: 'inline-size', cursor: 'pointer', font: 'inherit', textAlign: 'left',
                borderRadius: '6px', fontSize: 12, lineHeight: '18px', overflow: 'hidden', whiteSpace: 'nowrap',
                ...aspecto(tiempo, f.certeza === 'estimada', hoyEn == null ? 0 : Math.round(((hoyEn - x.inicio) / x.ancho) * 100)), ...(x.cortaAntes ? { borderLeftWidth: 0 } : {}), ...(x.cortaDespues ? { borderRightWidth: 0 } : {}) }}>
              <Box component="span" sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', [`@container (max-width: ${Math.min(120, Math.round(breve(f).length * 5.2))}px)`]: { visibility: 'hidden' } }}>{breve(f)}</Box>
            </Box>
          </Tooltip>
        )
      }))}
      {[...dias].map(([dia, fs]) => {
        const p = punto(v, dia)
        if (p == null) return null
        const lleno = fs.some((f) => f.principal)
        const color = dia < hoy ? 'text.disabled' : 'text.primary'
        return (
          <Tooltip key={dia} disableInteractive title={<>{fs.map((f) => <Box key={f.clave}>{f.nombre}</Box>)}{periodo(null, dia)}{dia < hoy ? '' : `, ${cuantoFalta(hoy, dia)}`}</>}>
            <Box component="button" type="button" aria-label={`${fs.map((f) => f.nombre).join('; ')}, ${periodo(null, dia)}`} onClick={(ev) => { ev.stopPropagation(); alAbrir(fs[0].clave) }}
              sx={{ position: 'absolute', left: `${p}%`, top: filas.length ? pie - 1 : 14, width: 18, height: 18, ml: '-9px', p: 0, border: 0, bgcolor: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center',
                '&::before': { content: '""', boxSizing: 'border-box', width: 8, height: 8, borderRadius: '50%', border: '1.5px solid', borderColor: color, bgcolor: lleno ? color : 'background.paper', transition: 'transform .15s' },
                '&:hover::before, &:focus-visible::before': { transform: 'scale(1.6)' }, [QUIETO]: { '&::before': { transition: 'none' } } }} />
          </Tooltip>
        )
      })}
    </Box>
  )
}

/** Un ciclo en una fila: su nombre, en qué va y su recorrido entero, con lo avanzado teñido. */
export function FilaCiclo({ c, hoy, texto = comoVa(c, hoy), alAbrir }: { c: CicloGestion; hoy: string; texto?: string; alAbrir: () => void }) {
  return (
    <ButtonBase onClick={alAbrir} sx={{ width: '100%', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center', gap: 1, textAlign: 'left', px: 2, py: 1.1, '&:hover': { bgcolor: 'action.hover' } }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3 }}>{c.nombre}</Typography>
        <Typography sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.4 }}>{texto}</Typography>
        {c.fases.length > 0 && <Recorrido c={c} hoy={hoy} sx={{ mt: 0.75 }} />}
      </Box>
      <ChevronRightIcon sx={{ fontSize: 20, color: 'text.disabled' }} />
    </ButtonBase>
  )
}

/** El recorrido de un ciclo en una barra fina, partida por fases según lo que dura cada una; lo avanzado, en el acento. */
export function Recorrido({ c, hoy, alto = 6, sx }: { c: CicloGestion; hoy: string; alto?: number; sx?: object }) {
  return (
    <Box aria-hidden sx={{ display: 'flex', gap: '3px', ...sx }}>
      {c.fases.map((f) => {
        const total = diasHasta(f.desde, f.hasta) + 1
        const hecho = Math.min(1, Math.max(0, (diasHasta(f.desde, hoy) + 1) / total))
        return (
          <Box key={f.clave} sx={{ flex: `${Math.max(total, 12)} 1 0`, minWidth: 6, height: alto, borderRadius: alto, bgcolor: 'action.selected', overflow: 'hidden' }}>
            <Box sx={{ width: `${hecho * 100}%`, height: '100%', bgcolor: hecho >= 1 ? 'text.disabled' : 'primary.main' }} />
          </Box>
        )
      })}
    </Box>
  )
}
