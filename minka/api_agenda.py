"""API de la AGENDA (2026-10-06): eventos de la entidad (pleno, comisión, reuniones, medios,
semana de representación…) con participantes del equipo o del directorio, recurrencia semanal,
choques de horario, calendario ICS para suscribirse (Google, Outlook, Thunderbird, Super
Productivity) e importación de ICS con vista previa. Reglas puras en servicios/agenda_reglas.py.

Desde la ficha de una actividad se gobierna lo que dijo en el grupo de Telegram (2026-12-07,
`/api/agenda/eventos/{eid}/telegram…`): qué copia tiene y en qué tema, quitarla del grupo sin
tocar la Agenda, y volver a enviar el aviso con los datos de hoy citando el anterior. Lo escribe
y lo publica el anfitrión por «redaccion.v1»; aquí solo se pide.

El ICS por suscripción (`GET /api/agenda.ics?token=…`) no lleva la sesión (los calendarios
externos no la mandan): usa una dirección secreta por persona (tabla `agenda_tokens`), de solo
lectura, que se renueva o revoca desde la Agenda. Con la sesión, `GET /api/agenda/exportar.ics`.
"""

from __future__ import annotations

import logging
import re
import secrets
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from types import SimpleNamespace

from tiqsi.modulo import opcional
from tiqsi.puertos import Usuario, usuario_actual

from minka.modelos import AgendaToken, AjusteMinka, EventoAgenda, EventoParticipante, Tarea
from minka import acciones
from minka import agenda_reglas as ar
from minka import legislatura as leg
from minka import ocurrencias as oc
from minka import agenda_detectada
from minka.config import config
from minka.db import obtener_sesion_minka
from minka import tareas as svc
from minka import tareas_reglas as reglas

log = logging.getLogger("qillqa.agenda")

router = APIRouter(prefix="/api/agenda", tags=["agenda"])
# Sin prefijo: la dirección que se pega en el calendario es /api/agenda.ics
router_ics = APIRouter(tags=["agenda"])

VENTANA_MAXIMA = timedelta(days=400)


# Lo que se HACE con un evento (validar, crear, confirmar, reprogramar, descartar, la lista por confirmar) vive en
# `acciones.py`, que usan esta API y el contrato «agenda.v1» (2026-11-10). Aquí quedan los nombres de siempre, que
# traducen sus rechazos a HTTP.


def _puede_escribir(u: Usuario) -> None:
    with acciones.como_http():
        acciones.puede_escribir(u)


class ParticipanteEntrada(BaseModel):
    usuario_id: int | None = None
    persona_id: int | None = None
    nombre: str = ""
    rol: str = "acompana"
    confirmado: bool = False


class EventoEntrada(BaseModel):
    titulo: str = Field(min_length=1, max_length=300)
    descripcion: str = ""
    tipo: str = "otro"
    estado: str = "confirmado"
    inicio: datetime
    fin: datetime | None = None
    todo_el_dia: bool = False
    lugar: str = ""
    modalidad: str = "presencial"
    enlace: str = ""
    recurrencia: dict | None = None
    responsable_id: int | None = None
    participantes: list[ParticipanteEntrada] = []
    vinculos: list[str] = []
    version: int | None = None
    # Minutos antes del inicio; None = por omisión del tipo; 0 = sin recordatorio (2026-10-12).
    recordatorio_minutos: int | None = None
    # Varios (2026-11-09): minutos antes del inicio, 0 = a la hora; [] = ninguno; si no viaja, vale `recordatorio_minutos`.
    recordatorios: list[int] | None = None
    # Nace reservado (2026-12-09): solo al crear. Después se publica con `PUT /eventos/{id}/privado`, para que un
    # guardado corriente no lo publique sin querer.
    privado: bool = False


class VerificarEntrada(BaseModel):
    inicio: datetime
    fin: datetime | None = None
    todo_el_dia: bool = False
    tipo: str = "otro"
    recurrencia: dict | None = None
    participantes: list[ParticipanteEntrada] = []
    excluir_id: int | None = None


class OmitirEntrada(BaseModel):
    fecha: str  # AAAA-MM-DD de la ocurrencia


class OcurrenciaEntrada(BaseModel):
    """Lo de UNA fecha de una serie (2026-11-11): solo viaja lo que se cambia; None o "" lo quita."""
    fecha: str  # AAAA-MM-DD de la ocurrencia
    responsable_id: int | None = None
    titulo: str | None = Field(default=None, max_length=300)
    descripcion: str | None = None
    # El estado (2026-11-24): solo de esa fecha, o de ella y las siguientes. Nunca de toda la serie (eso es la ficha).
    estado: str | None = None
    alcance: str = "fecha"
    version: int | None = None


class OrdinariasEntrada(BaseModel):
    omitir: bool


class PeriodoEntrada(BaseModel):
    """Una legislatura puesta a mano (AAAA-MM-DD). `comisiones`: también sesionan en los días ampliados."""
    desde: str
    hasta: str
    ampliada_hasta: str | None = None
    comisiones: bool = False
    nota: str = Field(default="", max_length=leg.LARGO_NOTA)


class EnSemanaEntrada(BaseModel):
    fecha: str  # AAAA-MM-DD de la ocurrencia
    activa: bool  # True = reactivarla (hay sesión); False = omitirla otra vez


_con_zona = acciones.con_zona
_clave_participante = acciones.clave_participante


def _validar(datos: EventoEntrada) -> None:
    with acciones.como_http():
        acciones.validar_evento(datos)


def _ocurrencias(e, desde: datetime, hasta: datetime) -> list[tuple[datetime, datetime | None]]:
    if not e.todo_el_dia:
        return ar.ocurrencias(e.inicio, e.fin, e.recurrencia, e.excepciones, desde, hasta, svc.zona())
    # Todo el día: `fin` es el ÚLTIMO día (00:00, inclusive); para cruzar con la ventana
    # se toma hasta el final de ese día y se devuelve otra vez inclusive.
    uno = timedelta(days=1)
    ocs = ar.ocurrencias(e.inicio, (e.fin or e.inicio) + uno, e.recurrencia, e.excepciones, desde, hasta, svc.zona())
    return [(i, (f - uno) if e.fin and f else None) for i, f in ocs]


async def _eventos_en(sesion: AsyncSession, desde: datetime, hasta: datetime, extra=None, con_solicitudes: bool = False,
                      visible_para: int | None = None, todas_visibles: bool = False) -> list[EventoAgenda]:
    """Eventos que PUEDEN tener ocurrencias en la ventana: los únicos que la tocan y las series
    que empezaron antes de su fin. Sin las solicitudes (por confirmar o descartadas: 2026-10-18),
    salvo `con_solicitudes`: el calendario, el día, los choques y la programación solo ven lo
    confirmado. `visible_para` (2026-12-09): la cuenta que mira, para que vea además lo reservado
    suyo; sin ella, solo lo publicado. `todas_visibles` (2026-12-14): el interruptor de la entidad
    encendido, todos ven lo reservado sin que se publique."""
    condicion = or_(
        and_(EventoAgenda.recurrencia.is_(None), EventoAgenda.inicio < hasta,
             or_(EventoAgenda.fin > desde - timedelta(days=1), and_(EventoAgenda.fin.is_(None), EventoAgenda.inicio > desde - timedelta(days=1)))),
        and_(EventoAgenda.recurrencia.is_not(None), EventoAgenda.inicio < hasta),
    )
    consulta = select(EventoAgenda).where(condicion).where(acciones.visibles_para(visible_para, todas_visibles))
    if not con_solicitudes:
        consulta = consulta.where(EventoAgenda.estado.notin_(ar.SOLICITUD))
    if extra is not None:
        consulta = consulta.where(extra)
    return list((await sesion.execute(consulta.order_by(EventoAgenda.inicio))).scalars().all())


# --- sin sesiones ordinarias en la Semana de representación (2026-10-31, agenda_reglas.py) ---------------------------

CLAVE_ORDINARIAS_SR = "agenda_ordinarias_en_sr"


async def _ajuste_sr(sesion: AsyncSession) -> dict:
    fila = await sesion.get(AjusteMinka, CLAVE_ORDINARIAS_SR)
    return ar.ajuste_sr(fila.valor if fila else None)


async def _guardar_ajuste_sr(sesion: AsyncSession, valor: dict) -> None:
    fila = await sesion.get(AjusteMinka, CLAVE_ORDINARIAS_SR)
    if fila is None:
        sesion.add(AjusteMinka(clave=CLAVE_ORDINARIAS_SR, valor=valor))
    else:
        fila.valor = valor


# --- ni en el receso parlamentario (2026-12-21, legislatura.py) --------------------------------------------------------


async def _ajuste_legislatura(sesion: AsyncSession) -> dict:
    fila = await sesion.get(AjusteMinka, leg.CLAVE_AJUSTE)
    return leg.limpiar_ajuste(fila.valor if fila else None)


async def _guardar_ajuste_legislatura(sesion: AsyncSession, ajuste: dict) -> None:
    valor = {"omitir": ajuste["omitir"], "periodos": {c: p.datos() for c, p in ajuste["periodos"].items()}}
    fila = await sesion.get(AjusteMinka, leg.CLAVE_AJUSTE)
    if fila is None:
        sesion.add(AjusteMinka(clave=leg.CLAVE_AJUSTE, valor=valor))
    else:
        fila.valor = valor


async def reglas_ordinarias(sesion: AsyncSession, eventos: list[EventoAgenda], desde: datetime, hasta: datetime) -> leg.Reglas:
    """Las reglas que omiten una sesión ordinaria en la ventana (Semana de representación y receso), leídas una vez. Las
    usan el calendario, el ICS, los recordatorios y lo que aplica un documento. Sin ordinarias entre `eventos`, vacías."""
    if not any(ar.es_ordinaria(e.tipo, e.recurrencia, e.titulo) for e in eventos):
        return leg.Reglas()
    tz = svc.zona()
    legislatura = await _ajuste_legislatura(sesion)
    return leg.Reglas(await _dias_sr(sesion, desde, hasta), await _ajuste_sr(sesion), legislatura["omitir"],
                      leg.periodos(desde.astimezone(tz).date(), hasta.astimezone(tz).date(), legislatura))


