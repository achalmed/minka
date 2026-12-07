"""De dónde viene lo que espera en «Por confirmar» (2026-11-23, los filtros de la lista): la clasificación pura y que la
lista lo dé con el remitente del recibido vinculado."""
from __future__ import annotations

import asyncio

from minka import agenda_reglas as ar


def test_origen_de_solicitud_por_su_camino():
    assert ar.origen_de_solicitud("qillqa", ["entrada:12"]) == "mesa"
    assert ar.origen_de_solicitud("detectado", [], "entrada:7:2026-11-30") == "mesa"   # lo detectado en un recibido
    assert ar.origen_de_solicitud("detectado", ["doc:3"]) == "documentos"
    assert ar.origen_de_solicitud("qillqa", [], "doc:3:2026-11-30T09:00") == "documentos"
    assert ar.origen_de_solicitud("chat", []) == "reunion"
    assert ar.origen_de_solicitud("qillqa", []) == "manual"
    assert ar.origen_de_solicitud(None, None) == "manual"
    # El recibido manda sobre el documento: la secretaria lo busca por la Mesa de partes.
    assert ar.origen_de_solicitud("detectado", ["doc:3", "entrada:5"]) == "mesa"
    assert set(ar.ORIGENES_SOLICITUD) == {"mesa", "documentos", "reunion", "manual"}


def test_remitentes_de_los_recibidos_vinculados(monkeypatch):
    from minka import acciones

    class Recibidos:
        async def fichas(self, ids):
            assert ids == [5, 9]
            return {5: {"remitente": "Ana Pérez", "remitente_membrete": "Municipalidad de Huanta"},
                    9: {"remitente": "Luis Rojas", "remitente_membrete": ""}}

    monkeypatch.setattr(acciones, "opcional", lambda nombre: Recibidos() if nombre == "recibidos.v1" else None)
    fichas = [{"vinculos": [{"id": "entrada:9"}, {"id": "doc:1"}]}, {"vinculos": [{"id": "entrada:5"}]}, {"vinculos": []}]
    assert asyncio.run(acciones._remitentes_de(fichas)) == {"entrada:5": "Municipalidad de Huanta", "entrada:9": "Luis Rojas"}


def test_sin_mesa_de_partes_no_hay_remitentes(monkeypatch):
    from minka import acciones

    monkeypatch.setattr(acciones, "opcional", lambda nombre: None)
    assert asyncio.run(acciones._remitentes_de([{"vinculos": [{"id": "entrada:1"}]}])) == {}
