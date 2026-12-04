import json
import re

REQUIRED_KEYS = ["core_identity", "traits", "emotions", "themes"]


def _extract_json_text(response_text: str) -> str:
    text = (response_text or "").strip()
    # Strip markdown code fences such as ```json ... ``` emitted by gemma3:4b.
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.DOTALL | re.IGNORECASE)
    if fenced:
        return fenced.group(1).strip()
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        return text[start : end + 1]
    return text


def parse_identity_response(response_text: str):
    try:
        data = json.loads(_extract_json_text(response_text))

        for key in REQUIRED_KEYS:
            if key not in data:
                data[key] = [] if key != "core_identity" else "Unknown"

        return data

    except Exception:
        return {
            "core_identity": "Unknown",
            "traits": [],
            "emotions": [],
            "themes": []
        }
