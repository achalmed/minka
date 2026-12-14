/**
 * TABLERO por estado (al modo de Trello): Por hacer · En curso · En espera · Hecha.
 * Se arrastra una tarjeta a otra columna (o encima de otra tarjeta para ordenarla);
 * en el celular las columnas se deslizan de lado y cada tarjeta tiene «Mover a…»,
 * porque arrastrar con el dedo en una lista que se desplaza es torpe. Las canceladas
 * no ocupan columna (se ven en la lista con «Hechas»).
 * 2026-10-18 («que no se vea saturado»): en cada columna van primero las que escribió una
 * persona y después, atenuadas, las automáticas del trámite; con las externas a la vista, una
 * primera columna «Por confirmar» trae las solicitudes de reunión (eventos sin confirmar).
 * 2026-11-09 (la secretaria: «solo se mueve si se suelta arriba»; «al bajar desaparecen los encabezados»): cada columna
 * ocupa el alto de la ventana y se desplaza por su cuenta (el `Desplazable` común de Tiqsi), con su encabezado fijo
 * arriba; toda la columna, a cualquier altura, recibe la tarjeta. Soltarla en una columna la deja arriba.
 * 2026-11-13 (un día solo con el celular: «horrible»): se arrastra solo con puntero fino; con el dedo, «⋮ Mover a…». Al
 * llegar al final de una columna el dedo sigue desplazando la página, y lo que decían los globos va escrito en la tarjeta.
 * 2026-11-24: las tarjetas son las de la Agenda, con el color de su prioridad (`FichaTarea.tsx`, la misma de la Matriz), y
 * tocarlas abre la tarjeta rápida; las solicitudes, la de la Agenda.
 * 2026-12-13 (Edison, con tableros de ejemplo a la vista; el mismo gesto del tablero de la Mesa de Partes): mientras se
 * arrastra, la tarjeta va un poco inclinada y deja su hueco punteado, las columnas a las que puede ir se marcan con borde
 * punteado y la que está bajo el cursor se llena; al soltar (y al mover con «⋮»), el aviso de abajo trae «Deshacer».
 */
import { Fragment, useState, type DragEvent, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import ButtonBase from '@mui/material/ButtonBase'
import EventOutlinedIcon from '@mui/icons-material/EventOutlined'
import { api, PALETA, avisar, Cuenta, Desplazable, useAltoHastaAbajo } from '@qillqa/tiqsi'
import { avisoBreve, DEJAR_PASAR_DESPLAZAMIENTO, usePunteroFino } from './apoyo'
import { hueco } from './Calendario'
import FichaTarea from './FichaTarea'
import { tituloAgenda } from './rotuloAgenda'
import { avisarCambio, mensajeError } from './datos'
import { horaDe, isoDia } from './calendario'
import { ordenColumna } from './organizar'
import { RotuloGrupo } from './OpcionesVista'
import { disponer, type VistaTareas } from './vistaTareas'
import { ESTADOS_TAREA, NOMBRE_ESTADO, type EventoAgenda, type EstadoTarea, type Tarea } from './tipos'

const COLUMNAS = ESTADOS_TAREA.filter((e) => e.clave !== 'cancelada')

/** Una solicitud de reunión en la columna «Por confirmar»: como en el calendario, hueca y con su etiqueta. */
function TarjetaSolicitud({ e, alAbrir }: { e: EventoAgenda; alAbrir: () => void }) {
  const dia = new Date(e.inicio).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' })
  return (
    <ButtonBase onClick={alAbrir} title={e.titulo} sx={{ display: 'block', width: '100%', textAlign: 'left', px: 1.5, py: 1.25, borderRadius: '16px', ...hueco(), '&:hover': { boxShadow: PALETA.sombra } }}>
      <Typography sx={{ fontSize: 13, fontWeight: 600, lineHeight: 1.35, overflowWrap: 'anywhere' }}>{tituloAgenda(e.titulo)}</Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5, fontSize: 12, fontWeight: 600, color: e.pasado ? PALETA.error : 'text.secondary' }}>
        <EventOutlinedIcon sx={{ fontSize: 13 }} />{dia}{e.todo_el_dia ? '' : ` · ${horaDe(e.inicio)}`}
      </Box>
    </ButtonBase>
  )
}

/** Una columna: su encabezado fijo arriba y sus tarjetas, que se desplazan por su cuenta. Toda ella recibe lo que se
 *  suelta (los manejadores van en la caja entera, que llena el alto del tablero). */
