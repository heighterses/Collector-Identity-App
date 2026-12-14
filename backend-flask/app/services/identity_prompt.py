def identity_stage(evidence_count: int):
    """
    Maps how much evidence we have (number of artworks analysed for this user,
    including the current one) to a maturity stage. The language the system uses
    about a user's identity should mature as evidence grows, instead of asserting
    a strong label from a single artwork (Round-1 brief, Issue 5).

    Returns (stage_label, guidance) where guidance is a directive for the LLM.
    """
    try:
        count = int(evidence_count or 0)
    except (TypeError, ValueError):
        count = 0

    if count <= 1:
        return (
            "Early Signals",
            "There is only one artwork so far, so treat this as EARLY SIGNALS only. "
            "Keep core_identity tentative and exploratory (e.g. 'early signs of…', "
            "'may be drawn to…'). Do NOT assign a strong, fixed identity label yet.",
        )
    if count <= 5:
        return (
            "Emerging Patterns",
            "There are a few artworks, so describe EMERGING PATTERNS. You may point to "
            "recurring themes, but keep core_identity provisional and still forming.",
        )
    return (
        "Developing Identity",
        "There is a larger history, so you may describe a DEVELOPING IDENTITY with more "
        "confidence, while still leaving room for it to evolve.",
    )


def build_identity_prompt(
    reflection: str,
    evidence_count: int = 1,
    existing_traits: list = None,
    rejected_traits: list = None,
    user_role: str = None,
):
    stage_label, stage_guidance = identity_stage(evidence_count)

    continuity_block = ""
    if existing_traits:
        sample = ", ".join(existing_traits[:12])
        continuity_block += (
            "\nExisting confirmed vocabulary in this user's archive: "
            f"[{sample}].\n"
            "- Reuse an existing phrase ONLY when it genuinely matches this reflection "
            "(avoid inventing near-synonyms like 'Silent Calm' when 'Quiet Stillness' "
            "already fits). Introduce a fresh phrase whenever something genuinely new appears.\n"
        )
    if rejected_traits:
        sample_rej = ", ".join(sorted(rejected_traits)[:8])
        continuity_block += (
            f"\nPhrases the user previously set aside (do not force unless strongly evidenced): [{sample_rej}].\n"
        )
    if user_role:
        continuity_block += f"\nUser perspective: {user_role} (context only — never stereotype).\n"

    return f"""
You are OSCILL's identity analyst. From the reflection below, distill concise,
specific, art-grounded collector identity signals.

Evidence stage: {stage_label} (based on {evidence_count} artwork(s) so far).
{stage_guidance}
{continuity_block}
Quality rules:
- The user is always the final authority on their identity — frame signals as
  tentative hypotheses grounded in the reflection, never clinical diagnoses.
- `core_identity`: ONE concise, evocative sentence (12–28 words) matching the
  evidence stage above.
- `traits` (2 to 4 items), `emotions` (2 to 3 items), `themes` (2 to 3 items):
  - Each item MUST be a short, specific 1–3 word Title Case phrase (e.g.
    "Quiet Stillness", "Tactile Restraint", "Warm Nostalgia", "Solitude").
  - Do NOT use generic filler labels ("Art Lover", "Creative", "Emotional",
    "Aesthetic", "Unique", "Visual", "Expressive", "Interesting").
  - Do NOT repeat the same phrase across `traits`, `emotions`, and `themes`.
- `trait_reasons`: For EVERY label in `traits`, `emotions`, and `themes`, write
  one grounded sentence (under 22 words) explaining why it was noticed in this
  specific reflection.

Return ONLY valid JSON with no markdown or extra text.

FORMAT:
{{
  "core_identity": "...",
  "traits": ["...", "..."],
  "emotions": ["...", "..."],
  "themes": ["...", "..."],
  "trait_reasons": {{
    "<exact trait, emotion, or theme label>": "One concise sentence grounded in the reflection explaining why this was noticed."
  }}
}}

REFLECTION:
{reflection}
"""
