"""Volver a pegar el prompt sobre una actividad que YA está en la Agenda (2026-12-08).

Antes, la misma citación pegada dos veces solo se vinculaba: la hora nueva, la sala nueva o la lista de
quiénes entran se perdían. `cambios_de_pegado` dice qué cambiaría, fila por fila, y `cuerpo_de_evento`
arma el cuerpo con que se vuelve a guardar (el PUT reenvía TODO: lo que no viaja se borra).
"""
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
