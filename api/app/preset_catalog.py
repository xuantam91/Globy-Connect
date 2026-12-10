"""Shared database-backed QR catalog cache, invalidated in each write transaction."""
import json

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from api.app.models import SystemSetting
from api.app.preset_ordering import ordered_presets
from api.app.device_summary import publish_match_index

CATALOG_KEY = "qr_preset_catalog_v1"


def serialize_preset(p):
    return {
        "id": str(p.id), "name": p.name, "description": p.description,
        "llm_model": p.llm_model, "language": p.language, "tts_voice": p.tts_voice,
        "tts_speech_speed": p.tts_speech_speed, "asr_speed": p.asr_speed,
        "tts_pitch": p.tts_pitch,
        "mcp_endpoints": json.loads(p.mcp_endpoints_json) if p.mcp_endpoints_json else ["2", "104"],
        "character": p.character_prompt, "icon": p.icon or "✨", "version": p.version or 1,
        "is_public": p.is_public, "source": p.source or "admin",
        "sort_order": p.sort_order or 0, "is_default": p.is_default or False,
        "gender": p.gender or "neutral",
    }


def catalog_summaries(db):
    """One small read on warm requests; safe for multiple serverless instances."""
    cached = db.scalar(select(SystemSetting.value).where(SystemSetting.key == CATALOG_KEY))
    if cached:
        return json.loads(cached)
    rows = refresh_catalog(db)
    db.commit()
    return rows


def build_summaries(db):
    rows = [{key: value for key, value in serialize_preset(p).items()
             if key not in {"character", "tts_speech_speed", "asr_speed", "tts_pitch", "mcp_endpoints"}}
            for p in ordered_presets(db, refresh=True)]
    return rows


def refresh_catalog(db):
    """Build before commit, so changes and their shared cache become visible together."""
    db.flush()
    insert = pg_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
    # Upsert also serializes concurrent publishers, including the first creation.
    statement = insert(SystemSetting).values(key=CATALOG_KEY, value="")
    db.execute(statement.on_conflict_do_update(index_elements=["key"], set_={"value": ""}))
    # Refresh already-loaded ORM objects after acquiring the publication lock.
    rows = build_summaries(db)
    db.execute(update(SystemSetting).where(SystemSetting.key == CATALOG_KEY)
               .values(value=json.dumps(rows, ensure_ascii=False)))
    publish_match_index(db)
    return rows


def normalize_voice(voice):
    aliases = {"vi-VN-HoaiMyNeural": "vi_female", "Vietnamese_kindhearted_girl": "vi_female",
               "vi-VN-NamMinhNeural": "vi_male", "Vietnamese_Serene_Man": "vi_male"}
    return aliases.get(voice, (voice or "").lower())


def match_device_preset(db, device):
    """Preserve QR's exact/partial prompt matching without sending every prompt."""
    rows = ordered_presets(db)
    prompt = (device.ai_prompt_template or "").strip().lower()
    candidates = [p for p in rows if p.language == device.current_language
                  and normalize_voice(p.tts_voice) == normalize_voice(device.current_voice)]

    def named(p):
        return not p.name.startswith(("User Config", "Cấu hình đóng góp"))

    def prefer(items):
        return next((p for p in items if named(p)), items[-1] if items else None)

    matched = None
    if candidates:
        if prompt:
            matched = prefer([p for p in candidates if (p.character_prompt or "").strip().lower() == prompt])
            if not matched:
                matched = prefer([p for p in candidates if (p.character_prompt or "").strip()
                                  and (prompt in p.character_prompt.strip().lower()
                                       or p.character_prompt.strip().lower() in prompt)])
        if not matched and device.llm_model:
            models = [p for p in candidates if p.llm_model == device.llm_model]
            matched = next((p for p in models if named(p)), models[0] if models else None)
        matched = matched or prefer(candidates)
    elif prompt:
        matched = prefer([p for p in rows if (p.character_prompt or "").strip().lower() == prompt])
    return ({"id": str(matched.id), "name": matched.name, "gender": matched.gender or "neutral"}
            if matched else None)
