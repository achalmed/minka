"""minka/programacion.py — la PROGRAMACIÓN DEL DÍA en el chat (2026-10-13; el tema
«Programación diaria de actividades» que el despacho llevaba en Telegram).

Cada mañana, de las 7:00 a las 12:00 (hora de la entidad; la ventana, `ventana()`), emite el evento
`agenda.programacion_diaria` con las actividades de hoy de la Agenda (las series repetidas ya
desplegadas, sin las suspendidas ni las canceladas, ni lo por confirmar). La regla de fábrica `canal-programacion` lo
publica en el tema «Programación del día» como una tarjeta: la fecha y una línea por actividad.
Se apaga en Administración → Reglas. Idempotente por la clave del evento
(`agenda:AAAA-MM-DD:programacion_diaria`): reiniciar la API no lo repite. Un día sin actividades
no publica nada (no hace ruido).

A la misma hora y en el mismo bucle (2026-11-09), `agenda.plazos`: lo que vence de hoy a 7 días (recibidos abiertos y
tareas abiertas), para el tema «Plazos» (regla de fábrica `canal-plazos`).

La ventana (2026-11-10): solo se publica entre `MINKA_PROGRAMACION_DESDE` y `MINKA_PROGRAMACION_HASTA` (horas locales,
7 y 12 de fábrica; `config.py`). Antes bastaba con que fueran las 7:00 o más, y una API reiniciada por la tarde, en un
día aún sin publicar, soltaba la programación y los plazos a destiempo. Un día en que la API no corrió en toda la
ventana se queda sin su aviso: la programación se pide entonces a mano (`del_dia`, «agenda.v1».programacion_del_dia).

Desde el 2026-11-14 la ventana se puede fijar sin tocar el entorno, desde el centro de control del bot de Qillqa
(«agenda.v1».fijar_ventana_programacion): el ajuste «programacion_ventana» manda; sin él, el entorno.
"""
from __future__ import annotations

import asyncio
import logging
from datetime import date, datetime, time, timedelta

from tiqsi.modulo import opcional

log = logging.getLogger("qillqa.programacion")

HORA = 7          # desde qué hora local se publica (de fábrica; la vigente, `ventana()`)
HORA_HASTA = 12   # hasta qué hora local, sin incluirla (de fábrica)
INTERVALO = 600   # cada cuánto se mira (s)
MAX_LINEAS = 15


def en_ventana(ahora_local: datetime, desde: int = HORA, hasta: int = HORA_HASTA) -> bool:
    """¿Toca publicar a esta hora local? De `desde` en punto a `hasta` sin incluirla (7:00 a 11:59 de fábrica). Pura."""
    return desde <= ahora_local.hour < hasta


def _hora(valor) -> int | None:
    """Una hora entera del entorno («7», « 12 »); None si no lo es («7:00», vacío, «siete»)."""
    try:
        return int(str(valor).strip())
    except (TypeError, ValueError):
        return None


def ventana() -> tuple[int, int]:
    """(desde, hasta) del entorno (`MINKA_PROGRAMACION_DESDE`, `MINKA_PROGRAMACION_HASTA`). Unas horas que no son enteras
    o que no forman una ventana (fuera de 0 a 24, o el fin no posterior al inicio) se ignoran: rige la de fábrica."""
    from minka.config import config

    crudo = (config.minka_programacion_desde, config.minka_programacion_hasta)
    desde, hasta = _hora(crudo[0]), _hora(crudo[1])
    if desde is None or hasta is None or not (0 <= desde < hasta <= 24):
        log.warning("Ventana de la programación del día no válida («%s» a «%s»): se usa de %s a %s.", *crudo, HORA, HORA_HASTA)
        return HORA, HORA_HASTA
    return desde, hasta


# La ventana que el administrador fija desde el centro de control del bot de Qillqa (2026-11-14): el ajuste
# «programacion_ventana» ({"desde": 7, "hasta": 12}) manda sobre el entorno; sin él, rige `ventana()`.
CLAVE_VENTANA = "programacion_ventana"


