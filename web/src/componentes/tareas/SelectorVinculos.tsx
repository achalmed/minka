/**
 * Vincular una tarea o un evento con lo demás del sistema (documento, proyecto de ley,
 * semana SR, pedido, persona, institución). Busca con el mismo buscador de las citas
 * (`GET /api/referencias/buscar`), así que encuentra lo mismo que «Ley …», «Oficio …» o
 * «@persona» en el editor. Cada vínculo es una chip que lleva a su ficha.
 *
 * 2026-12-08: con `alVer`, el oficio o el recibido vinculado se LEE al lado de la ficha (su PDF) en vez de llevarse a
 * la persona a otro módulo en medio de una edición; lo demás (una persona, una institución) sigue navegando.
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import Autocomplete from '@mui/material/Autocomplete'
import TextField from '@mui/material/TextField'
import Chip from '@mui/material/Chip'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import LinkIcon from '@mui/icons-material/Link'
import { buscarReferencias } from './apoyo'
import { NOMBRE_PREFIJO, PREFIJO_REFERENCIA, avisaLaBusqueda, notaDeBusqueda, pdfDeVinculo, rutaVinculo, vinculoRetirado } from './calendario'
import type { ModoBusqueda } from './calendario'
import type { Vinculo } from './tipos'

interface Resultado {
  tipo: string
  id: string
  etiqueta: string
  detalle: string
  grupo: string
  /** Cuál de los tres intentos lo halló (qillqasqa, 2026-12-09); falta en anfitriones viejos. */
  modo?: ModoBusqueda
  /** Las otras formas con que se buscó: «MINEDU» → «ministerio de educacion». */
  tambien?: string[]
}

interface Opcion extends Vinculo {
  grupo: string
  detalle: string
}

export default function SelectorVinculos({ valor, alCambiar, deshabilitado, alVer }: {
  valor: Vinculo[]
  alCambiar: (v: Vinculo[]) => void
  deshabilitado?: boolean
  /** Con esto, pulsar un vínculo que sea un archivo lo abre en la columna de al lado. */
  alVer?: (id: string) => void
}) {
  const navegar = useNavigate()
  const [texto, setTexto] = useState('')
  const [opciones, setOpciones] = useState<Opcion[]>([])
  // Cómo le fue a lo buscado: si el servidor tuvo que aflojar o buscar por parecido, se dice bajo el campo.
  const [nota, setNota] = useState({ texto: '', avisa: false })
  const [cargando, setCargando] = useState(false)
  const turno = useRef(0)

  useEffect(() => {
    const q = texto.trim()
    if (q.length < 2) {
      setOpciones([])
      setNota({ texto: '', avisa: false })
      return
    }
    const mio = ++turno.current
    setCargando(true)
    const t = window.setTimeout(() => {
      buscarReferencias<Resultado>(q, 'tarea')
        .then((r) => {
          if (mio !== turno.current) return
          setNota({ texto: notaDeBusqueda(r[0], q), avisa: avisaLaBusqueda(r[0]) })
          setOpciones(
            r.filter((x) => PREFIJO_REFERENCIA[x.tipo]).map((x) => ({
              id: `${PREFIJO_REFERENCIA[x.tipo]}:${x.id}`,
              texto: x.etiqueta,
              grupo: NOMBRE_PREFIJO[PREFIJO_REFERENCIA[x.tipo]] ?? x.grupo,
              detalle: x.detalle,
            })),
          )
        })
        .catch(() => {
          setOpciones([])
          setNota({ texto: '', avisa: false })
        })
        .finally(() => mio === turno.current && setCargando(false))
    }, 250)
    return () => window.clearTimeout(t)
  }, [texto])

  return (
    <Autocomplete<Opcion | Vinculo, true, false, false>
      multiple
      disabled={deshabilitado}
      options={opciones}
      value={valor}
      loading={cargando}
      filterOptions={(x) => x}
      // Un vínculo largo («Recibido: Oficio N° …») no ensancha la ficha: la chip se corta con elipsis al ancho del campo
      // (y a 280 px en pantallas anchas). La regla va en la raíz: la de MUI («calc(100% - 6px)») pisa un sx de la chip.
      sx={{ minWidth: 0, '& .MuiAutocomplete-tag': { maxWidth: 'min(280px, calc(100% - 6px))' } }}
      groupBy={(o) => ('grupo' in o ? o.grupo : '')}
      getOptionLabel={(o) => o.texto}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      onChange={(_, v) => alCambiar(v.map((x) => ({ id: x.id, texto: x.texto })))}
      inputValue={texto}
      onInputChange={(_, v, motivo) => motivo !== 'reset' && setTexto(v)}
      noOptionsText={texto.trim().length < 2 ? 'Escriba parte del número, título o nombre' : 'Sin resultados'}
      loadingText="Buscando…"
      renderOption={(props, o) => (
        <li {...props} key={o.id}>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: 14 }} noWrap>{o.texto}</Typography>
            {'detalle' in o && o.detalle && <Typography variant="caption" color="text.secondary" noWrap component="div">{o.detalle}</Typography>}
          </Box>
        </li>
      )}
      renderTags={(lista, props) =>
        lista.map((v, i) => {
          const ruta = rutaVinculo(v.id)
          const leible = alVer && (pdfDeVinculo(v.id) !== null || vinculoRetirado(v.texto) !== '')
          const { key, ...resto } = props({ index: i })
          return (
            <Chip
              key={key}
              {...resto}
              size="small"
              icon={<LinkIcon sx={{ fontSize: '16px !important' }} />}
              label={v.texto}
              title={`${NOMBRE_PREFIJO[v.id.split(':')[0]] ?? ''}: ${v.texto}`}
              onClick={leible ? () => alVer!(v.id) : ruta ? () => navegar(ruta) : undefined}
            />
          )
        })
      }
      renderInput={(params) => (
        <TextField
          {...params}
          label="Vinculada a"
          placeholder={valor.length ? '' : 'Documento, proyecto de ley, semana, persona, institución…'}
          size="small"
          helperText={nota.texto || undefined}
          FormHelperTextProps={nota.avisa ? { sx: { color: 'warning.main' } } : undefined}
        />
      )}
    />
  )
}
