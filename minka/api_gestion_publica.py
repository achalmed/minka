"""API del CALENDARIO DE LA GESTIÓN PÚBLICA (2026-12-21): los ciclos del Estado con sus fases y sus fechas (gestion_publica.py), y
lo que se corrige, oculta o añade a mano, para todo el despacho. Solo lectura y ajuste: ninguna de estas rutas avisa a nadie (ni
Telegram, ni chat, ni campana)."""
from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from tiqsi.modulo import opcional
from tiqsi.puertos import Usuario, usuario_actual

from minka import gestion_publica as gp
from minka import legislatura as leg
from minka import tareas as svc
from minka import tareas_reglas as reglas
from minka.api_agenda import _ajuste_legislatura, _puede_escribir
from minka.db import obtener_sesion_minka
from minka.modelos import AjusteMinka

router = APIRouter(prefix="/api/agenda/gestion-publica", tags=["agenda"])

#: Lo que se entrega alrededor de hoy: el semestre que pasó y los dos años que vienen.
ATRAS, ADELANTE = timedelta(days=190), timedelta(days=730)


class ModoEntrada(BaseModel):
    en_calendario: str


class CambioEntrada(BaseModel):
    desde: str | None = None
    hasta: str | None = None
    nota: str = Field("", max_length=gp.LARGO_NOTA)
    oculta: bool = False


class PropiaEntrada(BaseModel):
    sistema: str
    nombre: str = Field(max_length=gp.LARGO_NOMBRE)
    desde: str | None = None
    hasta: str
    nota: str = Field("", max_length=gp.LARGO_NOTA)
    principal: bool = True


async def _ajuste(sesion: AsyncSession) -> dict:
    fila = await sesion.get(AjusteMinka, gp.CLAVE_AJUSTE)
    return gp.limpiar_ajuste(fila.valor if fila else None)


async def _guardar(sesion: AsyncSession, ajuste: dict) -> None:
    fila = await sesion.get(AjusteMinka, gp.CLAVE_AJUSTE)
    if fila is None:
        sesion.add(AjusteMinka(clave=gp.CLAVE_AJUSTE, valor=ajuste))
    else:
        fila.valor = ajuste
    await sesion.commit()


def _hoy() -> date:
    return reglas.ahora_utc().astimezone(svc.zona()).date()


async def _ciclos(sesion: AsyncSession, desde: date, hasta: date, ajuste: dict) -> list[gp.Ciclo]:
    fer = opcional("calendario.v1")
    # Un ciclo empieza hasta dos años antes de su ejecución y termina casi uno después: los feriados cubren todo eso.
    dias = fer.entre(date(desde.year - 3, 1, 1), date(hasta.year + 3, 12, 31)) if fer is not None else []
    no_laborables = [f["fecha"] for f in dias if f["tipo"] in ("feriado", "no_laborable")]
    periodos = leg.periodos(desde - timedelta(days=730), hasta + timedelta(days=730), await _ajuste_legislatura(sesion))
    return gp.ciclos(desde, hasta, no_laborables, periodos, ajuste)


async def _todo(sesion: AsyncSession, ajuste: dict | None = None) -> dict:
    ajuste, hoy = ajuste or await _ajuste(sesion), _hoy()
    lista = await _ciclos(sesion, hoy - ATRAS, hoy + ADELANTE, ajuste)
    ocultas = [c for c, x in ajuste["fechas"].items() if x.get("oculta")]
    if ocultas:
        # Con su nombre, para poder devolverlas.
        de_fabrica = {f.clave: f for c in await _ciclos(sesion, hoy - ATRAS, hoy + ADELANTE, gp.limpiar_ajuste(None)) for f in c.fechas}
        ocultas = [gp.datos_fecha(de_fabrica[c]) for c in ocultas if c in de_fabrica]
    return {"hoy": hoy.isoformat(), "en_calendario": ajuste["en_calendario"], "ocultas": ocultas,
            "sistemas": [{"clave": c, "nombre": n, "por_entidad": c in gp.ent.GRUPOS} for c, n in gp.SISTEMAS.items()],
            "ciclos": [gp.datos_ciclo(c) for c in lista], "mensuales": list(gp.MENSUALES),
            "fuentes": {c: {"cita": cita, "url": url} for c, (cita, url) in gp.FUENTES.items()}}


