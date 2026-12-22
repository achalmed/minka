"""La Agenda en el calendario del teléfono, en los dos sentidos (2026-12-21; Qillqa `docs/decisiones.md` §Contactos y
calendario en el teléfono). La lee y la escribe la app Qillqa de Android (chaski) con un token de alcance «agenda».

Lo que decidió Edison el 2026-12-21:

- **Se ve lo mismo que en Qillqa**: lo publicado y lo reservado que esa cuenta ve en la Agenda (`acciones.visibles_para`,
  con el interruptor de la entidad), sin lo suspendido, cancelado o descartado. Lo por confirmar que se puso en el
  calendario (como lo pinta la web) va como PROVISIONAL.
- **Lo creado en el teléfono nace reservado**, como en la web: no se anuncia hasta publicarlo en Qillqa.
- **Borrar en el teléfono no borra**: la actividad pasa a «cancelada» (de una serie, solo esa fecha), como en la web; lo
  por confirmar, a «descartada», que se recupera.

Y lo que pidió por la tarde («todos los datos posibles… cada cambio que haga en el celular debe sincronizarse a Qillqa y
de Qillqa al celular igual»), con lo recomendado:

- **Viaja todo lo que el calendario del teléfono sabe guardar**: además de título, notas, lugar y horas, el tipo (con
  su color), la modalidad y el enlace, los recordatorios (en los dos sentidos), los invitados (solo bajan: invitar desde
  el teléfono no manda ninguna invitación) y si está por confirmar.
- **Los choques se resuelven campo por campo**: el teléfono manda lo que tenía (`antes`) y lo que quedó. Se aplica lo
  que cambió en el teléfono y nadie cambió en Qillqa; si los dos cambiaron lo mismo, gana Qillqa (`choques`).
- **Una fecha de una serie se cambia sola**: su título o sus notas quedan como propios de esa fecha
  (`ocurrencias.poner`); su hora, su lugar o sus avisos la separan de la serie como actividad aparte
  (`agenda_cambios._separar`, como cuando un oficio la mueve).

Las series viajan ya desplegadas, una actividad por fecha (`clave` «12:2026-12-25»), con las fechas que no van por la Semana
de representación o el receso ya fuera: así el teléfono dice exactamente lo que dice la Agenda, sin traducir la recurrencia ni
sus excepciones.
"""

from __future__ import annotations

import hashlib
import json
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import and_
from sqlalchemy.ext.asyncio import AsyncSession

from tiqsi.puertos import Usuario, usuario_actual

from minka import acciones
from minka import agenda_reglas as ar
from minka import api_agenda as agenda
from minka import tareas as svc
from minka.db import obtener_sesion_minka
from minka.modelos import EventoAgenda

router = APIRouter(prefix="/api/agenda/telefono", tags=["agenda"])

# La ventana que se lleva el teléfono: dos meses atrás (lo reciente se consulta) y un año adelante.
DIAS_ATRAS, DIAS_ADELANTE = 60, 365
# Lo que el teléfono puede cambiar. Lo demás (tipo, modalidad, enlace, invitados, vínculos) solo baja.
EDITABLES = ("titulo", "descripcion", "lugar", "inicio", "fin", "todo_el_dia", "recordatorios")
HORAS = {"inicio", "fin", "todo_el_dia"}
# Lo que una fecha de una serie guarda como propio sin separarse (`ocurrencias.CAMPOS`).
DE_LA_FECHA = {"titulo", "descripcion"}
AVISO_RESERVADA = "Reservada: no se anuncia hasta publicarla en Qillqa."
# El bloque que el teléfono pone al final de las notas con lo que no tiene casilla (modalidad y enlace); no vuelve.
MARCA_BLOQUE = "— Qillqa —"
# Los colores de cada tipo, los de la ficha en imagen (`ficha_imagen.COLOR_TIPO`).
COLOR_TIPO = {"pleno": "#8A6F4E", "comision": "#5E6B7A", "despacho": "#5F7362", "externa": "#7D6A60",
              "semana_representacion": "#8F7038", "medio": "#5D5D62", "otro": "#6F6F74"}


