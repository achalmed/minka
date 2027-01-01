/**
 * PEGAR ACTIVIDADES en la Agenda (2026-10-11): el resultado del prompt de agenda (bloque
 * `agenda-actividades`) → `POST /api/agenda/pegar` devuelve cada actividad como evento
 * listo, el evento parecido que ya está, sus choques y quién es cada participante → la
 * persona marca cuáles agendar → `POST /api/agenda/eventos` por cada una (o actualizar la
 * que ya existe). Constancia en `pegados`. Nada se crea sin marcar. Lo que el prompt trae con
 * «Confirmación» (a quién y hasta cuándo responder) entra por confirmar (2026-10-18).
 *
 * VOLVER A PEGAR ACTUALIZA (2026-12-08, Edison: «cuando agendo por segunda vez usando el resultado del
 * prompt, debe actualizarse la información de la agenda existente, o crear nuevo si no había»): la
 * actividad que ya está en la Agenda llega con qué cambiaría —hora, sala, quién va, notas—, fila por fila
 * y marcable; lo marcado se guarda con `PUT /eventos/{id}`, que de paso vincula. Sin nada que cambiar (o
 * sin nada marcado) se queda en vincular, como antes. El estado no se toca aquí: confirmar o descartar
 * sigue siendo una decisión de la persona.
 *
 * REVISAR Y CORREGIR, CON EL DOCUMENTO AL LADO (2026-12-31, Edison: «solo reconoció un día… no me dio opción de subir su
 * documento… ni opciones para corregir o revisar como en Mesa de Partes»). Tras leer, cada actividad se corrige con los
 * campos de la ficha y el documento que convoca se ve al lado (como en `SubirEntradas`: el documento a la izquierda; en el
 * celular, «Datos · Documento»). Lo adjuntado lo registra la Mesa de Partes al agendar y la actividad queda vinculada.
 * Lo que la IA dejó dicho (`observaciones`) y lo que el servidor no pudo usar se muestran. Si algo falla a medias, volver
 * a pulsar «Agendar» sigue con lo que falta: ni el documento ni lo ya agendado se repiten.
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import Link from '@mui/material/Link'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import Checkbox from '@mui/material/Checkbox'
import LinearProgress from '@mui/material/LinearProgress'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api, PALETA, VisorPdf } from '@qillqa/tiqsi'
import { analizarDocumento, avisoBreve, mensajePegado, recibeDocumentos, registrarDocumento, registrarPegado, type LecturaPegado, usePausaTrasLeer } from './apoyo'
import { avisarCambio, mensajeError, useOpcionesAgenda } from './datos'
import { pdfDeVinculo } from './calendario'
import { DatosDelDocumento, Interruptor, SoltarDocumento, type Adjunto } from './DocumentoDeOrigen'
import FormularioActividad from './FormularioActividad'
import { cuandoDe, cuerpoDe, enPalabras, falta, otroDocumento, type Actividad, type Ajuste, type Cuando, type CuerpoEvento } from './pegadoAgenda'

interface Respuesta { lectura: LecturaPegado; actividades: Actividad[]; observaciones?: string[] }

export default function DialogoPegarAgenda({ abierto, alCerrar, vinculos = [], textoInicial, alCrear }: {
  abierto: boolean
  alCerrar: () => void
  vinculos?: string[]
  /** Texto que llega ya pegado (del chat): se lee solo al abrir. */
  textoInicial?: string
  /** Cada evento NUEVO que se agendó (el chat lo anuncia en el canal, fase 9.6). */
  alCrear?: (id: number) => void
}) {
  const navegar = useNavigate()
  const celular = useMediaQuery(useTheme().breakpoints.down('md'))
  const op = useOpcionesAgenda()
  const [texto, setTexto] = useState('')
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState('')
  const [lectura, setLectura] = useState<LecturaPegado | null>(null)
  const [acts, setActs] = useState<Actividad[]>([])
  const [observaciones, setObservaciones] = useState<string[]>([])
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set())
  // Qué cambios se aplican a la que ya está, por actividad: todos, hasta que alguien destilde uno.
  const [aceptados, setAceptados] = useState<Record<number, Set<string>>>({})
  const [ajustes, setAjustes] = useState<Record<number, Ajuste>>({})
  const [abiertas, setAbiertas] = useState<Set<number>>(new Set())
  const [guardando, setGuardando] = useState(false)
  // El documento que convoca.
  const [adjunto, setAdjunto] = useState<Adjunto | null>(null)
  const [leyendoDoc, setLeyendoDoc] = useState(false)
  const [errorDoc, setErrorDoc] = useState('')
  const [pestana, setPestana] = useState<'datos' | 'documento'>('datos')
  // Lo que ya se hizo, para que un segundo intento no lo repita: el recibido creado y las actividades agendadas.
  const registrado = useRef('')
  const hechas = useRef(new Set<number>())
  // Cada apertura cuenta: lo que llegue de una lectura ya cerrada no se pone en la siguiente.
  const turno = useRef(0)

  const olvidarLectura = () => {
    setLectura(null); setActs([]); setObservaciones([]); setAceptados({}); setAjustes({}); setAbiertas(new Set()); setError(''); setPestana('datos')
    hechas.current = new Set()
  }
  const quitarDocumento = () => { setAdjunto(null); setErrorDoc(''); registrado.current = '' }
  const cerrar = () => { turno.current += 1; setTexto(''); olvidarLectura(); quitarDocumento(); setLeyendo(false); setLeyendoDoc(false); alCerrar() }

  const leer = async (t: string = texto) => {
    const mio = turno.current
    setLeyendo(true)
    setError('')
    try {
      const r = await api<Respuesta>('/api/agenda/pegar', { method: 'POST', body: JSON.stringify({ texto: t, vinculos }) })
      if (mio !== turno.current) return
      setLectura(r.lectura)
      setActs(r.actividades)
      setObservaciones(r.observaciones ?? [])
      // Por omisión se agendan las nuevas (con o sin choques); la que ya existe, si hay algo que
      // vincular o algo que actualizar.
      setMarcadas(new Set(r.actividades
        .filter((a) => a.estado !== 'existente' || vinculos.length > 0 || Boolean(a.recibido) || Boolean(adjunto) || (a.existente?.cambios?.length ?? 0) > 0)
        .map((a) => a.n)))
      // Lo que lleva aviso (mover una serie entera) se queda sin marcar: que lo decida quien lee.
      setAceptados(Object.fromEntries(r.actividades
        .filter((a) => (a.existente?.cambios?.length ?? 0) > 0)
        .map((a) => [a.n, new Set(a.existente!.cambios!.filter((c) => !c.aviso).map((c) => c.clave))])))
      // Una sola y nueva: sus campos, a la vista. Varias: una línea cada una, y se abre la que haga falta.
      setAbiertas(new Set(r.actividades.length === 1 && !r.actividades[0].existente ? [r.actividades[0].n] : []))
    } catch (e) {
      if (mio === turno.current) setError(mensajePegado(e))
    } finally {
      if (mio === turno.current) setLeyendo(false)
    }
  }

  const leidoInicial = useRef('')
  useEffect(() => {
    if (!abierto || !textoInicial || leidoInicial.current === textoInicial) return
    leidoInicial.current = textoInicial
    setTexto(textoInicial)
    void leer(textoInicial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, textoInicial])

  const adjuntar = async (archivo: File) => {
    const mio = turno.current
    setLeyendoDoc(true)
    setErrorDoc('')
    try {
      const doc = await analizarDocumento(archivo)
      if (mio !== turno.current) return
      registrado.current = ''
      setAdjunto({ doc, datos: doc.datos, registrar: !doc.registrado && !recibido })
      // Con el documento hay algo que vincular: también en las que ya están sin nada que cambiar.
      setMarcadas(new Set(acts.map((a) => a.n)))
    } catch (e) {
      if (mio === turno.current) setErrorDoc(mensajeError(e))
    } finally {
      if (mio === turno.current) setLeyendoDoc(false)
    }
  }

  const recibido = acts.find((a) => a.recibido)?.recibido ?? null
  // Si la respuesta de la IA nombra un documento ya registrado, el archivo no se registra otra vez salvo que se pida.
  useEffect(() => {
    if (recibido) setAdjunto((x) => (x ? { ...x, registrar: false } : x))
  }, [recibido?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Lo que el archivo no dejó leer (un escaneo) se completa con lo que dijo la IA; se corrige a la vista.
  useEffect(() => {
    const a = acts.find((x) => x.documento || x.convoca)
    if (!a) return
    setAdjunto((x) => (x && ((!x.datos.documento && a.documento) || (!x.datos.remitente && a.convoca))
      ? { ...x, datos: { ...x.datos, documento: x.datos.documento || a.documento, remitente: x.datos.remitente || (a.convoca ?? '') } } : x))
  }, [acts, adjunto?.doc])

  // Con otra fecha u hora, los cruces que calculó la lectura ya no valen: se vuelven a pedir, con pausa.
  const [choquesNuevos, setChoquesNuevos] = useState<Record<number, Actividad['choques']>>({})
  useEffect(() => {
    let vigente = true
    const t = window.setTimeout(() => {
      for (const a of acts) {
        const q = ajustes[a.n]?.cuando
        if (!q) continue
        const c = cuerpoDe(a, aceptados[a.n] ?? new Set(), ajustes[a.n])
        if (q.todo_el_dia || falta(c.titulo, q)) { setChoquesNuevos((s) => ({ ...s, [a.n]: [] })); continue }
        api<{ choques: Actividad['choques'] }>('/api/agenda/verificar', {
          method: 'POST',
          body: JSON.stringify({ inicio: c.inicio, fin: c.fin, todo_el_dia: false, tipo: c.tipo, participantes: c.participantes, excluir_id: a.existente?.id ?? null }),
        }).then((r) => { if (vigente) setChoquesNuevos((s) => ({ ...s, [a.n]: r.choques })) }).catch(() => {})
      }
    }, 400)
    return () => { vigente = false; window.clearTimeout(t) }
  }, [acts, ajustes, aceptados])

  const yaEsta = adjunto?.doc.registrado ? { id: adjunto.doc.registrado, texto: '' } : recibido
  const seRegistra = Boolean(adjunto?.registrar && !adjunto.doc.registrado)
  // A qué recibido se vincula cada actividad: el que se registra o ya es el archivo; si no, el que nombra su documento.
  const vinculosDe = (a: Actividad, nuevo: string): string[] => [...vinculos, ...(nuevo ? [nuevo] : a.recibido ? [a.recibido.id] : [])]
  const aceptadosDe = (n: number) => aceptados[n] ?? new Set<string>()
  const cuerpoActual = (a: Actividad): CuerpoEvento => cuerpoDe(a, aceptadosDe(a.n), ajustes[a.n])
  const cuandoActual = (a: Actividad): Cuando => ajustes[a.n]?.cuando ?? cuandoDe(cuerpoActual(a))

  const agendar = async () => {
    if (!lectura) return
    const pendientes = acts.filter((a) => marcadas.has(a.n) && !hechas.current.has(a.n))
    const incompletas = pendientes.filter((a) => falta(cuerpoActual(a).titulo, cuandoActual(a)))
    if (incompletas.length) {
      setAbiertas((s) => new Set([...s, ...incompletas.map((a) => a.n)]))
      setPestana('datos')
      setError(`«${incompletas[0].evento.titulo}»: ${falta(cuerpoActual(incompletas[0]).titulo, cuandoActual(incompletas[0]))}`)
      return
    }
    setGuardando(true)
    setError('')
    // Primero el documento: las actividades nacen ya vinculadas a su recibido.
    let nuevo = adjunto?.doc.registrado ?? registrado.current
    if (adjunto && seRegistra && !nuevo) {
      try {
        nuevo = registrado.current = await registrarDocumento(adjunto.doc, adjunto.datos)
      } catch (e) {
        setGuardando(false)
        setError(`No se registró el documento, y no se agendó nada: ${mensajeError(e)}`)
        return
      }
    }
    const fallidas: string[] = []
    for (const a of pendientes) {
      try {
        let entidad = ''
        const enlazar = vinculosDe(a, nuevo)
        const aplicados = cuerpoDe(a, aceptadosDe(a.n), ajustes[a.n], enlazar)
        if (a.existente) {
          if (a.existente.cuerpo && (aceptadosDe(a.n).size > 0 || ajustes[a.n])) {
            // Se reenvía el evento ENTERO (el PUT borra lo que no viaja) con lo marcado y lo corregido encima, y los
            // vínculos de hoy más el de aquí: el mismo camino del formulario, sin duplicar el evento.
            await api(`/api/agenda/eventos/${a.existente.id}`, { method: 'PUT', body: JSON.stringify(aplicados) })
          } else {
            for (const v of enlazar) await api(`/api/agenda/eventos/${a.existente.id}/vincular`, { method: 'POST', body: JSON.stringify({ destino: v }) })
          }
          entidad = `evento:${a.existente.id}`
        } else {
          const creado = await api<{ id: number }>('/api/agenda/eventos', { method: 'POST', body: JSON.stringify(aplicados) })
          entidad = `evento:${creado.id}`
          alCrear?.(creado.id)
        }
        hechas.current.add(a.n)
        void registrarPegado({
          tipo: lectura.tipo, version: lectura.version, fuente: lectura.fuente, texto, entidad,
          campos_propuestos: a.evento, campos_aplicados: aplicados, rechazados: [],
        })
      } catch (e) {
        fallidas.push(`${a.evento.titulo}: ${mensajeError(e)}`)
      }
    }
    setGuardando(false)
    avisarCambio()
    if (fallidas.length) {
      setActs((xs) => xs.filter((a) => !hechas.current.has(a.n)))
      setError(`No se agendó: ${fallidas.join('; ')}`)
      return
    }
    avisoBreve(`${pendientes.length === 1 ? 'Agendado' : `${pendientes.length} actividades agendadas`}${seRegistra ? ', con su documento en la Mesa de Partes' : ''}.`)
    cerrar()
  }

  const alternar = (n: number) => setMarcadas((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x })
  const alternarAbierta = (n: number) => setAbiertas((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x })
  const alternarCambio = (n: number, clave: string) => setAceptados((s) => {
    const x = new Set(s[n] ?? [])
    if (x.has(clave)) x.delete(clave); else x.add(clave)
    return { ...s, [n]: x }
  })
  const corregir = (n: number, x: Partial<Ajuste>) => setAjustes((s) => ({ ...s, [n]: { campos: { ...s[n]?.campos, ...x.campos }, cuando: x.cuando ?? s[n]?.cuando } }))

  const tipoDe = (clave: string) => op?.tipos.find((t) => t.clave === clave)?.nombre ?? clave
  const cuantas = acts.filter((a) => marcadas.has(a.n)).length
  const pausa = usePausaTrasLeer(Boolean(lectura))
  const deLaIa = acts.find((a) => a.documento)?.documento ?? ''

  // Qué documento se mira al lado: el adjunto, el recibido que nombra la respuesta o aquel desde donde se agenda.
  const rutaPdf = adjunto?.doc.pdf ?? [recibido?.id, ...vinculos].map((v) => (v ? pdfDeVinculo(v) : null)).find(Boolean) ?? ''
  const admite = recibeDocumentos()
  const conPanel = Boolean(lectura) && acts.length > 0 && (admite || Boolean(rutaPdf))

  const visor = rutaPdf
    ? <VisorPdf ruta={rutaPdf} nombre={adjunto?.doc.nombre ?? 'documento.pdf'} alto="100%" />
    : <SoltarDocumento leyendo={leyendoDoc} error={errorDoc} alElegir={(f) => void adjuntar(f)} />

  // Lo que no se reconoció se dice junto a su actividad, no también arriba.
  const dudosos = (acts ?? []).flatMap((a) => Object.values(a.dudas).map((d) => d.valor))
  const datos = lectura && (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1.25, alignContent: 'start' }}>
      {lectura.avisos.filter((x) => !dudosos.some((v) => x.includes(`'${v}' no está entre`))).map((a) => <Alert key={a} severity="info" sx={{ py: 0 }}>{a}</Alert>)}
      {observaciones.length > 0 && (
        <Alert severity="info" sx={{ py: 0 }}>
          Por confirmar, según la IA:
          <Box component="ul" sx={{ m: 0, pl: 2.25 }}>{observaciones.map((o) => <li key={o}>{o}</li>)}</Box>
        </Alert>
      )}
      {acts.length === 0 && <Alert severity="warning" sx={{ py: 0 }}>El bloque no trae actividades.</Alert>}
      {acts.map((a) => {
        const c = cuerpoActual(a)
        const q = cuandoActual(a)
        const abierta = abiertas.has(a.n)
        const cambios = a.existente?.cambios ?? []
        return (
          <Box key={a.n} sx={{ p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: 2, opacity: marcadas.has(a.n) ? 1 : 0.6 }}>
            <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'flex-start' }}>
              <Checkbox size="small" checked={marcadas.has(a.n)} onChange={() => alternar(a.n)} sx={{ p: 0.25 }} inputProps={{ 'aria-label': `Agendar ${c.titulo}` }} />
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{c.titulo || 'Sin nombre'}</Typography>
                <Typography variant="body2" sx={{ '&::first-letter': { textTransform: 'uppercase' } }}>{enPalabras(q)}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {[tipoDe(c.tipo), c.lugar, c.modalidad !== 'presencial' ? c.modalidad : '', c.estado === 'propuesto' ? 'por confirmar' : ''].filter(Boolean).join(' · ')}
                </Typography>
                {a.existente && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    Ya está en la Agenda como «{a.existente.titulo}»: {cambios.length || ajustes[a.n] ? 'se actualiza, no se duplica' : 'no se duplica'}.{' '}
                    <Link component="button" type="button" variant="caption" onClick={() => { const id = a.existente!.id; cerrar(); navegar(`/agenda?abrir=${id}`) }}>Abrir</Link>
                  </Typography>
                )}
                {(a.avisos ?? []).map((x) => <Typography key={x} variant="caption" sx={{ display: 'block', color: PALETA.dorado }}>{x}</Typography>)}
                {(ajustes[a.n]?.cuando ? choquesNuevos[a.n] ?? [] : a.choques).map((x) => <Typography key={x.titulo} variant="caption" sx={{ display: 'block', color: PALETA.error }}>Cruza con «{x.titulo}»{x.gravedad === 'alta' ? ' (misma persona o sesión)' : ''}.</Typography>)}
                {Object.entries(a.dudas).map(([k, d]) => <Typography key={k} variant="caption" sx={{ display: 'block', color: PALETA.dorado }}>No se reconoció «{d.valor}» ({k}): elíjalo en «Corregir».</Typography>)}
                {/* Qué cambiaría en la que ya está (2026-12-08): una fila por cosa, con lo de hoy tachado y lo
                    que entra; se destilda lo que no se quiera. Sin esto, volver a pegar solo vinculaba. */}
                {cambios.length > 0 && (
                  <Box sx={{ mt: 0.5, display: 'grid', gap: 0.25 }}>
                    {cambios.map((x) => {
                      const puesto = aceptadosDe(a.n).has(x.clave)
                      return (
                        <Box key={x.clave} sx={{ display: 'flex', gap: 0.5, alignItems: 'flex-start' }}>
                          <Checkbox size="small" checked={puesto} onChange={() => alternarCambio(a.n, x.clave)}
                            sx={{ p: 0.25 }} inputProps={{ 'aria-label': `Actualizar ${x.etiqueta}` }} />
                          <Typography variant="caption" sx={{ color: 'text.secondary', opacity: puesto ? 1 : 0.55 }}>
                            <Box component="span" sx={{ fontWeight: 600 }}>{x.etiqueta}: </Box>
                            {x.ahora && <Box component="span" sx={{ textDecoration: 'line-through', bgcolor: `${PALETA.error}24` }}>{x.ahora}</Box>}
                            {x.ahora ? ' → ' : ''}
                            <Box component="span" sx={{ bgcolor: `${PALETA.exito}2E`, color: 'text.primary' }}>{x.propuesto}</Box>
                            {x.aviso && <Box component="span" sx={{ color: PALETA.dorado }}>{` · ${x.aviso}`}</Box>}
                          </Typography>
                        </Box>
                      )
                    })}
                  </Box>
                )}
              </Box>
              {(!a.existente || a.existente.cuerpo) && (
                <Button size="small" onClick={() => alternarAbierta(a.n)} aria-expanded={abierta} sx={{ flexShrink: 0, mt: -0.25 }}>{abierta ? 'Plegar' : 'Corregir'}</Button>
              )}
            </Box>
            {abierta && (
              <Box sx={{ mt: 1.5 }}>
                <FormularioActividad cuerpo={c} cuando={q} op={op} sinCasar={a.participantes_sin_casar}
                  alCampos={(campos) => corregir(a.n, { campos })} alCuando={(cuando) => corregir(a.n, { cuando })} />
              </Box>
            )}
          </Box>
        )
      })}
      {adjunto && (
        <Box sx={{ p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
          <DatosDelDocumento adjunto={adjunto} yaRegistrado={yaEsta} alCambiar={setAdjunto} alQuitar={quitarDocumento}
            distinto={otroDocumento(adjunto.datos.documento, deLaIa) ? deLaIa : ''} />
        </Box>
      )}
      {!adjunto && recibido && <Typography variant="caption" color="text.secondary">Se vincula a lo que ya está en la Mesa de Partes: {recibido.texto}.</Typography>}
    </Box>
  )

  return (
    <Dialog open={abierto} onClose={guardando ? undefined : cerrar} fullWidth maxWidth={conPanel ? 'lg' : 'sm'} fullScreen={celular && Boolean(lectura)} scroll="paper"
      PaperProps={{ sx: conPanel && !celular ? { height: 'calc(100% - 64px)' } : {} }}>
      <DialogTitle>{lectura ? 'Revisar antes de agendar' : 'Pegar actividades'}</DialogTitle>
      {guardando && <LinearProgress />}
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, minHeight: 0, ...(conPanel && !celular ? { overflow: 'hidden' } : {}) }}>
        {!lectura && (
          <>
            <Typography variant="body2" color="text.secondary">
              Pegue aquí la respuesta de la IA con las actividades.
            </Typography>
            <TextField multiline minRows={6} maxRows={16} autoFocus size="small" value={texto} onChange={(e) => setTexto(e.target.value)} label="Respuesta de la IA" />
            {admite && !vinculos.some((v) => pdfDeVinculo(v)) && (adjunto
              ? (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>{adjunto.doc.nombre}</Typography>
                  <Button size="small" color="inherit" onClick={quitarDocumento}>Quitar</Button>
                </Box>
              )
              : <SoltarDocumento compacto leyendo={leyendoDoc} error={errorDoc} alElegir={(f) => void adjuntar(f)} />)}
            {leyendo && <LinearProgress />}
          </>
        )}
        {error && <Alert severity="error" sx={{ py: 0 }}>{error}</Alert>}
        {lectura && conPanel && celular && <Interruptor valor={pestana} alCambiar={setPestana} />}
        {lectura && (!conPanel ? datos : celular
          ? (pestana === 'datos' ? datos : <Box sx={{ flex: 1, minHeight: 320 }}>{visor}</Box>)
          : (
            <Box sx={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1fr)', gap: 2 }}>
              <Box sx={{ minHeight: 0, overflow: 'auto' }}>{visor}</Box>
              <Box sx={{ minHeight: 0, overflow: 'auto', pr: 0.5 }}>{datos}</Box>
            </Box>
          ))}
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={cerrar} disabled={guardando}>Cancelar</Button>
        {lectura && <Button color="inherit" disabled={guardando} onClick={olvidarLectura}>Volver a pegar</Button>}
        {!lectura
          ? <Button variant="contained" disabled={!texto.trim() || leyendo || leyendoDoc} onClick={() => void leer()}>Leer</Button>
          : <Button variant="contained" disabled={guardando || leyendoDoc || cuantas === 0 || pausa} onClick={() => void agendar()}>Agendar{acts.length > 1 && cuantas ? ` (${cuantas})` : ''}</Button>}
      </DialogActions>
    </Dialog>
  )
}