function Columna({ color, nombre, n, ayuda, estado = 'reposo', children, ...zona }: {
  /** `destino`: se está arrastrando una tarjeta que puede venir aquí; `sobre`: la tiene encima. */
  color: string; nombre: string; n: number; ayuda?: string; estado?: 'reposo' | 'destino' | 'sobre'; children: ReactNode
  onDragOver?: (e: DragEvent) => void; onDragLeave?: (e: DragEvent) => void; onDrop?: (e: DragEvent) => void
}) {
  return (
    <Box
      {...zona}
      data-columna={nombre}
      sx={{
        scrollSnapAlign: 'start', display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%',
        bgcolor: estado === 'sobre' ? PALETA.velo : `color-mix(in srgb, ${PALETA.superficieTenue} 74%, transparent)`, borderRadius: '16px',
        border: '1px solid', borderStyle: estado === 'destino' ? 'dashed' : 'solid', borderColor: estado === 'reposo' ? 'divider' : PALETA.bordeFuerte,
        transition: 'background-color 120ms, border-color 120ms',
      }}
    >
      <Box sx={{ px: 2, pt: 1.5, pb: 1, flexShrink: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />
          <Typography sx={{ fontWeight: 600, fontSize: 14 }} noWrap>{nombre}</Typography>
          <Box sx={{ flex: 1 }} /><Typography sx={{ fontSize: 13, fontWeight: 600, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}><Cuenta n={n} /></Typography>
        </Box>
        {ayuda && <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.25, lineHeight: 1.35 }}>{ayuda}</Typography>}
      </Box>
      {/* En el celular, al llegar al final de la columna el dedo sigue moviendo la página (no queda atrapado). */}
      <Desplazable sx={{ flex: 1, minHeight: 0, ...DEJAR_PASAR_DESPLAZAMIENTO }} sxContenido={{ display: 'grid', gap: 1, px: 1, pb: 1.25, minHeight: '100%', alignContent: 'start' }}>
        {children}
      </Desplazable>
    </Box>
  )
}

export default function Tablero({ tareas, vista, alAbrir, soloLectura, alCambiarLocal, solicitudes, alAbrirEvento }: {
  tareas: Tarea[]
  /** En qué orden y en qué grupos van las tarjetas de cada columna. */
  vista: VistaTareas
  alAbrir: (t: Tarea) => void
  soloLectura: boolean
  /** Actualización optimista: la página cambia su lista antes de que responda el servidor. */
  alCambiarLocal: (id: number, cambio: Partial<Tarea>) => void
  /** Solicitudes de reunión por confirmar (columna propia; null = no se muestra). */
  solicitudes?: EventoAgenda[] | null
  alAbrirEvento?: (e: EventoAgenda) => void
}) {
  const [sobre, setSobre] = useState<EstadoTarea | null>(null)
  // La tarjeta que viaja: en su sitio queda el hueco y las demás columnas se ofrecen.
  const [arrastrada, setArrastrada] = useState<Tarea | null>(null)
  const terminar = () => { setArrastrada(null); setSobre(null) }
  const { ref, alto } = useAltoHastaAbajo()
  // Arrastrar solo con ratón o panel táctil; con el dedo, «⋮ Mover a…» (la pulsación larga de Android no arrastra).
  const fino = usePunteroFino()
  const arrastrable = !soloLectura && fino

  const mover = async (t: Tarea, estado: EstadoTarea, orden?: number) => {
    if (t.estado === estado && orden === undefined) return
    // Soltada en la columna (no encima de otra tarjeta): queda arriba, donde se ve.
    const columna = tareas.filter((x) => x.estado === estado && x.id !== t.id)
    const nuevoOrden = orden ?? (columna.length ? Math.min(...columna.map((x) => x.orden)) - 1 : 0)
    alCambiarLocal(t.id, { estado, orden: nuevoOrden })
    try {
      await api(`/api/tareas/${t.id}`, { method: 'PATCH', body: JSON.stringify({ estado, orden: nuevoOrden }) })
      if (estado === 'hecha' && t.estado !== 'hecha') window.dispatchEvent(new Event('qillqa:logro'))
      // Un movimiento equivocado se deshace desde el aviso: vuelve a su columna y a su lugar.
      avisoBreve(t.estado === estado ? 'Reordenada.' : `${NOMBRE_ESTADO[estado]}.`, {
        etiqueta: 'Deshacer',
        alHacer: () => {
          alCambiarLocal(t.id, { estado: t.estado, orden: t.orden })
          void api(`/api/tareas/${t.id}`, { method: 'PATCH', body: JSON.stringify({ estado: t.estado, orden: t.orden }) })
            .then(() => avisoBreve('Deshecho.'), () => avisoBreve('No se pudo deshacer.'))
            .then(avisarCambio)
        },
      })
    } catch (e) {
      alCambiarLocal(t.id, { estado: t.estado, orden: t.orden })
      void avisar(mensajeError(e))
    }
    avisarCambio()
  }

  const soltar = (e: DragEvent, estado: EstadoTarea) => {
    e.preventDefault()
    terminar()
    const id = Number(e.dataTransfer.getData('text/x-tarea'))
    const t = tareas.find((x) => x.id === id)
    if (!t) return
    // Encima de otra tarjeta: queda justo antes de ella (con el orden a mano; en los demás lo decide el orden elegido).
    const destino = vista.orden === 'propio' ? (e.target as HTMLElement).closest('[data-tarea]') as HTMLElement | null : null
    const otra = destino ? tareas.find((x) => x.id === Number(destino.dataset.tarea)) : undefined
    void mover(t, estado, otra && otra.id !== t.id ? otra.orden - 1 : undefined)
  }

  // Salir de la columna, no pasar de una tarjeta a otra dentro de ella (el resaltado no parpadea).
  const salir = (e: DragEvent, clave: EstadoTarea) => {
    if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setSobre((s) => (s === clave ? null : s))
  }

  return (
    <Box
      ref={ref}
      sx={{
        display: 'grid', gridAutoFlow: 'column', gridAutoColumns: { xs: '85%', sm: 'minmax(240px, 1fr)' }, gap: 1.5,
        overflowX: 'auto', scrollSnapType: { xs: 'x mandatory', sm: 'none' }, pb: 1,
        // Escritorio: el alto hasta el pie de la ventana, menos el relleno de abajo (la página no se desplaza). Celular: la
        // pantalla menos la barra de arriba y la de abajo de la app; al bajar hasta el tablero, cada columna llena la vista.
        height: { xs: 'max(420px, calc(100dvh - 130px))', sm: `max(480px, calc(${alto} - 24px))` }, alignItems: 'stretch',
      }}
    >
      {solicitudes && solicitudes.length > 0 && (
        <Columna color={PALETA.dorado} nombre="Por confirmar" n={solicitudes.length}>
          {solicitudes.map((e) => <TarjetaSolicitud key={e.id} e={e} alAbrir={() => alAbrirEvento?.(e)} />)}
        </Columna>
      )}
      {COLUMNAS.map((c) => {
        const grupos = disponer(tareas.filter((t) => t.estado === c.clave), vista, ordenColumna, isoDia(new Date()))
        const n = grupos.reduce((s, g) => s + g.tareas.length, 0)
        return (
          <Columna
            key={c.clave}
            color={c.color}
            nombre={c.nombre}
            n={n}
            ayuda={c.ayuda}
            estado={!arrastrada ? 'reposo' : sobre === c.clave ? 'sobre' : arrastrada.estado === c.clave ? 'reposo' : 'destino'}
            onDragOver={(e) => { if (arrastrable) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (sobre !== c.clave) setSobre(c.clave) } }}
            onDragLeave={(e) => salir(e, c.clave)}
            onDrop={(e) => soltar(e, c.clave)}
          >
            {grupos.map((g) => (
              <Fragment key={g.clave}>
                {g.titulo && <RotuloGrupo titulo={g.titulo} n={g.tareas.length} />}
                {g.tareas.map((t, i) => (
                  <FichaTarea
                    key={t.id} t={t} orden={i} conPrioridad conEtiquetas arrastrable={arrastrable} alAbrir={() => alAbrir(t)}
                    arrastrada={arrastrada?.id === t.id} alSoltar={terminar}
                    // El hueco se pone un instante después: cambiar la tarjeta dentro del propio `dragstart` puede cancelar el arrastre.
                    alArrastrar={(e) => { e.dataTransfer.setData('text/x-tarea', String(t.id)); e.dataTransfer.effectAllowed = 'move'; window.setTimeout(() => setArrastrada(t), 0) }}
                    destinos={soloLectura ? [] : ESTADOS_TAREA.filter((x) => x.clave !== t.estado).map((x) => ({ clave: x.clave, nombre: x.nombre, color: x.color, alElegir: () => void mover(t, x.clave) }))}
                  />
                ))}
              </Fragment>
            ))}
            {n === 0 && (
              <Typography variant="caption" color="text.disabled" sx={{ textAlign: 'center', py: 3 }}>
                {soloLectura ? 'Sin tareas' : fino ? 'Arrastre una tarea aquí' : 'Use ⋮ para mover una tarea aquí'}
              </Typography>
            )}
          </Columna>
        )
      })}
    </Box>
  )
}
