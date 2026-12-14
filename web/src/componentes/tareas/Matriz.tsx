/**
 * MATRIZ DE EISENHOWER (Edison 2026-10-08: «agregar la matriz de Eisenhower en agenda y tareas;
 * con solo llenar una tarea debe ir ordenándose sola en el calendario, en la matriz, en el
 * tablero…, similar a Super Productivity»).
 *
 * Nadie ordena aquí a mano: cada tarea cae en su cuadrante por su PLAZO (urgente = vence en 2
 * días o menos, o prioridad «urgente») y su IMPORTANCIA (marcada, o prioridad alta). Las tareas
 * que el sistema crea solo (recibidos, encargos, pasos del trámite) también llegan aquí.
 * Arrastrar una tarjeta a otro cuadrante (o elegirlo en su «⋮ Mover a…», que es lo que se hace con el dedo:
 * en el celular no se arrastra) cambia su importancia o su prioridad; el plazo no se toca (si vence pronto,
 * sigue siendo urgente y se avisa).
 *
 * Cómo se ve (2026-10-22, Edison: «que sus tarjetas sean similares a las del tablero; la barra horizontal colorida se
 * ve fea»): cada cuadrante es una columna como las del tablero (fondo tenue, punto de color, título y conteo), sin
 * franja arriba; sus tarjetas, las mismas del tablero (blancas, redondeadas, con plazo, responsable e iniciales).
 * 2026-11-09 (Edison: «que se vea completa en una pantalla»): en el escritorio los cuatro cuadrantes caben en la ventana y
 * cada uno se desplaza por su cuenta; en el celular van uno debajo de otro. Lo escrito a mano va primero.
 * 2026-11-24: las tarjetas son las de la Agenda (`FichaTarea.tsx`, la misma del Tablero) y tocarlas abre la tarjeta rápida.
 */
import { Fragment, useMemo, useState, type DragEvent } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api, PALETA, avisar, Cuenta, Desplazable, useAltoHastaAbajo } from '@qillqa/tiqsi'
import { avisarCambio, mensajeError } from './datos'
import { avisoBreve, usePunteroFino } from './apoyo'
import FichaTarea from './FichaTarea'
import { colorCuadrante, nombreCuadrante } from './coloresTarea'
import { cambioPara, ordenMatriz } from './organizar'
import { isoDia } from './calendario'
import { RotuloGrupo } from './OpcionesVista'
import { disponer, type VistaTareas } from './vistaTareas'
import { CUADRANTES, cuadranteDe, type Cuadrante, type Tarea } from './tipos'

