/**
 * EL DOCUMENTO QUE CONVOCA, al agendar desde el prompt (2026-12-31, Edison: «no me dio opción de subir su documento»).
 * Se adjunta, se lee al lado de lo que entendió la IA y, al agendar, la Mesa de Partes lo registra y la actividad queda
 * vinculada a él. Si ya estaba registrado, se vincula el que hay. Es opcional: sin documento se agenda igual.
 */
import { useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import { sinIntro, sinSaltos, UNA_LINEA_QUE_CRECE, type DatosDocumento, type DocumentoLeido } from './apoyo'

const ACEPTA = 'application/pdf,.pdf,.docx,.doc,.odt,.rtf,image/jpeg,image/png,image/webp,image/tiff,.tif,.tiff'

export interface Adjunto {
  doc: DocumentoLeido
  datos: DatosDocumento
  /** ¿Se registra al agendar? Apagado, el archivo solo sirvió para cotejar. */
  registrar: boolean
}

/** Elegir o soltar el archivo. `compacto`: una sola línea, bajo el cuadro donde se pega. */
export function SoltarDocumento({ leyendo, error, alElegir, compacto = false }: {
  leyendo: boolean
  error: string
  alElegir: (archivo: File) => void
  compacto?: boolean
}) {
  const campo = useRef<HTMLInputElement>(null)
  const [encima, setEncima] = useState(false)
  return (
    <Box sx={{ display: 'grid', gap: 0.75 }}>
      <ButtonBase onClick={() => campo.current?.click()} disabled={leyendo}
        onDragOver={(e) => { e.preventDefault(); setEncima(true) }} onDragLeave={() => setEncima(false)}
        onDrop={(e) => { e.preventDefault(); setEncima(false); const f = e.dataTransfer.files[0]; if (f) alElegir(f) }}
        sx={{ width: '100%', minHeight: compacto ? 52 : 200, px: 2, py: 1, gap: 1.25, flexDirection: compacto ? 'row' : 'column', justifyContent: compacto ? 'flex-start' : 'center',
          border: '1px dashed', borderColor: encima ? 'primary.main' : 'divider', borderRadius: 2, bgcolor: encima ? 'action.hover' : 'transparent', fontFamily: 'inherit', textAlign: compacto ? 'left' : 'center' }}>
        <UploadFileOutlinedIcon sx={{ color: 'text.secondary', fontSize: compacto ? 22 : 34 }} />
        <Box>
          <Typography variant="body2">{leyendo ? 'Leyendo el documento…' : 'Adjuntar el documento que convoca'}</Typography>
          <Typography variant="caption" color="text.secondary">Opcional. Se revisa al lado y queda en la Mesa de Partes.</Typography>
        </Box>
      </ButtonBase>
      <input ref={campo} type="file" hidden accept={ACEPTA} aria-label="Documento que convoca"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) alElegir(f) }} />
      {leyendo && <LinearProgress />}
      {error && <Alert severity="error" sx={{ py: 0 }}>{error}</Alert>}
    </Box>
  )
}

/** Los datos con que se registrará, o que ya estaba registrado. */
export function DatosDelDocumento({ adjunto, yaRegistrado, distinto, alCambiar, alQuitar }: {
  adjunto: Adjunto
  /** El recibido que ya es este documento. */
  yaRegistrado: { id: string; texto: string } | null
  /** El número que trae la respuesta de la IA, si no es el del archivo. */
  distinto: string
  alCambiar: (a: Adjunto) => void
  alQuitar: () => void
}) {
  const { doc, datos, registrar } = adjunto
  const poner = (x: Partial<DatosDocumento>) => alCambiar({ ...adjunto, datos: { ...datos, ...x } })
  const mismoArchivo = Boolean(doc.registrado)
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1.25 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Typography variant="body2" noWrap title={doc.nombre} sx={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{doc.nombre}</Typography>
        <Tooltip title="Quitar el archivo"><IconButton size="small" onClick={alQuitar} aria-label="Quitar el archivo"><CloseIcon fontSize="small" /></IconButton></Tooltip>
      </Box>
      {distinto && (
        <Alert severity="warning" sx={{ py: 0 }}>La respuesta de la IA habla de «{distinto}» y el archivo es «{datos.documento}». Compruebe que sea el documento correcto.</Alert>
      )}
      {yaRegistrado && (
        <Typography variant="body2" color="text.secondary">
          Ya está en la Mesa de Partes{yaRegistrado.texto ? `: ${yaRegistrado.texto}` : ''}. Se vincula ese{mismoArchivo ? ' y no se registra otra vez' : ''}.
        </Typography>
      )}
      {!mismoArchivo && (
        <FormControlLabel sx={{ my: -0.75 }} label={yaRegistrado ? 'Registrar este archivo aparte' : 'Registrar en la Mesa de Partes al agendar'}
          control={<Switch size="small" checked={registrar} onChange={(e) => alCambiar({ ...adjunto, registrar: e.target.checked })} />} />
      )}
      {!mismoArchivo && registrar && (
        <>
          {doc.avisos.map((a) => <Typography key={a} variant="caption" color="text.secondary">{a}</Typography>)}
          <TextField size="small" label="Documento" value={datos.documento} onChange={(e) => poner({ documento: e.target.value })} placeholder="Oficio N.º 001-2026-…" inputProps={{ maxLength: 300 }} />
          <TextField size="small" label="Asunto" {...UNA_LINEA_QUE_CRECE} value={datos.asunto} onChange={(e) => poner({ asunto: sinSaltos(e.target.value) })} onKeyDown={sinIntro} />
          <TextField size="small" label="Remitente" value={datos.remitente} onChange={(e) => poner({ remitente: e.target.value })} inputProps={{ maxLength: 300 }} />
          <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <TextField size="small" type="date" label="Fecha del documento" InputLabelProps={{ shrink: true }} value={datos.fecha_documento} onChange={(e) => poner({ fecha_documento: e.target.value })} />
            <TextField select size="small" label="Cómo llegó" value={datos.via} onChange={(e) => poner({ via: e.target.value })}>
              {doc.vias.map((v) => <MenuItem key={v.v} value={v.v}>{v.t}</MenuItem>)}
            </TextField>
          </Box>
        </>
      )}
    </Box>
  )
}

/** Para el celular: el paso entre lo leído y el documento. */
export function Interruptor({ valor, alCambiar }: { valor: 'datos' | 'documento'; alCambiar: (v: 'datos' | 'documento') => void }) {
  return (
    <Box role="tablist" sx={{ display: 'flex', gap: 0.5, p: 0.5, borderRadius: 2, bgcolor: 'action.hover' }}>
      {(['datos', 'documento'] as const).map((v) => (
        <Button key={v} role="tab" aria-selected={valor === v} color="inherit" onClick={() => alCambiar(v)}
          sx={{ flex: 1, minHeight: 40, borderRadius: 1.5, fontWeight: valor === v ? 600 : 400, bgcolor: valor === v ? 'background.paper' : 'transparent', color: valor === v ? 'text.primary' : 'text.secondary' }}>
          {v === 'datos' ? 'Datos' : 'Documento'}
        </Button>
      ))}
    </Box>
  )
}
