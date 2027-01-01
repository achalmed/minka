"""Volver a pegar el prompt sobre una actividad que YA está en la Agenda (2026-12-08).

Antes, la misma citación pegada dos veces solo se vinculaba: la hora nueva, la sala nueva o la lista de
quiénes entran se perdían. `cambios_de_pegado` dice qué cambiaría, fila por fila, y `cuerpo_de_evento`
arma el cuerpo con que se vuelve a guardar (el PUT reenvía TODO: lo que no viaja se borra).
"""
from datetime import datetime

from minka import agenda_reglas as ar


def evento_guardado(**cambios) -> dict:
    """Un evento tal como lo serializa la API (hora del despacho, con zona)."""
    base = {
        "id": 9, "titulo": "Sesión ordinaria de la Comisión de Justicia", "descripcion": "Convoca: la secretaría",
        "tipo": "comision", "estado": "confirmado", "inicio": "2026-12-10T10:00:00-05:00",
        "fin": "2026-12-10T12:00:00-05:00", "todo_el_dia": False, "lugar": "Sala Grau", "modalidad": "presencial",
        "enlace": "", "recurrencia": None, "responsable_id": 3, "responsable": "Renán Quispe",
        "participantes": [{"id": 1, "usuario_id": 3, "persona_id": None, "nombre": "Renán Quispe", "rol": "acompana", "confirmado": False}],
        "vinculos": [{"id": "entrada:268", "texto": "Recibido: SO-007"}], "version": 4,
        "recordatorio_minutos": None, "recordatorios": None,
    }
    base.update(cambios)
    return base


def pegado(**cambios) -> dict:
    """Lo que el lector del prompt deja listo (hora local, sin zona), como en `api_agenda.pegar`."""
    base = {
        "titulo": "Sesión ordinaria de la Comisión de Justicia", "descripcion": "", "tipo": "otro",
        "estado": "confirmado", "inicio": "2026-12-10T15:00:00", "fin": None, "todo_el_dia": False,
        "lugar": "Sala Miguel Grau de Palacio Legislativo", "modalidad": "presencial", "enlace": "",
        "responsable_id": None, "participantes": [], "vinculos": [],
    }
    base.update(cambios)
    return base


def claves(cambios) -> list[str]:
    return [c["clave"] for c in cambios]


def valores_de(cambios, clave) -> dict:
    return next(c["valores"] for c in cambios if c["clave"] == clave)


def test_la_hora_nueva_conserva_lo_que_dura():
    cambios = ar.cambios_de_pegado(evento_guardado(), pegado())
    assert "cuando" in claves(cambios)
    v = valores_de(cambios, "cuando")
    assert v["inicio"] == "2026-12-10T15:00:00"
    # El prompt no trae fin: la sesión seguía durando dos horas, así que termina a las 17:00.
    assert v["fin"].endswith("17:00:00")
    assert v["todo_el_dia"] is False


def test_mover_una_serie_entera_se_avisa_y_no_se_marca_solo():
    # El PUT reemplaza la serie: cambiarle la fecha movería todas sus sesiones, no la de ese día.
    serie = evento_guardado(recurrencia={"frecuencia": "semanal", "dias": [1]})
    cambio = next(c for c in ar.cambios_de_pegado(serie, pegado()) if c["clave"] == "cuando")
    assert "serie" in cambio["aviso"]
    # Un evento único no avisa nada.
    assert next(c for c in ar.cambios_de_pegado(evento_guardado(), pegado()) if c["clave"] == "cuando")["aviso"] == ""


def test_lo_vacio_del_prompt_no_borra_lo_que_ya_esta():
    cambios = ar.cambios_de_pegado(evento_guardado(), pegado(lugar="", descripcion="", titulo=""))
    assert "lugar" not in claves(cambios)
    assert "descripcion" not in claves(cambios)
    assert "titulo" not in claves(cambios)


def test_el_tipo_por_omision_no_pisa_al_guardado():
    # «otro» es lo que pone el prompt cuando el documento no dice qué es: no degrada una comisión.
    cambios = ar.cambios_de_pegado(evento_guardado(), pegado())
    assert "tipo" not in claves(cambios)
    cambios = ar.cambios_de_pegado(evento_guardado(), pegado(tipo="pleno"))
    assert valores_de(cambios, "tipo") == {"tipo": "pleno"}


def test_el_estado_no_se_toca_nunca():
    cambios = ar.cambios_de_pegado(evento_guardado(), pegado(estado="propuesto"))
    assert "estado" not in claves(cambios)
    assert not any("estado" in c["valores"] for c in cambios)