async def sesion_anunciada(sesion: AsyncSession, e: EventoAgenda, fecha: str) -> bool:
    """Un documento anuncia la sesión de esa fecha: si una regla la omitía, se reactiva (hay sesión). ¿La reactivó? Sin commit."""
    ini = datetime.combine(date.fromisoformat(fecha), time(0), svc.zona())
    reglas_ = await reglas_ordinarias(sesion, [e], ini, ini + timedelta(days=1))
    if not reglas_.de(e.id, e.tipo, e.recurrencia, fecha, e.titulo).omitir:
        return False
    await _guardar_ajuste_sr(sesion, {**reglas_.ajuste_sr, "reactivadas": sorted({*reglas_.ajuste_sr["reactivadas"], f"{e.id}:{fecha}"})})
    return True


# --- ver las reservadas sin publicarlas: el interruptor de la entidad (2026-12-14) -------------------------------------

CLAVE_RESERVADAS_VISIBLES = "agenda_reservadas_visibles"


async def _reservadas_visibles(sesion: AsyncSession) -> bool:
    """El interruptor manual de la entidad: encendido, todo el equipo ve en el calendario las actividades
    reservadas, SIN publicarlas ni anunciarlas (nada sale a Telegram, nada se confirma). Apagado por
    omisión: cada quien ve lo publicado y lo reservado suyo. Es visibilidad de lectura; `privado` no cambia."""
    fila = await sesion.get(AjusteMinka, CLAVE_RESERVADAS_VISIBLES)
    return bool(fila.valor.get("activo")) if fila and isinstance(fila.valor, dict) else False


async def _guardar_reservadas_visibles(sesion: AsyncSession, activo: bool) -> None:
    fila = await sesion.get(AjusteMinka, CLAVE_RESERVADAS_VISIBLES)
    if fila is None:
        sesion.add(AjusteMinka(clave=CLAVE_RESERVADAS_VISIBLES, valor={"activo": bool(activo)}))
    else:
        fila.valor = {"activo": bool(activo)}


async def _dias_sr(sesion: AsyncSession, desde: datetime, hasta: datetime) -> dict[str, str]:
    """{fecha: rótulo} de los días de la ventana que caen en una Semana de representación: las de la Semana
    («semanas.v1», con su código) y los eventos «Semana de representación» de la Agenda (confirmados)."""
    tz = svc.zona()
    semanas: list[dict] = []
    try:
        sem = opcional("semanas.v1")
        if sem is not None and "periodos" in dir(sem):
            for s in await sem.periodos(desde.astimezone(tz).date().isoformat(), hasta.astimezone(tz).date().isoformat()):
                semanas.append({"inicio": s.get("inicio"), "fin": s.get("fin"),
                                "rotulo": f"Semana de representación {s.get('codigo') or ''}".strip()})
    except Exception:   # la Semana no responde: queda lo de la Agenda (de aquí dependen también los recordatorios)
        log.warning("Sin «semanas.v1» al buscar las Semanas de la ventana.", exc_info=True)
    propias = await _eventos_en(sesion, desde, hasta, EventoAgenda.tipo == "semana_representacion")
    for e in propias:
        if e.estado in ar.INACTIVOS:
            continue
        for i, f in _ocurrencias(e, desde, hasta):
            semanas.append({"inicio": i.astimezone(tz).date().isoformat(),
                            "fin": (f or i).astimezone(tz).date().isoformat(), "rotulo": "Semana de representación"})
    return ar.dias_de_semanas(semanas, desde.astimezone(tz).date(), hasta.astimezone(tz).date())


async def _expandir(sesion: AsyncSession, eventos: list[EventoAgenda], desde: datetime, hasta: datetime,
                    omitidas: list[dict] | None = None) -> tuple[list[dict], list[dict]]:
    """(ocurrencias serializadas, choques). Una sesión ordinaria en la Semana de representación o en el receso no va: si se
    pasa `omitidas`, se deja allí (`semana`: por qué; `motivo`: «semana» o «receso»), para mostrarla aparte y reactivarla."""
    datos = await svc.serializar_eventos(sesion, eventos)
    tz = svc.zona()
    # Lo de cada ocurrencia de una serie (2026-11-11, ocurrencias.py): sin el ordinal, el responsable ni la agenda de su
    # primera fecha, salvo lo que esa ocurrencia tenga de suyo. Los nombres de sus responsables propios, de una vez.
    propios = {r for e in eventos for d in (getattr(e, "ocurrencias", None) or {}).values()
               if isinstance(d, dict) and (r := d.get("responsable_id"))}
    nombres_propios = await svc.nombres_usuarios(sesion, propios) if propios else {}
    ordinarias = await reglas_ordinarias(sesion, eventos, desde, hasta)
    ocs: list[dict] = []
    for e in eventos:
        for i, f in _ocurrencias(e, desde, hasta):
            fecha = i.astimezone(tz).date().isoformat()
            omision = ordinarias.de(e.id, e.tipo, e.recurrencia, fecha, e.titulo)
            if omision.omitir:
                if omitidas is not None:
                    omitidas.append({**datos[e.id], "clave": f"{e.id}:{fecha}", "ocurrencia": fecha,
                                     "inicio": i.astimezone(tz).isoformat(), "fin": f.astimezone(tz).isoformat() if f else None,
                                     "serie_inicio": datos[e.id]["inicio"], "semana": omision.rotulo, "motivo": omision.motivo,
                                     "choque": False})
                continue
            ocs.append({
                **({"semana": omision.rotulo, "motivo": omision.motivo} if omision.motivo else {}),
                **ocurrencia_de(e, datos[e.id], fecha, nombres_propios),
                "clave": f"{e.id}:{fecha}",
                "ocurrencia": fecha,
                "inicio": i.astimezone(tz).isoformat(),
                "fin": f.astimezone(tz).isoformat() if f else None,
                "serie_inicio": datos[e.id]["inicio"],
                "_i": i, "_f": f,
            })
    ocs.sort(key=lambda o: o["_i"])
    cruces = ar.choques([
        {"clave": o["clave"], "id": o["id"], "titulo": o["titulo"], "tipo": o["tipo"], "estado": o["estado"],
         "inicio": o["_i"], "fin": o["_f"], "todo_el_dia": o["todo_el_dia"],
         "participantes": {p["clave"] for p in o["participantes"]}}
        for o in ocs
    ])
    nombres = {p["clave"]: p["nombre"] for o in ocs for p in o["participantes"]}
    for c in cruces:
        c["desde"] = c["desde"].astimezone(tz).isoformat()
        c["hasta"] = c["hasta"].astimezone(tz).isoformat()
        c["comparten"] = [nombres.get(k, k) for k in c["comparten"]]
    con_choque = {c["a"] for c in cruces} | {c["b"] for c in cruces}
    for o in ocs:
        o.pop("_i")
        o.pop("_f")
        o["choque"] = o["clave"] in con_choque
    return ocs, cruces


def ocurrencia_de(e: EventoAgenda, datos: dict, fecha: str, nombres: dict[int, str]) -> dict:
    """La ficha serializada `datos` de `e` como se muestra en su ocurrencia del `fecha` (AAAA-MM-DD local): título,
    responsable (id y nombre), descripción y `temas` (ocurrencias.de_la_ocurrencia). Un evento único, tal cual."""
    inicio_serie = e.inicio.astimezone(svc.zona()).date().isoformat()
    o = oc.de_la_ocurrencia(datos, fecha, inicio_serie, getattr(e, "ocurrencias", None))
    if o.get("responsable_id") != datos.get("responsable_id"):
        o["responsable"] = nombres.get(o["responsable_id"] or 0, "")
    return o


def _ventana(desde: str | None, hasta: str | None) -> tuple[datetime, datetime]:
    tz = svc.zona()
    try:
        d = date.fromisoformat(desde[:10]) if desde else reglas.ahora_utc().astimezone(tz).date()
        h = date.fromisoformat(hasta[:10]) if hasta else d + timedelta(days=7)
    except ValueError:
        raise HTTPException(422, "Fechas de la ventana: AAAA-MM-DD.")
    ini = datetime.combine(d, time(0), tz)
    fin = datetime.combine(h, time(0), tz) + timedelta(days=1)  # `hasta` incluido
    if fin <= ini or fin - ini > VENTANA_MAXIMA:
        raise HTTPException(422, "La ventana debe ser de 1 a 400 días.")
    return ini, fin


# --- consultas -----------------------------------------------------------------------------