@router.get("")
async def gestion_publica(_: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Los ciclos del Estado alrededor de hoy, con sus fases, sus fechas, su certeza y su fuente."""
    return await _todo(sesion)


@router.get("/fechas")
async def fechas(desde: str, hasta: str, _: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> list[dict]:
    """Las fechas de [desde, hasta] que van en el calendario y en «Hoy», según lo elegido (principales, todas o ninguna)."""
    try:
        d, h = date.fromisoformat(desde[:10]), date.fromisoformat(hasta[:10])
    except ValueError:
        raise HTTPException(422, "Fechas: AAAA-MM-DD.") from None
    if h < d or (h - d).days > 400:
        raise HTTPException(422, "La ventana debe ser de 1 a 400 días.")
    ajuste = await _ajuste(sesion)
    if ajuste["en_calendario"] == "ninguna":
        return []
    return gp.en_ventana(await _ciclos(sesion, d, h, ajuste), d, h, solo_principales=ajuste["en_calendario"] == "principales")


@router.put("")
async def poner_modo(datos: ModoEntrada, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Qué fechas muestra el calendario de la agenda, para todo el despacho."""
    _puede_escribir(usuario)
    if datos.en_calendario not in gp.EN_CALENDARIO:
        raise HTTPException(422, "Elija las principales, todas o ninguna.")
    ajuste = {**await _ajuste(sesion), "en_calendario": datos.en_calendario}
    await _guardar(sesion, ajuste)
    return await _todo(sesion, ajuste)


@router.post("/fechas")
async def anadir(datos: PropiaEntrada, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Añade a mano una fecha que las normas no traen (un comunicado, un cronograma del sector)."""
    _puede_escribir(usuario)
    ajuste = await _ajuste(sesion)
    if len(ajuste["propias"]) >= gp.MAXIMO_PROPIAS:
        raise HTTPException(422, "Hay demasiadas fechas añadidas: retire las que ya pasaron.")
    propia = _en_palabras(gp.limpiar_propia, datos)
    ajuste = {**ajuste, "propias": {**ajuste["propias"], gp.clave_propia(propia): propia}}
    await _guardar(sesion, ajuste)
    return await _todo(sesion, ajuste)


def _en_palabras(limpiar, datos: BaseModel) -> dict:
    try:
        return limpiar(datos.model_dump())
    except ValueError as x:
        raise HTTPException(422, str(x)) from None


@router.put("/fechas/{clave}")
async def corregir(clave: str, datos: CambioEntrada, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Corrige una fecha (o la oculta); manda sobre la calculada. Las del Congreso se corrigen en «Legislatura y receso»."""
    _puede_escribir(usuario)
    ajuste, hoy = await _ajuste(sesion), _hoy()
    if gp.es_propia(clave):
        if clave not in ajuste["propias"]:
            raise HTTPException(404, "Esa fecha ya no existe.")
        propia = _en_palabras(gp.limpiar_cambio, datos)
        ajuste = {**ajuste, "propias": {**ajuste["propias"], clave: {**ajuste["propias"][clave], **propia}}}
    else:
        de_fabrica = await _ciclos(sesion, hoy - ATRAS, hoy + ADELANTE, gp.limpiar_ajuste(None))
        ciclo = next((c for c in de_fabrica if any(f.clave == clave for f in c.fechas)), None)
        if ciclo is None:
            raise HTTPException(404, "Esa fecha no está en el calendario.")
        if ciclo.sistema == "legislatura":
            raise HTTPException(422, "Las legislaturas se corrigen en «Legislatura y receso», en la Agenda.")
        ajuste = {**ajuste, "fechas": {**ajuste["fechas"], clave: _en_palabras(gp.limpiar_cambio, datos)}}
    await _guardar(sesion, ajuste)
    return await _todo(sesion, ajuste)


@router.delete("/fechas/{clave}")
async def restaurar(clave: str, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Vuelve a la fecha calculada; si era una fecha añadida a mano, la quita."""
    _puede_escribir(usuario)
    ajuste = await _ajuste(sesion)
    ajuste = {**ajuste, **{campo: {c: x for c, x in ajuste[campo].items() if c != clave} for campo in ("fechas", "propias")}}
    await _guardar(sesion, ajuste)
    return await _todo(sesion, ajuste)