export default function Matriz({ tareas, vista, alAbrir, soloLectura, alCambiarLocal }: {
  tareas: Tarea[]
  /** En qué orden y en qué grupos van las tarjetas de cada cuadrante. */
  vista: VistaTareas
  alAbrir: (t: Tarea) => void
  soloLectura: boolean
  alCambiarLocal: (id: number, cambio: Partial<Tarea>) => void
}) {
  const [sobre, setSobre] = useState<Cuadrante | null>(null)
  // La tarjeta que viaja (2026-12-13): deja su hueco y los demás cuadrantes se ofrecen, como en el Tablero.
  const [arrastrada, setArrastrada] = useState<Tarea | null>(null)
  const terminar = () => { setArrastrada(null); setSobre(null) }
  const ancha = useMediaQuery(useTheme().breakpoints.up('md'))
  const { ref, alto } = useAltoHastaAbajo(ancha)
  const abiertas = useMemo(() => tareas.filter((t) => t.estado !== 'hecha' && t.estado !== 'cancelada'), [tareas])
  const por = useMemo(() => {
    const m: Record<Cuadrante, Tarea[]> = { hacer: [], planificar: [], delegar: [], despues: [] }
    for (const t of abiertas) m[t.cuadrante ?? cuadranteDe(t)].push(t)
    return m
  }, [abiertas])

  // Arrastrar solo con ratón o panel táctil (con el dedo, «⋮ Mover a…»; la pulsación larga de Android no arrastra).
  const fino = usePunteroFino()
  const arrastrable = !soloLectura && fino

  // Un solo camino para soltar y para «Mover a…»: cambia importancia o prioridad; el plazo no se toca.
  const mover = async (t: Tarea, destino: Cuadrante) => {
    if ((t.cuadrante ?? cuadranteDe(t)) === destino) return
    const cambio = cambioPara(t, destino)
    const queda = cuadranteDe({ ...t, ...cambio })
    alCambiarLocal(t.id, { ...cambio, cuadrante: queda })
    try {
      await api(`/api/tareas/${t.id}`, { method: 'PATCH', body: JSON.stringify(cambio) })
      if (queda !== destino) void avisar('Vence en menos de dos días: sigue siendo urgente. Cambie su plazo para moverla ahí.')
      else {
        // Se deshace desde el aviso: los mismos datos, con el valor de antes.
        const atras = { importante: Boolean(t.importante), prioridad: t.prioridad }
        avisoBreve(`${nombreCuadrante(queda)}.`, {
          etiqueta: 'Deshacer',
          alHacer: () => {
            alCambiarLocal(t.id, { ...atras, cuadrante: t.cuadrante ?? cuadranteDe(t) })
            void api(`/api/tareas/${t.id}`, { method: 'PATCH', body: JSON.stringify(atras) })
              .then(() => avisoBreve('Deshecho.'), () => avisoBreve('No se pudo deshacer.'))
              .then(avisarCambio)
          },
        })
      }
    } catch (err) {
      alCambiarLocal(t.id, t)
      void avisar(mensajeError(err))
    }
    avisarCambio()
  }

  const soltar = (e: DragEvent, destino: Cuadrante) => {
    e.preventDefault()
    terminar()
    const t = abiertas.find((x) => x.id === Number(e.dataTransfer.getData('text/x-tarea')))
    if (t) void mover(t, destino)
  }

  return (
    <Box
      ref={ref}
      sx={{
        display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, gap: 1.5,
        ...(ancha ? { height: `max(520px, calc(${alto} - 24px))`, gridTemplateRows: 'repeat(2, minmax(0, 1fr))', pb: 1 } : {}),
      }}
    >
      {CUADRANTES.map((c) => (
        <Box
          key={c.clave}
          onDragOver={(e) => { if (arrastrable) { e.preventDefault(); if (sobre !== c.clave) setSobre(c.clave) } }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre((s) => (s === c.clave ? null : s)) }}
          onDrop={(e) => soltar(e, c.clave)}
          sx={{
            display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, borderRadius: { xs: '20px', sm: '24px' }, overflow: 'hidden', border: '1px solid',
            borderStyle: arrastrada && sobre !== c.clave && (arrastrada.cuadrante ?? cuadranteDe(arrastrada)) !== c.clave ? 'dashed' : 'solid',
            borderColor: sobre === c.clave || (arrastrada && (arrastrada.cuadrante ?? cuadranteDe(arrastrada)) !== c.clave) ? PALETA.bordeFuerte : 'divider',
            bgcolor: sobre === c.clave ? PALETA.velo : `color-mix(in srgb, ${PALETA.superficieTenue} 74%, transparent)`,
            transition: 'border-color .15s, background-color .15s',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, pt: 1.5, pb: 1, flexShrink: 0 }}>
            <Box component="span" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: colorCuadrante(c.clave), flexShrink: 0 }} />
            <Typography sx={{ fontWeight: 700, fontSize: 14 }}>{c.titulo}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ flex: 1, minWidth: 0 }} noWrap>{c.ayuda}</Typography>
            <Typography sx={{ fontSize: 12, color: 'text.secondary', fontWeight: 600 }}><Cuenta n={por[c.clave].length} /></Typography>
          </Box>
          {/* Escritorio: cada cuadrante se desplaza por su cuenta; celular: crece y se desplaza la página. */}
          <Desplazable sx={{ flex: 1, minHeight: 0 }} sxContenido={{ display: 'grid', gap: 1, px: 1.25, pb: 1.5, minHeight: { md: '100%' }, alignContent: 'start' }}>
            {por[c.clave].length === 0 && <Typography variant="caption" color="text.disabled" sx={{ px: 0.75, py: 1 }}>Nada aquí.</Typography>}
            {disponer(por[c.clave], vista, ordenMatriz, isoDia(new Date())).map((g) => (
              <Fragment key={g.clave}>
                {g.titulo && <RotuloGrupo titulo={g.titulo} n={g.tareas.length} />}
                {g.tareas.map((t, i) => (
                  <FichaTarea
                    key={t.id} t={t} orden={i} arrastrable={arrastrable} alAbrir={() => alAbrir(t)}
                    arrastrada={arrastrada?.id === t.id} alSoltar={terminar}
                    alArrastrar={(e) => { e.dataTransfer.setData('text/x-tarea', String(t.id)); e.dataTransfer.effectAllowed = 'move'; window.setTimeout(() => setArrastrada(t), 0) }}
                    destinos={soloLectura ? [] : CUADRANTES.filter((x) => x.clave !== c.clave).map((x) => ({ clave: x.clave, nombre: x.titulo, color: colorCuadrante(x.clave), alElegir: () => void mover(t, x.clave) }))}
                  />
                ))}
              </Fragment>
            ))}
          </Desplazable>
        </Box>
      ))}
    </Box>
  )
}
