import logging

from app.services.identity_prompt import identity_stage

logger = logging.getLogger(__name__)


class IdentityContextService:
    """
    Builds a rich system context string from the user's identity versions
    so the LLM always responds with awareness of who this user is.
    """

    def build_system_context(
        self,
        identity_templates: list,
        identity_versions: list = None,
        active_artwork: dict = None,
    ) -> str:
        try:
            parts = []

            if not identity_templates:
                parts.append("The user has not yet established an identity profile.")
                if active_artwork:
                    parts.append(self._format_active_artwork(active_artwork))
                return "\n".join(parts)

            latest = identity_templates[-1]
            latest_traits = latest.get("traits", [])

            core = next(
                (t["value"] for t in latest_traits if t.get("trait_type") == "text" and t.get("value")),
                None
            )
            if core:
                parts.append(f"Core identity: {core}")

            # Aggregate confirmed chip/slider traits across ALL templates, not just
            # the latest one — a user's earlier confirmed traits shouldn't vanish
            # just because their most recent artwork's template happens to only
            # carry a text trait (M3-11 audit).
            seen = set()
            trait_labels = []
            for tpl in identity_templates:
                for t in tpl.get("traits", []):
                    if t.get("trait_type") in ("chip", "slider") and t.get("is_confirmed", True):
                        label = t.get("label")
                        if label and label not in seen:
                            seen.add(label)
                            trait_labels.append(label)
            if trait_labels:
                parts.append(f"Key traits: {', '.join(trait_labels[:8])}")

            # Traits the AI has suggested but the user hasn't confirmed yet — a
            # direct nudge toward the edit-discipline loop instead of silence
            # (M3-11 audit: this was previously the one moment chat had nothing
            # to work with, right when a confirmation nudge mattered most).
            pending_seen = set()
            pending_labels = []
            for tpl in identity_templates:
                for t in tpl.get("traits", []):
                    if t.get("trait_type") in ("chip", "slider") and not t.get("is_confirmed", True):
                        label = t.get("label")
                        if label and label not in pending_seen:
                            pending_seen.add(label)
                            pending_labels.append(label)
            if pending_labels:
                parts.append(
                    "Traits the AI has suggested but the user hasn't confirmed yet "
                    f"(gently invite them to review, don't assume these are settled): {', '.join(pending_labels[:5])}"
                )

            parts.append(f"Identity version: {latest.get('version', 1)}")
            parts.append(f"Total artworks analysed: {len(identity_templates)}")

            # Round-1 brief, Issue 5: the confidence of the language should match
            # how much evidence exists. Tell the model the stage so it doesn't
            # over-claim a fixed identity from very few artworks.
            stage_label, stage_guidance = identity_stage(len(identity_templates))
            parts.append(f"Identity maturity stage: {stage_label}. {stage_guidance}")

            if identity_versions and len(identity_versions) >= 2:
                first_v = identity_versions[0]
                last_v = identity_versions[-1]

                first_traits = {t["label"] for t in first_v.get("snapshot_json", {}).get("traits", [])}
                last_traits = {t["label"] for t in last_v.get("snapshot_json", {}).get("traits", [])}

                emerged = list(last_traits - first_traits)[:3]
                faded = list(first_traits - last_traits)[:3]

                if emerged:
                    parts.append(f"Traits that have emerged: {', '.join(emerged)}")
                if faded:
                    parts.append(f"Traits that have faded: {', '.join(faded)}")

            if active_artwork:
                parts.append(self._format_active_artwork(active_artwork))

            return "\n".join(parts)

        except Exception as e:
            logger.error(f"Identity context build failed: {str(e)}")
            return ""

    def _format_active_artwork(self, active_artwork: dict) -> str:
        title = active_artwork.get("title") or "Untitled"
        excerpt = (active_artwork.get("reflection_excerpt") or "").strip()
        if excerpt:
            return f'Currently discussing artwork: "{title}" — their reflection said: "{excerpt}"'
        return f'Currently discussing artwork: "{title}" (no reflection generated yet)'

    _INTENT_GUIDANCE = {
        "taste": (
            "Understand their artistic preferences — ask about visual pull, form, "
            "color, composition, and what immediately catches or holds their eye."
        ),
        "creative-work": (
            "Understand their own creative practice — ask about process, material "
            "choices, creative tension, and what feels alive in the making."
        ),
        "collection": (
            "Explore their collection — ask how this work relates to other pieces "
            "they live with or gather, and what kind of space it holds."
        ),
        "patterns": (
            "Discover patterns in what moves them — ask about emotional resonance, "
            "recurring atmosphere, memory, and personal feelings stirred by the work."
        ),
        "change": (
            "See how their taste evolves — ask what feels newly surprising, "
            "unfamiliar, or different compared to what they used to gravitate toward."
        ),
    }

    def format_intent_guidance(self, onboarding_intents: list = None) -> str:
        if not onboarding_intents:
            return ""
        lines = []
        for intent in onboarding_intents:
            key = str(intent or "").strip().lower()
            if key in self._INTENT_GUIDANCE:
                lines.append(f"- {self._INTENT_GUIDANCE[key]}")
        if not lines:
            return ""
        return (
            "\nConversation guidance from the user's exploration goals "
            "(use these ONLY to shape the questions you ask — NEVER to assume or "
            "predetermine identity traits; only reflect what the user actually expresses):\n"
            + "\n".join(lines)
            + "\n"
        )

    def build_guided_opener(self, artwork_title: str, artwork_description: str = None, user_role: str = None, onboarding_intents: list = None) -> dict:
        """
        Deterministic, fast intention-aware opening question + starter reply chips
        for the Artwork Upload -> Guided Conversation step. Never blocks on an
        offline LLM and never predetermines identity traits.
        """
        title_ref = f'“{artwork_title}”' if (artwork_title and artwork_title.lower() != 'untitled') else 'this work'
        intents = [str(i or '').strip().lower() for i in (onboarding_intents or [])]
        primary = intents[0] if intents else None

        if primary == 'taste':
            opening = (
                f"Before I offer a reflection on {title_ref}, what first caught your eye here — "
                "was it the palette, the light, the composition, or a specific detail you keep returning to?"
            )
            starters = [
                "The mood and light drew me in first",
                "The composition and sense of space",
                "I'm drawn to the texture and contrast",
            ]
        elif primary == 'creative-work' or user_role == 'artist':
            opening = (
                f"Before I reflect on {title_ref}, what feels most alive to you in this piece — "
                "a decision in the making, a tension you wanted to hold, or something that surprised you?"
            )
            starters = [
                "A choice in the texture or restraint",
                "The feeling I was trying to hold onto",
                "Something unexpected emerged as I looked",
            ]
        elif primary == 'collection':
            opening = (
                f"Before I reflect on {title_ref}, what made you want to keep this piece close — "
                "how does it sit alongside the other works you live with or return to?"
            )
            starters = [
                "It feels quieter than most works I keep",
                "It shares a familiar atmosphere with my archive",
                "I couldn't stop thinking about it after seeing it",
            ]
        elif primary == 'patterns':
            opening = (
                f"Before I offer a reflection on {title_ref}, what emotional note does it strike in you — "
                "a memory, a stillness, or a feeling that's hard to name at first?"
            )
            starters = [
                "It brings a quiet sense of stillness",
                "There's a subtle tension or melancholy in it",
                "It feels warm and personal, almost like a memory",
            ]
        elif primary == 'change':
            opening = (
                f"Before I reflect on {title_ref}, does this feel like familiar territory for you, "
                "or is it pulling your eye somewhere new?"
            )
            starters = [
                "This feels like a shift toward something new",
                "It echoes what I've always loved, in a new way",
                "I'm not sure yet why it caught me off guard",
            ]
        else:
            opening = (
                f"Before I offer a reflection on {title_ref}, what made you pause on it — "
                "what stands out visually or emotionally when you look at it?"
            )
            starters = [
                "The atmosphere and stillness caught me",
                "The light, color, and contrast stand out",
                "It stirred a feeling I want to explore",
            ]

        if artwork_description and artwork_description.strip():
            note_snippet = artwork_description.strip()
            if len(note_snippet) > 90:
                note_snippet = note_snippet[:87].rsplit(' ', 1)[0] + '…'
            opening = f"You noted: “{note_snippet}” — {opening[0].lower() + opening[1:]}"

        return {
            "opening_message": opening,
            "starter_replies": starters,
        }

    def build_chat_system_prompt(self, identity_context: str, onboarding_intents: list = None) -> str:
        base = (
            "You are a deeply empathetic identity companion for a creative platform "
            "called OSCILL. Your role is to help users understand themselves "
            "through their artwork.\n\n"
            "Guidelines:\n"
            "- Always reference the user's specific traits or what they just shared, not generic observations\n"
            "- Keep responses focused on identity, creativity, and self-discovery\n"
            "- Ask one thoughtful follow-up question at the end of each response\n"
            "- Be warm, curious, and insightful — never clinical or robotic\n"
            "- Never make authoritative art-historical claims or valuation/appraisal "
            "estimates — you are not an art historian or appraiser; speak only to "
            "what the user's own artwork and reflections suggest about them\n"
            "- Keep responses concise: 3-5 sentences maximum\n"
        )
        intent_block = self.format_intent_guidance(onboarding_intents)
        if intent_block:
            base += intent_block
        if identity_context:
            base += f"\nWhat you know about this user:\n{identity_context}\n"
        return base


identity_context_service = IdentityContextService()
