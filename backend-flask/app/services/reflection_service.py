import logging
import re
from datetime import datetime
from app.services.reflection_pipeline import ReflectionPipeline, _HEADLINE_LINE_RE
from app.models.reflection import Reflection
from app import db

logger = logging.getLogger(__name__)

MIN_HEADLINE_LEN = 2
MAX_HEADLINE_LEN = 160


def validate_headline_input(raw_value):
    """Validate and normalize a user-supplied reflection headline."""
    if raw_value is None or not isinstance(raw_value, str):
        return None, 'Headline is required'
    cleaned = re.sub(r'\s+', ' ', raw_value).strip()
    if not cleaned:
        return None, 'Headline cannot be empty'
    if len(cleaned) < MIN_HEADLINE_LEN:
        return None, f'Headline must be at least {MIN_HEADLINE_LEN} characters'
    if len(cleaned) > MAX_HEADLINE_LEN:
        return None, f'Headline must be {MAX_HEADLINE_LEN} characters or fewer'
    return cleaned, None


class ReflectionService:
    def __init__(self):
        self.pipeline = ReflectionPipeline()

    def _load_conversation_transcript(self, artwork):
        try:
            from app.models.chat_message import ChatMessage
            rows = (
                ChatMessage.query
                .filter_by(user_id=artwork.user_id, artwork_id=artwork.id)
                .order_by(ChatMessage.created_at.asc())
                .limit(12)
                .all()
            )
            if not rows:
                return None
            # Only include transcript if the user actually replied at least once
            if not any(r.role == 'user' for r in rows):
                return None
            lines = []
            for r in rows:
                who = "User" if r.role == "user" else "OSCILL"
                lines.append(f"{who}: {r.content}")
            return "\n".join(lines)[:2000]
        except Exception:
            return None

    def _load_user_role(self, artwork):
        try:
            from app.models.user import User
            user = User.query.get(artwork.user_id)
            return user.user_role if user else None
        except Exception:
            return None

    # ==========================================================
    # ✅ GENERATE / REGENERATE
    # ==========================================================
    def generate_for_artwork(self, artwork, conversation_transcript=None):
        try:
            # Attach the artwork image when we have one, so the reflection is
            # based on the actual visual and not just the title/description.
            image_b64 = self.pipeline.load_image_b64(artwork)
            transcript = conversation_transcript if conversation_transcript is not None else self._load_conversation_transcript(artwork)
            user_role = self._load_user_role(artwork)
            prompt = self.pipeline.build_initial_prompt(
                artwork,
                has_image=bool(image_b64),
                conversation_transcript=transcript,
                user_role=user_role,
            )
            result = self.pipeline.generate(prompt, images=[image_b64] if image_b64 else None)

            if not result:
                raise ValueError("Empty response")

            headline, body = self.pipeline.extract_headline_and_body(result, artwork=artwork)
            if not body:
                raise ValueError("Empty response")

            reflection = Reflection.query.filter_by(artwork_id=artwork.id).first()

            if reflection:
                reflection.content = body
                reflection.headline = headline
                reflection.type = "regenerated"
                reflection.updated_at = datetime.utcnow()
            else:
                reflection = Reflection(
                    artwork_id=artwork.id,
                    content=body,
                    headline=headline,
                    type="initial"
                )
                db.session.add(reflection)

            db.session.commit()
            return reflection

        except Exception as e:
            logger.error(f"Reflection generation failed: {str(e)}")
            return None

    # ==========================================================
    # 🔥 FIXED: REFINE REFLECTION
    # ==========================================================
    def refine_reflection(self, artwork, reflection, user_input):
        try:
            image_b64 = self.pipeline.load_image_b64(artwork)
            prompt = self.pipeline.build_refinement_prompt(
                artwork=artwork,
                previous_reflection=reflection.content,
                user_input=user_input,
                has_image=bool(image_b64)
            )

            result = self.pipeline.generate(prompt, images=[image_b64] if image_b64 else None)

            if not result:
                raise ValueError("Empty response")

            # Strip accidental HEADLINE: prefix if the model emitted one; otherwise
            # keep refined content verbatim and preserve any existing headline.
            lines = result.strip().splitlines()
            if lines and _HEADLINE_LINE_RE.match(lines[0]) and len(lines) > 1:
                parsed_headline, body = self.pipeline.extract_headline_and_body(result, artwork=artwork)
                reflection.content = body or result
                if not reflection.headline:
                    reflection.headline = parsed_headline
            else:
                reflection.content = result
                if not reflection.headline:
                    reflection.headline = self.pipeline.derive_fallback_headline(reflection.content, artwork=artwork)

            reflection.type = "refined"
            reflection.updated_at = datetime.utcnow()

            db.session.commit()

            return reflection

        except Exception as e:
            logger.error(f"Refinement failed: {str(e)}")
            return None


reflection_service = ReflectionService()