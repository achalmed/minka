"""La respuesta de cada invitado a una actividad (2026-12-15, Edison, por la reunión con la DRAA, Agro Rural, el INIA y
Sierra Azul: «aquí solo INIA ha confirmado, los demás nada; confirmar por invitado, no en general [...] algunos confirman,
piden reprogramación o cancelan, por documento, por WhatsApp o por otros medios: esos estados se deben mostrar y debo
poder hacerlo manualmente también»).

Cada invitado es un documento de la entidad vinculado a la actividad (`doc:N`, el oficio que lo invita o que pide la
reunión). Su respuesta se guarda en ese vínculo (`minka_vinculos.datos["respuesta"]`):

    {estado: confirma | va_igual | reprograma | cancela, medio: documento | whatsapp | llamada | correo | presencial | otro,
     fecha: AAAA-MM-DD, nota, por (cuenta), origen: manual | documento, entrada: «entrada:N» (el recibido que respondió)}

Sin respuesta = sin la clave. La pone una persona desde la tarjeta (`PUT /eventos/{id}/respuesta`) o la Mesa de Partes al
registrar el recibido que contesta el oficio (`al_responder`, por «agenda.v1».respuesta_de_invitado). Lo que puso una
persona no lo pisa un documento: solo otra persona.

La confirmación general sale cuando todos confirmaron (`resumen`). Y entonces la actividad POR CONFIRMAR se confirma sola
(2026-12-16, Edison, por la visita del OF-0272: «es solo un invitado, no quedan invitados por confirmar: ya debió marcar
confirmar automáticamente»): `confirmar_si_todos`, tras guardar cada respuesta. Una descartada no vuelve sola. Puro, salvo
`al_responder`, `poner`, `de_evento` y `confirmar_si_todos`.
"""
from __future__ import annotations

from datetime import date, datetime

ESTADOS = {"confirma": "Confirmó", "va_igual": "No confirmó, vamos igual", "reprograma": "Pide reprogramar",
           "cancela": "No asistirá"}
# «No confirmó, vamos igual» (2026-12-16, Edison, por la reunión con SEDA y la SUNASS: «no confirmó pero vamos a ir»): no
# es lo que dijo el invitado sino lo que decidió el despacho sin su respuesta. Cuenta como resuelto para confirmar la
# actividad (`resumen`.decidido), nunca como «todos confirmaron».
RESUELTOS = ("confirma", "va_igual")
MEDIOS = {"documento": "Documento", "whatsapp": "WhatsApp", "llamada": "Llamada", "correo": "Correo", "presencial": "En persona",
          "otro": "Otro medio"}
# El tipo de respuesta que la Mesa de Partes lee del recibido (punku `RESPUESTA_TIPOS`) → la respuesta del invitado.
POR_TIPO = {"confirma": "confirma", "autoriza": "confirma", "niega": "cancela"}
# El cambio que trae el bloque de agenda del recibido (agenda_cambios.CAMBIOS) → la respuesta del invitado.
POR_CAMBIO = {"cancelacion": "cancela", "suspension": "cancela", "reprogramacion": "reprograma"}


def es_invitado(destino: str) -> bool:
    """¿Este vínculo es un invitado? Los documentos de la entidad (el oficio que invita o pide la reunión)."""
    return str(destino or "").startswith("doc:")


def normalizar(estado: str | None, medio: str | None = None, fecha: str | None = None, nota: str | None = None) -> dict | None:
    """La respuesta como se guarda, o None (sin respuesta). ValueError con un estado o un medio desconocidos. Pura."""
    estado = str(estado or "").strip()
    if not estado:
        return None
    if estado not in ESTADOS:
        raise ValueError("Respuesta desconocida: va confirma, va_igual, reprograma o cancela.")
    medio = str(medio or "otro").strip() or "otro"
    if medio not in MEDIOS:
        raise ValueError("Medio desconocido.")
    dia = str(fecha or "").strip()[:10]
    if dia:
        try:
            date.fromisoformat(dia)
        except ValueError:
            raise ValueError("La fecha va como AAAA-MM-DD.") from None
    return {"estado": estado, "medio": medio, "fecha": dia, "nota": " ".join(str(nota or "").split())[:300]}


