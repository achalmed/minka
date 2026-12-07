"""tests/test_recibido_papelera.py — un recibido a la papelera y de vuelta (pendiente 8 de la auditoría de integraciones
de Qillqa, 2026-11-12): los vínculos de tareas y eventos con «entrada:N» se marcan como eliminados y se desmarcan al
restaurarlo. Sin base; datos inventados."""
import asyncio
from types import SimpleNamespace

from minka import contrato, manifiesto


def test_el_nombre_de_lo_eliminado_venga_de_donde_venga():
    assert contrato.etiqueta_de_eliminado({"etiqueta": "OF-0012"}) == "OF-0012"
    assert contrato.etiqueta_de_eliminado({"entidad": "entrada:5", "datos": {"asunto": "Pedido de información"}}) == "Pedido de información"
    assert contrato.etiqueta_de_eliminado({}) == "" and contrato.etiqueta_de_eliminado(None) == ""


def test_quitar_la_marca_solo_donde_estaba():
    assert contrato.sin_marca_de_eliminado({"destino_eliminado": {"etiqueta": "x"}, "nota": "a"}) == {"nota": "a"}
    assert contrato.sin_marca_de_eliminado({"nota": "a"}) is None and contrato.sin_marca_de_eliminado(None) is None


class _Res:
    def __init__(self, filas):
        self.filas = filas

    def scalars(self):
        return self

    def all(self):
        return self.filas


class _Sesion:
    def __init__(self, filas):
        self.filas, self.confirmado = filas, False

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    async def execute(self, _):
        return _Res(self.filas)

    async def commit(self):
        self.confirmado = True


def test_restaurado_desmarca_sus_vinculos(monkeypatch):
    import minka.db as db

    marcado = SimpleNamespace(datos={"destino_eliminado": {"etiqueta": "Pedido"}, "rol": "origen"})
    limpio = SimpleNamespace(datos={"rol": "x"})
    sesion = _Sesion([marcado, limpio])
    monkeypatch.setattr(db, "SesionMinka", lambda: sesion)
    asyncio.run(contrato.al_restaurado(SimpleNamespace(datos={"entidad": "entrada:5", "datos": {}})))
    assert marcado.datos == {"rol": "origen"} and limpio.datos == {"rol": "x"} and sesion.confirmado


def test_el_manifiesto_oye_la_papelera_de_la_mesa_de_partes():
    assert contrato.al_eliminado in manifiesto.MANIFIESTO.eventos["entrada.eliminada"]
    assert contrato.al_restaurado in manifiesto.MANIFIESTO.eventos["entrada.restaurada"]
