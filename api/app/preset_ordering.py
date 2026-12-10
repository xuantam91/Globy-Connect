"""Shared preset grouping, ordering and backwards-compatible schema migration."""
import re
from contextlib import nullcontext

from sqlalchemy import inspect, select, text

from api.app.models import Preset


def migrate_preset_source(engine, connection=None):
    if not inspect(connection if connection is not None else engine).has_table("presets"):
        return
    with (nullcontext(connection) if connection is not None else engine.begin()) as conn:
        # Serialize cold-start migrations on PostgreSQL.
        if engine.dialect.name == "postgresql":
            conn.execute(text("SELECT pg_advisory_xact_lock(710241)"))
        columns = {c["name"] for c in inspect(conn).get_columns("presets")}
        if "source" not in columns:
            conn.execute(text("ALTER TABLE presets ADD COLUMN source VARCHAR(20)"))
        conn.execute(text("""
            UPDATE presets SET source = CASE
                WHEN name LIKE 'User Config (%'
                  OR name LIKE 'Cấu hình đóng góp%'
                  OR description LIKE 'Cấu hình đóng góp bởi%'
                THEN 'user' ELSE 'admin' END
            WHERE source IS NULL OR source = ''
        """))


def group_key(preset):
    name = re.sub(r"\s*\((Nam|Nữ|Male|Female)\)\s*$", "", preset.name, flags=re.I)
    return (preset.source or "admin", " ".join(name.split()), preset.language, preset.llm_model)


def ordered_presets(db, refresh=False):
    rows = db.scalars(select(Preset).order_by(Preset.sort_order.asc(), Preset.id.asc())
                      .execution_options(populate_existing=refresh)).all()
    groups = {}
    for source in ("admin", "user"):
        for preset in rows:
            if (preset.source or "admin") == source:
                groups.setdefault(group_key(preset), []).append(preset)
    return [preset for variants in groups.values() for preset in variants]


def append_preset(db, preset):
    """Append a new group; append variants to their existing group without moving it."""
    rows = ordered_presets(db)
    for index, row in enumerate(rows):
        row.sort_order = index
    preset.sort_order = len(rows)
    db.add(preset)
