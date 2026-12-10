"""Apply only explicitly selected fields against the current cloud configuration."""
import json
from copy import deepcopy
from typing import List, Literal, Optional

import httpx
from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr, model_validator
from sqlalchemy import select

from api.app.models import XiaozhiAccount
from api.app.services.xiaozhi_service import XiaozhiService

FIELDS = {
    "llm_model": "llm_model", "language": "current_language", "tts_voice": "current_voice",
    "character": "ai_prompt_template", "asr_speed": "asr_speed", "tts_speech_speed": "tts_speech_speed",
    "tts_pitch": "tts_pitch", "mcp_endpoints": "mcp_endpoints_json",
}
EXTRA_FIELDS = {"agent_name", "assistant_name", "user_name", "memory", "memory_type",
                "long_memory_switch", "lang_code", "knowledge_base_ids", "product_mcp_endpoints",
                "max_message_count", "agent_template_id", "memory_by_speaker", "teen_mode"}


class ConfigChanges(BaseModel):
    model_config = ConfigDict(extra="forbid")
    llm_model: Optional[StrictStr] = None
    language: Optional[StrictStr] = None
    tts_voice: Optional[StrictStr] = None
    character: Optional[StrictStr] = None
    asr_speed: Optional[Literal["slow", "normal", "fast"]] = None
    tts_speech_speed: Optional[Literal["slow", "normal", "fast"]] = None
    tts_pitch: Optional[StrictInt] = Field(default=None, ge=-20, le=20)
    mcp_endpoints: Optional[List[StrictStr]] = None

    @model_validator(mode="after")
    def selected_values(self):
        if not self.model_fields_set:
            raise ValueError("Chọn ít nhất một thông số cần cập nhật.")
        for key in self.model_fields_set:
            value = getattr(self, key)
            if value is None:
                raise ValueError(f"{key}: không được gửi null; bỏ trường này để giữ nguyên.")
            if key in {"llm_model", "language", "tts_voice"} and not value.strip():
                raise ValueError(f"{key}: giá trị không được trống.")
        return self


class DeviceConfigPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    device_ids: List[StrictInt] = Field(min_length=1, max_length=100)
    changes: ConfigChanges


def save_config(db, device, values):
    for key, column in FIELDS.items():
        if key in values:
            setattr(device, column, json.dumps(values[key]) if key == "mcp_endpoints" else values[key])
    db.commit()


def extract_config(body):
    if not isinstance(body, dict) or body.get("success") is False:
        raise ValueError("Không đọc được cấu hình hiện tại từ Xiaozhi.")
    data = body.get("data", body)
    agent = data.get("agent", data) if isinstance(data, dict) else None
    if not isinstance(agent, dict):
        raise ValueError("Phản hồi cấu hình Xiaozhi không hợp lệ.")
    result = {key: deepcopy(agent[key]) for key in set(FIELDS) | EXTRA_FIELDS if key in agent}
    # Some detail responses put knowledge-base associations beside the agent.
    if "knowledge_base_ids" not in result and isinstance(data.get("knowledgeBases"), list):
        bases = data["knowledgeBases"]
        if all(isinstance(item, dict) and "id" in item for item in bases):
            result["knowledge_base_ids"] = [item["id"] for item in bases]
    return result


def merge_config(current, changes):
    required = (set(FIELDS) - set(changes)) | {"memory_type", "knowledge_base_ids"}
    missing = sorted(required - set(current))
    if missing:
        raise ValueError("Chưa đọc đủ cấu hình để giữ nguyên các mục khác: " + ", ".join(missing))
    merged = deepcopy(current)
    merged.update(deepcopy(changes))
    return merged


async def resolve_target(db, device):
    accounts = db.scalars(select(XiaozhiAccount).where(XiaozhiAccount.is_active == True)).all()
    if not accounts:
        raise ValueError("Không có tài khoản Xiaozhi đang hoạt động để đọc cấu hình hiện tại.")
    account = device.account
    if account is not None and not account.is_active:
        raise ValueError("Tài khoản của thiết bị đang bị vô hiệu hóa.")
    if account is not None and account.bearer_token.startswith("mock"):
        return account, device.agent_id
    agent_id = device.agent_id
    if not account or not agent_id or agent_id == device.external_id:
        agent_id, account = await XiaozhiService(db)._find_agent_across_accounts(device, accounts)
        if not account or not agent_id:
            raise ValueError("Không tìm thấy tài khoản và Agent ID của thiết bị.")
        device.agent_id, device.account = agent_id, account
        db.commit()
    return account, agent_id


async def read_current_config(db, device, client, account, agent_id):
    for attempt in range(2):
        headers = {"Authorization": f"Bearer {account.bearer_token.strip()}", "Accept": "application/json", "User-Agent": "Mozilla/5.0"}
        response = await client.get(f"https://xiaozhi.me/api/agents/{agent_id}", headers=headers)
        if response.status_code == 404 and attempt == 0:
            accounts = db.scalars(select(XiaozhiAccount).where(XiaozhiAccount.is_active == True)).all()
            agent_id, account = await XiaozhiService(db)._find_agent_across_accounts(device, accounts)
            if not agent_id or not account:
                raise ValueError("Không tìm thấy Agent ID hiện tại của thiết bị.")
            device.agent_id, device.account = agent_id, account
            db.commit()
            continue
        if response.status_code != 200:
            raise ValueError(f"Không đọc được cấu hình hiện tại (HTTP {response.status_code}); chưa gửi thay đổi.")
        return extract_config(response.json()), headers, agent_id
    raise ValueError("Không đọc được cấu hình hiện tại; chưa gửi thay đổi.")


async def patch_device_config(db, device, changes):
    try:
        account, agent_id = await resolve_target(db, device)
        if account.bearer_token.startswith("mock"):
            save_config(db, device, changes)
            return True, None
        async with httpx.AsyncClient(timeout=20.0) as client:
            current, headers, agent_id = await read_current_config(db, device, client, account, agent_id)
            payload = merge_config(current, changes)
            response = await client.post(f"https://xiaozhi.me/api/agents/{agent_id}/config", json=payload, headers=headers)
            if response.status_code not in (200, 201) or response.json().get("success") is not True:
                return False, f"Xiaozhi chưa xác nhận cập nhật thành công (HTTP {response.status_code})."
            save_config(db, device, {key: value for key, value in payload.items() if key in FIELDS})
            return True, None
    except Exception as error:
        db.rollback()
        return False, str(error)
