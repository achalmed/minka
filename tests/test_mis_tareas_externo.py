"""«Mis tareas» para un programa de fuera (2026-10-26): `GET /api/tareas/mias.json` con la dirección secreta del
calendario en la cabecera `X-Minka-Token`; lo lee la suite del autor que las lleva a Super Productivity. Sin base: la
sesión es un doble que responde según la tabla consultada. En vivo, contra una base vacía (meta/docs/super-productivity.md).
"""
from datetime import datetime, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from fastapi import FastAPI
from fastapi.testclient import TestClient

from minka import api_tareas
from minka import tareas as svc
from minka import tareas_reglas as reglas
from minka.db import obtener_sesion_minka

LIMA = ZoneInfo("America/Lima")
TOKEN = "t" * 43


def tarea(id_, estado="por_hacer", vence=None, con_hora=False, cerrada=None):
    return SimpleNamespace(id=id_, titulo=f"Tarea {id_}", estado=estado, prioridad="alta", vence_en=vence, con_hora=con_hora,
                           actualizado_en=datetime(2026, 10, 25, 15, tzinfo=timezone.utc), cerrada_en=cerrada,
                           descripcion="no sale", responsable_id=7)


def test_tarea_externa_plazo_con_y_sin_hora():
    # Con hora: el instante en la zona del despacho y su día.
    t = reglas.tarea_externa(tarea(1, vence=datetime(2026, 10, 28, 20, tzinfo=timezone.utc), con_hora=True), LIMA)
    assert t["vence_dia"] == "2026-10-28" and t["vence_en"] == "2026-10-28T15:00:00-05:00"
    assert t["estado_nombre"] == "Por hacer" and not t["cerrada"] and t["enlace"] == "/tareas?tarea=1"
    assert "descripcion" not in t and "responsable_id" not in t   # lo justo: nada de lo demás sale
    # Sin hora (las 23:59 de Lima, que en UTC ya es el día siguiente): cuenta el día del despacho, sin instante.
    t = reglas.tarea_externa(tarea(2, vence=datetime(2026, 10, 29, 4, 59, tzinfo=timezone.utc)), LIMA)
    assert t["vence_dia"] == "2026-10-28" and t["vence_en"] is None
    t = reglas.tarea_externa(tarea(3, estado="cancelada", cerrada=datetime(2026, 10, 24, tzinfo=timezone.utc)), LIMA)
    assert t["cerrada"] and t["vence_dia"] is None and t["cerrada_en"].startswith("2026-10-23T19:00")


class Resultado:
    def __init__(self, filas):
        self.filas = filas

    def scalar_one_or_none(self):
        return self.filas[0] if self.filas else None

    def scalars(self):
        return self

    def all(self):
        return self.filas


class Sesion:
    def __init__(self, token_fila, tareas):
        self.token_fila, self.tareas, self.consultas, self.commits = token_fila, tareas, [], 0

    async def execute(self, consulta):
        self.consultas.append(str(consulta))
        tabla = consulta.get_final_froms()[0].name
        if tabla == "agenda_tokens":
            return Resultado([self.token_fila] if self.token_fila else [])
        return Resultado(self.tareas)

    async def commit(self):
        self.commits += 1


def cliente(monkeypatch, sesion, activo=True):
    class Identidad:
        async def cuenta(self, uid):
            return {"id": uid, "activo": activo, "nombre_completo": "Ana", "rol": "asesor"}

    monkeypatch.setattr(svc, "identidad", Identidad())
    app = FastAPI()
    app.include_router(api_tareas.router)

    async def dar_sesion():
        yield sesion

    app.dependency_overrides[obtener_sesion_minka] = dar_sesion
    return TestClient(app)


def test_mias_json_con_el_token_del_calendario(monkeypatch):
    fila = SimpleNamespace(usuario_id=7, token=TOKEN, usado_en=None)
    s = Sesion(fila, [tarea(1), tarea(2, estado="hecha", cerrada=datetime(2026, 10, 24, tzinfo=timezone.utc))])
    r = cliente(monkeypatch, s).get("/api/tareas/mias.json", headers={"X-Minka-Token": TOKEN})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["version"] == 1 and d["completo"] and d["cerradas_dias"] == reglas.CERRADAS_DIAS_EXTERNO
    assert [(t["id"], t["cerrada"]) for t in d["tareas"]] == [(1, False), (2, True)]
    # Solo las de la persona del token, y abiertas o cerradas en la ventana; el uso queda marcado.
    sql = s.consultas[-1]
    assert "tareas.responsable_id = " in sql and "tareas.cerrada_en >= " in sql
    assert fila.usado_en is not None and s.commits == 1


def test_mias_json_sin_token_o_con_uno_revocado(monkeypatch):
    c = cliente(monkeypatch, Sesion(None, []))
    assert c.get("/api/tareas/mias.json").status_code == 401
    assert c.get("/api/tareas/mias.json", headers={"X-Minka-Token": TOKEN}).status_code == 401
    # El token en la URL no sirve: va en la cabecera.
    assert c.get(f"/api/tareas/mias.json?token={TOKEN}").status_code == 401
    # Una cuenta desactivada tampoco.
    fila = SimpleNamespace(usuario_id=7, token=TOKEN, usado_en=None)
    c = cliente(monkeypatch, Sesion(fila, []), activo=False)
    assert c.get("/api/tareas/mias.json", headers={"X-Minka-Token": TOKEN}).status_code == 401


def test_mias_json_no_choca_con_ver_una_tarea():
    """La ruta fija va antes de `/{tid}`: si no, «mias.json» caería en `ver` y daría 422."""
    rutas = [r.path for r in api_tareas.router.routes]
    assert rutas.index("/api/tareas/mias.json") < rutas.index("/api/tareas/{tid}")
