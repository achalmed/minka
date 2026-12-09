"""¿El aviso de cada actividad sigue en el grupo de Telegram? (2026-12-07; `api_agenda._copias_de_eventos`).

El 2026-12-07 la casilla «Delete all from …» de Telegram Desktop borró todos los mensajes del bot y nadie supo de qué
actividades se había ido el aviso. La vista lo pide al anfitrión UNA sola vez; aquí se comprueba eso y, sobre todo, que
«no se sabe» (`None`) nunca se confunda con «ninguna salió» (`{}`): de eso depende que la tarjeta rápida no afirme algo
falso cuando el chat está apagado.
"""
import asyncio

from minka import api_agenda


def correr(co):
    return asyncio.run(co)


class _Redaccion:
    """«redaccion.v1» de mentira: anota cada lectura para contarlas."""

    def __init__(self, filas):
        self.filas, self.pedidos = filas, []

    async def copias_telegram(self, entidades):
        self.pedidos.append(list(entidades))
        return self.filas


class _Vieja:
    """El anfitrión está, pero su versión todavía no ofrece la operación."""


class _Rota:
    async def copias_telegram(self, entidades):
        raise RuntimeError("el chat no responde")


def _poner(monkeypatch, redaccion):
    monkeypatch.setattr(api_agenda, "opcional", lambda nombre: redaccion if nombre == "redaccion.v1" else None)


def copia(**cambios):
    fila = {"entidad": "evento:7", "mensaje_id": 4001, "canal_id": 4, "tema": "Agenda",
            "copia_id": 880, "enviado_en": "2026-12-05T10:00:00-05:00", "quitado_en": None}
    fila.update(cambios)
    return fila


def test_sin_anfitrion_no_se_sabe_y_la_tarjeta_calla(monkeypatch):
    _poner(monkeypatch, None)
    assert correr(api_agenda._copias_de_eventos([7])) is None


def test_un_anfitrion_sin_esa_operacion_tampoco_sabe(monkeypatch):
    _poner(monkeypatch, _Vieja())
    assert correr(api_agenda._copias_de_eventos([7])) is None


def test_si_el_chat_falla_la_agenda_se_abre_igual(monkeypatch):
    _poner(monkeypatch, _Rota())
    assert correr(api_agenda._copias_de_eventos([7])) is None


def test_una_sola_lectura_para_toda_la_vista(monkeypatch):
    redaccion = _Redaccion([copia(), copia(entidad="evento:9", mensaje_id=4002, copia_id=881)])
    _poner(monkeypatch, redaccion)
    salida = correr(api_agenda._copias_de_eventos([7, 8, 9, 7]))   # la serie repite su evento en cada ocurrencia
    assert redaccion.pedidos == [["evento:7", "evento:8", "evento:9"]]   # una vez, y sin repetir
    assert [len(salida[i]) for i in (7, 8, 9)] == [1, 0, 1]
    # La que no tiene copias viaja con su lista VACÍA: dirá «sin copia», que no es lo mismo que «no se sabe».
    assert salida[8] == []


def test_lo_que_no_se_pidio_no_entra(monkeypatch):
    _poner(monkeypatch, _Redaccion([copia(), copia(entidad="doc:95"), copia(entidad=""), copia(entidad="evento:x")]))
    salida = correr(api_agenda._copias_de_eventos([7]))
    assert list(salida) == [7]
    assert len(salida[7]) == 1


def test_una_vista_vacia_no_molesta_al_chat(monkeypatch):
    redaccion = _Redaccion([])
    _poner(monkeypatch, redaccion)
    assert correr(api_agenda._copias_de_eventos([])) == {}
    assert correr(api_agenda._copias_de_eventos(None)) == {}
    assert redaccion.pedidos == []


def test_la_copia_quitada_llega_con_su_fecha(monkeypatch):
    _poner(monkeypatch, _Redaccion([copia(quitado_en="2026-12-07T09:30:00-05:00")]))
    salida = correr(api_agenda._copias_de_eventos([7]))
    assert salida[7][0]["quitado_en"] == "2026-12-07T09:30:00-05:00"
    assert salida[7][0]["tema"] == "Agenda"
