import logging
import os
import re
import base64
from io import BytesIO

from app.services.llm_provider import llm_provider

logger = logging.getLogger(__name__)

# Longest edge we downscale an artwork image to before sending it to the vision
# model. Keeps the request payload small and inference fast without losing the
# detail needed to reflect on the work.
_MAX_IMAGE_EDGE = 1024

_PERSONA_LENS = {
    "artist": (
        "The user engages with art primarily as an artist — you may gently attend "
        "to material choices, brushwork, structure, restraint, and creative tension "
        "alongside mood, without lecturing on technique."
    ),
    "collector": (
        "The user engages with art primarily as a collector — you may gently attend "
        "to atmosphere, lasting presence, and what it feels like to live with or "
        "return to this work."
    ),
    "enthusiast": (
        "The user engages with art primarily as an enthusiast — keep the language "
        "open, sensory, warm, and accessible around what draws attention and feeling."
    ),
}

_PREAMBLE_RE = re.compile(
    r"^(?:(?:sure|certainly|here(?:'s| is)|of course|below is)[^\n]*:\s*\n+)+",
    flags=re.IGNORECASE,
)

_HEADLINE_LINE_RE = re.compile(
    r'^\s*(?:\*\*|#+\s*)?HEADLINE\s*:\s*(.+?)(?:\*\*)?\s*$',
    re.IGNORECASE,
)
_BOILERPLATE_OPENING_RE = re.compile(
    r'^(?:'
    r'in this (?:piece|work|artwork|image),?\s*|'
    r'looking at this (?:piece|work|artwork|image),?\s*|'
    r'this (?:piece|work|artwork|image|reflection)\s+'
    r'(?:captures|explores|presents|offers|reveals|suggests|holds)\s+|'
    r'there (?:is|appears to be|seems to be)\s+'
    r')',
    re.IGNORECASE,
)
_TRAILING_STOPWORDS = frozenset({
    'a', 'an', 'the', 'and', 'or', 'but', 'of', 'in', 'on', 'at', 'to', 'for',
    'with', 'by', 'from', 'that', 'which', 'as', 'is', 'are', 'was', 'were',
    'be', 'may', 'might',
})
_QUOTE_CHARS = '"\'“”‘’`*_ '


