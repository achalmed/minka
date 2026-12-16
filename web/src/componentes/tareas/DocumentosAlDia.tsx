/**
 * LOS DOCUMENTOS DE UNA REUNIÓN, AL DÍA CON ELLA (2026-12-15). El diputado cambió el foro con trabajadores municipales
 * del sábado por una reunión magisterial y los oficios siguieron hablando del foro: nadie lo vio hasta abrirlos uno por
 * uno. Ahora la ficha del evento avisa (`AvisosDelEvento`) cuando un documento vinculado anuncia otra fecha, otra hora u
 * otro tema, y dice si este evento reemplaza a otro o fue reemplazado. «Poner al día» abre la lista (`DocumentosAlDia`):
 * cada documento con su trámite y lo que corresponde (reemplazo.ts):
 *
 *   borrador            reescribir la fecha, la hora o el tema, con vista previa; o desvincular y archivar
 *   numerado sin enviar corregirlo en él mismo: se anula la firma y se vuelve a firmar
 *   ya entregado        un borrador de oficio que lo precisa o lo deja sin efecto, vinculado al evento
 *
 * Una lista ordenada, una acción rellena por fila como mucho, los datos en una línea tenue (nada de nubes de pastillas).
 * Con «Avisar» apagado, o con el evento reservado, nada sale al chat ni a Telegram.
 */
import { useCallback, useEffect, useState } from 'react'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import { api, confirmar, PALETA } from '@qillqa/tiqsi'
import { useNavigate } from 'react-router'
import { avisarCambio, mensajeError } from './datos'
import { NOMBRE_ACCION, detalleDelEvento, opcionesDe, type Accion, type DocumentoDelEvento, type DocumentosDelEvento, type ParReemplazo } from './reemplazo'

const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' })

/** Lo que el servidor dice de los documentos del evento; `leer` lo vuelve a pedir. */
export function useDocumentosDelEvento(id: number | null, abierto: boolean): [DocumentosDelEvento | null, () => void] {
  const [d, setD] = useState<DocumentosDelEvento | null>(null)
  const leer = useCallback(() => {
    if (!id) return setD(null)
    api<DocumentosDelEvento>(`/api/agenda/eventos/${id}/documentos`).then(setD).catch(() => setD(null))
  }, [id])
  useEffect(() => { if (abierto) leer(); else setD(null) }, [abierto, leer])
  return [d, leer]
}

/** En la ficha: «Reemplaza a…», «Reemplazado por…» y la alerta de los documentos que dicen otra cosa. */
export function AvisosDelEvento({ datos, alAbrirEvento, alPonerAlDia }: {
  datos: DocumentosDelEvento | null
  alAbrirEvento: (id: number) => void
  alPonerAlDia: () => void
}) {
  if (!datos) return null
  const { reemplaza, reemplazado_por: por } = datos.reemplazo
  return (
    <>
      {por && (
        <Alert severity="info" action={<Button color="inherit" size="small" onClick={() => alAbrirEvento(por.id)}>Abrir</Button>}>
          Reemplazado por «{por.titulo}» ({fechaCorta(por.inicio)}).{por.motivo ? ` ${por.motivo}` : ''}
        </Alert>
      )}
      {datos.alertas > 0 && (
        <Alert severity="warning" action={<Button color="inherit" size="small" onClick={alPonerAlDia}>Poner al día</Button>}>
          {datos.alertas === 1 ? 'Un documento vinculado habla' : `${datos.alertas} documentos vinculados hablan`} de otra fecha o de otro tema.
        </Alert>
      )}
      {reemplaza && (
        <Typography variant="caption" sx={{ color: 'text.secondary', mt: -1 }}>
          Reemplaza a{' '}
          <Link component="button" type="button" variant="caption" onClick={() => alAbrirEvento(reemplaza.id)} sx={{ verticalAlign: 'baseline' }}>
            «{reemplaza.titulo}» ({fechaCorta(reemplaza.inicio)})
          </Link>
          {reemplaza.motivo ? `. ${reemplaza.motivo}` : ''}
        </Typography>
      )}
    </>
  )
}

interface Vista { vista: { donde: string; antes: string; despues: string }[]; no_encontrados: string[]; anula_firma: boolean; version: number; cambia: boolean }