def de_documento(respuesta_tipo: str | None, cambio: str | None = None) -> str:
    """La respuesta que dice un recibido que contesta el oficio: por su cambio de agenda (cancela, suspende, reprograma) o
    por su tipo de respuesta (confirma, autoriza, niega); «» si no dice ni sí ni no. Pura."""
    return POR_CAMBIO.get(str(cambio or "")) or POR_TIPO.get(str(respuesta_tipo or "").strip().lower(), "")


def para_mostrar(r: dict | None, nombres: dict[int, str] | None = None) -> dict | None:
    """La respuesta guardada, con sus rótulos y quién la puso, para la pantalla. Pura."""
    if not r or r.get("estado") not in ESTADOS:
        return None
    return {**r, "texto": ESTADOS[r["estado"]], "medio_texto": MEDIOS.get(r.get("medio") or "", ""),
            "por_nombre": (nombres or {}).get(r.get("por") or 0, "")}


def resumen(respuestas: list[dict | None]) -> dict:
    """Cuántos invitados hay y qué respondieron: {invitados, confirma, va_igual, reprograma, cancela, sin_respuesta, todos,
    decidido}. `todos`: todos confirmaron. `decidido`: ninguno queda por resolver, porque confirmó o porque se va igual sin
    su confirmación (2026-12-16); es lo que confirma la actividad. Pura."""
    n = {k: 0 for k in ESTADOS}
    for r in respuestas:
        if r and r.get("estado") in n:
            n[r["estado"]] += 1
    total = len(respuestas)
    return {"invitados": total, **n, "sin_respuesta": total - sum(n.values()), "todos": total > 0 and n["confirma"] == total,
            "decidido": total > 0 and sum(n[k] for k in RESUELTOS) == total}


def toca_confirmar(estado_evento: str | None, respuestas: list[dict | None]) -> bool:
    """¿La actividad se confirma sola? Solo la que está por confirmar («propuesto») y cuando ninguno de sus invitados queda
    por resolver: confirmó o «no confirmó, vamos igual». Con uno que pide reprogramar, no asistirá o no respondió, sigue
    esperando a una persona. Pura."""
    from minka.agenda_reglas import POR_CONFIRMAR

    return estado_evento == POR_CONFIRMAR and resumen(respuestas)["decidido"]


def puede_pisar(actual: dict | None, origen: str) -> bool:
    """¿Una respuesta que llega de `origen` reemplaza a la guardada? Lo de una persona solo lo cambia otra. Pura."""
    return origen == "manual" or not actual or actual.get("origen") != "manual"


# --- con la base -----------------------------------------------------------------------------------------------------


async def poner(sesion, evento_id: int, destino: str, respuesta: dict | None, *, origen: str, por: int | None,
                entrada: str = "") -> bool:
    """Guarda (o quita, con None) la respuesta del invitado `destino` en la actividad. → si cambió algo. Sin commit.
    LookupError si ese documento no está vinculado a la actividad."""
    from sqlalchemy import select

    from minka.modelos import VinculoMinka

    v = (await sesion.execute(select(VinculoMinka).where(VinculoMinka.origen == f"evento:{evento_id}",
                                                          VinculoMinka.destino == destino))).scalar_one_or_none()
    if v is None:
        raise LookupError("Ese documento no está vinculado a la actividad.")
    datos = dict(v.datos or {})
    actual = datos.get("respuesta")
    if not puede_pisar(actual, origen):
        return False
    if respuesta is None:
        if "respuesta" not in datos:
            return False
        datos.pop("respuesta")
    else:
        nueva = {**respuesta, "origen": origen, "por": por, "puesta_en": datetime.now().astimezone().isoformat(timespec="seconds")}
        if entrada:
            nueva["entrada"] = entrada
        if actual and all(actual.get(k) == nueva.get(k) for k in ("estado", "medio", "fecha", "nota", "entrada")):
            return False
        datos["respuesta"] = nueva
    v.datos = datos   # JSONB: se reasigna para que SQLAlchemy vea el cambio
    return True


