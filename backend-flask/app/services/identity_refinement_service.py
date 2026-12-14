from app.services.identity_parser import parse_identity_response
from app.services.llm_provider import llm_provider


class IdentityRefinementService:

    def __init__(self):
        import os
        self.ollama_url = os.getenv("OLLAMA_BASE_URL", "http://host.docker.internal:11434") + "/api/generate"
        self.model = os.getenv("OLLAMA_MODEL", "gemma:2b")

    def refine_identity(self, identity: dict, user_input: str):
        prompt = f"""
You are OSCILL refining a user's evolving collector identity using their feedback.
The user is always the final authority — honor their wording, keep tone tentative
and reflective (never clinical), and keep traits/emotions/themes concise (1–3 words,
Title Case, no generic filler, no duplicates across lists).

CURRENT IDENTITY:
{identity}

USER FEEDBACK:
{user_input}

Return ONLY valid JSON in the exact format below:
{{
  "core_identity": "...",
  "traits": ["..."],
  "emotions": ["..."],
  "themes": ["..."],
  "trait_reasons": {{
    "<label>": "One concise sentence explaining why this reflects the user's feedback."
  }}
}}
"""

        try:
            return parse_identity_response(llm_provider.generate(prompt))

        except Exception as e:
            return {"error": str(e)}


identity_refinement_service = IdentityRefinementService()
