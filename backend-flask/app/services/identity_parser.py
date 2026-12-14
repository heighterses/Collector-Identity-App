import json
import re

REQUIRED_KEYS = ["core_identity", "traits", "emotions", "themes"]

_NOISE_LABELS = {
    "none", "null", "n/a", "na", "unknown", "unavailable", "empty",
    "art", "artwork", "art lover", "aesthetic", "visual", "general",
    "unique", "interesting", "other", "misc",
}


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


def _clean_label(raw: str) -> str:
    text = re.sub(r"^[\-\*\u2022\d\.\)\s]+", "", str(raw or "")).strip()
    text = text.strip("\"'`.,;:!?")
    text = " ".join(text.split())
    # Drop overly long sentence-like outputs that aren't concise traits
    if len(text) > 48:
        words = text.split()[:4]
        text = " ".join(words).rstrip(".,;:!?")
    return text


def _normalize_list_and_reasons(items, reasons_map, seen_keys: set, max_items: int = 5):
    cleaned = []
    if not isinstance(items, list):
        return cleaned
    for item in items:
        raw_label = ""
        raw_reason = ""
        if isinstance(item, dict):
            raw_label = item.get("label") or item.get("name") or ""
            raw_reason = str(item.get("reason") or item.get("caption") or "").strip()
        elif item is not None:
            raw_label = str(item)

        label = _clean_label(raw_label)
        key = label.lower()
        if not label or key in _NOISE_LABELS or key in seen_keys:
            continue
        seen_keys.add(key)
        cleaned.append(label)
        if raw_reason and key not in reasons_map:
            reasons_map[key] = raw_reason
        if len(cleaned) >= max_items:
            break
    return cleaned


def parse_identity_response(response_text: str):
    try:
        data = json.loads(_extract_json_text(response_text))
        if not isinstance(data, dict):
            raise ValueError("Identity JSON must be an object")

        reasons_map = {}
        raw_reasons = data.get("trait_reasons")
        if isinstance(raw_reasons, dict):
            for k, v in raw_reasons.items():
                key = _clean_label(k).lower()
                val = str(v or "").strip()
                if key and val:
                    reasons_map[key] = val

        core = str(data.get("core_identity") or "").strip()
        data["core_identity"] = core if core else "Unknown"

        seen_keys = set()
        limits = {"traits": 5, "emotions": 4, "themes": 4}
        for key in ("traits", "emotions", "themes"):
            if key not in data:
                data[key] = []
            else:
                data[key] = _normalize_list_and_reasons(
                    data[key], reasons_map, seen_keys, max_items=limits[key]
                )

        data["trait_reasons"] = reasons_map
        return data

    except Exception:
        return {
            "core_identity": "Unknown",
            "traits": [],
            "emotions": [],
            "themes": [],
            "trait_reasons": {},
        }
