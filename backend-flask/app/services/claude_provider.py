import os
import requests


class ClaudeProvider:
    """
    LLM provider backed by the Anthropic Messages REST API (native multimodal
    vision + text). Uses `requests` directly so no extra SDK install is needed.
      - Vision (images present): ANTHROPIC_VISION_MODEL (default: claude-haiku-5-5)
      - Text (no images):        ANTHROPIC_MODEL        (default: claude-haiku-5-5)
    """

    def __init__(self):
        self.base_url = os.getenv("ANTHROPIC_BASE_URL", "https://api.anthropic.com/v1").rstrip("/")
        self.api_version = os.getenv("ANTHROPIC_VERSION", "2023-06-01")
        self.text_model = os.getenv("ANTHROPIC_MODEL", "claude-haiku-5-5")
        self.vision_model = os.getenv("ANTHROPIC_VISION_MODEL", "claude-haiku-5-5")
        self.default_timeout = int(os.getenv("ANTHROPIC_TIMEOUT", "120"))
        self.model = self.text_model

    @property
    def api_key(self):
        return (os.getenv("ANTHROPIC_API_KEY") or "").strip()

    def is_configured(self) -> bool:
        key = self.api_key
        return bool(key and not key.startswith("your-"))

    def generate(self, prompt: str, images=None, options=None, timeout=None) -> str:
        key = self.api_key
        if not key or key.startswith("your-"):
            raise RuntimeError("ANTHROPIC_API_KEY is not set in .env")

        model = self.vision_model if images else self.text_model
        max_tokens = int(options["num_predict"]) if (options and "num_predict" in options) else 1024

        if images:
            content = []
            for b64 in images:
                content.append({
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": "image/jpeg",
                        "data": b64,
                    },
                })
            content.append({"type": "text", "text": prompt})
        else:
            content = prompt

        payload = {
            "model": model,
            "max_tokens": max_tokens,
            "messages": [{"role": "user", "content": content}],
        }

        try:
            resp = requests.post(
                f"{self.base_url}/messages",
                headers={
                    "x-api-key": key,
                    "anthropic-version": self.api_version,
                    "Content-Type": "application/json",
                },
                json=payload,
                timeout=timeout or self.default_timeout,
            )
            if not resp.ok:
                raise RuntimeError(f"HTTP {resp.status_code}: {resp.text[:300]}")
            data = resp.json()
            blocks = data.get("content") or []
            texts = [b.get("text", "") for b in blocks if b.get("type") == "text"]
            return "\n".join(t for t in texts if t).strip()
        except Exception as e:
            raise RuntimeError(f"Claude error: {str(e)}")