async def de_eventos(sesion, origenes: list[str]) -> dict[str, dict[str, dict]]:
    """{«evento:N»: {«doc:M»: respuesta guardada}} de los invitados que respondieron."""
    from sqlalchemy import select

    from minka.modelos import VinculoMinka

    if not origenes:
        return {}
    salida: dict[str, dict[str, dict]] = {}
    for o, d, datos in (await sesion.execute(select(VinculoMinka.origen, VinculoMinka.destino, VinculoMinka.datos).where(
            VinculoMinka.origen.in_(origenes), VinculoMinka.destino.like("doc:%")))).all():
        r = (datos or {}).get("respuesta")
        if r:
            salida.setdefault(o, {})[d] = r
    return salida


async def al_responder(sesion, doc_id: int, entrada_id: int | None, estado: str, por: int | None) -> list[int]:
    """Un recibido contesta el oficio `doc:doc_id` con `estado`: la respuesta del invitado en cada actividad de hoy en
    adelante vinculada a ese oficio, con el recibido como fuente y vinculado también a la actividad. → los ids tocados.
    Sin commit."""
    from sqlalchemy import select

    from minka import tareas as svc
    from minka.modelos import EventoAgenda, VinculoMinka

    destino = f"doc:{int(doc_id)}"
    ids = [int(o.split(":", 1)[1]) for o in (await sesion.execute(select(VinculoMinka.origen).where(
        VinculoMinka.destino == destino, VinculoMinka.origen.like("evento:%")))).scalars().all() if o.split(":", 1)[1].isdigit()]
    if not ids or estado not in ESTADOS:
        return []
    hoy = datetime.now(svc.zona()).replace(hour=0, minute=0, second=0, microsecond=0)
    eventos = (await sesion.execute(select(EventoAgenda).where(EventoAgenda.id.in_(ids), EventoAgenda.inicio >= hoy))).scalars().all()
    entrada = f"entrada:{int(entrada_id)}" if entrada_id else ""
    tocados = []
    for e in eventos:
        r = normalizar(estado, "documento", datetime.now(svc.zona()).date().isoformat())
        if await poner(sesion, e.id, destino, r, origen="documento", por=por, entrada=entrada):
            tocados.append(e.id)
            if entrada:
                origen = f"evento:{e.id}"
                actuales = (await svc.vinculos_de(sesion, [origen])).get(origen, [])
                if entrada not in actuales:
                    await svc.poner_vinculos(sesion, origen, [*actuales, entrada], por)
    return tocados


async def de_evento(sesion, evento_id: int) -> list[dict | None]:
    """La respuesta de cada invitado de la actividad (None el que no respondió), uno por oficio vinculado."""
    from sqlalchemy import select

    from minka.modelos import VinculoMinka

    filas = (await sesion.execute(select(VinculoMinka.datos).where(
        VinculoMinka.origen == f"evento:{int(evento_id)}", VinculoMinka.destino.like("doc:%")))).scalars().all()
    return [(d or {}).get("respuesta") for d in filas]


async def confirmar_si_todos(sesion, e, por: int | None) -> bool:
    """Tras guardar una respuesta (ya con su commit): si `e` está por confirmar y todos sus invitados confirmaron, se
    confirma como con el botón «Confirmar» (pasa al calendario y se anuncia, si no está reservada). → si la confirmó."""
    from types import SimpleNamespace

    from minka import acciones

    if e is None or not toca_confirmar(e.estado, await de_evento(sesion, e.id)):
        return False
    await acciones.confirmar_evento(sesion, e, SimpleNamespace(id=por))
    return True
