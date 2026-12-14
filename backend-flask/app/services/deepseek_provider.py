import os
import requests


class DeepSeekProvider:
    """
    LLM provider backed by the DeepSeek OpenAI-compatible Chat Completions API
    (https://api.deepseek.com). Used for text tasks in the hybrid
    OpenAI-vision + DeepSeek-text mode.
    """

    def __init__(self):
        self.base_url = os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com").rstrip("/")
        self.text_model = os.getenv("DEEPSEEK_MODEL", "deepseek-chat")
        self.default_timeout = int(os.getenv("DEEPSEEK_TIMEOUT", "120"))
        self.model = self.text_model

    @property
    def api_key(self):
        return (os.getenv("DEEPSEEK_API_KEY") or "").strip()

    def is_configured(self) -> bool:
        key = self.api_key
        return bool(key and not key.startswith("your-"))

    def generate(self, prompt: str, images=None, options=None, timeout=None) -> str:
        key = self.api_key
        if not key or key.startswith("your-"):
            raise RuntimeError("DEEPSEEK_API_KEY is not set in .env")

        payload = {
            "model": self.text_model,
            "messages": [{"role": "user", "content": prompt}],
            "stream": False,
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
            raise RuntimeError(f"DeepSeek error: {str(e)}")
