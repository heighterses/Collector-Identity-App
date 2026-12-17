import os
import logging
from contextlib import contextmanager
from contextvars import ContextVar

from flask import g, has_request_context, request

from app.services.ollama_provider import OllamaProvider
from app.services.openai_provider import OpenAIProvider
from app.services.claude_provider import ClaudeProvider
from app.services.deepseek_provider import DeepSeekProvider

logger = logging.getLogger(__name__)

DEFAULT_AI_PROVIDER = "hybrid_openai_deepseek"

VALID_AI_PROVIDERS = (
    "ollama",
    "openai",
    "claude",
    "hybrid_openai_deepseek",
)

# Allows background threads (e.g. artwork reflection/identity worker) or tests
# to bind an explicit provider for the duration of a call without mutating globals.
_active_provider_var: ContextVar = ContextVar("active_llm_provider", default=None)


@contextmanager
def use_llm_provider(provider_name: str):
    token = _active_provider_var.set(_normalize_provider(provider_name) if provider_name else None)
    try:
        yield
    finally:
        _active_provider_var.reset(token)


def _normalize_provider(name: str) -> str:
    clean = (name or "").strip().lower()
    if clean in VALID_AI_PROVIDERS:
        return clean
    return DEFAULT_AI_PROVIDER


class HybridOpenAIDeepSeekProvider:
    """
    Hybrid provider:
      - Vision (images present): OpenAI GPT-4o (`OpenAIProvider`)
      - Text (no images):        DeepSeek (`deepseek-chat` via `DeepSeekProvider`)
    """

    def __init__(self, openai_provider: OpenAIProvider, deepseek_provider: DeepSeekProvider):
        self._openai = openai_provider
        self._deepseek = deepseek_provider
        self.vision_model = openai_provider.vision_model
        self.text_model = deepseek_provider.text_model
        self.model = self.text_model

    def is_configured(self) -> bool:
        return self._openai.is_configured() and self._deepseek.is_configured()

    def generate(self, prompt: str, images=None, options=None, timeout=None) -> str:
        if images:
            return self._openai.generate(prompt, images=images, options=options, timeout=timeout)
        return self._deepseek.generate(prompt, images=None, options=options, timeout=timeout)


class RoutingLLMProvider:
    """
    Dynamic per-user LLM router implementing the exact `generate(...)` interface
    used across the entire backend.

    Resolution order on every call:
      1. Explicit context override (`with use_llm_provider(name):`) — used by
         background worker threads.
      2. Authenticated user's saved `user.ai_settings['ai_provider']` (cached
         on `flask.g` per request).
      3. `AI_PROVIDER` environment variable (default: `"hybrid_openai_deepseek"`).
    """

    def __init__(self):
        self._ollama = OllamaProvider()
        self._openai = OpenAIProvider()
        self._claude = ClaudeProvider()
        self._deepseek = DeepSeekProvider()
        self._hybrid = HybridOpenAIDeepSeekProvider(self._openai, self._deepseek)
        self._providers = {
            "ollama": self._ollama,
            "openai": self._openai,
            "claude": self._claude,
            "hybrid_openai_deepseek": self._hybrid,
        }

    def default_provider_name(self) -> str:
        return _normalize_provider(os.getenv("AI_PROVIDER") or DEFAULT_AI_PROVIDER)

    def resolve_provider_name(self, user_id: str = None) -> str:
        override = _active_provider_var.get()
        if override:
            return _normalize_provider(override)

        if has_request_context():
            cached = getattr(g, "_resolved_ai_provider", None)
            if cached:
                return cached
            req_user = getattr(request, "current_user", None)
            uid = user_id or (req_user.get("user_id") if isinstance(req_user, dict) else None)
            if uid:
                try:
                    from app.models.user import User
                    user = User.query.get(uid)
                    if user and isinstance(user.ai_settings, dict):
                        chosen = user.ai_settings.get("ai_provider")
                        if chosen in VALID_AI_PROVIDERS:
                            g._resolved_ai_provider = chosen
                            return chosen
                except Exception:
                    pass
            g._resolved_ai_provider = self.default_provider_name()
            return g._resolved_ai_provider

        return self.default_provider_name()

    def get_provider(self, name: str = None):
        key = _normalize_provider(name) if name else self.resolve_provider_name()
        return self._providers.get(key, self._ollama)

    @property
    def text_model(self):
        return self.get_provider().text_model

    @property
    def vision_model(self):
        return getattr(self.get_provider(), "vision_model", self.text_model)

    @property
    def model(self):
        return self.text_model

    @property
    def base_url(self):
        return getattr(self.get_provider(), "base_url", self._ollama.base_url)

    def generate(self, prompt: str, images=None, options=None, timeout=None) -> str:
        provider_name = self.resolve_provider_name()
        provider = self._providers.get(provider_name, self._ollama)
        logger.debug("LLM generate via provider=%s (vision=%s)", provider_name, bool(images))
        return provider.generate(prompt, images=images, options=options, timeout=timeout)

    def get_catalog(self) -> list:
        openai_ok = self._openai.is_configured()
        claude_ok = self._claude.is_configured()
        deepseek_ok = self._deepseek.is_configured()

        hybrid_missing = []
        if not openai_ok:
            hybrid_missing.append("OPENAI_API_KEY")
        if not deepseek_ok:
            hybrid_missing.append("DEEPSEEK_API_KEY")

        return [
            {
                "id": "ollama",
                "title": "Local / Offline (Ollama)",
                "description": f"Runs privately on your machine using {self._ollama.vision_model} for both vision reflections and text chat.",
                "vision_model": self._ollama.vision_model,
                "text_model": self._ollama.text_model,
                "configured": True,
                "missing_keys": [],
            },
            {
                "id": "openai",
                "title": "OpenAI (GPT-4o)",
                "description": f"Uses {self._openai.vision_model} for image reflections and {self._openai.text_model} for chat, identity extraction, and refinements.",
                "vision_model": self._openai.vision_model,
                "text_model": self._openai.text_model,
                "configured": openai_ok,
                "missing_keys": [] if openai_ok else ["OPENAI_API_KEY"],
            },
            {
                "id": "claude",
                "title": "Claude (Anthropic)",
                "description": f"Uses Anthropic's lower-priced multimodal {self._claude.vision_model} for both vision reflections and text chat.",
                "vision_model": self._claude.vision_model,
                "text_model": self._claude.text_model,
                "configured": claude_ok,
                "missing_keys": [] if claude_ok else ["ANTHROPIC_API_KEY"],
            },
            {
                "id": "hybrid_openai_deepseek",
                "title": "Hybrid (OpenAI Vision + DeepSeek Text)",
                "description": f"Uses OpenAI {self._openai.vision_model} whenever an image is analyzed and DeepSeek {self._deepseek.text_model} for all text tasks.",
                "vision_model": self._openai.vision_model,
                "text_model": self._deepseek.text_model,
                "configured": openai_ok and deepseek_ok,
                "missing_keys": hybrid_missing,
            },
        ]


def get_llm_provider():
    """Returns the shared per-user routing LLM provider."""
    logger.info("LLM provider router initialized (default=%s)", os.getenv("AI_PROVIDER") or DEFAULT_AI_PROVIDER)
    return RoutingLLMProvider()


# Shared singleton used across the whole app. Every LLM call goes through this,
# so per-user provider selection works everywhere transparently.
llm_provider = get_llm_provider()
