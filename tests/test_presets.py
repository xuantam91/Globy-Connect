"""Regression tests run against disposable SQLite only; no live devices/accounts."""
import io
import json
import os
import tempfile
import unittest
from unittest.mock import AsyncMock, patch

_database_dir = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = "sqlite:///" + _database_dir.name + "/test.db"

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from openpyxl import Workbook

from api.index import app
from api.app.core.database import Base, engine, SessionLocal
from api.app.models import Preset, Device
from api.app.preset_ordering import migrate_preset_source


class PresetTests(unittest.TestCase):
    def setUp(self):
        Base.metadata.drop_all(engine)
        Base.metadata.create_all(engine)
        self.client = TestClient(app)

    def create(self, name, **overrides):
        data = dict(name=name, description="Description", llm_model="qwen", language="en",
                    tts_voice="voice_female", character_prompt="Original prompt", gender="female",
                    tts_pitch=3, mcp_endpoints=["2", "9"], tts_speech_speed="fast", asr_speed="slow")
        data.update(overrides)
        response = self.client.post("/api/presets", json=data)
        self.assertEqual(response.status_code, 200, response.text)
        return str(response.json()["id"])

    def rows(self):
        return self.client.get("/api/presets").json()["data"]

    def ids(self):
        return [p["id"] for p in self.rows()]

    def user(self, name="Community"):
        with SessionLocal() as db:
            p = Preset(name=name, source="user", sort_order=0)
            db.add(p)
            db.commit()
            return str(p.id)

    def test_admin_always_before_users_even_with_sort_zero(self):
        u = self.user()
        a = self.create("Teacher")
        self.assertEqual(self.ids(), [a, u])

    def test_new_admin_appends_after_custom_order(self):
        a, b = self.create("A"), self.create("B")
        self.client.post("/api/presets/reorder", json={"ordered_ids": [b, a]})
        c = self.create("C")
        self.assertEqual(self.ids(), [b, a, c])

    def test_gender_variants_stay_adjacent(self):
        a = self.create("Teacher (Nữ)")
        b = self.create("Story")
        c = self.create("Teacher (Nam)", gender="male")
        self.assertEqual(self.ids(), [a, c, b])
        res = self.client.post("/api/presets/reorder", json={"ordered_ids": [b, c, a]})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.ids(), [b, c, a])

    def test_reorder_interleaved_variants_is_normalized(self):
        a, b, c = self.create("A (Nữ)"), self.create("B"), self.create("A (Nam)")
        self.client.post("/api/presets/reorder", json={"ordered_ids": [c, b, a]})
        self.assertEqual(self.ids(), [c, a, b])

    def test_invalid_reorder_never_partially_writes(self):
        a, b = self.create("A"), self.create("B")
        u = self.user()
        for ids in ([], [a], [a, a], [a, "999999"], [b, a, u], [b, "invalid"]):
            with self.subTest(ids=ids):
                res = self.client.post("/api/presets/reorder", json={"ordered_ids": ids})
                self.assertEqual(res.status_code, 409)
                self.assertEqual(self.ids(), [a, b, u])

    def test_reorder_missing_payload_validation(self):
        self.assertEqual(self.client.post("/api/presets/reorder", json={}).status_code, 422)

    def test_reorder_survives_new_session(self):
        a, b = self.create("A"), self.create("B")
        self.client.post("/api/presets/reorder", json={"ordered_ids": [b, a]})
        client = TestClient(app)
        self.assertEqual([p["id"] for p in client.get("/api/presets").json()["data"]], [b, a])

    def test_default_flag_does_not_override_order(self):
        a, b = self.create("A"), self.create("B")
        self.client.post(f"/api/presets/{b}/set-default")
        self.assertEqual(self.ids(), [a, b])
        self.assertTrue(self.rows()[1]["is_default"])

    def test_copy_preserves_settings_and_original(self):
        a = self.create("Teacher (Nữ)")
        self.client.post(f"/api/presets/{a}/set-default")
        original = self.rows()[0]
        payload = {**original, "name": "Teacher (Bản sao) (Nữ)", "character_prompt": original["character"]}
        payload.pop("version")
        b = self.client.post("/api/presets", json=payload).json()["id"]
        source, copy = self.rows()
        self.assertEqual(source, original)
        self.assertEqual(copy["id"], str(b))
        self.assertEqual(copy["version"], 1)
        self.assertFalse(copy["is_default"])
        for key in ("description", "character", "llm_model", "language", "tts_voice", "tts_pitch", "asr_speed", "tts_speech_speed", "mcp_endpoints", "gender", "icon"):
            self.assertEqual(copy[key], original[key], key)

    def test_edit_and_delete_variant_preserve_other_variant(self):
        a, b = self.create("A (Nữ)"), self.create("A (Nam)")
        res = self.client.put(f"/api/presets/{a}", json=dict(name="A (Nữ)", llm_model="qwen", language="en", tts_voice="female", character_prompt="Edited"))
        self.assertEqual(res.json()["data"]["version"], 2)
        self.client.delete(f"/api/presets/{a}")
        self.assertEqual(self.ids(), [b])

    def test_promote_user_appends_and_is_idempotent(self):
        a, b = self.create("A"), self.user()
        self.client.post(f"/api/presets/{b}/promote")
        self.assertEqual(self.ids(), [a, b])
        self.assertEqual(self.rows()[1]["source"], "admin")
        self.client.post(f"/api/presets/{b}/promote")
        self.assertEqual(self.ids(), [a, b])
        self.assertEqual(self.client.post("/api/presets/999999/promote").status_code, 404)

    def test_all_import_formats_append_as_admin(self):
        a, b = self.create("A"), self.create("B")
        self.client.post("/api/presets/reorder", json={"ordered_ids": [b, a]})
        self.user()
        workbook = Workbook()
        workbook.active.append(["name", "character_prompt"])
        workbook.active.append(["Excel", "Excel prompt"])
        output = io.BytesIO()
        workbook.save(output)
        files = [("data.json", json.dumps([{"name": "JSON1"}, {"name": "JSON2"}]).encode()),
                 ("data.csv", b"name,character_prompt\nCSV,CSV prompt\n"),
                 ("data.xlsx", output.getvalue())]
        for name, content in files:
            res = self.client.post("/api/presets/import", files={"file": (name, content)})
            self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual([p["name"] for p in self.rows()], ["B", "A", "JSON1", "JSON2", "CSV", "Excel", "Community"])
        self.assertTrue(all(p["source"] == "admin" for p in self.rows()[:-1]))

    def test_qr_named_contribution_is_user_and_does_not_change_admin_order(self):
        a = self.create("Admin")
        with SessionLocal() as db:
            db.add(Device(external_id="test-device", mac_address="aa:bb:cc:dd:ee:ff"))
            db.commit()
        with patch("api.index.XiaozhiService.update_device_config", new=AsyncMock(return_value=(True, None))):
            res = self.client.post("/api/qr/apply", json=dict(mac_address="aa:bb:cc:dd:ee:ff", template_id="custom", language="en", llm_model="qwen", tts_voice="female", character="Community prompt", contribute=True, preset_name="Named community teacher"))
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(self.ids()[0], a)
        self.assertEqual(self.rows()[1]["source"], "user")