def ventana_de(valor) -> tuple[int, int] | None:
    """(desde, hasta) de un ajuste guardado, o None si no forma una ventana (pura)."""
    v = dict(valor or {})
    desde, hasta = _hora(v.get("desde")), _hora(v.get("hasta"))
    if desde is None or hasta is None or not (0 <= desde < hasta <= 24):
        return None
    return desde, hasta


async def ventana_vigente() -> tuple[tuple[int, int], str]:
    """((desde, hasta), origen): la del ajuste («ajuste») o la del entorno («entorno»). Sin la base, la del entorno."""
    try:
        from minka.db import SesionMinka
        from minka.modelos import AjusteMinka

        async with SesionMinka() as sesion:
            fila = await sesion.get(AjusteMinka, CLAVE_VENTANA)
        propia = ventana_de(fila.valor if fila else None)
        if propia:
            return propia, "ajuste"
    except Exception:  # noqa: BLE001 — la ventana nunca detiene el bucle
        log.warning("No se pudo leer la ventana ajustada de la programación; rige la del entorno.", exc_info=True)
    return ventana(), "entorno"


async def fijar_ventana(desde: int | None, hasta: int | None) -> tuple[tuple[int, int], str]:
    """Guarda la ventana (o la quita con None, None: vuelve la del entorno). `ValueError` si no forma una ventana."""
    from minka.db import SesionMinka
    from minka.modelos import AjusteMinka

    quitar = desde is None and hasta is None
    if not quitar and ventana_de({"desde": desde, "hasta": hasta}) is None:
        raise ValueError("La ventana va de 0 a 24 h y termina después de empezar (por ejemplo, de 7 a 12).")
    async with SesionMinka() as sesion:
        fila = await sesion.get(AjusteMinka, CLAVE_VENTANA)
        if quitar:
            if fila:
                await sesion.delete(fila)
        elif fila:
            fila.valor = {"desde": int(desde), "hasta": int(hasta)}
        else:
            sesion.add(AjusteMinka(clave=CLAVE_VENTANA, valor={"desde": int(desde), "hasta": int(hasta)}))
        await sesion.commit()
    return await ventana_vigente()


def _cuenta(o: dict) -> bool:
    """Lo confirmado del día: sin lo suspendido, lo cancelado ni las solicitudes por confirmar o
    descartadas (2026-10-18; `_eventos_en` ya no las trae, esto es la segunda llave)."""
    from minka.agenda_reglas import anunciable

    return anunciable(o.get("estado"))


def linea(o: dict) -> str:
    """«08:30 Sesión del Pleno · Hemiciclo» o «Todo el día · Semana de representación»."""
    if o.get("todo_el_dia"):
        hora = "Todo el día"
    else:
        try:
            hora = datetime.fromisoformat(str(o.get("inicio"))).strftime("%H:%M")
        except ValueError:
            hora = ""
    partes = [f"{hora} {o.get('titulo') or ''}".strip()]
    if o.get("lugar"):
        partes.append(str(o["lugar"]))
    return " · ".join(partes)


def actividades(ocurrencias: list[dict]) -> list[dict]:
    """Las de hoy como {hora, titulo, lugar, evento_id, ocurrencia, temas}, en el mismo orden y con el mismo tope que `resumen`
    (para el mensaje del chat, `redaccion_chat.programacion`)."""
    vivas = [o for o in ocurrencias if _cuenta(o)]
    vivas.sort(key=lambda o: (not o.get("todo_el_dia"), str(o.get("inicio") or "")))
    salida = []
    for o in vivas[:MAX_LINEAS]:
        hora = "Todo el día"
        if not o.get("todo_el_dia"):
            try:
                hora = datetime.fromisoformat(str(o.get("inicio"))).strftime("%H:%M")
            except ValueError:
                hora = ""
        # `evento_id`: con él, el aviso lleva debajo la ficha en imagen de cada actividad (2026-11-10, Edison); con
        # `ocurrencia`, la de ESE día de una serie, no la de su primera fecha (2026-11-11). `temas`: los puntos de la
        # agenda de la sesión, breves (vacío si no los tiene). El título ya es el de la ocurrencia (sin el ordinal de
        # otra sesión: `api_agenda.ocurrencia_de`).
        # `tipo` (2026-11-14): la imagen de la programación del día dice de qué tipo es cada actividad. La hora de FIN
        # salía también hasta el 2026-12-02; el titular no la quiere en lo que se comparte, y nada más la usaba.
        salida.append({"hora": hora, "titulo": str(o.get("titulo") or ""), "lugar": str(o.get("lugar") or ""),
                       "tipo": str(o.get("tipo") or ""), "evento_id": o.get("id"), "ocurrencia": o.get("ocurrencia"),
                       "temas": list(o.get("temas") or [])})
    return salida