@router.get("/opciones")
async def opciones(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    return {
        "tipos": [{"clave": k, "nombre": v} for k, v in ar.TIPOS.items()],
        "estados": [{"clave": k, "nombre": v} for k, v in ar.ESTADOS.items()],
        "modalidades": [{"clave": k, "nombre": v} for k, v in ar.MODALIDADES.items()],
        "roles": [{"clave": k, "nombre": v} for k, v in ar.ROLES_PARTICIPANTE.items()],
        "usuarios": await svc.usuarios_activos(sesion),
        "zona_horaria": config.zona_horaria,
        "yo": usuario.id,
        "puede_escribir": usuario.rol != "invitado",
        "reservadas_visibles": await _reservadas_visibles(sesion),
        "legislatura": (await _legislatura(sesion))["hoy"],
    }


@router.get("/eventos")
async def listar(
    desde: str | None = None,
    hasta: str | None = None,
    tipo: str | None = None,
    usuario_id: int | None = Query(None, description="Solo donde participa (o es responsable) esta cuenta"),
    entidad: str | None = Query(None, description="Vinculados a `doc:12`, `pl:3`, `sr:2`…"),
    con_solicitudes: bool = Query(False, description="También lo por confirmar y lo descartado (la ficha de un documento)"),
    usuario: Usuario = Depends(usuario_actual),
    sesion: AsyncSession = Depends(obtener_sesion_minka),
) -> dict:
    """Ocurrencias en la ventana [desde, hasta] (fechas incluidas; por omisión, 7 días desde
    hoy) con sus choques. Solo lo confirmado: lo por confirmar está en `GET /por-confirmar`."""
    ini, fin = _ventana(desde, hasta)
    extra = []
    if tipo:
        extra.append(EventoAgenda.tipo.in_(tipo.split(",")))
    if usuario_id:
        ids = select(EventoParticipante.evento_id).where(EventoParticipante.usuario_id == usuario_id)
        extra.append(or_(EventoAgenda.id.in_(ids), EventoAgenda.responsable_id == usuario_id))
    if entidad:
        ids = await svc.origenes_con(sesion, entidad.strip(), "evento")
        extra.append(EventoAgenda.id.in_(ids or [0]))
    rv = await _reservadas_visibles(sesion)
    eventos = await _eventos_en(sesion, ini, fin, and_(*extra) if extra else None, con_solicitudes, usuario.id, rv)
    omitidas: list[dict] = []
    ocs, cruces = await _expandir(sesion, eventos, ini, fin, omitidas)
    omitidas.sort(key=lambda o: o["inicio"])
    # Lo por confirmar que se puso en el calendario (2026-11-24), APARTE de `eventos`: solo lo pinta el calendario; los
    # choques, la programación, los recordatorios y el ICS siguen contando lo confirmado y nada más.
    propuestas: list[dict] = []
    if not con_solicitudes:
        puestas = await _eventos_en(sesion, ini, fin, and_(EventoAgenda.estado == ar.POR_CONFIRMAR,
                                                           EventoAgenda.puesta_en_calendario.is_(True), *extra), True, usuario.id, rv)
        propuestas, _ = await _expandir(sesion, puestas, ini, fin) if puestas else ([], [])
        con_choque = ar.claves_en_choque(propuestas, ocs)
        for p in propuestas:
            p["choque"] = p["clave"] in con_choque
    # ¿De qué actividades sigue el aviso en el grupo de Telegram? (2026-12-07): UNA lectura para toda la vista. Si el
    # chat no contesta, la clave no viaja y la tarjeta no dice nada de la copia.
    copias = await _copias_de_eventos([o.get("id") for o in (*ocs, *propuestas)])
    if copias is not None:
        for o in (*ocs, *propuestas):
            o["copias_telegram"] = copias.get(o.get("id"), [])
    # Las ordinarias que no van por la Semana de representación o por el receso, aparte (se ven y se reactivan), y si la regla rige.
    return {"desde": ini.isoformat(), "hasta": fin.isoformat(), "eventos": ocs, "choques": cruces,
            "propuestas": propuestas, "por_confirmar": await _cuantos_por_confirmar(sesion), "omitidas": omitidas,
            "ordinarias_en_sr": {"omitir": (await _ajuste_sr(sesion))["omitir"]},
            "ordinarias_en_receso": {"omitir": (await _ajuste_legislatura(sesion))["omitir"]}}


@router.put("/ordinarias-en-sr")
async def ordinarias_en_sr(datos: OrdinariasEntrada, usuario: Usuario = Depends(usuario_actual),
                           sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Prende o apaga la regla «sin sesiones ordinarias en la Semana de representación» (para todo el despacho)."""
    _puede_escribir(usuario)
    ajuste = await _ajuste_sr(sesion)
    await _guardar_ajuste_sr(sesion, {**ajuste, "omitir": datos.omitir})
    await sesion.commit()
    return {"omitir": datos.omitir}


# Los periodos que se ofrecen para revisar: el de ahora (o el que acaba de terminar) y los tres siguientes.
PERIODOS_A_LA_VISTA = 4


async def _legislatura(sesion: AsyncSession) -> dict:
    ajuste = await _ajuste_legislatura(sesion)
    hoy = reglas.ahora_utc().astimezone(svc.zona()).date()
    lista = leg.periodos(hoy, hoy + timedelta(days=730), ajuste)
    actual = max((i for i, p in enumerate(lista) if p.desde <= hoy), default=0)
    return {"hoy": leg.estado(hoy, lista), "omitir": ajuste["omitir"],
            "periodos": [p.datos() for p in lista[actual:actual + PERIODOS_A_LA_VISTA]]}


@router.get("/legislatura")
async def legislatura(_: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Cómo está el Congreso hoy, si se omiten las ordinarias en el receso y los periodos (el actual y los siguientes)."""
    return await _legislatura(sesion)


@router.put("/legislatura")
async def omitir_en_receso(datos: OrdinariasEntrada, usuario: Usuario = Depends(usuario_actual),
                           sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Prende o apaga la regla «sin sesiones ordinarias en el receso» (para todo el despacho)."""
    _puede_escribir(usuario)
    await _guardar_ajuste_legislatura(sesion, {**await _ajuste_legislatura(sesion), "omitir": datos.omitir})
    await sesion.commit()
    return await _legislatura(sesion)


@router.put("/legislatura/{clave}")
async def ajustar_periodo(clave: str, datos: PeriodoEntrada, usuario: Usuario = Depends(usuario_actual),
                          sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Corrige a mano las fechas de una legislatura o su ampliación; manda sobre las del Reglamento."""
    _puede_escribir(usuario)
    ajuste = await _ajuste_legislatura(sesion)
    try:
        p = leg.con_ajuste(clave, datos.model_dump())
    except ValueError as x:
        raise HTTPException(422, str(x)) from None
    otro = leg.se_solapa(p, leg.periodos(p.desde, p.fin, ajuste))
    if otro is not None:
        raise HTTPException(422, f"Esas fechas se cruzan con la {otro.nombre[0].lower()}{otro.nombre[1:]}.")
    await _guardar_ajuste_legislatura(sesion, {**ajuste, "periodos": {**ajuste["periodos"], clave: p}})
    await sesion.commit()
    return await _legislatura(sesion)


@router.delete("/legislatura/{clave}")
async def restaurar_periodo(clave: str, usuario: Usuario = Depends(usuario_actual),
                            sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Quita lo puesto a mano: vuelven las fechas del Reglamento y la ampliación publicada."""
    _puede_escribir(usuario)
    ajuste = await _ajuste_legislatura(sesion)
    await _guardar_ajuste_legislatura(sesion, {**ajuste, "periodos": {c: p for c, p in ajuste["periodos"].items() if c != clave}})
    await sesion.commit()
    return await _legislatura(sesion)


class ReservadasVisiblesEntrada(BaseModel):
    activo: bool


@router.get("/reservadas-visibles")
async def reservadas_visibles(_: Usuario = Depends(usuario_actual),
                              sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Si el interruptor de la entidad que muestra lo reservado a todo el equipo está encendido."""
    return {"activo": await _reservadas_visibles(sesion)}


@router.put("/reservadas-visibles")
async def poner_reservadas_visibles(datos: ReservadasVisiblesEntrada, usuario: Usuario = Depends(usuario_actual),
                                    sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Prende o apaga, para todo el despacho, que las actividades reservadas se vean en el calendario. NO
    las publica ni las confirma: `privado` no cambia, así que nada sale a Telegram. Solo visibilidad."""
    _puede_escribir(usuario)
    await _guardar_reservadas_visibles(sesion, datos.activo)
    await sesion.commit()
    return {"activo": datos.activo}


@router.post("/eventos/{eid}/en-sr")
async def en_sr(eid: int, datos: EnSemanaEntrada, usuario: Usuario = Depends(usuario_actual),
                sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Una ordinaria en la Semana de representación o en el receso que SÍ se realiza (`activa`), o que vuelve a omitirse."""
    _puede_escribir(usuario)
    e = await sesion.get(EventoAgenda, eid)
    if e is None:
        raise HTTPException(404, "El evento no existe.")
    if not ar.es_ordinaria(e.tipo, e.recurrencia, e.titulo):
        raise HTTPException(422, "Solo una sesión ordinaria (una serie del Pleno o de una comisión) se omite.")
    try:
        fecha = date.fromisoformat(datos.fecha[:10]).isoformat()
    except ValueError:
        raise HTTPException(422, "Fecha AAAA-MM-DD.") from None
    ajuste = await _ajuste_sr(sesion)
    reactivadas = set(ajuste["reactivadas"]) - {f"{eid}:{fecha}"} | ({f"{eid}:{fecha}"} if datos.activa else set())
    await _guardar_ajuste_sr(sesion, {**ajuste, "reactivadas": sorted(reactivadas)})
    await sesion.commit()
    return {"ok": True, "activa": datos.activa}


async def _cuantos_por_confirmar(sesion: AsyncSession) -> int:
    desde = reglas.ahora_utc() - timedelta(days=DIAS_ATRAS_POR_CONFIRMAR)
    return (await sesion.execute(select(func.count()).select_from(EventoAgenda).where(
        EventoAgenda.estado == ar.POR_CONFIRMAR, EventoAgenda.inicio >= desde))).scalar_one()


DIAS_ATRAS_POR_CONFIRMAR = acciones.DIAS_ATRAS_POR_CONFIRMAR


async def _choques_de_solicitud(sesion: AsyncSession, e: EventoAgenda, d: dict, visor: Usuario | None = None) -> list[dict]:
    """Lo que ya ocupa en la agenda confirmada la hora de una solicitud (`d`: su ficha). `visor` es quien mira: sus
    actividades reservadas también le ocupan la hora, las de otros no (2026-12-10)."""
    v = VerificarEntrada(inicio=e.inicio, fin=e.fin, tipo=e.tipo, recurrencia=e.recurrencia, excluir_id=e.id,
                         participantes=[ParticipanteEntrada(**{k: p[k] for k in ("usuario_id", "persona_id", "nombre", "rol", "confirmado")}) for p in d["participantes"]])
    return (await verificar(v, visor, sesion))["choques"]


@router.get("/por-confirmar")
async def por_confirmar(
    descartadas: bool = Query(False, description="Las descartadas de los últimos 60 días, en vez de lo por confirmar"),
    usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka),
) -> dict:
    """La lista «Por confirmar» (2026-10-18): lo solicitado (gremios, instituciones, documentos
    recibidos, lo detectado en un oficio) que aún no está en el calendario, por fecha, con lo que
    ya ocupa esa hora en la agenda confirmada. Desde ella se mueve, se confirma o se descarta."""
    fichas = await acciones.por_confirmar(sesion, descartadas, lambda e, d: _choques_de_solicitud(sesion, e, d, usuario),
                                          usuario.id, await _reservadas_visibles(sesion))
    return {"eventos": fichas, "total": len(fichas)}


class EnCalendarioEntrada(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=300)
    puesta: bool = True


@router.post("/por-confirmar/calendario")
async def poner_en_calendario(datos: EnCalendarioEntrada, usuario: Usuario = Depends(usuario_actual),
                              sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Pone (o quita) en el calendario, como «por confirmar», las solicitudes marcadas en la lista (2026-11-24). Se ven
    tenues y con su etiqueta, y salen en la imagen del día; lo demás no cambia. Lo que ya no está por confirmar se omite."""
    _puede_escribir(usuario)
    return {"ids": await acciones.poner_en_calendario(sesion, datos.ids, datos.puesta), "puesta": datos.puesta}


@router.get("/feriados")
async def feriados(desde: str, hasta: str, _: Usuario = Depends(usuario_actual),
                   sesion: AsyncSession = Depends(obtener_sesion_minka)) -> list[dict]:
    """Feriados, días no laborables y fechas cívicas del Perú en [desde, hasta] («calendario.v1»; sin él, ninguno) y, como
    fechas cívicas, los días en que empieza o termina una legislatura (legislatura.py)."""
    fer = opcional("calendario.v1")
    try:
        d, h = date.fromisoformat(desde[:10]), date.fromisoformat(hasta[:10])
    except ValueError:
        raise HTTPException(422, "Fechas: AAAA-MM-DD.") from None
    if h < d or (h - d).days > 400:
        raise HTTPException(422, "La ventana debe ser de 1 a 400 días.")
    hitos = leg.hitos(d, h, leg.periodos(d, h, await _ajuste_legislatura(sesion)))
    return sorted([*(fer.entre(d, h) if fer is not None else []), *hitos], key=lambda f: (f["fecha"], f["tipo"] == "civica"))


@router.get("/semana")
async def semana(fecha: str, _: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """¿Cae `fecha` (AAAA-MM-DD) en una Semana de representación? {semana: su rótulo, o ''}. Lo usa la ficha de una
    actividad nueva para ponerla de ese tipo (2026-12-16, Edison: «cuando estamos en semana de representación, en el tipo
    poner predeterminada la semana de representación»)."""
    try:
        dia = date.fromisoformat(fecha[:10])
    except ValueError:
        raise HTTPException(422, "Fecha: AAAA-MM-DD.") from None
    return {"semana": await agenda_detectada.semana_de(sesion, dia)}


@router.get("/hoy")
async def hoy(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """La agenda de hoy (de la entidad) con sus choques y las tareas de la persona para hoy
    (incluidas las vencidas): lo que muestran el Inicio y la vista «Hoy»."""
    tz = svc.zona()
    d = reglas.ahora_utc().astimezone(tz).date()
    ini, fin = datetime.combine(d, time(0), tz), datetime.combine(d, time(0), tz) + timedelta(days=1)
    ocs, cruces = await _expandir(sesion, await _eventos_en(sesion, ini, fin, visible_para=usuario.id), ini, fin)
    tareas = (await sesion.execute(
        select(Tarea).where(Tarea.responsable_id == usuario.id, Tarea.estado.in_(reglas.ABIERTOS),
                            Tarea.vence_en.is_not(None), Tarea.vence_en < fin).order_by(Tarea.vence_en).limit(80)
    )).scalars().all()
    ahora = reglas.ahora_utc()
    datos = await svc.serializar_tareas(sesion, [t for t in tareas if not reglas.ya_paso(t, ahora, tz)])
    datos.sort(key=reglas.orden_lista)
    return {"fecha": d.isoformat(), "eventos": ocs, "choques": cruces, "tareas": datos, "por_confirmar": await _cuantos_por_confirmar(sesion)}


@router.post("/verificar")
async def verificar(datos: VerificarEntrada, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """¿Choca este evento (aún sin guardar) con la agenda? Mira las próximas 8 semanas de la
    serie, o el día del evento único."""
    inicio = _con_zona(datos.inicio)
    fin_ev = _con_zona(datos.fin) if datos.fin else None
    ventana_fin = inicio + (timedelta(weeks=8) if datos.recurrencia else timedelta(days=1, hours=1))
    ventana_ini = inicio - timedelta(hours=1)
    extra = EventoAgenda.id != datos.excluir_id if datos.excluir_id else None
    eventos = await _eventos_en(sesion, ventana_ini, ventana_fin, extra, visible_para=usuario.id if usuario else None)
    ocs, _ = await _expandir(sesion, eventos, ventana_ini, ventana_fin)
    propio = ar.ocurrencias(inicio, fin_ev, datos.recurrencia, [], ventana_ini, ventana_fin, svc.zona())
    claves = {_clave_participante(p) for p in datos.participantes}
    candidatas = [
        {"clave": f"nuevo:{i.isoformat()}", "id": -1, "titulo": "(este evento)", "tipo": datos.tipo, "estado": "confirmado",
         "inicio": i, "fin": f, "todo_el_dia": datos.todo_el_dia, "participantes": claves}
        for i, f in propio
    ] + [
        {"clave": o["clave"], "id": o["id"], "titulo": o["titulo"], "tipo": o["tipo"], "estado": o["estado"],
         "inicio": datetime.fromisoformat(o["inicio"]), "fin": datetime.fromisoformat(o["fin"]) if o["fin"] else None,
         "todo_el_dia": o["todo_el_dia"], "participantes": {p["clave"] for p in o["participantes"]}}
        for o in ocs
    ]
    nombres = {p["clave"]: p["nombre"] for o in ocs for p in o["participantes"]}
    salida = []
    for c in ar.choques(candidatas):
        if c["a"].startswith("nuevo:") == c["b"].startswith("nuevo:"):
            continue  # entre otros eventos ya existentes: no es de este
        otro = c["b"] if c["a"].startswith("nuevo:") else c["a"]
        titulo = c["titulo_b"] if c["a"].startswith("nuevo:") else c["titulo_a"]
        salida.append({"clave": otro, "titulo": titulo, "desde": c["desde"].astimezone(svc.zona()).isoformat(), "hasta": c["hasta"].astimezone(svc.zona()).isoformat(),
                       "gravedad": c["gravedad"], "comparten": [nombres.get(k, k) for k in c["comparten"]]})
    return {"choques": salida}


class PegarEntrada(BaseModel):
    texto: str = Field(min_length=1, max_length=60000)
    vinculos: list[str] = []      # p. ej. ['entrada:12'] cuando se pega desde un recibido
    # La ficha ABIERTA (2026-12-08): su cuerpo tal como se ve ahora. Con él, el pegado no busca
    # duplicados ni choques: dice qué cambiaría EN ESTE evento, para volcarlo al formulario.
    evento: dict | None = None


def _en_zona(cuerpo: dict) -> dict:
    """El cuerpo de la ficha con `inicio` y `fin` en la hora de la entidad: el formulario los manda en
    UTC (`toISOString`) y lo pegado viene en hora local, así que compararlos tal cual inventaba un
    cambio de hora en cada pegado."""
    tz = svc.zona()
    salida = dict(cuerpo)
    for k in ("inicio", "fin"):
        v = salida.get(k)
        if isinstance(v, str) and v:
            try:
                salida[k] = _con_zona(datetime.fromisoformat(v.replace("Z", "+00:00"))).astimezone(tz).isoformat()
            except ValueError:
                pass
    return salida


@router.post("/pegar")
async def pegar(datos: PegarEntrada, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """El resultado del prompt de agenda pegado (bloque `agenda-actividades`) → vista previa
    de cada actividad: el evento listo para `POST /eventos`, el evento parecido que ya está
    (con su cuerpo de hoy y qué cambiaría, para actualizarlo en vez de duplicarlo), los choques, y
    quién del equipo o del directorio es cada participante. No escribe nada (2026-10-11,
    servicios/pegado). Con `evento` (la ficha abierta), dice qué cambiaría en ella (2026-12-08)."""
    svc_pegado = opcional("pegado.v1")
    if svc_pegado is None:
        raise HTTPException(503, "Leer lo pegado no está disponible aquí.")
    _puede_escribir(usuario)
    le = svc_pegado.interpretar(datos.texto, ("agenda-actividades",))
    if not le.valido:
        raise HTTPException(422, {"codigo": "pegado_invalido", "errores": le.errores, "avisos": le.avisos,
                                  "formatos": [f for f in svc_pegado.formatos() if f["tipo"] == "agenda-actividades"]})
    equipo = [c for c in await svc.identidad.cuentas() if c["activo"]]
    directorio = opcional("personas.v1")
    personas = await directorio.activas() if directorio is not None else []
    bloque = le.esquema.bloque("actividad")
    etiquetas = {k: d.get("etiqueta") or k for k, d in bloque.items()}
    actividades: list[dict] = []
    recibidos: dict[str, dict | None] = {}
    for i, a in enumerate(le.valores.get("actividades") or [], 1):
        inicio, fin, todo_el_dia, avisos = ar.momentos_de_pegado(a)
        descripcion = [a["descripcion"]] if a.get("descripcion") else []
        for k in ("convoca", "confirmacion", "accion_previa", "prioridad"):
            if a.get(k):
                descripcion.append(f"{etiquetas.get(k, k)}: {a[k]}")
        participantes, sin_casar = [], []
        for nombre in a.get("participa") or []:
            p = _casar_participante(nombre, equipo, personas)
            (participantes if p else sin_casar).append(p or nombre)
        responsable_id = None
        if a.get("responsable"):
            r = _casar_participante(a["responsable"], equipo, [])
            responsable_id = r["usuario_id"] if r else None
        evento = {
            "titulo": a["titulo"][:300], "descripcion": "\n".join(descripcion), "tipo": a.get("tipo") or "otro",
            "estado": ar.estado_de_pegado(a.get("confirmacion")), "inicio": inicio, "fin": fin, "todo_el_dia": todo_el_dia,
            "lugar": (a.get("lugar") or "")[:300], "modalidad": a.get("modalidad") or "presencial",
            "enlace": a.get("enlace") or "", "responsable_id": responsable_id,
            "participantes": participantes, "vinculos": list(datos.vinculos),
            "recordatorio_minutos": a.get("recordatorio"),
        }
        # El documento que convoca, si ya está en la Mesa de Partes (2026-12-31): se vincula al agendar.
        numero = a.get("documento") or ""
        if numero not in recibidos:
            recibidos[numero] = await _recibido_del_documento(sesion, numero)
        if datos.evento is not None:
            # Pegando SOBRE la ficha abierta: ni parecidos ni choques; solo qué cambiaría aquí.
            actividades.append({
                "n": i, "evento": evento, "existente": None, "choques": [],
                "cambios": ar.cambios_de_pegado(_en_zona(datos.evento), evento),
                "participantes_sin_casar": sin_casar, "documento": numero, "convoca": a.get("convoca") or "",
                "recibido": recibidos[numero], "avisos": avisos,
                "recordatorio_minutos": a.get("recordatorio"),
                "dudas": {k.split(".", 1)[1]: v for k, v in le.dudas.items() if k.startswith(f"actividades[{i}].")},
                "estado": "ficha",
            })
            continue
        existente = await svc.evento_parecido(sesion, evento["titulo"], inicio, todo_el_dia)
        if existente:
            # Volver a pegar la misma actividad ACTUALIZA la que ya está (2026-12-08): se devuelve su
            # cuerpo de hoy, listo para `PUT /eventos/{id}`, y qué cambiaría con lo que trae el prompt.
            # La persona marca fila por fila; sin cambios, se queda en vincular, como antes.
            ya = await sesion.get(EventoAgenda, existente["id"])
            if ya is not None:
                actual = (await svc.serializar_eventos(sesion, [ya]))[ya.id]
                existente["cuerpo"] = ar.cuerpo_de_evento(actual)
                existente["cambios"] = ar.cambios_de_pegado(actual, evento)
        verificacion = VerificarEntrada(inicio=datetime.fromisoformat(inicio), fin=datetime.fromisoformat(fin) if fin else None,
                                        todo_el_dia=todo_el_dia, tipo=evento["tipo"],
                                        participantes=[ParticipanteEntrada(**p) for p in participantes])
        choques_ = (await verificar(verificacion, usuario, sesion))["choques"] if not todo_el_dia else []
        actividades.append({
            "n": i, "evento": evento, "existente": existente, "choques": choques_,
            "participantes_sin_casar": sin_casar, "documento": numero, "convoca": a.get("convoca") or "",
            "recibido": recibidos[numero], "avisos": avisos,
            "recordatorio_minutos": a.get("recordatorio"),
            "dudas": {k.split(".", 1)[1]: v for k, v in le.dudas.items() if k.startswith(f"actividades[{i}].")},
            "estado": "existente" if existente else ("con_choques" if choques_ else "nuevo"),
        })
    return {"lectura": le.como_dict(), "actividades": actividades, "resto": le.resto,
            # Lo que la IA dejó dicho (lo que no consta, lo que hay que confirmar): antes se leía y no se mostraba.
            "observaciones": [str(o) for o in le.valores.get("observaciones") or [] if str(o).strip()]}


async def _recibido_del_documento(sesion: AsyncSession, numero: str) -> dict | None:
    """El recibido de la Mesa de Partes («recibidos.v1») que ES el documento `numero`: {id: «entrada:N», texto}, o None. El
    buscador devuelve el más parecido; aquí solo vale el mismo número con las mismas siglas (`ar.mismo_documento`)."""
    recibidos = opcional("recibidos.v1")
    if recibidos is None or not numero.strip():
        return None
    f = await recibidos.buscar(documento=numero)
    if not f or not ar.mismo_documento(numero, f.get("documento") or ""):
        return None
    clave = f"entrada:{f['id']}"
    return {"id": clave, "texto": (await svc.etiquetas_de(sesion, {clave})).get(clave) or f"Recibido: {f.get('documento')}"}


def _casar_participante(nombre: str, equipo: list[dict], personas: list[dict]) -> dict | None:
    """Un nombre del pegado → el participante del equipo (por nombre completo o cuenta; «identidad.v1») o del directorio
    (nombre completo contenido; «personas.v1»); None si nadie casa sin ambigüedad."""
    n = reglas.normalizar(nombre or "")
    if not n:
        return None
    del_equipo = [u for u in equipo if reglas.normalizar(u["nombre_completo"] or "") == n or reglas.normalizar(u["usuario"] or "") == n
                  or (len(n) >= 8 and n in reglas.normalizar(u["nombre_completo"] or ""))]
    if len(del_equipo) == 1:
        u = del_equipo[0]
        return {"usuario_id": u["id"], "persona_id": None, "nombre": u["nombre_completo"] or u["usuario"], "rol": "acompana", "confirmado": False}
    del_directorio = [p for p in personas if reglas.normalizar(p["nombre"] or "") == n or (len(n) >= 10 and n in reglas.normalizar(p["nombre"] or ""))]
    if len(del_directorio) == 1:
        p = del_directorio[0]
        return {"usuario_id": None, "persona_id": p["id"], "nombre": p["nombre"], "rol": "invitado", "confirmado": False}
    if del_equipo or del_directorio:
        return None   # varios: no se adivina
    # Sin nadie por lo escrito tal cual: el criterio común de la plataforma (`tiqsi.nombres_de_persona`, 2026-11-12), que
    # tolera el orden y alguna palabra de menos («Quispe Rojas, Ana» = «Ana María Quispe Rojas»), si casa con UNO solo.
    try:
        from tiqsi.nombres_de_persona import casar
    except ImportError:
        return None
    u = casar(nombre, equipo, lambda x: x["nombre_completo"])
    if u is not None:
        return {"usuario_id": u["id"], "persona_id": None, "nombre": u["nombre_completo"] or u["usuario"], "rol": "acompana", "confirmado": False}
    p = casar(nombre, personas, lambda x: x["nombre"])
    if p is not None:
        return {"usuario_id": None, "persona_id": p["id"], "nombre": p["nombre"], "rol": "invitado", "confirmado": False}
    return None


@router.get("/eventos/{eid}")
async def ver(eid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    e = await sesion.get(EventoAgenda, eid)
    if e is None:
        raise HTTPException(404, "El evento no existe.")
    return (await svc.serializar_eventos(sesion, [e]))[e.id]


# --- escritura -----------------------------------------------------------------------------


async def _poner_participantes(sesion: AsyncSession, e: EventoAgenda, lista: list[ParticipanteEntrada], quien: Usuario) -> None:
    with acciones.como_http():
        await acciones.poner_participantes(sesion, e, lista, quien)


_aplicar = acciones.aplicar_evento


@router.post("/eventos")
async def crear(datos: EventoEntrada, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    with acciones.como_http():
        acciones.puede_escribir(usuario)
        return await acciones.crear_evento(sesion, datos, usuario)


@router.put("/eventos/{eid}")
async def cambiar(eid: int, datos: EventoEntrada, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Reemplaza el evento (toda la serie si se repite). Reenviar todo: lo que no viaja se borra."""
    _puede_escribir(usuario)
    _validar(datos)
    e = await sesion.get(EventoAgenda, eid)
    if e is None:
        raise HTTPException(404, "El evento no existe.")
    if datos.version is not None and datos.version != e.version:
        raise HTTPException(409, {"codigo": "evento_modificado", "mensaje": "Otra persona cambió este evento: se recargó la versión vigente."})
    era_solicitud = not ar.en_calendario(e.estado)
    estado_antes, inicio_antes = e.estado, e.inicio
    origen = f"evento:{e.id}"
    vinculos_antes = set((await svc.vinculos_de(sesion, [origen])).get(origen, []))
    _aplicar(e, datos)
    e.version += 1
    e.actualizado_por = usuario.id
    # Cancelado, descartado o con otra fecha desde la ficha: el mismo hecho que la orden del bot (2026-11-12).
    # Confirmar moviendo la fecha es confirmar: lo cuenta `evento.creado`, con la fecha nueva (2026-11-24).
    confirmada = era_solicitud and ar.en_calendario(e.estado)
    emitido = svc.emitir_cambio_evento(sesion, e, estado_antes, None if confirmada else inicio_antes, usuario)
    await _poner_participantes(sesion, e, datos.participantes, usuario)
    await svc.poner_vinculos(sesion, origen, datos.vinculos, usuario.id)
    await agenda_detectada.retirar_eco(sesion, e, datos.vinculos)
    if era_solicitud:
        # Confirmado desde la ficha.
        await svc.anunciar_evento(sesion, e, usuario, clave=f"evento:{e.id}:creado:v{e.version}" if confirmada else None)
    else:
        # Un recibido que pedía agendar y se vincula al editar lo que ya estaba: como `vincular` (2026-11-09).
        await svc.anunciar_recibidos(sesion, e, usuario, [d.strip() for d in datos.vinculos if d.strip() not in vinculos_antes],
                                     solo_para_agendar=True)
    await sesion.commit()
    if emitido not in svc.LOS_PONE_AL_DIA_EL_ANFITRION:
        await svc.propagar(f"evento:{e.id}")
    await sesion.refresh(e)
    return (await svc.serializar_eventos(sesion, [e]))[e.id]


class VincularEntrada(BaseModel):
    destino: str  # «entrada:12», «doc:3»…


@router.post("/eventos/{eid}/vincular")
async def vincular(eid: int, datos: VincularEntrada, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Añade UN vínculo al evento sin tocar lo demás (p. ej. el recibido que lo cita, desde
    Recibidos); los que ya tenía se conservan."""
    _puede_escribir(usuario)
    e = await sesion.get(EventoAgenda, eid)
    if e is None:
        raise HTTPException(404, "El evento no existe.")
    if not reglas.vinculo_valido(datos.destino):
        raise HTTPException(422, "Vínculo no válido.")
    origen = f"evento:{e.id}"
    actuales = (await svc.vinculos_de(sesion, [origen])).get(origen, [])
    await svc.poner_vinculos(sesion, origen, [*actuales, datos.destino.strip()], usuario.id)
    e.actualizado_por = usuario.id
    await agenda_detectada.retirar_eco(sesion, e, [datos.destino.strip()])
    if datos.destino.strip() not in actuales:
        # El recibido que pedía agendar y se vincula a lo que ya estaba en la agenda: pasó a la agenda (2026-11-09). Un
        # recibido que solo lo cita o le da seguimiento, no.
        await svc.anunciar_recibidos(sesion, e, usuario, [datos.destino.strip()], solo_para_agendar=True)
    await sesion.commit()
    return (await svc.serializar_eventos(sesion, [e]))[e.id]


@router.post("/eventos/{eid}/omitir")
async def omitir(eid: int, datos: OmitirEntrada, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Quita UNA ocurrencia de una serie («no habrá sesión este martes»); la serie sigue."""
    _puede_escribir(usuario)
    e = await sesion.get(EventoAgenda, eid)
    if e is None:
        raise HTTPException(404, "El evento no existe.")
    try:
        fecha = date.fromisoformat(datos.fecha[:10]).isoformat()
    except ValueError:
        raise HTTPException(422, "Fecha AAAA-MM-DD.")
    if not e.recurrencia:
        raise HTTPException(422, "Solo una serie tiene ocurrencias que omitir; un evento único se suspende o se elimina.")
    e.excepciones = sorted(set(e.excepciones or []) | {fecha})
    e.version += 1
    e.actualizado_por = usuario.id
    await sesion.commit()
    return {"ok": True, "excepciones": e.excepciones}


@router.post("/eventos/{eid}/ocurrencia")
async def ocurrencia(eid: int, datos: OcurrenciaEntrada, usuario: Usuario = Depends(usuario_actual),
                     sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Pone lo de UNA fecha de una serie, sin tocar las demás (2026-11-11, Edison: «el responsable… cada día se cambia
    manualmente»): su responsable, su título (el de su sesión, con su número), su agenda o su estado (2026-11-24; con
    `alcance` «siguientes», el de esa fecha y las que siguen). Lo que no viaja se conserva;
    None o "" lo quita (vuelve a lo de la serie, `minka/ocurrencias.py`). Es una edición: sube la versión y pone al día
    los avisos del chat que la muestran."""
    _puede_escribir(usuario)
    e = await sesion.get(EventoAgenda, eid)
    if e is None:
        raise HTTPException(404, "El evento no existe.")
    if not e.recurrencia:
        raise HTTPException(422, "Solo una serie tiene fechas propias; un evento único se edita en su ficha.")
    if datos.version is not None and datos.version != e.version:
        raise HTTPException(409, {"codigo": "evento_modificado", "mensaje": "Otra persona cambió este evento: se recargó la versión vigente."})
    try:
        fecha = date.fromisoformat(datos.fecha[:10]).isoformat()
    except ValueError:
        raise HTTPException(422, "Fecha AAAA-MM-DD.")
    cambios = {k: getattr(datos, k) for k in oc.CAMPOS if k in datos.model_fields_set}
    if "responsable_id" in cambios and cambios["responsable_id"]:
        with acciones.como_http():
            await acciones.responsable_valido(cambios["responsable_id"])
    nuevas = oc.poner(e.ocurrencias, fecha, cambios)
    estado_antes = oc.estado_en(nuevas, fecha, e.estado)
    if datos.estado:
        if e.estado not in oc.ESTADOS:
            raise HTTPException(422, "La serie está por confirmar: confírmela antes de cambiar el estado de una fecha.")
        if datos.estado not in oc.ESTADOS or datos.alcance not in oc.ALCANCES:
            raise HTTPException(422, "Estado o alcance desconocido.")
        nuevas = oc.poner_estado(nuevas, fecha, datos.estado, datos.alcance, e.estado)
    if nuevas != (e.ocurrencias or {}):
        e.ocurrencias = nuevas
        e.version += 1
        e.actualizado_por = usuario.id
        contado = svc.emitir_estado_en_serie(sesion, e, fecha, estado_antes, oc.estado_en(nuevas, fecha, e.estado), datos.alcance, usuario)
        await sesion.commit()
        if not contado:
            await svc.propagar(f"evento:{e.id}")
        await sesion.refresh(e)
    return (await svc.serializar_eventos(sesion, [e]))[e.id]


@router.post("/eventos/{eid}/confirmar")
async def confirmar(eid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Un clic para dar por buena una SOLICITUD (por confirmar, o descartada que se recupera):
    pasa al calendario sin reenviar el evento entero (2026-10-08, desde el visor del documento;
    2026-10-18, desde la lista «Por confirmar»). Entonces la cuenta el tema «Agenda» del chat."""
    with acciones.como_http():
        acciones.puede_escribir(usuario)
        return await acciones.confirmar_evento(sesion, await acciones.evento(sesion, eid), usuario)


class RespuestaEntrada(BaseModel):
    destino: str = Field(..., max_length=40)          # «doc:12»: el oficio del invitado
    estado: str | None = Field(None, max_length=20)   # confirma | reprograma | cancela; None = sin respuesta
    medio: str | None = Field(None, max_length=20)
    fecha: str | None = Field(None, max_length=10)
    nota: str | None = Field(None, max_length=300)


@router.put("/eventos/{eid}/respuesta")
async def responder(eid: int, datos: RespuestaEntrada, usuario: Usuario = Depends(usuario_actual),
                    sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """La respuesta de UN invitado, a mano (2026-12-15, Edison: «confirmar por invitado, no en general»): confirmó, pide
    reprogramar o no asistirá, y por qué medio. La actividad no cambia de fecha; si estaba por confirmar y con esta ya
    confirmaron todos, se confirma (`respuestas.confirmar_si_todos`, 2026-12-16)."""
    from minka import respuestas as rs

    with acciones.como_http():
        acciones.puede_escribir(usuario)
        e = await acciones.evento(sesion, eid)
    destino = datos.destino.strip()
    if not rs.es_invitado(destino):
        raise HTTPException(422, "Solo un documento de la entidad es un invitado (doc:N).")
    try:
        r = rs.normalizar(datos.estado, datos.medio, datos.fecha, datos.nota)
        cambio = await rs.poner(sesion, e.id, destino, r, origen="manual", por=usuario.id)
    except LookupError as x:
        raise HTTPException(404, str(x)) from None
    except ValueError as x:
        raise HTTPException(422, str(x)) from None
    if cambio:
        from minka import eventos as salida

        salida.bitacora(sesion, usuario.id, "agenda", f"Respuesta de {destino} a la actividad {e.id}: "
                        + (f"{rs.ESTADOS[r['estado']].lower()} ({rs.MEDIOS[r['medio']]})" if r else "sin respuesta"))
        e.actualizado_por = usuario.id
        await sesion.commit()
        # Ya no queda ningún invitado por confirmar: la actividad se confirma sola (2026-12-16).
        await rs.confirmar_si_todos(sesion, e, usuario.id)
    await sesion.refresh(e)
    return (await svc.serializar_eventos(sesion, [e]))[e.id]


class PrivadoEntrada(BaseModel):
    privado: bool


@router.put("/eventos/{eid}/privado")
async def privado(eid: int, datos: PrivadoEntrada, usuario: Usuario = Depends(usuario_actual),
                  sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Reserva la actividad o la publica (2026-12-09, Edison: «que no mandes mensajes a Telegram
    hasta que yo active a público»). Mientras está reservada solo la ven quien la creó y su
    responsable, no entra en el ICS ni en lo que Minka le entrega a Qillqa, y ningún cambio suyo
    sale al chat ni al Telegram. Al publicarla se anuncia por primera vez."""
    with acciones.como_http():
        acciones.puede_escribir(usuario)
        return await acciones.reservar_evento(sesion, await acciones.evento(sesion, eid), datos.privado, usuario)


class EstadoEntrada(BaseModel):
    estado: str


@router.post("/eventos/{eid}/estado")
async def cambiar_estado(eid: int, datos: EstadoEntrada, usuario: Usuario = Depends(usuario_actual),
                         sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Cambia SOLO el estado, desde la tarjeta del calendario (2026-11-24): lo demás no viaja ni se toca."""
    with acciones.como_http():
        acciones.puede_escribir(usuario)
        return await acciones.cambiar_estado_evento(sesion, await acciones.evento(sesion, eid), datos.estado, usuario)


class ReprogramarEntrada(BaseModel):
    inicio: datetime
    fin: datetime | None = None
    todo_el_dia: bool = False
    version: int | None = None


@router.post("/eventos/{eid}/reprogramar")
async def reprogramar(eid: int, datos: ReprogramarEntrada, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Cambia SOLO la fecha y la hora (el diputado suele moverlas, 2026-10-18): lo demás no viaja
    ni se toca. Un fin sin enviar conserva la duración que tenía."""
    with acciones.como_http():
        acciones.puede_escribir(usuario)
        return await acciones.reprogramar_evento(sesion, await acciones.evento(sesion, eid), datos, usuario)


@router.post("/eventos/{eid}/descartar")
async def descartar(eid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """«No se hará» para una solicitud (2026-10-18): queda como descartada, con su historia y sus
    vínculos (el recibido del gremio sigue diciendo qué se pidió), fuera de la lista y del
    calendario. Lo detectado en un documento no vuelve a proponerse."""
    with acciones.como_http():
        acciones.puede_escribir(usuario)
        return await acciones.descartar_evento(sesion, await acciones.evento(sesion, eid), usuario)


class ReemplazoEntrada(BaseModel):
    evento: EventoEntrada                      # la reunión nueva: tema, convocados, hora, lugar
    motivo: str = Field(min_length=1, max_length=500)
    avisar: bool = True                        # falso: nada sale al chat ni a Telegram (reservado, tampoco)
    version: int | None = None                 # la del evento que se reemplaza


@router.post("/eventos/{eid}/reemplazar")
async def reemplazar(eid: int, datos: ReemplazoEntrada, usuario: Usuario = Depends(usuario_actual),
                     sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """«Reemplazar por otra reunión» (2026-12-15, minka/reemplazo.py): el evento nuevo y el viejo cancelado, citados con
    el motivo; los documentos pasan al nuevo. Devuelve la ficha del nuevo."""
    with acciones.como_http():
        acciones.puede_escribir(usuario)
        _validar(datos.evento)
        datos.evento.version = datos.version
        return await acciones.reemplazar_evento(sesion, await acciones.evento(sesion, eid), datos.evento, datos.motivo,
                                                datos.avisar, usuario)


@router.get("/eventos/{eid}/documentos")
async def documentos_del_evento(eid: int, usuario: Usuario = Depends(usuario_actual),
                                sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Los documentos vinculados, en qué va cada uno y cuáles anuncian otra fecha, hora o tema que el evento (la alerta
    de la ficha), con lo que corresponde hacer con cada uno y el texto nuevo sugerido."""
    with acciones.como_http():
        return await acciones.documentos_del_evento(sesion, await acciones.evento(sesion, eid))


class DesvincularEntrada(BaseModel):
    destino: str = Field(..., max_length=40)


@router.post("/eventos/{eid}/desvincular")
async def desvincular(eid: int, datos: DesvincularEntrada, usuario: Usuario = Depends(usuario_actual),
                      sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Quita UN vínculo del evento sin tocar lo demás ni avisar a nadie."""
    with acciones.como_http():
        acciones.puede_escribir(usuario)
        return await acciones.desvincular_documento(sesion, await acciones.evento(sesion, eid), datos.destino.strip(), usuario)


class ParecidoEntrada(BaseModel):
    titulo: str = Field(min_length=1, max_length=300)
    inicio: str = ""
    todo_el_dia: bool = False
    excluir_id: int | None = None


# --- lo que la actividad dice en el grupo de Telegram (2026-12-07) -----------------------------
# Edison, el 2026-12-07, después de que un «Delete all from …» de Telegram Desktop borrara todos los mensajes del bot
# en el grupo: lo que Qillqa manda a Telegram se gobierna desde Qillqa, desde la ficha del registro, y no con botones
# dentro de los mensajes de Telegram. La ficha de la actividad hace lo mismo que la de la Mesa de Partes y la de un
# documento, por «redaccion.v1» del anfitrión: ver qué copia tiene y en qué tema, quitarla del grupo (sin tocar nada
# en la Agenda) y volver a enviar el aviso con los datos de hoy, citando el anterior. Sin anfitrión (o con otra
# versión), `disponible: False` con su motivo y la ficha deja las acciones apagadas.
SIN_REDACCION = "El chat no está disponible desde aquí."


def _redaccion(*funciones: str):
    """«redaccion.v1» si ofrece esas funciones; None si el anfitrión no está o es de otra versión."""
    r = opcional("redaccion.v1")
    return r if r is not None and all(hasattr(r, f) for f in funciones) else None


async def _copias_de_eventos(ids) -> dict[int, list[dict]] | None:
    """{evento_id: [copia]} de lo que el chat publicó en el grupo, en UNA lectura para toda la vista (2026-12-07).

    Nace del día en que la casilla «Delete all from …» de Telegram Desktop borró todos los mensajes del bot y nadie
    supo de qué actividades se había ido el aviso. `None` (no `{}`) cuando el chat no puede contestar: entonces la
    marca no se pinta, porque «no se sabe» no es «no salió»."""
    claves = {int(i) for i in ids or () if i}
    if not claves:
        return {}
    try:
        redaccion = _redaccion("copias_telegram")
    except Exception:  # noqa: BLE001 — sin anfitrión montado (una prueba, la ventana suelta): no se sabe, y ya
        return None
    if redaccion is None:
        return None
    try:
        filas = await redaccion.copias_telegram([f"evento:{i}" for i in sorted(claves)])
    except Exception:  # noqa: BLE001 — la agenda se abre igual, sin la marca
        log.warning("El chat no respondió por las copias en el grupo de %s actividades.", len(claves), exc_info=True)
        return None
    salida: dict[int, list[dict]] = {i: [] for i in claves}
    for fila in filas or ():
        clave = str((fila or {}).get("entidad") or "")
        numero = clave[len("evento:"):] if clave.startswith("evento:") else ""
        if numero.isdigit() and int(numero) in salida:
            salida[int(numero)].append(dict(fila))
    return salida


class QuitarCopiaEntrada(BaseModel):
    mensaje_id: int


class ReenviarEntrada(BaseModel):
    """`tema`: la clave del tema del chat; vacío, el que le dan las reglas según cómo está la actividad (por confirmar
    o confirmada) y de qué tipo es. `texto`: el aviso ajustado a mano; vacío, el automático."""

    tema: str = Field("", max_length=60)
    texto: str = Field("", max_length=4000)
    responde_a_id: int | None = None


@router.get("/eventos/{eid}/telegram")
async def copias_en_telegram(eid: int, usuario: Usuario = Depends(usuario_actual),
                             sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Qué dijo esta actividad en el grupo: `copias` (la copia viva en Telegram, con su tema y desde cuándo) y
    `avisos` (los mensajes del chat sobre ella, para elegir cuál citar al volver a enviarla). Solo lectura."""
    if await sesion.get(EventoAgenda, eid) is None:
        raise HTTPException(404, "El evento no existe.")
    redaccion = _redaccion("copias_telegram", "avisos_de")
    if redaccion is None:
        return {"disponible": False, "motivo": SIN_REDACCION, "copias": [], "avisos": []}
    entidad = f"evento:{eid}"
    return {"disponible": True, "motivo": "",
            "copias": list(await redaccion.copias_telegram([entidad])),
            "avisos": list(await redaccion.avisos_de(entidad))}


@router.get("/eventos/{eid}/telegram/vista-previa")
async def vista_previa_en_telegram(eid: int, usuario: Usuario = Depends(usuario_actual),
                                   sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """El aviso tal como saldrá al volver a enviarlo, para verlo antes. No escribe nada."""
    if await sesion.get(EventoAgenda, eid) is None:
        raise HTTPException(404, "El evento no existe.")
    redaccion = _redaccion("vista_previa_actividad")
    if redaccion is None:
        return {"disponible": False, "texto": ""}
    try:
        texto = await redaccion.vista_previa_actividad(eid)
    except Exception:  # noqa: BLE001 — sin vista previa, la ficha lo dice y no ofrece enviar a ciegas
        log.warning("No se pudo componer el aviso de la actividad %s.", eid, exc_info=True)
        return {"disponible": False, "texto": ""}
    return {"disponible": bool(texto), "texto": texto or ""}


@router.post("/eventos/{eid}/telegram/quitar")
async def quitar_de_telegram(eid: int, datos: QuitarCopiaEntrada, usuario: Usuario = Depends(usuario_actual),
                             sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Saca del grupo de Telegram la copia de ese aviso. NO TOCA NADA en la Agenda ni en el chat: la actividad y su
    mensaje quedan como estaban. → {quitado, motivo}."""
    _puede_escribir(usuario)
    if await sesion.get(EventoAgenda, eid) is None:
        raise HTTPException(404, "El evento no existe.")
    redaccion = _redaccion("quitar_de_telegram")
    if redaccion is None:
        return {"quitado": False, "motivo": SIN_REDACCION}
    return dict(await redaccion.quitar_de_telegram(datos.mensaje_id))


@router.post("/eventos/{eid}/telegram/reenviar")
async def reenviar_a_telegram(eid: int, datos: ReenviarEntrada, usuario: Usuario = Depends(usuario_actual),
                              sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Vuelve a enviar el aviso de la actividad al chat y, por el puente, al grupo: con los datos de HOY (o el texto
    que se escribió), en el tema que le toca (o el que se eligió) y citando un aviso anterior. No cambia la actividad.
    → {mensaje_id, canal}."""
    _puede_escribir(usuario)
    if await sesion.get(EventoAgenda, eid) is None:
        raise HTTPException(404, "El evento no existe.")
    redaccion = _redaccion("reenviar_actividad")
    if redaccion is None:
        raise HTTPException(409, SIN_REDACCION)
    try:
        return dict(await redaccion.reenviar_actividad(eid, datos.tema, datos.texto, datos.responde_a_id))
    except LookupError as e:
        raise HTTPException(409, str(e)) from e


@router.post("/parecido")
async def parecido(datos: ParecidoEntrada, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """¿Ya está en la agenda (o por confirmar) algo parecido ese día? La ficha lo pregunta antes de
    agendar (2026-10-18), con el mismo criterio que el pegado y Recibidos."""
    ya = await svc.evento_parecido(sesion, datos.titulo, datos.inicio, datos.todo_el_dia)
    if ya and datos.excluir_id and ya["id"] == datos.excluir_id:
        ya = None
    return {"parecido": ya}


@router.delete("/eventos/{eid}")
async def eliminar(eid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    _puede_escribir(usuario)
    e = await sesion.get(EventoAgenda, eid)
    if e is None:
        raise HTTPException(404, "El evento no existe.")
    # Un evento DETECTADO en un documento (servicios/agenda_detectada.py) lo puede borrar cualquiera
    # que escriba en la agenda; y no vuelve a proponerse.
    if e.origen != "detectado" and e.creado_por != usuario.id and usuario.rol != "administrador":
        raise HTTPException(403, "Solo quien creó el evento (o el administrador) puede eliminarlo; puede cancelarlo.")
    if e.origen == "detectado" and e.externo_id:
        await agenda_detectada.descartar_evento(sesion, e)
    await svc.quitar_vinculos(sesion, f"evento:{e.id}")
    ajuste = await _ajuste_sr(sesion)   # sus fechas reactivadas en la Semana de representación se van con él
    if any(r.startswith(f"{e.id}:") for r in ajuste["reactivadas"]):
        await _guardar_ajuste_sr(sesion, {**ajuste, "reactivadas": [r for r in ajuste["reactivadas"] if not r.startswith(f"{e.id}:")]})
    await sesion.delete(e)
    await sesion.commit()
    return {"ok": True}


# --- ICS -----------------------------------------------------------------------------------


async def _ics(sesion: AsyncSession, u: Usuario, solo_mias: bool, con_tareas: bool) -> str:
    tz = svc.zona()
    ahora = reglas.ahora_utc()
    # Lo reservado no entra en el ICS: es una suscripción que sale del sistema (2026-12-09).
    consulta = select(EventoAgenda).where(or_(EventoAgenda.recurrencia.is_not(None), EventoAgenda.inicio > ahora - timedelta(days=120)),
                                          EventoAgenda.estado.notin_(ar.SOLICITUD), EventoAgenda.privado.is_(False))
    if solo_mias:
        ids = select(EventoParticipante.evento_id).where(EventoParticipante.usuario_id == u.id)
        consulta = consulta.where(or_(EventoAgenda.id.in_(ids), EventoAgenda.responsable_id == u.id))
    eventos = (await sesion.execute(consulta.order_by(EventoAgenda.inicio).limit(3000))).scalars().all()
    # Lo omitido por la Semana de representación o el receso sale también del calendario externo (una fecha más que no va).
    ordinarias = await reglas_ordinarias(sesion, eventos, ahora - timedelta(days=120), ahora + VENTANA_MAXIMA)

    def inactivas(e: EventoAgenda) -> set[str]:
        """Las fechas de la serie que no se realizan por su estado (2026-11-24): salen también del calendario externo."""
        if not e.recurrencia or not oc.tiene_estados(e.ocurrencias):
            return set()
        fechas = (i.astimezone(tz).date().isoformat() for i, _f in _ocurrencias(e, ahora - timedelta(days=120), ahora + VENTANA_MAXIMA))
        return {f for f in fechas if oc.estado_en(e.ocurrencias, f, e.estado) in ar.INACTIVOS}

    def excepciones_de(e: EventoAgenda) -> list[str]:
        fuera = inactivas(e)
        return sorted(set(excepciones(e) or []) | fuera) if fuera else excepciones(e)

    def estado_de(e: EventoAgenda) -> str:
        # Una serie suspendida con fechas que sí van: las que no, son excepciones; ella, confirmada.
        return "confirmado" if e.recurrencia and e.estado in ar.INACTIVOS and oc.tiene_estados(e.ocurrencias) else e.estado

    def excepciones(e: EventoAgenda) -> list[str]:
        if not ar.es_ordinaria(e.tipo, e.recurrencia, e.titulo):
            return e.excepciones
        fechas = (i.astimezone(tz).date().isoformat() for i, _f in _ocurrencias(e, ahora - timedelta(days=120), ahora + VENTANA_MAXIMA))
        omitidas = [f for f in fechas if ordinarias.de(e.id, e.tipo, e.recurrencia, f, e.titulo).omitir]
        return sorted(set(e.excepciones or []) | set(omitidas))

    filas = [
        {"uid": f"evento-{e.id}", "titulo": e.titulo, "descripcion": e.descripcion, "lugar": e.lugar, "enlace": e.enlace,
         "inicio": e.inicio, "fin": e.fin, "todo_el_dia": e.todo_el_dia, "recurrencia": e.recurrencia,
         "excepciones": excepciones_de(e), "estado": estado_de(e), "tipo": e.tipo, "actualizado": e.actualizado_en}
        for e in eventos
    ]
    if con_tareas:
        tareas = (await sesion.execute(
            select(Tarea).where(Tarea.responsable_id == u.id, Tarea.estado.in_(reglas.ABIERTOS), Tarea.vence_en.is_not(None))
            .limit(1000)
        )).scalars().all()
        for t in tareas:
            filas.append({
                "uid": f"tarea-{t.id}", "titulo": f"Tarea: {t.titulo[:200]}", "descripcion": t.descripcion,
                "inicio": t.vence_en if t.con_hora else datetime.combine(t.vence_en.astimezone(tz).date(), time(0), tz),
                "fin": (t.vence_en + timedelta(minutes=30)) if t.con_hora else None, "todo_el_dia": not t.con_hora,
                "estado": "confirmado", "actualizado": t.actualizado_en,
            })
    nombre = f"Agenda — {u.nombre_completo}" if solo_mias else "Agenda de la entidad"
    return ar.exportar_ics(filas, nombre, tz, ahora)


def _respuesta_ics(texto: str, descargar: bool) -> Response:
    cabeceras = {"Cache-Control": "no-cache, private"}
    if descargar:
        cabeceras["Content-Disposition"] = 'attachment; filename="agenda.ics"'
    return Response(content=texto, media_type="text/calendar; charset=utf-8", headers=cabeceras)


@router.get("/exportar.ics")
async def exportar(
    solo_mias: bool = False, tareas: bool = False,
    usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka),
) -> Response:
    return _respuesta_ics(await _ics(sesion, usuario, solo_mias, tareas), True)


@router_ics.get("/api/agenda.ics")
async def suscripcion(
    token: str = Query(min_length=20, max_length=80), solo_mias: bool = False, tareas: bool = False,
    sesion: AsyncSession = Depends(obtener_sesion_minka),
) -> Response:
    hallada = await svc.cuenta_por_token(sesion, token)
    if hallada is None:
        raise HTTPException(404, "Dirección de calendario desconocida o revocada.")
    texto = await _ics(sesion, SimpleNamespace(**hallada[1]), solo_mias, tareas)
    await sesion.commit()
    return _respuesta_ics(texto, False)


@router.get("/token")
async def ver_token(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    fila = await sesion.get(AgendaToken, usuario.id)
    return {"token": fila.token if fila else None, "usado_en": fila.usado_en.isoformat() if fila and fila.usado_en else None}


@router.post("/token")
async def renovar_token(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Crea (o renueva: la anterior deja de servir) la dirección secreta del calendario."""
    fila = await sesion.get(AgendaToken, usuario.id)
    nuevo = secrets.token_urlsafe(32)
    if fila is None:
        sesion.add(AgendaToken(usuario_id=usuario.id, token=nuevo))
    else:
        fila.token, fila.usado_en = nuevo, None
    await sesion.commit()
    return {"token": nuevo, "usado_en": None}


@router.delete("/token")
async def revocar_token(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    await sesion.execute(delete(AgendaToken).where(AgendaToken.usuario_id == usuario.id))
    await sesion.commit()
    return {"token": None}


@router.post("/importar-ics")
async def importar_ics(
    archivo: UploadFile = File(...), aplicar: bool = False, tipo: str = "otro",
    usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka),
) -> dict:
    """Eventos de un .ics (Google Calendar, Outlook, una citación) → agenda. SIMULA por
    omisión; escribe con `aplicar=true`. Lo ya importado (mismo UID) se omite."""
    _puede_escribir(usuario)
    if tipo not in ar.TIPOS:
        raise HTTPException(422, "Tipo de evento desconocido.")
    crudo = await archivo.read()
    if len(crudo) > 10 * 1024 * 1024:
        raise HTTPException(413, "El calendario pasa de 10 MB.")
    try:
        texto = crudo.decode("utf-8-sig")
    except UnicodeDecodeError:
        texto = crudo.decode("latin-1")
    if "BEGIN:VCALENDAR" not in texto.upper():
        raise HTTPException(422, "El archivo no es un calendario ICS.")
    eventos, avisos_ics = ar.importar_ics(texto, svc.zona())
    uids = [e["externo_id"] for e in eventos if e["externo_id"]]
    ya = set((await sesion.execute(select(EventoAgenda.externo_id).where(EventoAgenda.externo_id.in_(uids or ["-"])))).scalars().all())
    # Un evento que salió de ESTE sistema (UID `evento-N@qillqa` del calendario propio; `@sgdp` en los exportados antes del
    # 2026-10-22) ya está.
    propios = {int(m.group(1)) for e in eventos if (m := re.fullmatch(r"evento-(\d+)@(?:qillqa|sgdp)", e["externo_id"] or ""))}
    if propios:
        existentes = set((await sesion.execute(select(EventoAgenda.id).where(EventoAgenda.id.in_(propios)))).scalars().all())
        ya |= {f"evento-{i}@{d}" for i in existentes for d in ("qillqa", "sgdp")}
    nuevos = [e for e in eventos if not e["externo_id"] or e["externo_id"] not in ya]
    resumen = {
        "aplicado": False,
        "nuevos": len(nuevos),
        "ya_importados": len(eventos) - len(nuevos),
        "avisos": avisos_ics[:30],
        "muestra": [
            {"titulo": e["titulo"], "inicio": e["inicio"].astimezone(svc.zona()).isoformat(),
             "fin": e["fin"].astimezone(svc.zona()).isoformat() if e["fin"] else None,
             "todo_el_dia": e["todo_el_dia"], "lugar": e["lugar"], "repite": bool(e["recurrencia"])}
            for e in nuevos[:25]
        ],
    }
    if not aplicar:
        return resumen
    for e in nuevos:
        sesion.add(EventoAgenda(
            titulo=e["titulo"], descripcion=e["descripcion"], tipo=tipo, estado=e["estado"], inicio=e["inicio"], fin=e["fin"],
            todo_el_dia=e["todo_el_dia"], lugar=e["lugar"], enlace=e["enlace"], modalidad="virtual" if e["enlace"] else "presencial",
            recurrencia=e["recurrencia"], excepciones=e["excepciones"], origen="ics", externo_id=e["externo_id"],
            creado_por=usuario.id,
        ))
    await sesion.commit()
    resumen["aplicado"] = True
    return resumen