/** Reescribir: los pares que propone la Agenda (editables), la vista previa y aplicar por el camino del editor. */
function Reescribir({ d, avisar, alTerminar, alCancelar }: { d: DocumentoDelEvento; avisar: boolean; alTerminar: () => void; alCancelar: () => void }) {
  const [pares, setPares] = useState<ParReemplazo[]>(d.reemplazos.length ? d.reemplazos : [{ de: '', a: '' }])
  const [vista, setVista] = useState<Vista | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const cuerpo = (aplicar: boolean) => JSON.stringify({
    reemplazos: pares.filter((p) => p.de.trim()).map(({ de, a }) => ({ de, a })), aplicar, avisar,
    version_base: vista?.version ?? null, confirmar_anulacion: aplicar ? true : false,
  })
  const previsualizar = async () => {
    setOcupado(true)
    setError('')
    try {
      setVista(await api<Vista>(`/api/documentos/${d.doc_id}/reescribir`, { method: 'POST', body: cuerpo(false) }))
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado(false)
    }
  }
  const aplicar = async () => {
    if (vista?.anula_firma && !(await confirmar(`${d.mostrado} ya tiene firma: al corregirlo se anula y habrá que volver a firmarlo. El número no cambia.`, { aceptar: 'Corregir' }))) return
    setOcupado(true)
    setError('')
    try {
      await api(`/api/documentos/${d.doc_id}/reescribir`, { method: 'POST', body: cuerpo(true) })
      alTerminar()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado(false)
    }
  }
  const poner = (i: number, k: 'de' | 'a', v: string) => { setVista(null); setPares((x) => x.map((p, j) => (j === i ? { ...p, [k]: v } : p))) }
  return (
    <Box sx={{ display: 'grid', gap: 1, pt: 1 }}>
      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      {pares.map((p, i) => (
        <Box key={i} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) minmax(0, 1fr)' }, gap: 1 }}>
          <TextField size="small" label="Dice" value={p.de} onChange={(e) => poner(i, 'de', e.target.value)} />
          <TextField size="small" label="Dirá" value={p.a} onChange={(e) => poner(i, 'a', e.target.value)} />
        </Box>
      ))}
      <Link component="button" type="button" variant="caption" onClick={() => setPares((x) => [...x, { de: '', a: '' }])} sx={{ justifySelf: 'start', color: 'text.secondary' }}>
        Otro texto que cambiar
      </Link>
      {vista && (
        <Box sx={{ display: 'grid', gap: 1 }}>
          {vista.vista.map((v, i) => (
            <Box key={i} sx={{ fontSize: 14, borderLeft: '2px solid', borderColor: 'divider', pl: 1.5 }}>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>{v.donde}</Typography>
              <Box sx={{ color: 'text.secondary', textDecoration: 'line-through' }}>{v.antes}</Box>
              <Box>{v.despues}</Box>
            </Box>
          ))}
          {!vista.cambia && <Typography variant="body2" sx={{ color: 'text.secondary' }}>No se encontró nada que cambiar.</Typography>}
          {vista.no_encontrados.length > 0 && (
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>No aparece en el documento: {vista.no_encontrados.map((x) => `«${x}»`).join(', ')}.</Typography>
          )}
          {vista.anula_firma && <Alert severity="warning">Tiene firma: al aplicar se anula y habrá que volver a firmarlo.</Alert>}
        </Box>
      )}
      {ocupado && <LinearProgress />}
      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button onClick={alCancelar}>Cancelar</Button>
        {vista?.cambia
          ? <Button variant="contained" disabled={ocupado} onClick={() => void aplicar()}>Aplicar</Button>
          : <Button variant="outlined" disabled={ocupado || !pares.some((p) => p.de.trim())} onClick={() => void previsualizar()}>Vista previa</Button>}
      </Box>
    </Box>
  )
}