def resumen(ocurrencias: list[dict]) -> tuple[int, str]:
    """(cuántas, el texto de una línea por actividad, primero las de todo el día). Las suspendidas y
    canceladas no cuentan."""
    vivas = [o for o in ocurrencias if _cuenta(o)]
    vivas.sort(key=lambda o: (not o.get("todo_el_dia"), str(o.get("inicio") or "")))
    lineas = [linea(o) for o in vivas[:MAX_LINEAS]]
    if len(vivas) > MAX_LINEAS:
        lineas.append(f"y {len(vivas) - MAX_LINEAS} más en la Agenda")
    return len(vivas), "\n".join(lineas)


async def del_dia(sesion, hoy: date | None = None) -> dict:
    """La programación de `hoy` (o del día que se pida) como datos, los mismos del aviso: {fecha, n, resumen,
    actividades: [{hora, titulo, lugar, evento_id, ocurrencia, temas}], ruta}. No emite ni escribe nada; un día sin actividades da n = 0."""
    from minka.api_agenda import _eventos_en, _expandir
    from minka import tareas as svc_tareas

    tz = svc_tareas.zona()
    hoy = hoy or datetime.now(tz).date()
    ini = datetime.combine(hoy, time(0), tz)
    fin = ini + timedelta(days=1)
    ocs, _ = await _expandir(sesion, await _eventos_en(sesion, ini, fin), ini, fin)
    n, texto = resumen(ocs)
    return {"fecha": hoy.isoformat(), "n": n, "resumen": texto, "actividades": actividades(ocs),
            "ruta": f"/agenda?vista=dia&fecha={hoy.isoformat()}"}


async def publicar_hoy(sesion, hoy: date | None = None) -> bool:
    """Emite la programación de `hoy` si hay actividades y no se emitió ya. → si emitió."""
    from minka import eventos as salida
    from minka import tareas as svc_tareas

    hoy = hoy or datetime.now(svc_tareas.zona()).date()
    clave = f"agenda:{hoy.isoformat()}:programacion_diaria"
    # Ya contada hoy (por su bandeja). La de un día publicado antes de la bandeja la descarta Qillqa por su clave.
    if await salida.ya_emitido(sesion, "agenda.programacion_diaria", clave):
        return False
    datos = await del_dia(sesion, hoy)
    if not datos["n"]:
        return False
    salida.emitir(sesion, "agenda.programacion_diaria", "", datos, clave=clave)
    await sesion.commit()
    return True


# --- los plazos por vencer (2026-11-09, el tema «Plazos» del chat) ---------------------------------------------------
# Edison: «que todos los temas estén operativos al 100 %». A la misma hora y en el mismo bucle que la programación del
# día: lo que vence de hoy a DIAS_PLAZOS días, los recibidos abiertos de la Mesa de Partes («recibidos.v1», si está) y
# las tareas abiertas. Idempotente por su clave (`agenda:AAAA-MM-DD:plazos`); un día sin nada que venza no publica.

DIAS_PLAZOS = 7
MAX_PLAZOS = 15


def _dia(valor) -> date | None:
    try:
        return date.fromisoformat(str(valor or "")[:10])
    except ValueError:
        return None


