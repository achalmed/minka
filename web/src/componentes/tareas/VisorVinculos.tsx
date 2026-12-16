/**
 * LOS PDF DE LO VINCULADO, AL COSTADO (2026-12-08, Edison, sobre la Agenda: «debe haber un visor de pdf
 * aquí a la derecha para ver los pdfs vinculados de esta agenda» y, sobre el vínculo de la tarjeta:
 * «cuando haga clic aquí debe abrir una ventana a la derecha para ver el pdf; si un archivo de corto
 * tiempo y se eliminó entonces debe mostrar un mensaje legible que explique»).
 *
 * Una citación llega como recibido y se agenda; para leerla había que salir de la Agenda al módulo del
 * recibido y volver. Aquí el PDF se abre al lado de la actividad: la ficha y la tarjeta rápida montan
 * este panel y le dicen qué vínculo mirar.
 *
 * Lo que ya no está no se queda en «No se pudo abrir el PDF»: el nombre del vínculo lo dice su dueño
 * («… (en la papelera)», «… (eliminado)») y aquí se explica en palabras, con el camino para recuperarlo.
 * Lo que no es un archivo (una persona, una institución, otra actividad) se abre en su módulo.
 */
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import { Link as RouterLink } from 'react-router'
import { PALETA, VisorPdf } from '@qillqa/tiqsi'
import { pdfDeVinculo, rutaVinculo, vinculoRetirado } from './calendario'
import { PuntoSituacion } from './TarjetaRapida'
import { nombreBreve } from './textoBreve'
import type { Vinculo } from './tipos'

/** Los vínculos que se pueden leer aquí (los que son un archivo). */
export const conPdf = (vinculos: readonly Vinculo[] | undefined): Vinculo[] =>
  (vinculos ?? []).filter((v) => pdfDeVinculo(v.id) !== null)

/** El nombre del archivo al descargarlo: el rótulo del vínculo, sin la parte entre paréntesis del final. */
const nombreArchivo = (texto: string) =>
  `${texto.replace(/\s*\([^)]*\)\s*$/, '').replace(/[\\/:*?"<>|]/g, '-').slice(0, 90).trim() || 'documento'}.pdf`

function Explicacion({ children }: { children: React.ReactNode }) {
  return (
    <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1, p: 3, textAlign: 'center' }}>
      <DescriptionOutlinedIcon sx={{ fontSize: 40, color: 'text.disabled' }} />
      <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 320 }}>{children}</Typography>
    </Box>
  )
}

export default function VisorVinculos({ vinculos, elegido, alElegir, alCerrar, alto = '100%' }: {
  vinculos: readonly Vinculo[] | undefined
  /** El vínculo que se está leyendo; sin él, el primero que tenga PDF. */
  elegido?: string | null
  alElegir?: (id: string) => void
  alCerrar?: () => void
  alto?: string | number
}) {
  const lista = conPdf(vinculos)
  const v = lista.find((x) => x.id === elegido)
    ?? (vinculos ?? []).find((x) => x.id === elegido)
    ?? lista[0]
    ?? null
  const retirado = v ? vinculoRetirado(v.texto) : ''
  const ruta = v && !retirado ? pdfDeVinculo(v.id) : null
  const ruteo = v ? rutaVinculo(v.id) : null
  // Lo elegido va siempre entre las pestañas, aunque no sea un archivo.
  const pestanas = v && !lista.includes(v) ? [...lista, v] : lista

  return (
    <Box sx={{ height: alto, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      {/* Una sola línea (2026-12-15, Edison: «abrumador»): antes iban el nombre entero, en qué va, «Abrir» y, debajo, otra
          vez los nombres. Cada documento es una pestaña con su nombre corto y el punto de su estado. */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', gap: 0.5, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
          {pestanas.length === 0 && <Typography variant="body2" color="text.secondary">Documentos</Typography>}
          {pestanas.map((x) => {
            const activa = x.id === v?.id
            const b = nombreBreve(x.texto)
            return (
              <ButtonBase key={x.id} aria-pressed={activa} title={`${x.texto}${x.situacion ? ` · ${x.situacion.texto}` : ''}`} onClick={() => alElegir?.(x.id)}
                sx={{ flexShrink: 0, height: { xs: 36, sm: 30 }, px: 1.25, gap: 0.75, borderRadius: 2, fontFamily: 'inherit', fontSize: 13, fontWeight: activa ? 600 : 500, color: activa ? 'text.primary' : 'text.secondary', bgcolor: activa ? PALETA.superficieMedia : 'transparent' }}>
                {x.situacion && <PuntoSituacion clave={x.situacion.clave} titulo={x.situacion.texto} />}
                <Box component="span" sx={{ whiteSpace: 'nowrap' }}>{b.nombre}{b.borrador ? ' (borrador)' : ''}</Box>
              </ButtonBase>
            )
          })}
        </Box>
        {ruteo && (
          <Tooltip title="Abrir en su módulo">
            <IconButton size="small" component={RouterLink} to={ruteo} aria-label="Abrir en su módulo"><OpenInNewIcon fontSize="small" /></IconButton>
          </Tooltip>
        )}
        {alCerrar && (
          <Tooltip title="Cerrar el documento">
            <IconButton size="small" onClick={alCerrar} aria-label="Cerrar el documento"><CloseIcon fontSize="small" /></IconButton>
          </Tooltip>
        )}
      </Box>
      <Box sx={{ flex: 1, minHeight: 0, border: retirado || !ruta ? '1px solid' : 'none', borderColor: 'divider', borderRadius: 1, bgcolor: retirado || !ruta ? PALETA.superficieTenue : undefined, display: 'flex' }}>
        {ruta
          ? <Box sx={{ flex: 1, minWidth: 0, minHeight: 0 }}><VisorPdf ruta={ruta} nombre={nombreArchivo(v!.texto)} alto="100%" /></Box>
          : retirado === 'papelera'
            ? <Explicacion>Este documento está en la papelera, así que su archivo ya no se abre desde aquí. Se puede restaurar en su módulo; mientras tanto, la actividad conserva el vínculo.</Explicacion>
            : retirado === 'eliminado'
              ? <Explicacion>Este documento se eliminó para siempre: no queda archivo que leer. La actividad conserva el vínculo para saber de qué venía.</Explicacion>
              : v
                ? <Explicacion>Esto no es un archivo que se pueda leer aquí{ruteo ? '; ábralo en su módulo' : ''}.</Explicacion>
                : <Explicacion>Vincule un oficio o un recibido a la actividad y se leerá en esta columna.</Explicacion>}
      </Box>
    </Box>
  )
}
