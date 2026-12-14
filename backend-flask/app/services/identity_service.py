from datetime import datetime
import logging
from sklearn.metrics.pairwise import cosine_similarity

from app.services.identity_prompt import build_identity_prompt
from app.services.identity_parser import parse_identity_response
from app.services.llm_provider import llm_provider

from app.services.embedding_service import embedding_service
from app.services.trait_extraction_service import trait_extraction_service
from app.services.trait_state_service import default_trait_reason

from app.models.identity import IdentityTemplate, IdentityTrait
from app.models.artwork import Artwork
from app.models.edit_event import EditEvent

from app import db

logger = logging.getLogger(__name__)

# Cosine similarity threshold above which a newly extracted trait snaps to an
# existing confirmed trait in the user's archive (preventing near-synonym split).
_CANONICAL_SIM_THRESHOLD = 0.86


class IdentityService:

    def __init__(self):
        import os
        self.ollama_url = os.getenv("OLLAMA_BASE_URL", "http://host.docker.internal:11434") + "/api/generate"
        self.model = os.getenv("OLLAMA_MODEL", "gemma:2b")

    # ==========================================================
    # ✅ CORE GENERATION (CLEAN SINGLE-PASS PROMPT, NO DUPLICATION)
    # ==========================================================
    def _generate_identity_data(
        self,
        reflection: str,
        evidence_count: int = 1,
        existing_traits: list = None,
        rejected_traits: list = None,
        user_role: str = None,
    ):
        prompt = build_identity_prompt(
            reflection,
            evidence_count=evidence_count,
            existing_traits=existing_traits,
            rejected_traits=rejected_traits,
            user_role=user_role,
        )
        raw_output = llm_provider.generate(prompt)
        return parse_identity_response(raw_output)

    # ==========================================================
    # 🔥 USER PREFERENCE SCORING
    # ==========================================================
    def _get_user_preferences(self, user_id):
        events = EditEvent.query.filter_by(user_id=user_id).all()
        scores = {}

        for e in events:
            label = (e.trait_label or "").strip().lower()
            if not label:
                continue

            if label not in scores:
                scores[label] = 0

            if e.action == "reject":
                scores[label] -= 1
            elif e.action in ("add", "confirm"):
                scores[label] += 1
            elif e.action in ("update", "update_value", "update_label", "refine"):
                scores[label] += 0.5

        return scores

    # ==========================================================
    # 🔥 LABELS THE USER HAS NET-REJECTED
    # ==========================================================
    def _rejected_labels(self, user_id):
        """
        Labels the user has rejected more often than confirmed, across their
        whole history. Rejection reduces confidence (the trait is regenerated as
        an unconfirmed suggestion) rather than banning it — repeated new evidence
        can still reintroduce it (Round-1 brief, Issue 8).
        """
        events = EditEvent.query.filter_by(user_id=user_id).all()
        tally = {}
        for e in events:
            label = (e.trait_label or "").strip().lower()
            if not label:
                continue
            if e.action == "reject":
                tally[label] = tally.get(label, 0) - 1
            elif e.action in ("confirm", "add", "refine"):
                tally[label] = tally.get(label, 0) + 1
        return {label for label, net in tally.items() if net < 0}

    def _existing_confirmed_labels(self, user_id, exclude_artwork_id=None):
        """
        Returns a deduplicated list of confirmed chip trait labels across the
        user's other artworks so the identity prompt can maintain consistent
        vocabulary across the archive without fragmenting into near-synonyms.
        """
        if not user_id:
            return []
        templates = (
            IdentityTemplate.query
            .filter_by(user_id=user_id)
            .order_by(IdentityTemplate.created_at.desc())
            .all()
        )
        seen = set()
        labels = []
        for tpl in templates:
            if exclude_artwork_id and tpl.artwork_id == exclude_artwork_id:
                continue
            for t in tpl.traits:
                if t.trait_type == "chip" and t.is_confirmed and t.label:
                    key = t.label.strip().lower()
                    if key and key not in seen:
                        seen.add(key)
                        labels.append(t.label.strip())
        return labels[:20]

    def _canonicalize_label(self, label: str, existing_labels: list, existing_embs: dict) -> str:
        """
        Matches exact/case/plural variants or high-similarity semantic synonyms
        (>= 0.86 cosine similarity) against the user's existing confirmed labels
        so true recurring patterns register cleanly in the maturity state machine.
        """
        clean = (label or "").strip()
        if not clean or not existing_labels:
            return clean

        low = clean.lower()
        for ex in existing_labels:
            ex_low = ex.lower()
            if low == ex_low or low.rstrip("s") == ex_low.rstrip("s"):
                return ex

        if existing_embs and getattr(embedding_service, "available", False):
            try:
                emb = embedding_service.embed(clean)
                if emb:
                    best_label = None
                    best_sim = 0.0
                    for ex, ex_emb in existing_embs.items():
                        sim = float(cosine_similarity([emb], [ex_emb])[0][0])
                        if sim > best_sim:
                            best_sim = sim
                            best_label = ex
                    if best_label and best_sim >= _CANONICAL_SIM_THRESHOLD:
                        return best_label
            except Exception:
                pass

        return clean

    # ==========================================================
    # 🔥 APPLY USER EDIT
    # ==========================================================
    def apply_user_edit(self, identity_data, user_input, intent, user_id):
        try:
            traits = list(identity_data.get("traits", []))
            clean_input = (user_input or "").strip()
            if not clean_input:
                return identity_data

            db.session.add(EditEvent(
                user_id=user_id,
                trait_label=clean_input,
                action=intent.lower()
            ))

            if intent == "REJECT":
                traits = [t for t in traits if clean_input.lower() not in t.lower()]

            elif intent == "ADD":
                if not any(t.lower() == clean_input.lower() for t in traits):
                    traits.append(clean_input)

            elif intent == "UPDATE":
                parts = clean_input.split()
                if parts:
                    first_word = parts[0].lower()
                    traits = [
                        clean_input if first_word in t.lower() else t
                        for t in traits
                    ]

            db.session.commit()

            return {
                **identity_data,
                "traits": traits
            }

        except Exception as e:
            db.session.rollback()
            logger.error(f"Edit application failed: {str(e)}")
            return identity_data

    # ==========================================================
    # 🔥 ML TRAIT EXTRACTION
    # ==========================================================
    def _extract_ml_traits(self, reflection_text, user_id):
        try:
            embedding = embedding_service.embed(reflection_text)
            if not embedding:
                return []

            ml_traits = trait_extraction_service.extract_traits(
                embedding,
                embedding_service
            )

            preferences = self._get_user_preferences(user_id)

            adjusted = []
            for label, score in ml_traits:
                pref = preferences.get(label.lower(), 0)
                # Score is calibrated on 0-10 scale; adjust gently by user preference
                adjusted_score = max(0.0, min(10.0, score + (0.6 * pref)))
                if adjusted_score >= 2.0:
                    adjusted.append((label, adjusted_score))

            return adjusted

        except Exception as e:
            logger.error(f"ML trait extraction failed: {str(e)}")
            return []

    # ==========================================================
    # 🔥 MAIN GENERATION (ATOMIC + DEDUPLICATED + ARCHIVE-AWARE)
    # ==========================================================
    def generate_for_reflection(self, user_id: str, artwork_id: str, reflection_text: str, user_role: str = None):
        try:
            existing_count = IdentityTemplate.query.filter_by(user_id=user_id).count()
            _old = IdentityTemplate.query.filter_by(artwork_id=artwork_id).first() if artwork_id else None
            already_analysed = _old is not None
            evidence_count = existing_count if already_analysed else existing_count + 1

            # Preserve the user's own decisions across regeneration (Issue 8)
            prior_confirmed = {}
            prior_feedback = {}
            if _old:
                for t in _old.traits:
                    if t.label:
                        k = t.label.strip().lower()
                        prior_confirmed[k] = t.is_confirmed
                        prior_feedback[k] = (t.feedback_status, t.feedback_note)

            rejected_labels = self._rejected_labels(user_id)
            existing_confirmed = self._existing_confirmed_labels(user_id, exclude_artwork_id=artwork_id)

            # Precompute embeddings for existing confirmed labels once for canonicalization
            existing_embs = {}
            if existing_confirmed and getattr(embedding_service, "available", False):
                for ex in existing_confirmed:
                    try:
                        emb = embedding_service.embed(ex)
                        if emb:
                            existing_embs[ex] = emb
                    except Exception:
                        break

            artwork_obj = Artwork.query.get(artwork_id) if artwork_id else None
            artwork_title = artwork_obj.title if artwork_obj else None

            def _confirmed_for(label):
                key = (label or "").strip().lower()
                if key in prior_confirmed:
                    return prior_confirmed[key]
                if key in rejected_labels:
                    return False
                return True

            # Generate structured identity data BEFORE touching the database
            identity_data = self._generate_identity_data(
                reflection_text,
                evidence_count=evidence_count,
                existing_traits=existing_confirmed,
                rejected_traits=rejected_labels,
                user_role=user_role,
            )

            ml_traits = self._extract_ml_traits(reflection_text, user_id)

            combined_text = reflection_text + " " + (identity_data.get("core_identity") or "")
            if user_role:
                combined_text += f" role:{user_role}"
            embedding = embedding_service.embed(combined_text)

            last = IdentityTemplate.query.filter_by(user_id=user_id)\
                .order_by(IdentityTemplate.created_at.desc())\
                .first()
            version = (last.version + 1) if hasattr(last, 'version') and last else 1

            # 🔹 UPDATE TEMPLATE IN PLACE (preserves IdentityVersion snapshots & IdentityNote rows)
            old_template = IdentityTemplate.query.filter_by(artwork_id=artwork_id, user_id=user_id).first() if artwork_id else None
            if old_template:
                template = old_template
                template.version = version
                template.embedding = embedding
                template.updated_at = datetime.utcnow()
                IdentityTrait.query.filter_by(template_id=template.id).delete()
                db.session.flush()
                db.session.expire(template, ['traits'])
            else:
                template = IdentityTemplate(
                    user_id=user_id,
                    artwork_id=artwork_id,
                    version=version,
                    embedding=embedding
                )
                db.session.add(template)
                db.session.flush()

            position = 0

            # CORE IDENTITY
            core_val = identity_data.get("core_identity")
            if core_val and str(core_val).strip().lower() not in ("none", "", "null", "n/a", "unknown"):
                db.session.add(IdentityTrait(
                    template_id=template.id,
                    label="Core Identity",
                    value=str(core_val).strip(),
                    trait_type="text",
                    position=position
                ))
                position += 1

            trait_reasons = identity_data.get("trait_reasons") or {}

            def _reason_for(raw_label, canonical_label, ttype="chip"):
                custom = (
                    trait_reasons.get((raw_label or "").strip().lower())
                    or trait_reasons.get((canonical_label or "").strip().lower())
                )
                if custom:
                    return custom
                return default_trait_reason(
                    canonical_label,
                    ttype,
                    artwork_title,
                    reflection_text[:260] if reflection_text else None,
                )

            def _feedback_for(label):
                return prior_feedback.get((label or "").strip().lower(), (None, None))

            # Track inserted chip labels so traits/emotions/themes never duplicate in the same template
            seen_chip_keys = set()

            for bucket_name in ("traits", "emotions", "themes"):
                for raw_item in identity_data.get(bucket_name, []):
                    if not raw_item or str(raw_item).strip().lower() in ("none", "", "null", "unknown"):
                        continue
                    raw_label = str(raw_item).strip()
                    canonical = self._canonicalize_label(raw_label, existing_confirmed, existing_embs)
                    key = canonical.lower()
                    if key in seen_chip_keys:
                        continue
                    seen_chip_keys.add(key)

                    fb_status, fb_note = _feedback_for(canonical)
                    db.session.add(IdentityTrait(
                        template_id=template.id,
                        label=canonical,
                        value="1.0",
                        trait_type="chip",
                        position=position,
                        is_confirmed=_confirmed_for(canonical),
                        reason=_reason_for(raw_label, canonical, "chip"),
                        feedback_status=fb_status,
                        feedback_note=fb_note,
                    ))
                    position += 1

            # ML SLIDER TRAITS (calibrated 0-10 scale)
            seen_slider_keys = set()
            for label, score in ml_traits:
                clean_label = str(label).strip()
                skey = clean_label.lower()
                if not clean_label or skey in seen_slider_keys:
                    continue
                seen_slider_keys.add(skey)
                fb_status, fb_note = _feedback_for(clean_label)
                db.session.add(IdentityTrait(
                    template_id=template.id,
                    label=clean_label,
                    value=str(round(score, 1)),
                    trait_type="slider",
                    position=position,
                    is_confirmed=_confirmed_for(clean_label),
                    reason=_reason_for(clean_label, clean_label, "slider"),
                    feedback_status=fb_status,
                    feedback_note=fb_note,
                ))
                position += 1

            db.session.commit()
            return template

        except Exception as e:
            db.session.rollback()
            logger.error(f"Identity generation failed: {str(e)}")
            return {
                "error": str(e),
                "core_identity": "Unavailable",
                "traits": [],
                "emotions": [],
                "themes": []
            }

    # ==========================================================
    # BACKWARD SAFE (UNCHANGED)
    # ==========================================================
    def generate_identity(self, reflection: str, user_id: str = None, artwork_id: str = None):
        return self.generate_for_reflection(user_id, artwork_id, reflection)

    # ==========================================================
    # FETCH (UNCHANGED)
    # ==========================================================
    def get_user_identities(self, user_id: str):
        templates = IdentityTemplate.query.filter_by(user_id=user_id).order_by(IdentityTemplate.created_at.asc()).all()
        return [t.to_dict() for t in templates]


identity_service = IdentityService()