def recibidos_por_vencer(fichas: list[dict], hoy: date, dias: int = DIAS_PLAZOS) -> list[dict]:
    """Los recibidos ABIERTOS (por atender) con plazo de `hoy` a `hoy + dias`, primero lo que vence antes:
    [{id, documento, remitente, asunto, plazo}] (pura; `fichas`: las de «recibidos.v1».todas()). La fecha es la que cuenta
    para la Mesa de Partes (`plazo_limite`, 2026-11-25: el evento, por su día); lo que es para conocimiento no vence.
    El `id` y el ASUNTO entero (2026-12-03, Edison, por el diputado: «esas notificaciones completas y con documentos»):
    sin el asunto el aviso decía qué documento es, pero no de qué trata, y sin el `id` Qillqa no podía poner debajo el
    documento de cada uno. El `documento` ya no cae en el asunto cuando falta: el aviso lo escribe «Recibido» y el
    asunto va en su línea, como en el resumen de los vencidos."""
    hasta = hoy + timedelta(days=dias)
    vivos = [(d, f) for f in fichas if f.get("abierta") and f.get("atencion") != "conocimiento"
             and (d := _dia(f.get("plazo_limite") or f.get("plazo"))) is not None and hoy <= d <= hasta]
    vivos.sort(key=lambda x: (x[0], x[1].get("id") or 0))
    return [{"id": f.get("id"), "documento": str(f.get("documento") or ""), "remitente": str(f.get("remitente") or ""),
             "asunto": str(f.get("asunto") or f.get("documento") or ""), "plazo": d.isoformat()} for d, f in vivos[:MAX_PLAZOS]]


MINIMO_PARA_EL_RESUMEN = 5
"""Desde cuántos recibidos por vencer el aviso de la mañana los junta en su lista, en vez de mandar uno por uno
(2026-12-03, Edison: «eso aplicaría solo cuando son 5 vencimientos a más acumulados; si son menos de 5 sería bueno que
mande por separado con sus documentos adjuntos»). La misma medida que usa la Mesa de Partes para los vencidos."""
DIAS_CON_DOCUMENTO = 1
"""Hasta cuántos días antes del plazo el aviso suelto lleva el documento: hoy y mañana. El aviso sale cada mañana
mientras el recibido siga abierto, así que mandar el PDF los siete días subiría el mismo archivo siete veces."""


def separados(recibidos: list[dict]) -> bool:
    """¿Cada recibido por vencer va en su propio aviso? Sí cuando son MENOS de `MINIMO_PARA_EL_RESUMEN` y todos tienen su
    `id`: sin `id` no se puede abrir el recibido ni adjuntar su documento, así que ese día van juntos. Pura."""
    return 0 < len(recibidos) < MINIMO_PARA_EL_RESUMEN and all(r.get("id") for r in recibidos)


def datos_por_vencer(r: dict, hoy: date) -> dict:
    """Lo que cuenta «entrada.por_vencer» de un recibido: lo suyo y si vence YA (hoy o mañana), que es lo que decide si
    su documento va debajo del aviso (Qillqa, `avisos_chat`). Pura."""
    plazo = _dia(r.get("plazo"))
    return {"asunto": str(r.get("asunto") or ""), "documento": str(r.get("documento") or ""),
            "remitente": str(r.get("remitente") or ""), "plazo": str(r.get("plazo") or ""),
            "vence_ya": "si" if plazo is not None and (plazo - hoy).days <= DIAS_CON_DOCUMENTO else "no"}


