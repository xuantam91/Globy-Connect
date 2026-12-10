"""Lightweight admin rows and a shared preset-identity index without prompt bodies."""
import hashlib
import json

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from api.app.models import SystemSetting
from api.app.preset_ordering import group_key, ordered_presets

MATCH_KEY = "admin_preset_match_index_v1"


def normalize_voice(value):
    aliases = {"vi-VN-HoaiMyNeural": "vi_female", "Vietnamese_kindhearted_girl": "vi_female",
               "vi-VN-NamMinhNeural": "vi_male", "Vietnamese_Serene_Man": "vi_male", "Vietnamese_gentle_boy": "vi_male"}
    return aliases.get(value, (value or "").lower())


def signature(language, voice, model, prompt):
    values = [language or "en", normalize_voice(voice), model or "qwen", (prompt or "").strip().lower()]
    return hashlib.sha256(json.dumps(values, ensure_ascii=False).encode()).hexdigest()


def build_match_index(rows):
    groups = {}
    for p in rows:
        groups.setdefault(group_key(p), []).append(p)
    result = {}
    for key, variants in groups.items():
        for p in variants:
            result.setdefault(signature(p.language, p.tts_voice, p.llm_model, p.character_prompt), {
                "key": f"preset:{p.id}", "name": p.name, "groupName": key[1],
                "groupKey": "group:" + json.dumps(key, ensure_ascii=False, separators=(",", ":")),
                "hasVariants": len(variants) > 1,
            })
    return result


def publish_match_index(db, rows=None):
    insert = pg_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
    statement = insert(SystemSetting).values(key=MATCH_KEY, value="")
    db.execute(statement.on_conflict_do_update(index_elements=["key"], set_={"value": ""}))
    index = build_match_index(rows if rows is not None else ordered_presets(db, refresh=True))
    db.execute(update(SystemSetting).where(SystemSetting.key == MATCH_KEY)
               .values(value=json.dumps(index, ensure_ascii=False)))
    return index


def get_match_index(db):
    cached = db.scalar(select(SystemSetting.value).where(SystemSetting.key == MATCH_KEY))
    if cached:
        return json.loads(cached)
    index = publish_match_index(db)
    db.commit()
    return index


def preset_info(device, index):
    if not device.current_voice and not device.ai_prompt_template:
        return {"key": "default", "name": "Default"}
    matched = index.get(signature(device.current_language, device.current_voice, device.llm_model, device.ai_prompt_template))
    if matched:
        return matched
    if (device.llm_model or "qwen") == "qwen":
        voice = normalize_voice(device.current_voice)
        if device.current_language == "en" and voice == "zh_female_shuangkuaisisi_moon_bigtts":
            return {"key": "backup:lily", "name": "Lily (English)"}
        if device.current_language == "vi" and voice == "vi_female":
            return {"key": "backup:story", "name": "Truyện cổ tích"}
    return {"key": "custom", "name": "Custom"}


def serialize_summary(device, index):
    return {
        "id": device.id, "external_id": device.external_id, "name": device.name,
        "status": device.status, "mac_address": device.mac_address, "board_name": device.board_name,
        "current_language": device.current_language, "current_voice": device.current_voice,
        "llm_model": device.llm_model or "qwen", "account_id": device.account_id,
        "account_label": device.account.label if device.account else "Chưa liên kết",
        "is_auth": device.is_auth, "app_version": device.app_version,
        "presetInfo": preset_info(device, index),
    }