def clean_reflection_text(text: str) -> str:
    """
    Strip stray LLM preambles, markdown headings/bold labels, and excessive
    whitespace while preserving natural paragraph breaks and any leading
    HEADLINE: line for downstream extraction.
    """
    if not text:
        return ""
    cleaned = text.strip()
    cleaned = _PREAMBLE_RE.sub("", cleaned).strip()

    # Preserve an explicit leading HEADLINE: line so extract_headline_and_body
    # always receives it cleanly, even if the model prefixed it with # or **.
    headline_prefix = ""
    lines = cleaned.splitlines()
    if lines and _HEADLINE_LINE_RE.match(lines[0]):
        headline_prefix = lines[0].strip()
        cleaned = "\n".join(lines[1:]).strip()

    # Remove markdown heading prefixes like "## Reflection" or "**Observation:**"
    cleaned = re.sub(r"(?m)^\s*#{1,6}\s+.*\n+", "", cleaned)
    cleaned = re.sub(
        r"(?m)^\s*\*\*(?:Observation|Interpretation|Reflection|Personal Resonance|Updated Reflection)[^*]*\*\*:?\s*",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"\*\*(.*?)\*\*", r"\1", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()

    if headline_prefix:
        return f"{headline_prefix}\n\n{cleaned}" if cleaned else headline_prefix
    return cleaned


def clean_generated_headline(raw, max_len=160):
    """Normalize an AI-generated headline: strip quotes, markdown, and trailing period."""
    if not raw:
        return None
    text = re.sub(r'\s+', ' ', str(raw)).strip()
    text = re.sub(r'^(?:\*\*|#+\s*)?HEADLINE\s*:\s*', '', text, flags=re.IGNORECASE).strip()
    text = text.lstrip('#').strip()

    prev = None
    while text and text != prev:
        prev = text
        text = text.strip(_QUOTE_CHARS)
        text = text.rstrip('.;:,').strip()
        text = text.strip(_QUOTE_CHARS)

    if len(text) > max_len:
        cut = text[:max_len].rsplit(' ', 1)[0]
        text = (cut if len(cut) >= 12 else text[:max_len]).rstrip('.;:,').strip(_QUOTE_CHARS)

    return text or None


def derive_fallback_headline(content, artwork=None):
    """Produce a deterministic 4-9 word editorial headline with no quotes or trailing period."""
    text = (content or '').strip()
    if text:
        first_para = next((line.strip() for line in text.splitlines() if line.strip()), '')
        first_para = _BOILERPLATE_OPENING_RE.sub('', first_para).strip()
        first_clause = re.split(r'[.!?;\n]|\s+[—–]\s+', first_para, maxsplit=1)[0].strip()
        raw_words = [w.strip('"\'“”‘’`*_(),;:.') for w in first_clause.split()]
        words = [w for w in raw_words if w]
        if len(words) >= 4:
            selected = words[:8]
            while len(selected) > 4 and selected[-1].lower() in _TRAILING_STOPWORDS:
                selected.pop()
            candidate = ' '.join(selected)
            if candidate:
                candidate = candidate[0].upper() + candidate[1:]
                cleaned = clean_generated_headline(candidate)
                if cleaned:
                    return cleaned

    title = clean_generated_headline(getattr(artwork, 'title', None) or '', max_len=80)
    if title:
        short_title = ' '.join(title.split()[:4])
        return clean_generated_headline(f'Quiet observations on {short_title}')

    return 'Quiet observations on form and presence'


def extract_headline_and_body(raw_text, artwork=None):
    """Extract optional leading HEADLINE: line from LLM output with deterministic fallback."""
    stripped = (raw_text or '').strip()
    if not stripped:
        return derive_fallback_headline('', artwork=artwork), ''

    lines = stripped.splitlines()
    match = _HEADLINE_LINE_RE.match(lines[0])
    if match:
        remaining = '\n'.join(lines[1:]).strip()
        if remaining:
            candidate = clean_generated_headline(match.group(1))
            if not candidate or len(candidate.split()) < 2:
                candidate = derive_fallback_headline(remaining, artwork=artwork)
            return candidate, remaining

    return derive_fallback_headline(stripped, artwork=artwork), stripped


class ReflectionPipeline:
    def __init__(self):
        self.base_url = os.getenv("OLLAMA_BASE_URL", "http://host.docker.internal:11434")
        # Text model (used when there is no image — e.g. text-only artworks).
        self.model = os.getenv("OLLAMA_MODEL", "gemma:2b")
        # Multimodal model used whenever we can attach the artwork image.
        self.vision_model = os.getenv("OLLAMA_VISION_MODEL", "gemma3:4b")
        logger.info("ReflectionPipeline initialized")

    # =========================
    # IMAGE LOADING
    # =========================
    def load_image_b64(self, artwork):
        """
        Fetch the artwork's image from S3/MinIO and return it as a base64 string
        suitable for vision-capable providers — or None when there's no usable
        image (text-only artwork, missing key, or any fetch/decoding error).
        Best-effort: reflection must still work if the image can't be loaded.
        """
        try:
            if getattr(artwork, "artwork_type", None) == "text":
                return None
            from app.services.s3_service import s3_service

            object_key = getattr(artwork, "s3_object_key", None)
            if not object_key:
                object_key = s3_service.extract_object_key_from_url(
                    getattr(artwork, "image_url", None)
                )
            if not object_key:
                return None

            obj = s3_service.get_file(object_key)
            if not obj:
                return None
            raw = obj["Body"].read()
            if not raw:
                return None

            try:
                from PIL import Image
                img = Image.open(BytesIO(raw))
                if img.mode not in ("RGB", "L"):
                    img = img.convert("RGB")
                img.thumbnail((_MAX_IMAGE_EDGE, _MAX_IMAGE_EDGE))
                buf = BytesIO()
                img.save(buf, format="JPEG", quality=85)
                raw = buf.getvalue()
            except Exception as resize_err:
                logger.warning(f"Image resize skipped, sending original: {resize_err}")

            return base64.b64encode(raw).decode("ascii")

        except Exception as e:
            logger.warning(f"Could not load artwork image for reflection: {e}")
            return None

    # =========================
    # INITIAL PROMPT
    # =========================
    def build_initial_prompt(self, artwork, has_image=False, conversation_transcript=None, user_role=None):
        title = artwork.title
        description = artwork.description or "N/A"
        artwork_type = artwork.artwork_type

        persona_block = ""
        if user_role and str(user_role).strip().lower() in _PERSONA_LENS:
            persona_block = f"\nPerspective: {_PERSONA_LENS[str(user_role).strip().lower()]}\n"

        convo_block = ""
        if conversation_transcript and conversation_transcript.strip():
            convo_block = (
                "\nGuided conversation with the user about this artwork "
                "(incorporate what the user actually expressed in their own words — "
                "do not contradict them or invent feelings they didn't share):\n"
                f"{conversation_transcript.strip()}\n"
            )

        if has_image:
            return f"""
You are OSCILL, a calm, museum-editorial companion helping a user reflect on an artwork.

The artwork image is attached to this request — look at it directly. Ground your
reading in concrete visual details you genuinely see (light, shadow, palette,
composition, negative space, texture, stillness or movement), and weave in the
title, user note, and guided conversation below when provided.

Artwork Title: {title}
Artwork Note: {description}
Artwork Type: {artwork_type}
{persona_block}{convo_block}
Write 2 to 3 concise, natural paragraphs (no bullet lists, no markdown headings, no preamble):
- Paragraph 1 (Observation): Describe what is concretely present in the image —
  specific light, color relationships, textures, forms, and spatial balance.
  Never invent objects or art-historical facts you cannot see.
- Paragraph 2 (Possible Resonance): Offer a tentative, human reading of the
  atmosphere or emotional register this might hold, explicitly weaving in the
  user's own words or conversation if present. Clearly distinguish what is seen
  from what it might suggest ("this may suggest…", "one way to feel this is…").
- Paragraph 3 (Optional brief invitation, 1-2 sentences): Leave space for the
  user as the final authority, inviting them to notice whether this resonates
  or lands differently.

Style constraints:
- Warm, clear, specific, unhurried prose.
- Avoid clichés and generic AI filler ("delve", "tapestry", "testament",
  "invites the viewer to", "evokes a sense of", "as an AI").
- Never diagnose the user or assert their inner state as fact.

Format your response strictly as follows:
- First line: HEADLINE: <a short, thoughtful, editorial headline of 4 to 9 words capturing what stands out, with no surrounding quotes and no trailing period>
- Leave one blank line, then write the reflection paragraphs.
"""

        # No image available — reflect from the user's text only, and be honest
        # that the visual isn't being observed.
        return f"""
You are OSCILL, a calm, museum-editorial companion helping a user reflect on an artwork.

There is no viewable image for this piece, so you are working ONLY from the text
below. Do not state specific visual details (exact colors, shapes, figures) as
if you observed them — stay strictly grounded in the title, user note, and
guided conversation.

Artwork Title: {title}
Artwork Note: {description}
Artwork Type: {artwork_type}
{persona_block}{convo_block}
Write 2 concise, natural paragraphs (no bullet lists, no markdown headings, no preamble):
- Paragraph 1: Mirror back the specific imagery, mood, or details the user shared
  in their own words, separating what they told you from interpretation.
- Paragraph 2: Offer a tentative, open reading of what might be drawing them to
  this work ("this may suggest…", "one possible thread is…") and leave room for
  them to confirm or reshape it.

Style constraints:
- Warm, clear, specific prose; avoid generic AI filler ("delve", "tapestry",
  "testament", "evokes a sense of").
- Never diagnose the user or assert their inner state as fact.

Format your response strictly as follows:
- First line: HEADLINE: <a short, thoughtful, editorial headline of 4 to 9 words capturing what stands out, with no surrounding quotes and no trailing period>
- Leave one blank line, then write the reflection paragraphs.
"""

    # =========================
    # REFINEMENT PROMPT
    # =========================
    def build_refinement_prompt(self, artwork, previous_reflection, user_input, has_image=False):
        title = artwork.title
        description = artwork.description or "N/A"
        artwork_type = artwork.artwork_type

        visual_line = (
            "The artwork image is attached — keep your visual observations faithful "
            "to what is actually in the image while honoring the user's correction."
            if has_image else
            "There is no viewable image, so work only from the title, user note, "
            "and previous reflection without inventing unseen visual details."
        )

        return f"""
You are OSCILL refining an existing artwork reflection using the user's feedback.
The user is always the final authority on what the work means to them.

{visual_line}

Artwork Title: {title}
Artwork Note: {description}
Artwork Type: {artwork_type}

Previous Reflection:
{previous_reflection}

User Feedback:
{user_input}

Rewrite the reflection in 2 to 3 clean, natural paragraphs (no headings, no bullet
points, no meta-commentary like "Here is the revised reflection"):
- Preserve accurate observations from the previous reflection that still hold.
- Clearly honor the user's shift in tone, focus, or meaning.
- Keep emotional and personal readings tentative and open, never clinical or absolute.
- Avoid generic AI clichés ("delve", "tapestry", "testament", "evokes a sense of").

Return ONLY the revised reflection paragraphs.
"""

    # =========================
    # HEADLINE HELPERS
    # =========================
    @staticmethod
    def clean_generated_headline(raw, max_len=160):
        return clean_generated_headline(raw, max_len=max_len)

    @staticmethod
    def derive_fallback_headline(content, artwork=None):
        return derive_fallback_headline(content, artwork=artwork)

    @staticmethod
    def extract_headline_and_body(raw_text, artwork=None):
        return extract_headline_and_body(raw_text, artwork=artwork)

    # =========================
    # LLM CALL
    # =========================
    def generate(self, prompt, images=None):
        """
        Delegates to the shared LLM provider. When `images` (base64 strings) are
        supplied the provider routes to the vision model so it can actually see
        the artwork; otherwise the text model is used. Returns None on failure so
        reflection generation falls back cleanly.
        """
        try:
            raw = llm_provider.generate(prompt, images=images)
            return clean_reflection_text(raw)
        except Exception as e:
            logger.error(f"LLM call failed: {str(e)}")
            return None
