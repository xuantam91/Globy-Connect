"""Regression tests run against disposable SQLite only; no live devices/accounts."""
import io
import json
import os
import tempfile
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

_database_dir = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = "sqlite:///" + _database_dir.name + "/test.db"

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text, event
from openpyxl import Workbook

from api.index import app
from api.app.core.database import Base, engine, SessionLocal
from api.app.models import Preset, Device, SystemSetting, XiaozhiAccount
from api.app.services.xiaozhi_service import XiaozhiService
from api.app.preset_ordering import migrate_preset_source
from api.app.preset_catalog import CATALOG_KEY, refresh_catalog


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

    def test_summary_is_lightweight_and_detail_preserves_all_fields(self):
        a = self.create("Teacher", character_prompt="Long prompt " * 1000)
        full = self.rows()[0]
        response = self.client.get("/api/presets?view=summary")
        summary = response.json()["data"][0]
        self.assertNotIn("character", summary)
        self.assertNotIn("tts_pitch", summary)
        self.assertLess(len(response.content), len(json.dumps(full)) / 4)
        self.assertEqual(summary["id"], a)
        self.assertEqual(self.client.get(f"/api/presets/{a}/detail").json()["data"], full)
        self.assertEqual(self.client.get("/api/presets/999999/detail").status_code, 404)
        self.assertEqual(self.client.get("/api/presets/template").status_code, 200)
        self.assertEqual(response.headers["cache-control"], "no-store")

    def test_cached_summary_uses_one_small_query_and_is_shared_between_sessions(self):
        self.create("Teacher")
        statements = []
        def track(conn, cursor, statement, parameters, context, executemany):
            statements.append(statement)
        event.listen(engine, "before_cursor_execute", track)
        try:
            response = TestClient(app).get("/api/presets?view=summary")
        finally:
            event.remove(engine, "before_cursor_execute", track)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(statements), 1)
        self.assertIn("system_settings", statements[0])
        self.assertNotIn("character_prompt", statements[0])

    def test_cache_matches_full_catalog_after_every_admin_mutation(self):
        def check():
            summary = self.client.get("/api/presets?view=summary").json()["data"]
            expected = [{k: v for k, v in row.items() if k not in {"character", "tts_speech_speed", "asr_speed", "tts_pitch", "mcp_endpoints"}} for row in self.rows()]
            self.assertEqual(summary, expected)
        a, b = self.create("A"), self.create("B")
        check()
        self.client.post("/api/presets/reorder", json={"ordered_ids": [b, a]})
        check()
        self.client.post(f"/api/presets/{b}/set-default")
        check()
        self.client.put(f"/api/presets/{a}", json=dict(name="Renamed", llm_model="deepseek", language="vi", tts_voice="voice", character_prompt="Updated"))
        check()
        self.client.delete(f"/api/presets/{b}")
        check()
        self.client.post("/api/presets/import", files={"file": ("new.json", b'[{"name":"Imported"}]')})
        check()
        user = self.user()
        self.client.post(f"/api/presets/{user}/promote")
        check()

    def test_cache_publication_rolls_back_with_the_mutation(self):
        a = self.create("Original")
        with SessionLocal() as db:
            db.get(Preset, int(a)).name = "Uncommitted"
            refresh_catalog(db)
            db.rollback()
        summary = self.client.get("/api/presets?view=summary").json()["data"]
        self.assertEqual(summary[0]["name"], "Original")

    def test_summary_cache_miss_populates_cache_without_changing_presets(self):
        with SessionLocal() as db:
            db.add(Preset(name="Legacy", source="admin"))
            db.commit()
        self.assertEqual(self.client.get("/api/presets?view=summary").json()["data"][0]["name"], "Legacy")
        with SessionLocal() as db:
            self.assertIsNotNone(db.get(SystemSetting, CATALOG_KEY))
            self.assertEqual(db.query(Preset).count(), 1)
            self.assertEqual(db.query(Preset).first().name, "Legacy")

    def test_device_current_preset_keeps_exact_partial_and_voice_alias_matches(self):
        self.create("Generic", tts_voice="Vietnamese_kindhearted_girl", language="vi", character_prompt="Different prompt")
        a = self.create("Named Teacher", tts_voice="vi-VN-HoaiMyNeural", language="vi", character_prompt="Unique teacher prompt")
        with SessionLocal() as db:
            db.add(Device(external_id="match-device", mac_address="aa:bb:cc:dd:ee:ff", current_voice="Vietnamese_kindhearted_girl", current_language="vi", ai_prompt_template="Unique teacher prompt"))
            db.commit()
        url = "/api/devices/by-mac?mac=aabbccddeeff&include_preset=true"
        self.assertEqual(self.client.get(url).json()["data"]["current_preset"]["id"], a)
        with SessionLocal() as db:
            db.query(Device).update({"ai_prompt_template": "Unique teacher prompt with extra context"})
            db.commit()
        self.assertEqual(self.client.get(url).json()["data"]["current_preset"]["id"], a)
        # The old endpoint remains available without the extra matching query.
        self.assertIsNone(self.client.get(url.replace("&include_preset=true", "")).json()["data"]["current_preset"])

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
        self.assertEqual([p["id"] for p in self.client.get("/api/presets?view=summary").json()["data"]], self.ids())