def tareas_por_vencer(tareas, nombres: dict[int, str], hoy: date, tz, dias: int = DIAS_PLAZOS) -> list[dict]:
    """Las tareas abiertas que vencen de `hoy` a `hoy + dias` (el día de la entidad), primero lo que vence antes:
    [{titulo, responsable (nombre), vence (ISO local)}] (pura; `tareas`: filas con titulo, estado, vence_en, responsable_id)."""
    from minka.tareas_reglas import ABIERTOS

    hasta = hoy + timedelta(days=dias)
    vivas = []
    for t in tareas:
        if t.estado not in ABIERTOS or t.vence_en is None:
            continue
        local = t.vence_en.astimezone(tz)
        if hoy <= local.date() <= hasta:
            vivas.append((local, t))
    vivas.sort(key=lambda x: (x[0], x[1].id))
    return [{"titulo": t.titulo, "responsable": nombres.get(t.responsable_id or 0, ""), "vence": local.isoformat()}
            for local, t in vivas[:MAX_PLAZOS]]


async def plazos_hoy(sesion, hoy: date | None = None) -> bool:
    """Emite `agenda.plazos` de `hoy` si algo vence en los próximos días y no se emitió ya. → si emitió."""
    from sqlalchemy import select

    from minka import eventos as salida
    from minka import tareas as svc_tareas
    from minka.modelos import Tarea
    from minka.tareas_reglas import ABIERTOS

    tz = svc_tareas.zona()
    hoy = hoy or datetime.now(tz).date()
    clave = f"agenda:{hoy.isoformat()}:plazos"
    if await salida.ya_emitido(sesion, "agenda.plazos", clave):
        return False
    recibidos_v1 = opcional("recibidos.v1")   # sin la Mesa de Partes (Minka sola), solo las tareas
    recibidos = recibidos_por_vencer(await recibidos_v1.todas(), hoy) if recibidos_v1 is not None else []
    desde = datetime.combine(hoy, time(0), tz)
    filas = (await sesion.execute(select(Tarea).where(
        Tarea.estado.in_(ABIERTOS), Tarea.vence_en.is_not(None), Tarea.vence_en >= desde,
        Tarea.vence_en < desde + timedelta(days=DIAS_PLAZOS + 1)))).scalars().all()
    nombres = await svc_tareas.nombres_usuarios(sesion, {t.responsable_id for t in filas if t.responsable_id})
    tareas = tareas_por_vencer(filas, nombres, hoy, tz)
    if not recibidos and not tareas:
        return False
    # POCOS recibidos: cada uno en su aviso, con su ficha entera y su documento (2026-12-03, Edison); de cinco en adelante
    # van juntos en la lista del aviso del día, que es lo que evita que tapen lo importante. Las tareas van siempre en el
    # aviso del día; si los recibidos salieron aparte y no hay tareas, ese día no hay nada que juntar.
    aparte = separados(recibidos)
    for r in recibidos if aparte else []:
        salida.emitir(sesion, "entrada.por_vencer", f"entrada:{r['id']}", datos_por_vencer(r, hoy),
                      clave=f"entrada:{r['id']}:por_vencer:{hoy.isoformat()}")
    if tareas or not aparte:
        salida.emitir(sesion, "agenda.plazos", "",
                      {"fecha": hoy.isoformat(), "recibidos": [] if aparte else recibidos, "tareas": tareas}, clave=clave)
    await sesion.commit()
    return True


async def bucle() -> None:
    """Lo lanza main.py. Un fallo se anota y se reintenta en la vuelta siguiente; el de la programación no impide los
    plazos, ni al revés. Fuera de la ventana de la mañana no publica nada: un reinicio por la tarde no suelta avisos."""
    from minka import tareas as svc_tareas
    from minka.db import SesionMinka

    await asyncio.sleep(45)
    while True:
        if en_ventana(datetime.now(svc_tareas.zona()), *(await ventana_vigente())[0]):
            for que, publicar, hecho in (("Programación del día", publicar_hoy, "Programación del día publicada en el chat."),
                                         ("Plazos por vencer", plazos_hoy, "Plazos por vencer publicados en el chat.")):
                try:
                    async with SesionMinka() as sesion:
                        if await publicar(sesion):
                            log.info(hecho)
                except asyncio.CancelledError:
                    raise
                except Exception as e:  # noqa: BLE001
                    log.warning("%s: %s", que, e)
        await asyncio.sleep(INTERVALO)