function FilaDocumento({ d, eventoId, evento, avisar, alCambiar }: {
  d: DocumentoDelEvento
  eventoId: number
  evento: { titulo: string; fecha: string; hora: string; lugar: string }
  avisar: boolean
  alCambiar: () => void
}) {
  const navegar = useNavigate()
  const [abierta, setAbierta] = useState<Accion | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [nuevo, setNuevo] = useState<number | null>(null)
  const opciones = opcionesDe(d)
  const hecho = () => { setAbierta(null); avisarCambio(); alCambiar() }
  const correr = async (f: () => Promise<void>) => {
    setOcupado(true)
    setError('')
    try {
      await f()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setOcupado(false)
    }
  }
  const desvincular = () => correr(async () => {
    await api(`/api/agenda/eventos/${eventoId}/desvincular`, { method: 'POST', body: JSON.stringify({ destino: d.id }) })
    hecho()
  })
  const archivar = async () => {
    if (!(await confirmar(`¿Desvincular y archivar ${d.mostrado}? Era de la reunión de antes: un borrador de otro asunto no se reutiliza.`, { aceptar: 'Archivar' }))) return
    await correr(async () => {
      await api(`/api/documentos/${d.doc_id}/archivar`, { method: 'POST', body: JSON.stringify({ motivo: 'La reunión cambió de tema', avisar }) })
      await api(`/api/agenda/eventos/${eventoId}/desvincular`, { method: 'POST', body: JSON.stringify({ destino: d.id }) })
      hecho()
    })
  }
  const precisar = (modo: 'precisa' | 'deja_sin_efecto') => correr(async () => {
    const r = await api<{ id: number }>(`/api/documentos/${d.doc_id}/precisar`, { method: 'POST', body: JSON.stringify({ modo, detalle: detalleDelEvento(evento) }) })
    await api(`/api/agenda/eventos/${eventoId}/vincular`, { method: 'POST', body: JSON.stringify({ destino: `doc:${r.id}` }) })
    setNuevo(r.id)
    avisarCambio()
    alCambiar()
  })
  const elegir = (a: Accion) => {
    if (a === 'reescribir' || a === 'corregir') return setAbierta(abierta === a ? null : a)
    if (a === 'archivar') return void archivar()
    if (a === 'precisar' || a === 'dejar_sin_efecto') return void precisar(a === 'precisar' ? 'precisa' : 'deja_sin_efecto')
  }
  const sugerida = d.alerta ? opciones[0] : null
  return (
    <Box component="li" sx={{ listStyle: 'none', py: 1.5, borderTop: '1px solid', borderColor: 'divider', display: 'grid', gap: 0.5 }}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <Link component="button" type="button" onClick={() => navegar(`/documentos/${d.doc_id}`)} sx={{ fontWeight: 600, textAlign: 'left' }}>
          {d.mostrado || `Documento ${d.doc_id}`}
        </Link>
        <Typography variant="body2" sx={{ flex: 1, minWidth: 0, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {d.asunto}
        </Typography>
      </Box>
      <Typography variant="caption" sx={{ color: d.alerta ? PALETA.error : 'text.secondary' }}>
        {[d.situacion?.texto ?? (d.numerado ? 'Numerado' : 'Borrador'), d.alerta ? d.revision.motivo : d.revision.anuncia ? 'Coincide con el evento' : 'No anuncia fecha'].filter(Boolean).join(' · ')}
      </Typography>
      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      {nuevo && (
        <Alert severity="success" action={<Button color="inherit" size="small" onClick={() => navegar(`/documentos/${nuevo}`)}>Abrir</Button>}>
          Borrador del oficio listo y vinculado al evento. Revíselo y numérelo como cualquier oficio.
        </Alert>
      )}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        {opciones.map((a) => (
          <Button key={a} size="small" disabled={ocupado} variant={a === sugerida ? 'outlined' : 'text'}
            color={a === 'archivar' ? 'inherit' : 'primary'} onClick={() => elegir(a)}
            sx={a === sugerida ? undefined : { color: 'text.secondary' }}>
            {NOMBRE_ACCION[a]}
          </Button>
        ))}
        <Button size="small" disabled={ocupado} onClick={() => void desvincular()} sx={{ color: 'text.secondary', ml: 'auto' }}>Desvincular</Button>
      </Box>
      {ocupado && <LinearProgress />}
      {(abierta === 'reescribir' || abierta === 'corregir') && (
        <Reescribir d={d} avisar={avisar} alTerminar={hecho} alCancelar={() => setAbierta(null)} />
      )}
    </Box>
  )
}

/** La lista de los documentos del evento, cada uno con lo que corresponde. */
export function DocumentosAlDia({ abierto, eventoId, evento, avisarInicial, alCerrar }: {
  abierto: boolean
  eventoId: number
  evento: { titulo: string; fecha: string; hora: string; lugar: string }
  /** Lo que se eligió al reemplazar; si no, avisar salvo que el evento esté reservado. */
  avisarInicial?: boolean
  alCerrar: () => void
}) {
  const tema = useTheme()
  const celular = useMediaQuery(tema.breakpoints.down('sm'))
  const [datos, leer] = useDocumentosDelEvento(eventoId, abierto)
  const reservado = Boolean(datos?.evento.privado)
  const [avisar, setAvisar] = useState(avisarInicial ?? true)
  useEffect(() => { if (abierto) setAvisar(avisarInicial ?? true) }, [abierto, avisarInicial])
  return (
    <Dialog open={abierto} onClose={alCerrar} maxWidth="md" fullWidth fullScreen={celular} aria-labelledby="titulo-documentos-al-dia">
      <DialogTitle component="div" sx={{ display: 'flex', alignItems: 'center', pr: 1 }}>
        <Box component="h2" id="titulo-documentos-al-dia" sx={{ flex: 1, m: 0, font: 'inherit' }}>Documentos de «{evento.titulo}»</Box>
        <IconButton onClick={alCerrar} aria-label="Cerrar"><CloseIcon /></IconButton>
      </DialogTitle>
      {!datos && abierto && <LinearProgress />}
      <DialogContent dividers sx={{ display: 'grid', gap: 1 }}>
        <FormControlLabel
          control={<Switch checked={avisar && !reservado} disabled={reservado} onChange={(e) => setAvisar(e.target.checked)} />}
          label={reservado ? 'Reservada: nada se avisa en el chat ni en Telegram' : 'Avisar en el chat y en Telegram (firma anulada, archivo)'}
          sx={{ '& .MuiFormControlLabel-label': { fontSize: 14, color: 'text.secondary' } }}
        />
        {datos && datos.documentos.length === 0 && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>No hay documentos vinculados a este evento.</Typography>
        )}
        <Box component="ul" sx={{ m: 0, p: 0 }}>
          {datos?.documentos.map((d) => (
            <FilaDocumento key={d.id} d={d} eventoId={eventoId} evento={evento} avisar={avisar && !reservado} alCambiar={leer} />
          ))}
        </Box>
      </DialogContent>
    </Dialog>
  )
}