class DeviceAdminTests(unittest.TestCase):
    def setUp(self):
        Base.metadata.drop_all(engine)
        Base.metadata.create_all(engine)
        self.client = TestClient(app)
        with SessionLocal() as db:
            account = XiaozhiAccount(label="Same label", bearer_token="test-token")
            second = XiaozhiAccount(label="Same label", bearer_token="test-token-2")
            db.add_all([account, second])
            db.flush()
            db.add_all([
                Device(id=1, external_id="device-1", account=account, agent_id="agent-1", current_voice="old-voice", ai_prompt_template="Old prompt"),
                Device(id=2, external_id="device-2", account=second, agent_id="agent-2"),
            ])
            db.commit()
        self.payload = dict(device_ids=[1], llm_model="deepseek", language="vi", tts_voice="new-voice", tts_speech_speed="fast", asr_speed="slow", tts_pitch=2, mcp_endpoints=["2"], character="New prompt")

    def upstream(self, statuses):
        client = MagicMock()
        client.post = AsyncMock(side_effect=[MagicMock(status_code=status, text="Upstream response") for status in statuses])
        manager = MagicMock()
        manager.__aenter__ = AsyncMock(return_value=client)
        manager.__aexit__ = AsyncMock(return_value=None)
        return manager, client

    def test_device_accounts_have_distinct_ids_without_per_row_account_queries(self):
        statements = []
        def track(conn, cursor, statement, parameters, context, executemany):
            statements.append(statement)
        event.listen(engine, "before_cursor_execute", track)
        try:
            rows = self.client.get("/api/devices").json()["data"]
        finally:
            event.remove(engine, "before_cursor_execute", track)
        self.assertEqual(len(statements), 1)
        self.assertNotEqual(rows[0]["account_id"], rows[1]["account_id"])
        self.assertEqual(rows[0]["account_label"], rows[1]["account_label"])
        self.assertNotIn("bearer_token", rows[0])

    def test_failed_cloud_update_does_not_change_local_device_configuration(self):
        manager, client = self.upstream([401])
        with patch("api.app.services.xiaozhi_service.httpx.AsyncClient", return_value=manager):
            response = self.client.post("/api/devices/config", json=self.payload)
        self.assertFalse(response.json()["success"])
        self.assertEqual(client.post.await_count, 1)
        with SessionLocal() as db:
            device = db.get(Device, 1)
            self.assertEqual(device.current_voice, "old-voice")
            self.assertEqual(device.ai_prompt_template, "Old prompt")

    def test_successful_cloud_update_persists_settings_and_exact_count(self):
        manager, client = self.upstream([200])
        with patch("api.app.services.xiaozhi_service.httpx.AsyncClient", return_value=manager):
            response = self.client.post("/api/devices/config", json=self.payload)
        self.assertEqual(response.json()["updated_count"], 1)
        self.assertEqual(client.post.await_count, 1)
        with SessionLocal() as db:
            device = db.get(Device, 1)
            self.assertEqual(device.current_voice, "new-voice")
            self.assertEqual(device.ai_prompt_template, "New prompt")
            self.assertEqual(device.tts_pitch, 2)

    def test_relocated_agent_success_still_persists_only_after_confirmed_retry(self):
        manager, client = self.upstream([404, 200])
        async def find(service, device, active_accounts):
            return "relocated-agent", active_accounts[0]
        with patch("api.app.services.xiaozhi_service.httpx.AsyncClient", return_value=manager), patch.object(XiaozhiService, "_find_agent_across_accounts", new=find):
            response = self.client.post("/api/devices/config", json=self.payload)
        self.assertTrue(response.json()["success"])
        self.assertEqual(client.post.await_count, 2)
        with SessionLocal() as db:
            self.assertEqual(db.get(Device, 1).current_voice, "new-voice")
            self.assertEqual(db.get(Device, 1).agent_id, "relocated-agent")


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
