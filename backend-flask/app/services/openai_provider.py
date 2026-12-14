import os
import requests


class OpenAIProvider:
    """
    LLM provider backed by the OpenAI Chat Completions REST API.
    Uses `requests` directly so no extra SDK install is required.
      - Vision (images present): OPENAI_VISION_MODEL (default: gpt-4o)
      - Text (no images):        OPENAI_MODEL        (default: gpt-4o-mini)
    """

    def __init__(self):
        self.base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
        self.text_model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
        self.vision_model = os.getenv("OPENAI_VISION_MODEL", "gpt-4o")
        self.default_timeout = int(os.getenv("OPENAI_TIMEOUT", "120"))
        self.model = self.text_model

    @property
    def api_key(self):
        return (os.getenv("OPENAI_API_KEY") or "").strip()

    def is_configured(self) -> bool:
        key = self.api_key
        return bool(key and not key.startswith("your-"))

    def generate(self, prompt: str, images=None, options=None, timeout=None) -> str:
        key = self.api_key
        if not key or key.startswith("your-"):
            raise RuntimeError("OPENAI_API_KEY is not set in .env")

        model = self.vision_model if images else self.text_model

        if images:
            content = [{"type": "text", "text": prompt}]
            for b64 in images:
                content.append({
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{b64}"},
                })
        else:
            content = prompt

        payload = {
            "model": model,
            "messages": [{"role": "user", "content": content}],
        }
        if options and "num_predict" in options:
            payload["max_tokens"] = int(options["num_predict"])

        try:
            resp = requests.post(
                f"{self.base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                },
                json=payload,
                timeout=timeout or self.default_timeout,
            )
            if not resp.ok:
                raise RuntimeError(f"HTTP {resp.status_code}: {resp.text[:300]}")
            data = resp.json()
            return (data["choices"][0]["message"]["content"] or "").strip()
        except Exception as e:
            raise RuntimeError(f"OpenAI error: {str(e)}")
