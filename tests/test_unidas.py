"""tests/test_unidas.py — el Directorio unió fichas repetidas («directorio.unidas», 2026-11-12): los participantes de la
Agenda y los vínculos «persona:N» o «inst:N» pasan a la ficha que quedó. Sin base: el SQL compilado y una sesión que
anota lo que se ejecuta."""
import asyncio
from types import SimpleNamespace

from sqlalchemy.dialects import postgresql

from minka import manifiesto, unidas


def _sql(s) -> str:
    return " ".join(str(s.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True})).split())


def test_leer_limpia_y_descarta_lo_que_no_sirve():
    assert unidas.leer({"clase": "institucion", "viejos": ["8", 2, 8], "nuevo": 2}) == {"clase": "institucion", "viejos": [8, 8], "nuevo": 2}
    for malo in (None, {"clase": "persona", "viejos": [], "nuevo": 3}, {"clase": "x", "viejos": [1], "nuevo": 2}):
        assert unidas.leer(malo) is None


def test_las_claves_de_vinculo_por_clase():
    assert unidas.claves({"clase": "persona", "viejos": [5, 7], "nuevo": 3}) == (["persona:5", "persona:7"], "persona:3")
    assert unidas.claves({"clase": "institucion", "viejos": [8], "nuevo": 2}) == (["inst:8"], "inst:2")


def test_los_participantes_pasan_y_no_quedan_dos_veces_en_un_evento():
    actualizar, quitar = (_sql(s) for s in unidas.sentencias_participantes({"clase": "persona", "viejos": [5, 7], "nuevo": 3}))
    assert actualizar == "UPDATE agenda_participantes SET persona_id=3 WHERE agenda_participantes.persona_id IN (5, 7)"
    assert quitar.startswith("DELETE FROM agenda_participantes WHERE agenda_participantes.persona_id = 3 AND (EXISTS")
    assert "agenda_participantes_1.evento_id = agenda_participantes.evento_id" in quitar
    assert "agenda_participantes_1.id < agenda_participantes.id" in quitar
    assert unidas.sentencias_participantes({"clase": "institucion", "viejos": [8], "nuevo": 2}) == []


class _Resultado:
    def scalars(self):
        return self

    def all(self):
        return []

    def __iter__(self):
        return iter(())


class _Sesion:
    def __init__(self, anotado):
        self.anotado = anotado

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    async def execute(self, s):
        self.anotado.append(_sql(s))
        return _Resultado()

    async def flush(self):
        pass

    async def delete(self, _):
        pass

    async def commit(self):
        self.anotado.append("COMMIT")


def test_el_manejador_pasa_participantes_y_vinculos(monkeypatch):
    import minka.db as db

    anotado: list[str] = []
    monkeypatch.setattr(db, "SesionMinka", lambda: _Sesion(anotado))
    asyncio.run(unidas.al_unidas(SimpleNamespace(datos={"clase": "persona", "viejos": [9], "nuevo": 4})))
    assert anotado[0].startswith("UPDATE agenda_participantes") and anotado[1].startswith("DELETE FROM agenda_participantes")
    assert any("minka_vinculos.destino IN ('persona:9')" in x for x in anotado) and anotado[-1] == "COMMIT"
    anotado.clear()
    asyncio.run(unidas.al_unidas(SimpleNamespace(datos={"clase": "institucion", "viejos": [8], "nuevo": 2})))
    assert not any("agenda_participantes" in x for x in anotado)
    assert any("minka_vinculos.destino IN ('inst:8')" in x for x in anotado)


def test_el_manifiesto_lo_oye():
    assert unidas.al_unidas in manifiesto.MANIFIESTO.eventos["directorio.unidas"]