def test_los_participantes_se_unen_sin_repetir():
    nuevo = pegado(participantes=[
        {"usuario_id": 3, "persona_id": None, "nombre": "Renán Quispe", "rol": "acompana", "confirmado": False},
        {"usuario_id": None, "persona_id": 7, "nombre": "Edith Mota", "rol": "invitado", "confirmado": False},
    ])
    v = valores_de(ar.cambios_de_pegado(evento_guardado(), nuevo), "participantes")
    assert [p["nombre"] for p in v["participantes"]] == ["Renán Quispe", "Edith Mota"]


def test_sin_nada_distinto_no_hay_nada_que_actualizar():
    igual = pegado(inicio="2026-12-10T10:00:00", fin="2026-12-10T12:00:00", lugar="Sala Grau",
                   descripcion="Convoca: la secretaría", tipo="comision")
    assert ar.cambios_de_pegado(evento_guardado(), igual) == []


def test_el_cuerpo_para_volver_a_guardar_lleva_todo_el_evento():
    c = ar.cuerpo_de_evento(evento_guardado())
    assert c["vinculos"] == ["entrada:268"]            # las claves, no los rótulos
    assert c["version"] == 4                           # para que el servidor detecte otra edición
    assert c["participantes"][0]["usuario_id"] == 3    # sin el `id` de la fila ni su clave
    assert "id" not in c["participantes"][0]
    assert c["estado"] == "confirmado" and c["tipo"] == "comision"


def test_las_notas_se_anaden_sin_borrar_de_donde_salio():
    # La actividad detectada guarda en sus notas el documento del que salió: el «Convoca» del prompt
    # se pega debajo, no encima.
    viejo = "Detectado en Oficio S/N-2026-2027: «La reunión se llevará a cabo el lunes 23…»"
    cambios = ar.cambios_de_pegado(evento_guardado(descripcion=viejo),
                                   pegado(descripcion="Convoca: Gobierno Regional de Ayacucho"))
    v = valores_de(cambios, "descripcion")
    assert v["descripcion"].startswith(viejo)
    assert v["descripcion"].endswith("Convoca: Gobierno Regional de Ayacucho")
    # Y volver a pegar lo mismo ya no cambia nada: la nota nueva ya está dentro.
    otra_vez = ar.cambios_de_pegado(evento_guardado(descripcion=v["descripcion"]),
                                    pegado(descripcion="Convoca: Gobierno Regional de Ayacucho"))
    assert "descripcion" not in claves(otra_vez)
    # Sin notas previas se ponen tal cual.
    solo = valores_de(ar.cambios_de_pegado(evento_guardado(descripcion=""), pegado(descripcion="Convoca: el GORE")), "descripcion")
    assert solo["descripcion"] == "Convoca: el GORE"


# --- el periodo de varios días (2026-12-31, la Semana de representación de enero de 2027 quedó en un solo día) --------

def test_un_periodo_sin_horas_conserva_su_ultimo_dia():
    # Tal como lo devolvió la IA: el fin llega sin hora y antes se descartaba.
    assert ar.momentos_de_pegado({"inicio": "2027-01-25", "fin": "2027-01-29", "todo_el_dia": True}) == (
        "2027-01-25T00:00:00", "2027-01-29T00:00:00", True, [])
    # Un solo día no lleva fin.
    assert ar.momentos_de_pegado({"inicio": "2027-01-25", "fin": "2027-01-25"})[1] is None
    # «Todo el día» con horas de más: valen los días.
    assert ar.momentos_de_pegado({"inicio": "2027-01-25T08:00:00", "fin": "2027-01-29T18:00:00", "todo_el_dia": True})[:3] == (
        "2027-01-25T00:00:00", "2027-01-29T00:00:00", True)


def test_las_horas_de_una_reunion_siguen_igual():
    assert ar.momentos_de_pegado({"inicio": "2026-12-10T10:00:00", "fin": "2026-12-10T12:00:00"}) == (
        "2026-12-10T10:00:00", "2026-12-10T12:00:00", False, [])
    assert ar.momentos_de_pegado({"inicio": "2026-12-10T10:00:00", "fin": "2026-12-10"}) == ("2026-12-10T10:00:00", None, False, [])