def _invitados(o: dict) -> list[dict]:
    """Quién va, en el orden de la Agenda, sin repetir. Pura."""
    vistos, salida = set(), []
    for p in o.get("participantes") or []:
        nombre = " ".join(str(p.get("nombre") or "").split())
        if not nombre or nombre.lower() in vistos:
            continue
        vistos.add(nombre.lower())
        salida.append({"nombre": nombre, "rol": p.get("rol") or "", "confirmado": bool(p.get("confirmado"))})
    return salida


def para_el_telefono(o: dict) -> dict:
    """Una ocurrencia de `_expandir` como la guarda el calendario del teléfono, con su versión `v`. Pura."""
    serie = bool(o.get("recurrencia"))
    estado = o.get("estado") or "confirmado"
    tipo = o.get("tipo") or "otro"
    recordatorios = o.get("recordatorios")
    datos = {
        "titulo": o.get("titulo") or "",
        "descripcion": o.get("descripcion") or "",
        "lugar": o.get("lugar") or "",
        "inicio": o["inicio"],
        "fin": o.get("fin"),
        "todo_el_dia": bool(o.get("todo_el_dia")),
        "reservada": bool(o.get("privado")),
        "tipo": tipo,
        "color": COLOR_TIPO.get(tipo, COLOR_TIPO["otro"]),
        "estado": estado,
        "provisional": estado == ar.POR_CONFIRMAR,
        "modalidad": o.get("modalidad") or "presencial",
        "enlace": (o.get("enlace") or "").strip(),
        "recordatorios": list(recordatorios) if isinstance(recordatorios, list) else None,
        "invitados": _invitados(o),
    }
    v = hashlib.sha256(json.dumps(datos, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:12]
    return {"clave": o["clave"] if serie else str(o["id"]), "id": o["id"], "serie": serie, "v": v, **datos}


def huella(eventos: list[dict]) -> str:
    """La de la lista entera («clave:v» en orden): si el teléfono ya la tiene, no se le manda nada. Pura."""
    return hashlib.sha256("\n".join(f"{e['clave']}:{e['v']}" for e in sorted(eventos, key=lambda e: e["clave"])).encode()).hexdigest()


def respuesta(eventos: list[dict], la_suya: str | None) -> dict:
    h = huella(eventos)
    if la_suya and la_suya == h:
        return {"huella": h, "igual": True}
    return {"huella": h, "igual": False, "total": len(eventos), "eventos": eventos}


def visibles(ocurrencias: list[dict], por_confirmar: list[dict] | None = None) -> list[dict]:
    """Lo que va al teléfono: lo que está en el calendario y se realiza (o ya se realizó), y lo por confirmar que se puso en
    el calendario, como provisional. Pura."""
    firmes = [o for o in ocurrencias if o.get("estado") not in ar.INACTIVOS and o.get("estado") not in ar.SOLICITUD]
    claves = {o["clave"] for o in firmes}
    provisionales = [o for o in por_confirmar or [] if o.get("estado") == ar.POR_CONFIRMAR and o["clave"] not in claves]
    return [para_el_telefono(o) for o in firmes + provisionales]


async def _lista(sesion: AsyncSession, usuario: Usuario) -> list[dict]:
    hoy = datetime.now(svc.zona()).replace(hour=0, minute=0, second=0, microsecond=0)
    ini, fin = hoy - timedelta(days=DIAS_ATRAS), hoy + timedelta(days=DIAS_ADELANTE)
    rv = await agenda._reservadas_visibles(sesion)
    eventos = await agenda._eventos_en(sesion, ini, fin, None, False, usuario.id, rv)
    ocs, _ = await agenda._expandir(sesion, eventos, ini, fin)
    # Lo por confirmar que se puso en el calendario: lo mismo que pinta el calendario de la web (`api_agenda`).
    puestas = await agenda._eventos_en(sesion, ini, fin, and_(EventoAgenda.estado == ar.POR_CONFIRMAR,
                                                              EventoAgenda.puesta_en_calendario.is_(True)), True, usuario.id, rv)
    propuestas, _ = await agenda._expandir(sesion, puestas, ini, fin) if puestas else ([], [])
    return visibles(ocs, propuestas)


async def _una(sesion: AsyncSession, usuario: Usuario, clave: str) -> dict | None:
    return next((e for e in await _lista(sesion, usuario) if e["clave"] == clave), None)


@router.get("")
async def leer(huella: str | None = None, usuario: Usuario = Depends(usuario_actual),
               sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """La agenda de quien pregunta, desplegada. Con `huella` (la de su última lectura), `igual` si nada cambió."""
    return respuesta(await _lista(sesion, usuario), huella)


class DelTelefono(BaseModel):
    titulo: str = Field(min_length=1, max_length=300)
    descripcion: str = ""
    lugar: str = Field(default="", max_length=300)
    inicio: datetime
    fin: datetime | None = None
    todo_el_dia: bool = False
    # Minutos antes del inicio. None: el teléfono no dice nada de ellos (la app hasta la 0.11).
    recordatorios: list[int] | None = None
    # La versión que tenía el teléfono (al cambiar). Sin `antes` (la app hasta la 0.11): si en Qillqa ya es otra, gana Qillqa.
    v: str = ""
    # Lo que el teléfono tenía de esa actividad (como bajó): con él, los choques se ven campo por campo.
    antes: dict | None = None


def _sin_aviso(texto: str) -> str:
    """Las notas sin la línea que el teléfono le pone a una reservada (`AVISO_RESERVADA`) ni el bloque de lo que no tiene
    casilla (`MARCA_BLOQUE` y lo que le sigue). Pura."""
    lineas = []
    for x in (texto or "").splitlines():
        if x.strip() == MARCA_BLOQUE:
            break
        if x.strip() != AVISO_RESERVADA:
            lineas.append(x)
    return "\n".join(lineas).strip()


def _momento(valor, todo_el_dia: bool):
    """Un inicio o un fin para comparar: la fecha local en uno de todo el día; si no, el instante. Pura."""
    if valor in (None, ""):
        return None
    if isinstance(valor, date) and not isinstance(valor, datetime):
        return valor
    dt = valor if isinstance(valor, datetime) else datetime.fromisoformat(str(valor).replace("Z", "+00:00"))
    dt = acciones.con_zona(dt)
    return dt.astimezone(svc.zona()).date() if todo_el_dia else dt


def normal(d: dict) -> dict:
    """Los EDITABLES de una actividad en una forma que se puede comparar (lo que bajó, lo que el teléfono tenía o lo que
    mandó): las notas sin lo que añade el teléfono, el fin que falta como lo muestra el teléfono (una hora, o el mismo día),
    y sin avisos igual que sin decir nada de ellos. Pura."""
    todo = bool(d.get("todo_el_dia"))
    inicio = _momento(d.get("inicio"), todo)
    fin = _momento(d.get("fin"), todo)
    if fin is None and inicio is not None:
        fin = inicio if todo else inicio + timedelta(hours=1)
    rec = ar.limpiar_recordatorios(d.get("recordatorios")) if d.get("recordatorios") is not None else None
    return {"titulo": " ".join(str(d.get("titulo") or "").split()), "descripcion": _sin_aviso(str(d.get("descripcion") or "")),
            "lugar": str(d.get("lugar") or "").strip(), "inicio": inicio, "fin": fin, "todo_el_dia": todo,
            "recordatorios": tuple(rec or ())}


def decidir(actual: dict, antes: dict | None, ahora: dict) -> tuple[dict, list[str]]:
    """(lo que se aplica, en la forma de `normal`; los campos en que ganó Qillqa). Con `antes`: lo que cambió en el teléfono
    respecto de lo que tenía, salvo lo que también cambió (de otro modo) en Qillqa. Sin `antes` (una app anterior): todo lo
    distinto de lo de Qillqa. Las horas van juntas: si cambió el inicio, el fin o el día entero, viajan las tres. Pura."""
    a, n = normal(actual), normal(ahora)
    en_qillqa: set[str] = set()
    if antes is None:
        cambios, choques = {k for k in EDITABLES if n[k] != a[k]}, set()
    else:
        b = normal(antes)
        en_qillqa = {k for k in EDITABLES if a[k] != b[k]}
        cambios = {k for k in EDITABLES if n[k] != b[k] and n[k] != a[k]}   # lo igual a Qillqa ya está
        choques = cambios & en_qillqa
    if cambios & HORAS:
        if en_qillqa & HORAS:   # las horas son una sola cosa: si Qillqa movió alguna, gana Qillqa en las tres
            choques |= HORAS
        else:
            cambios |= HORAS
    cambios -= choques
    return {k: n[k] for k in EDITABLES if k in cambios}, sorted(choques)


@router.post("")
async def crear(datos: DelTelefono, usuario: Usuario = Depends(usuario_actual),
                sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Una actividad creada en el calendario del teléfono: nace reservada y confirmada, de tipo «otro». Devuelve cómo queda."""
    extra = {"recordatorios": ar.limpiar_recordatorios(datos.recordatorios) or []} if datos.recordatorios is not None else {}
    entrada = agenda.EventoEntrada(titulo=datos.titulo.strip(), descripcion=_sin_aviso(datos.descripcion), lugar=datos.lugar,
                                   inicio=datos.inicio, fin=datos.fin, todo_el_dia=datos.todo_el_dia, privado=True, **extra)
    with acciones.como_http():
        acciones.puede_escribir(usuario)
        ficha = await acciones.crear_evento(sesion, entrada, usuario, origen="telefono")
    return await _una(sesion, usuario, str(ficha["id"])) or {"clave": str(ficha["id"]), "id": ficha["id"], "fuera": True}


def _conflicto(codigo: str, mensaje: str, actual: dict | None) -> HTTPException:
    return HTTPException(409, {"codigo": codigo, "mensaje": mensaje, "actual": actual})


def _instante(v, tz) -> datetime | None:
    if v is None or isinstance(v, datetime):
        return v
    return datetime.combine(v, datetime.min.time(), tz)


def entrada_con(e, base: dict, cambios: dict, tz) -> agenda.EventoEntrada:
    """La ficha entera de `e` con `cambios` encima (`base`: lo que se ve de ella, en la forma de `normal`). Lo que el teléfono
    no ve (tipo, estado, modalidad, enlace, responsable, avisos si no cambiaron) queda como está. Pura."""
    v = {**base, **cambios}
    inicio, fin = _instante(v["inicio"], tz), _instante(v["fin"], tz)
    if v["todo_el_dia"] and fin is not None and fin <= inicio:
        fin = None
    extra = {"recordatorios": list(v["recordatorios"])} if "recordatorios" in cambios else (
        {"recordatorios": e.recordatorios} if e.recordatorios is not None else {})
    return agenda.EventoEntrada(
        titulo=v["titulo"] or "Sin título", descripcion=v["descripcion"], tipo=e.tipo, estado=e.estado, inicio=inicio, fin=fin,
        todo_el_dia=v["todo_el_dia"], lugar=v["lugar"], modalidad=e.modalidad, enlace=e.enlace or "", recurrencia=None,
        responsable_id=e.responsable_id, recordatorio_minutos=e.recordatorio_minutos, **extra)


async def _guardar(sesion: AsyncSession, e: EventoAgenda, entrada: agenda.EventoEntrada, usuario: Usuario) -> None:
    estado_antes, inicio_antes = e.estado, e.inicio
    with acciones.como_http():
        acciones.validar_evento(entrada)
    acciones.aplicar_evento(e, entrada)
    e.version += 1
    e.actualizado_por = usuario.id
    emitido = svc.emitir_cambio_evento(sesion, e, estado_antes, inicio_antes, usuario)
    await sesion.commit()
    if emitido not in svc.LOS_PONE_AL_DIA_EL_ANFITRION:
        await svc.propagar(f"evento:{e.id}")


async def _en_la_serie(sesion: AsyncSession, actual: dict, cambios: dict, usuario: Usuario) -> str:
    """Una fecha de una serie: su título o sus notas, como propios de esa fecha; lo demás, separándola de la serie. Devuelve
    la clave con que queda en el teléfono."""
    from minka import agenda_cambios as ac
    from minka import ocurrencias as oc

    fecha = actual["clave"].split(":", 1)[1][:10]
    serie = await sesion.get(EventoAgenda, actual["id"], with_for_update=True)
    if set(cambios) <= DE_LA_FECHA:
        nuevas = oc.poner(serie.ocurrencias, fecha, dict(cambios))
        if nuevas != (serie.ocurrencias or {}):
            serie.ocurrencias = nuevas
            serie.version += 1
            serie.actualizado_por = usuario.id
            await sesion.commit()
            await svc.propagar(f"evento:{serie.id}")
        return actual["clave"]
    tz = svc.zona()
    base = normal(actual)
    c = ac.Candidata(serie.id, base["titulo"], serie.tipo, actual.get("estado") or serie.estado, _instante(base["inicio"], tz),
                     _instante(base["fin"], tz), serie.todo_el_dia, base["lugar"], base["descripcion"], ocurrencia=fecha)
    nuevo = await ac._separar(sesion, serie, c, tz, usuario.id)
    await _guardar(sesion, nuevo, entrada_con(nuevo, base, cambios, tz), usuario)
    await svc.propagar(f"evento:{serie.id}")
    return str(nuevo.id)


@router.put("/{clave}")
async def cambiar(clave: str, datos: DelTelefono, usuario: Usuario = Depends(usuario_actual),
                  sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Lo cambiado en el teléfono, campo por campo: se aplica lo que nadie cambió en Qillqa (`choques`: lo que no, porque
    ganó Qillqa). De una serie, solo esa fecha. Si todo chocó, 409 con lo vigente. Lo que no viaja se conserva."""
    _puede(usuario)
    actual = await _una(sesion, usuario, clave)
    if actual is None:
        raise HTTPException(404, "La actividad no existe o ya no se ve en su Agenda.")
    ahora = datos.model_dump(include=set(EDITABLES))
    if datos.antes is None:   # la app hasta la 0.11: lo de siempre
        if actual["serie"]:
            raise _conflicto("serie", "Una fecha de una serie se cambia en la Agenda de Qillqa.", actual)
        if datos.v != actual["v"]:
            raise _conflicto("cambio_en_qillqa", "La actividad cambió en Qillqa: queda lo de Qillqa.", actual)
    if datos.recordatorios is None:   # no dijo nada de los avisos: no los toca
        ahora["recordatorios"] = (datos.antes if datos.antes is not None else actual).get("recordatorios")
    cambios, choques = decidir(actual, datos.antes, ahora)
    if not cambios:
        if choques:
            raise _conflicto("cambio_en_qillqa", "Lo mismo cambió en Qillqa: queda lo de Qillqa.", actual)
        return {**actual, "choques": []}
    if actual["serie"]:
        nueva = await _en_la_serie(sesion, actual, cambios, usuario)
    else:
        e = await sesion.get(EventoAgenda, actual["id"], with_for_update=True)
        await _guardar(sesion, e, entrada_con(e, normal(actual), cambios, svc.zona()), usuario)
        nueva = clave
    queda = await _una(sesion, usuario, nueva)
    return {**(queda or {"clave": nueva, "id": actual["id"], "fuera": True}), "choques": choques}


def _puede(usuario: Usuario) -> None:
    with acciones.como_http():
        acciones.puede_escribir(usuario)


@router.delete("/{clave}")
async def cancelar(clave: str, usuario: Usuario = Depends(usuario_actual),
                   sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Lo borrado en el teléfono queda «cancelado» en Qillqa: la actividad entera, o de una serie solo esa fecha. Lo por
    confirmar queda «descartado» (se recupera en Descartadas). Nada se borra."""
    _puede(usuario)
    actual = await _una(sesion, usuario, clave)
    if actual is None:
        return {"clave": clave, "cancelada": False}   # ya no está: nada que hacer
    e = await sesion.get(EventoAgenda, actual["id"])
    if actual.get("provisional"):
        with acciones.como_http():
            await acciones.cambiar_estado_evento(sesion, e, "descartado", usuario)
    elif actual["serie"]:
        fecha = date.fromisoformat(clave.split(":", 1)[1][:10]).isoformat()
        await agenda.ocurrencia(actual["id"], agenda.OcurrenciaEntrada(fecha=fecha, estado="cancelado", alcance="fecha"),
                                usuario, sesion)
    else:
        with acciones.como_http():
            await acciones.cambiar_estado_evento(sesion, e, "cancelado", usuario)
    return {"clave": clave, "cancelada": True}
