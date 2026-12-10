"""Initialize/upgrade once per schema version, not on every serverless cold start."""
from sqlalchemy import inspect, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from api.app.core.database import Base
from api.app.preset_ordering import migrate_preset_source

SCHEMA_KEY = "lite_schema_version"
SCHEMA_VERSION = "2026-12-admin-summary-patch-v1"


def initialize_database(engine, seed):
    try:
        with engine.connect() as conn:
            version = conn.scalar(text("SELECT value FROM system_settings WHERE key = :key"), {"key": SCHEMA_KEY})
            if version == SCHEMA_VERSION:
                return
    except SQLAlchemyError:
        # A brand-new database has no system_settings table yet.
        pass
    with engine.begin() as conn:
        if engine.dialect.name == "postgresql":
            conn.execute(text("SELECT pg_advisory_xact_lock(710243)"))
        if inspect(conn).has_table("system_settings"):
            version = conn.scalar(text("SELECT value FROM system_settings WHERE key = :key"), {"key": SCHEMA_KEY})
            if version == SCHEMA_VERSION:
                return
        Base.metadata.create_all(bind=conn)
        migrate_preset_source(engine, connection=conn)
        with Session(bind=conn) as db:
            seed(db)
            db.flush()
            db.commit()
        conn.execute(text("DELETE FROM system_settings WHERE key = :key"), {"key": SCHEMA_KEY})
        conn.execute(text("INSERT INTO system_settings (key, value) VALUES (:key, :value)"),
                     {"key": SCHEMA_KEY, "value": SCHEMA_VERSION})