class MigrationTests(unittest.TestCase):
    def test_legacy_migration_is_idempotent_and_preserves_data(self):
        legacy = create_engine("sqlite://")
        with legacy.begin() as db:
            db.execute(text("CREATE TABLE presets (id INTEGER PRIMARY KEY, name TEXT, description TEXT, sort_order INTEGER, character_prompt TEXT)"))
            rows = [dict(id=1, name="Teacher", description="Admin", sort_order=8, character_prompt="Keep me"),
                    dict(id=2, name="User Config (abcd)", description="", sort_order=0, character_prompt="Prompt 2"),
                    dict(id=3, name="Custom name", description="Cấu hình đóng góp bởi Alice", sort_order=4, character_prompt="Prompt 3")]
            db.execute(text("INSERT INTO presets (id,name,description,sort_order,character_prompt) VALUES (:id,:name,:description,:sort_order,:character_prompt)"), rows)
        migrate_preset_source(legacy)
        with legacy.begin() as db:
            self.assertEqual(db.execute(text("SELECT source FROM presets ORDER BY id")).scalars().all(), ["admin", "user", "user"])
            db.execute(text("UPDATE presets SET source='admin' WHERE id=3"))
        migrate_preset_source(legacy)
        with legacy.connect() as db:
            self.assertEqual(db.execute(text("SELECT source FROM presets ORDER BY id")).scalars().all(), ["admin", "user", "admin"])
            self.assertEqual([dict(r._mapping) for r in db.execute(text("SELECT id,name,description,sort_order,character_prompt FROM presets ORDER BY id"))], rows)


if __name__ == "__main__":
    unittest.main()