def test_lo_que_no_se_puede_usar_se_dice():
    inicio, fin, todo, avisos = ar.momentos_de_pegado({"inicio": "2027-01-25", "fin": "2027-01-20"})
    assert (fin, todo) == (None, True) and "anterior" in avisos[0]
    # Varios días con hora de inicio y sin hora de fin: un periodo; la hora no se inventa.
    inicio, fin, todo, avisos = ar.momentos_de_pegado({"inicio": "2027-01-25T08:00:00", "fin": "2027-01-29"})
    assert (inicio, fin, todo) == ("2027-01-25T00:00:00", "2027-01-29T00:00:00", True) and "08:00" in avisos[0]


def semana(**c):
    return evento_guardado(titulo="Semana", tipo="semana_representacion", inicio="2027-01-25T00:00:00-05:00", fin=None, todo_el_dia=True, **c)


def test_volver_a_pegar_alarga_lo_que_quedo_en_un_dia():
    cambios = ar.cambios_de_pegado(semana(), pegado(titulo="Semana", inicio="2027-01-25T00:00:00", fin="2027-01-29T00:00:00", todo_el_dia=True))
    fila = next(c for c in cambios if c["clave"] == "cuando")
    assert fila["propuesto"] == "lun 25/01/2027 a vie 29/01/2027 · todo el día"
    assert fila["valores"]["fin"] == "2027-01-29T00:00:00"


def test_sin_fin_en_el_prompt_el_periodo_no_se_acorta():
    entero = {**semana(), "fin": "2027-01-29T00:00:00-05:00"}
    assert "cuando" not in claves(ar.cambios_de_pegado(entero, pegado(titulo="Semana", inicio="2027-01-25T00:00:00", todo_el_dia=True)))
    movido = ar.cambios_de_pegado(entero, pegado(titulo="Semana", inicio="2027-02-01T00:00:00", todo_el_dia=True))
    assert valores_de(movido, "cuando")["fin"] == "2027-02-05T00:00:00"


def test_el_documento_que_convoca_se_vincula_solo_si_es_el_mismo():
    adp = "011-2026-2027-ABC-OM/CR"
    assert ar.mismo_documento(adp, "Oficio Circular N° 011-2026-2027-ABC-OM-CR")
    assert ar.mismo_documento("Oficio N.º 03412-2026-MINEDU/DM", "OFICIO N° 3412-2026-MINEDU/DM")
    # El mismo número y año, de otra oficina: el que hay en la Mesa de Partes desde octubre.
    assert not ar.mismo_documento(adp, "Oficio Circular N° 004-2026-2027-DEGRL-DGSE-OM-CR")
    assert not ar.mismo_documento("", "")
    assert not ar.mismo_documento("Oficio S/N", "Oficio S/N")


# --- el eco del detector (2026-12-31) --------------------------------------------------------------------------------


def _evento_detectado(eid, dia, estado="propuesto", version=1, origen="entrada:9"):
    from types import SimpleNamespace

    from minka import agenda_detectada as ad

    return SimpleNamespace(id=eid, inicio=datetime(2027, 1, dia, 0, 0, tzinfo=ad.ZONA), fin=None, todo_el_dia=True, estado=estado,
                           version=version, externo_id=f"{origen}:2027-01-{dia:02d}")


def test_agendar_el_periodo_con_su_recibido_retira_lo_que_el_detector_propuso_de_el(monkeypatch):
    """El documento se registra antes de agendar y el detector propone «25» y «29»: son la misma Semana. Lo que alguien
    confirmó o editó, lo de otro recibido y lo de otros días se quedan."""
    import asyncio
    from types import SimpleNamespace

    from minka import agenda_detectada as ad

    semana = SimpleNamespace(id=1, inicio=datetime(2027, 1, 25, tzinfo=ad.ZONA), fin=datetime(2027, 1, 29, tzinfo=ad.ZONA), todo_el_dia=True)
    propuestos = [_evento_detectado(2, 25), _evento_detectado(3, 29), _evento_detectado(4, 27, estado="confirmado"),
                  _evento_detectado(5, 28, version=2), _evento_detectado(6, 30), _evento_detectado(7, 26, origen="entrada:8")]
    retirados = []

    async def vinculados(_s, destino):
        return propuestos if destino == "entrada:9" else []

    async def retirar(_s, e, _o):
        retirados.append(e.id)

    monkeypatch.setattr(ad, "_vinculados", vinculados)
    monkeypatch.setattr(ad, "_retirar", retirar)
    assert asyncio.run(ad.retirar_eco(None, semana, ["entrada:9", "doc:3"])) == 2
    assert retirados == [2, 3]
