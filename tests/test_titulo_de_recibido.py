"""tests/test_titulo_de_recibido.py — el título de la tarea automática de un recibido con la atención y el asunto
vigentes (2026-11-12, «Todo vinculado, lo que falta»): lo que escribió el sistema se recompone; lo que reescribió una
persona queda. Puras, sin base."""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from minka import tareas_automaticas as ta  # noqa: E402


def _e(**k):
    return {"etiqueta_atencion": "Responder", "asunto": "pedido de información", "documento": "Oficio 12", **k}


def test_titulo_de_entrada():
    assert ta.titulo_de_entrada(_e()) == "Responder: pedido de información"
    assert ta.titulo_de_entrada(_e(asunto="")) == "Responder: Oficio 12"
    assert ta.titulo_de_entrada(_e(asunto="", documento="")) == "Responder: documento recibido"


def test_recompone_solo_el_ultimo_titulo_del_sistema():
    r = ta.recomponer_titulo_entrada
    auto = ta.titulo_de_entrada(_e(asunto="pedido"))          # «Responder: pedido», lo que escribió el sistema
    # Sigue siendo el automático: toma el asunto (y la atención) de hoy, y el nuevo pasa a ser el automático.
    assert r(auto, auto, _e()) == ("Responder: pedido de información",) * 2
    assert r(auto, auto, _e(etiqueta_atencion="Agendar")) == ("Agendar: pedido de información",) * 2
    # Una persona lo tocó conservando el prefijo: no cambia, ni ahora ni después.
    editado = "Responder: pedido con informe técnico"
    assert r(editado, auto, _e()) == (editado, auto)
    assert r("Llamar al alcalde", auto, _e()) == ("Llamar al alcalde", auto)


def test_sin_titulo_auto_no_se_recompone():
    """Las tareas anteriores (sin `titulo_auto`): nunca por prefijo; solo se adopta el que ya es idéntico al de hoy."""
    r = ta.recomponer_titulo_entrada
    assert r("Responder: pedido", "", _e()) == ("Responder: pedido", "")
    assert r("Responder: pedido de información", "", _e()) == ("Responder: pedido de información",) * 2
    assert r("", "", _e()) == ("", "")
