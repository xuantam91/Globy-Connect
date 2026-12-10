"""Admin read/patch regressions: disposable database and mocked cloud only."""
import copy
import json
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

# Import the existing fixture first so DATABASE_URL is set before importing the app.
from test_presets import Base, engine, SessionLocal, Device, Preset, XiaozhiAccount, SystemSetting, app
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session
from api.app.database_setup import initialize_database, SCHEMA_KEY, SCHEMA_VERSION
from api.app.device_summary import get_match_index
from api.app.device_patch import extract_config


class AdminUpgradeTests(unittest.TestCase):
    def setUp(self):
        Base.metadata.drop_all(engine)
        Base.metadata.create_all(engine)
        self.client = TestClient(app)
        with SessionLocal() as db:
            account = XiaozhiAccount(label="Same label", bearer_token="test-token")
            db.add(account)
            db.flush()
            for i in (1, 2):
                db.add(Device(id=i, external_id=f"device-{i}", name=f"Loa {i}", account=account,
                              agent_id=f"agent-{i}", llm_model="stale", current_language="stale",
                              current_voice="stale", ai_prompt_template="Stale DB prompt", asr_speed="normal"))
            db.commit()

    def cloud(self, config=None, get_status=200, post_status=200, acknowledged=True):
        current = config if config is not None else dict(llm_model="qwen", language="vi", tts_voice="voice-1",
            character="LIVE prompt", asr_speed="normal", tts_speech_speed="fast", tts_pitch=8,
            mcp_endpoints=["99"], memory_type="long", knowledge_base_ids=[7, 9], memory="keep memory",
            agent_name="Existing", product_mcp_endpoints=["private"], long_memory_switch=True,
            memory_by_speaker={"speaker-1": "Keep per speaker"}, teen_mode=True)
        client = MagicMock()
        client.get = AsyncMock(return_value=MagicMock(status_code=get_status, json=lambda: {"success": True, "data": {"agent": current}}))
        client.post = AsyncMock(return_value=MagicMock(status_code=post_status, json=lambda: {"success": acknowledged}))
        manager = MagicMock()
        manager.__aenter__ = AsyncMock(return_value=client)
        manager.__aexit__ = AsyncMock(return_value=None)
        return current, client, patch("api.app.device_patch.httpx.AsyncClient", return_value=manager)

    def send(self, changes, ids=None):
        return self.client.patch("/api/devices/config", json={"device_ids": ids or [1], "changes": changes})

    def test_model_only_merges_current_cloud_and_keeps_memory_knowledge_and_other_fields(self):
        current, client, mocked = self.cloud()
        original = copy.deepcopy(current)
        with mocked:
            result = self.send({"llm_model": "deepseek"})
        self.assertEqual(result.json()["updated_count"], 1, result.text)
        self.assertEqual(client.post.await_args.kwargs["json"], {**original, "llm_model": "deepseek"})
        self.assertEqual(current, original)
        self.assertEqual(client.get.await_count, 1)
        self.assertEqual(client.post.await_count, 1)
        with SessionLocal() as db:
            device = db.get(Device, 1)
            self.assertEqual(device.current_voice, "voice-1")
            self.assertEqual(device.ai_prompt_template, "LIVE prompt")
            self.assertEqual(device.asr_speed, "normal")

    def test_each_device_keeps_its_own_configuration(self):
        current, client, mocked = self.cloud()
        second = {**current, "language": "zh", "tts_voice": "another-voice", "memory_type": "short", "knowledge_base_ids": []}
        # Bind each response's data separately, avoiding late-bound loop values.
        client.get.side_effect = [MagicMock(status_code=200, json=MagicMock(return_value={"data": {"agent": c}})) for c in [current, second]]
        with mocked:
            result = self.send({"character": "New description"}, [1, 2, 1])
        self.assertEqual(result.json()["updated_count"], 2)
        payloads = [c.kwargs["json"] for c in client.post.await_args_list]
        self.assertEqual(payloads, [{**c, "character": "New description"} for c in [current, second]])

    def test_explicit_zero_empty_extensions_and_empty_prompt_are_preserved(self):
        current, client, mocked = self.cloud()
        changes = {"tts_pitch": 0, "mcp_endpoints": [], "character": ""}
        with mocked:
            result = self.send(changes)
        self.assertEqual(result.json()["updated_count"], 1)
        self.assertEqual(client.post.await_args.kwargs["json"], {**current, **changes})
        with SessionLocal() as db:
            device = db.get(Device, 1)
            self.assertEqual(device.tts_pitch, 0)
            self.assertEqual(json.loads(device.mcp_endpoints_json), [])
            self.assertEqual(device.ai_prompt_template, "")

    def test_invalid_changes_are_rejected_before_cloud_access(self):
        invalid = [{}, {"language": None}, {"tts_pitch": None}, {"language": ""}, {"tts_pitch": 21},
                   {"tts_pitch": True}, {"tts_pitch": 1.5}, {"unknown": "x"}, {"mcp_endpoints": [None]}]
        with patch("api.app.device_patch.httpx.AsyncClient") as client:
            for changes in invalid:
                with self.subTest(changes=changes):
                    self.assertEqual(self.send(changes).status_code, 422)
            client.assert_not_called()

    def test_failed_or_incomplete_reads_never_write(self):
        for status, omit in [(401, None), (500, None), (200, "memory_type"), (200, "knowledge_base_ids"), (200, "character")]:
            current, client, mocked = self.cloud(get_status=status)
            if omit:
                del current[omit]
            with mocked:
                result = self.send({"llm_model": "deepseek"})
            self.assertEqual(result.json()["updated_count"], 0)
            client.post.assert_not_awaited()
            with SessionLocal() as db:
                self.assertEqual(db.get(Device, 1).llm_model, "stale")

    def test_failed_or_unconfirmed_posts_do_not_persist_or_retry(self):
        for status, success in [(401, False), (500, False), (200, False)]:
            _, client, mocked = self.cloud(post_status=status, acknowledged=success)
            with mocked:
                result = self.send({"language": "en"})
            self.assertFalse(result.json()["success"])
            self.assertEqual(client.post.await_count, 1)
            with SessionLocal() as db:
                self.assertEqual(db.get(Device, 1).current_language, "stale")

    def test_read_timeout_does_not_dispatch_write(self):
        _, client, mocked = self.cloud()
        client.get.side_effect = TimeoutError("Timed out")
        with mocked:
            result = self.send({"language": "en"})
        self.assertFalse(result.json()["success"])
        client.post.assert_not_awaited()

    def test_unknown_post_outcome_is_never_retried_or_persisted(self):
        _, client, mocked = self.cloud()
        client.post.side_effect = TimeoutError("No confirmation")
        with mocked:
            result = self.send({"language": "en"})
        self.assertFalse(result.json()["success"])
        self.assertEqual(client.post.await_count, 1)
        with SessionLocal() as db:
            self.assertEqual(db.get(Device, 1).current_language, "stale")

    def test_stale_agent_id_is_resolved_by_read_before_a_single_write(self):
        current, client, mocked = self.cloud()
        client.get.side_effect = [MagicMock(status_code=404), MagicMock(status_code=200, json=lambda: {"data": {"agent": current}})]
        async def find(service, device, accounts):
            return "relocated-agent", accounts[0]
        with mocked, patch("api.app.services.xiaozhi_service.XiaozhiService._find_agent_across_accounts", new=find):
            result = self.send({"language": "en"})
        self.assertEqual(result.json()["updated_count"], 1, result.text)
        self.assertEqual(client.get.await_count, 2)
        self.assertEqual(client.post.await_count, 1)
        self.assertTrue(client.post.await_args.args[0].endswith('/relocated-agent/config'))

    def test_inactive_or_missing_account_and_unknown_device_fail_safely(self):
        with SessionLocal() as db:
            account = db.scalar(select(XiaozhiAccount))
            account.is_active = False
            db.commit()
        with patch("api.app.device_patch.httpx.AsyncClient") as client:
            self.assertFalse(self.send({"language": "en"}).json()["success"])
            self.assertFalse(self.send({"language": "en"}, [999]).json()["success"])
            client.assert_not_called()

    def test_knowledge_associations_are_extracted_without_inventing_missing_defaults(self):
        result = extract_config({"data": {"agent": {"memory_type": "long"}, "knowledgeBases": [{"id": 5}]}})
        self.assertEqual(result, {"memory_type": "long", "knowledge_base_ids": [5]})
        self.assertNotIn("knowledge_base_ids", extract_config({"data": {"agent": {}}}))

    def test_live_read_diagnostic_is_read_only_and_does_not_expose_hidden_memory(self):
        _, client, mocked = self.cloud()
        with mocked:
            response = self.client.get("/api/devices/1/detail?live=true")
        self.assertTrue(response.json()["data"]["preservation_ready"])
        self.assertNotIn("memory", response.text)
        client.post.assert_not_awaited()

    def test_summary_warm_read_has_two_queries_and_no_prompts_or_secrets(self):
        with SessionLocal() as db:
            db.add_all(Device(external_id=f"fleet-{i}", name=f"Fleet {i}", ai_prompt_template="x" * 10000) for i in range(883))
            get_match_index(db)
            db.commit()
        statements = []
        def track(conn, cursor, statement, parameters, context, executemany):
            statements.append(statement)
        event.listen(engine, "before_cursor_execute", track)
        try:
            response = self.client.get("/api/devices?view=summary")
        finally:
            event.remove(engine, "before_cursor_execute", track)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["data"]), 885)
        self.assertEqual(len(statements), 2)
        self.assertLess(len(response.content), 500000)
        for key in ["ai_prompt_template", "bearer_token", "mcp_endpoints", "tts_pitch"]:
            self.assertNotIn(key, response.text)
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertIn("devices_db;dur=", response.headers["server-timing"])

    def test_cold_match_index_does_not_trigger_queries_per_device(self):
        statements = []
        def track(conn, cursor, statement, parameters, context, executemany):
            statements.append(statement)
        event.listen(engine, "before_cursor_execute", track)
        try:
            response = self.client.get("/api/devices?view=summary")
        finally:
            event.remove(engine, "before_cursor_execute", track)
        self.assertEqual(len(response.json()["data"]), 2)
        self.assertLessEqual(len(statements), 6)

    def test_summary_preset_identity_refreshes_after_edit_and_delete(self):
        data = dict(name="Teacher (Nữ)", language="en", llm_model="qwen", tts_voice="voice", character_prompt="Prompt")
        created = self.client.post("/api/presets", json=data).json()["id"]
        with SessionLocal() as db:
            d = db.get(Device, 1)
            d.current_language, d.llm_model, d.current_voice, d.ai_prompt_template = "en", "qwen", "voice", "  PROMPT "
            db.commit()
        info = self.client.get("/api/devices?view=summary").json()["data"][0]["presetInfo"]
        self.assertEqual(info["key"], f"preset:{created}")
        self.client.put(f"/api/presets/{created}", json={**data, "name": "Renamed"})
        self.assertEqual(self.client.get("/api/devices?view=summary").json()["data"][0]["presetInfo"]["name"], "Renamed")
        self.client.delete(f"/api/presets/{created}")
        self.assertEqual(self.client.get("/api/devices?view=summary").json()["data"][0]["presetInfo"]["key"], "custom")

    def test_empty_summary_does_not_create_demo_devices_and_detail_is_lazy(self):
        detail = self.client.get("/api/devices/1/detail").json()["data"]
        self.assertEqual(detail["ai_prompt_template"], "Stale DB prompt")
        self.assertEqual(self.client.get("/api/devices/999/detail").status_code, 404)
        with SessionLocal() as db:
            db.query(Device).delete()
            db.commit()
        with patch("api.app.services.xiaozhi_service.XiaozhiService.sync_all_accounts") as sync:
            self.assertEqual(self.client.get("/api/devices?view=summary").json()["data"], [])
            sync.assert_not_called()


class DatabaseStartupTests(unittest.TestCase):
    def test_seed_persists_marker_skips_schema_work_and_preserves_normal_asr(self):
        temporary = create_engine("sqlite://")
        def seed(db):
            db.add(Preset(name="Keep normal", asr_speed="normal"))
        initialize_database(temporary, seed)
        with Session(temporary) as db:
            self.assertEqual(db.scalar(select(Preset)).asr_speed, "normal")
            self.assertEqual(db.get(SystemSetting, SCHEMA_KEY).value, SCHEMA_VERSION)
        statements = []
        def track(conn, cursor, statement, parameters, context, executemany):
            statements.append(statement)
        event.listen(temporary, "before_cursor_execute", track)
        seed_again = MagicMock()
        initialize_database(temporary, seed_again)
        seed_again.assert_not_called()
        self.assertEqual(len(statements), 1)
        self.assertTrue(statements[0].startswith("SELECT value"))
        temporary.dispose()
