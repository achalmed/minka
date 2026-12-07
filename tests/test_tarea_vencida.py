"""tests/test_tarea_vencida.py — «tarea.vencida» una vez por tarea y vencimiento, solo lo vencido hace poco (pendiente 7
de la auditoría de integraciones de Qillqa, 2026-11-12). Pura; datos inventados."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from minka import tareas_reglas as r

LIMA = ZoneInfo("America/Lima")
AHORA = datetime(2026, 11, 12, 15, 0, tzinfo=LIMA)


def _t(i, vence, con_hora=True, estado="por_hacer"):
    return SimpleNamespace(id=i, vence_en=vence, con_hora=con_hora, estado=estado)


def test_vence_a_su_hora_o_al_terminar_su_dia():
    assert r.momento_de_vencer(datetime(2026, 11, 12, 9, 0, tzinfo=LIMA), True, LIMA) == datetime(2026, 11, 12, 9, 0, tzinfo=LIMA)
    # 05:00 UTC del 11 es la medianoche del 11 en Lima: vence al empezar el 12.
    assert r.momento_de_vencer(datetime(2026, 11, 11, 5, 0, tzinfo=timezone.utc), False, LIMA) == datetime(2026, 11, 12, 0, 0, tzinfo=LIMA)


def test_se_cuenta_lo_vencido_hace_poco_con_su_clave():
    hace_una_hora = _t(1, AHORA - timedelta(hours=1))
    ayer_sin_hora = _t(2, datetime(2026, 11, 11, 12, 0, tzinfo=LIMA), con_hora=False)
    hace_un_mes = _t(3, AHORA - timedelta(days=30))
    manana = _t(4, AHORA + timedelta(hours=5))
    hecha = _t(5, AHORA - timedelta(hours=1), estado="hecha")
    hoy_sin_hora = _t(6, datetime(2026, 11, 12, 8, 0, tzinfo=LIMA), con_hora=False)   # vence al terminar hoy: aún no
    contadas = r.vencidas_por_contar([hace_una_hora, ayer_sin_hora, hace_un_mes, manana, hecha, hoy_sin_hora], AHORA, LIMA)
    assert [t.id for t, _ in contadas] == [1, 2]
    assert contadas[0][1] == f"tarea:1:vencida:{hace_una_hora.vence_en.isoformat()}"


def test_otro_plazo_es_otro_vencimiento():
    assert r.clave_vencida(7, datetime(2026, 11, 1, tzinfo=LIMA)) != r.clave_vencida(7, datetime(2026, 11, 2, tzinfo=LIMA))
