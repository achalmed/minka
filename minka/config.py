"""La configuración PROPIA de Tareas y Agenda (proyecto Minka; fase 10.2b de docs/plataforma/propuesta-repositorios.md,
2026-10-20). Lee las mismas variables que Qillqa (DATABASE_URL, ZONA_HORARIA) más las suyas: MINKA_DATABASE_URL (vacía:
la base documental, como hasta hoy) y la ventana de la programación del día (MINKA_PROGRAMACION_DESDE y
MINKA_PROGRAMACION_HASTA). No depende de `app.config`: viaja con el módulo.
"""
from __future__ import annotations

from pydantic_settings import BaseSettings


class ConfigMinka(BaseSettings):
    database_url: str = "postgresql+asyncpg://qillqa:qillqa@db:5432/qillqa"
    minka_database_url: str = ""
    zona_horaria: str = "America/Lima"
    # Cuando corre SOLA (minka/sola.py): su carpeta (las cuentas del anfitrión mínimo) y la firma de las sesiones.
    minka_dir: str = ""
    jwt_secret: str = ""
    # La ventana (horas locales) en que se publican solas la programación del día y los plazos (minka/programacion.py,
    # 2026-11-10): de MINKA_PROGRAMACION_DESDE a MINKA_PROGRAMACION_HASTA, sin incluir la última. Un reinicio fuera de
    # ella no publica. Se leen como texto: un valor que no sea una hora entera («7:00», vacío) no tumba la importación de
    # Minka; `programacion.ventana()` lo convierte y, si no puede, vuelve a la de fábrica y lo anota.
    minka_programacion_desde: str = "7"
    minka_programacion_hasta: str = "12"


config = ConfigMinka()


def url_base() -> str:
    """La URL de su base: MINKA_DATABASE_URL o, mientras no se separe, la documental."""
    return config.minka_database_url or config.database_url
