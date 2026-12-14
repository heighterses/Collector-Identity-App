from flask import Blueprint, request, jsonify
from app.middleware.auth import jwt_required_custom
from app import db
from app.models.identity import IdentityTemplate, IdentityTrait
from app.models.edit_event import EditEvent
from app.models.identity_version import IdentityVersion
from app.models.identity_note import IdentityNote
from app.models.artwork import Artwork
from app.models.reflection import Reflection
from app.services.identity_service import identity_service
from app.services.identity_refinement_service import identity_refinement_service
from app.services.pattern_service import pattern_service
from app.services.intent_service import intent_service
from app.services.identity_export_service import identity_export_service
from app.services.trait_state_service import trait_state_service, slugify_trait, default_trait_reason
from app.services.llm_provider import llm_provider
import json
import re

bp = Blueprint('identity', __name__, url_prefix='/api/identity')


def _load_user_trait_catalog(user_id):
    templates = (
        IdentityTemplate.query
        .filter_by(user_id=user_id)
        .order_by(IdentityTemplate.created_at.asc())
        .all()
    )
    if not templates:
        return [], []

    artwork_ids = [t.artwork_id for t in templates if t.artwork_id]
    artworks_by_id = {}
    reflections_by_artwork = {}
    if artwork_ids:
        arts = Artwork.query.filter(Artwork.id.in_(artwork_ids), Artwork.user_id == user_id).all()
        artworks_by_id = {a.id: a for a in arts}
        refls = Reflection.query.filter(Reflection.artwork_id.in_(artwork_ids)).all()
        reflections_by_artwork = {r.artwork_id: r for r in refls}

    edits = EditEvent.query.filter_by(user_id=user_id).order_by(EditEvent.created_at.asc()).all()
    catalog = trait_state_service.build_trait_catalog(
        templates,
        artworks_by_id=artworks_by_id,
        reflections_by_artwork=reflections_by_artwork,
        edit_events=edits,
    )
    return templates, catalog


def _refine_trait_caption_with_note(label, current_reason, note, artwork_title=None):
    """
    Rewrites the per-trait reason caption using the user's "Tell OSCILL more" note.
    Uses a short-timeout LLM call when available, falling back deterministically
    so feedback always feels responsive and reliable.
    """
    cleaned_note = (note or '').strip()
    if not cleaned_note:
        return label, current_reason

    fallback_reason = (
        f'Shaped by your note: “{cleaned_note}”'
        if len(cleaned_note) <= 180
        else f'Shaped by your note: “{cleaned_note[:177].rsplit(" ", 1)[0]}…”'
    )

    try:
        prompt = (
            "You are OSCILL, a calm editorial companion for art collectors.\n"
            f'Current trait label: "{label}"\n'
            f'Current reason caption: "{current_reason or ""}"\n'
            f'Artwork: "{artwork_title or "this work"}"\n'
            f'User clarification: "{cleaned_note}"\n\n'
            "Return ONLY valid JSON with two keys:\n"
            '{"label": "<keep original label unless user asked to rename it>", '
            '"reason": "<one concise grounded sentence incorporating the user\'s nuance>"}'
        )
        raw = llm_provider.generate(prompt, timeout=6)
        match = re.search(r'\{.*\}', raw or '', flags=re.DOTALL)
        if match:
            parsed = json.loads(match.group(0))
            next_label = str(parsed.get('label') or label).strip() or label
            next_reason = str(parsed.get('reason') or '').strip() or fallback_reason
            return next_label[:120], next_reason[:400]
    except Exception:
        pass

    return label, fallback_reason


# ==========================================================
# ✅ M2-05: GET IDENTITY TEMPLATE FOR DISPLAY (READ-ONLY)
# ==========================================================
@bp.route('/template/<artwork_id>', methods=['GET'])
@jwt_required_custom
def get_identity_template(artwork_id):
    try:
        user_id = request.current_user['user_id']
        template = IdentityTemplate.query.filter_by(
            user_id=user_id, artwork_id=artwork_id
        ).first()

        if not template:
            return jsonify({"template": None, "traits": []}), 200

        _, catalog = _load_user_trait_catalog(user_id)
        by_label = {item['label'].lower(): item for item in catalog}
        art = Artwork.query.filter_by(id=artwork_id, user_id=user_id).first()
        art_title = art.title if art else None
        refl_text = art.reflection.content[:260] if (art and art.reflection and art.reflection.content) else None

        traits = sorted(template.traits, key=lambda t: t.position)
        return jsonify({
            "template_id": template.id,
            "artwork_id": template.artwork_id,
            "traits": [
                {
                    "id": t.id,
                    "label": t.label,
                    "slug": slugify_trait(t.label),
                    "value": str(t.value) if t.value is not None else "",
                    "type": t.trait_type,
                    "position": t.position,
                    "ai_generated": t.ai_generated,
                    "is_confirmed": t.is_confirmed,
                    "reason": (t.reason or "").strip() or (
                        by_label.get((t.label or "").lower(), {}).get("reason")
                        if t.trait_type in ("chip", "slider")
                        else ""
                    ) or (
                        default_trait_reason(t.label, t.trait_type, art_title, refl_text)
                        if t.trait_type in ("chip", "slider")
                        else ""
                    ),
                    "feedback_status": t.feedback_status or ("rejected" if not t.is_confirmed else "pending"),
                    "feedback_note": t.feedback_note,
                    "state": by_label.get((t.label or "").lower(), {}).get("state", "Early"),
                    "state_caption": by_label.get((t.label or "").lower(), {}).get("state_caption", ""),
                }
                for t in traits
            ]
        }), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ==========================================================
# ✅ M2-06/07/08: PATCH TRAIT WITH EDIT TRACKING
# ==========================================================
@bp.route('/trait/<trait_id>', methods=['PATCH'])
@jwt_required_custom
def update_trait(trait_id):
    try:
        user_id = request.current_user['user_id']
        data = request.get_json(silent=True) or {}

        allowed_fields = {'value', 'label', 'is_confirmed', 'reason', 'feedback_status', 'feedback_note'}
        if not any(k in data for k in allowed_fields):
            return jsonify({"error": "At least one updatable field is required"}), 400

        trait = IdentityTrait.query.get(trait_id)
        if not trait:
            return jsonify({"error": "Trait not found"}), 404

        if trait.template.user_id != user_id:
            return jsonify({"error": "Unauthorized"}), 403

        if 'value' in data:
            new_value = str(data['value'])
            if new_value != str(trait.value or ''):
                db.session.add(EditEvent(
                    user_id=user_id,
                    trait_label=trait.label,
                    action='update_value'
                ))
                trait.value = new_value

        if 'label' in data:
            new_label = str(data['label']).strip()
            if new_label and new_label != trait.label:
                db.session.add(EditEvent(
                    user_id=user_id,
                    trait_label=new_label,
                    action='update_label'
                ))
                trait.label = new_label

        if 'is_confirmed' in data:
            new_confirmed = bool(data['is_confirmed'])
            if new_confirmed != trait.is_confirmed:
                db.session.add(EditEvent(
                    user_id=user_id,
                    trait_label=trait.label,
                    action='confirm' if new_confirmed else 'reject'
                ))
                trait.is_confirmed = new_confirmed
                if 'feedback_status' not in data:
                    trait.feedback_status = 'resonated' if new_confirmed else 'rejected'

        if 'reason' in data and data['reason'] is not None:
            trait.reason = str(data['reason']).strip() or None

        if 'feedback_status' in data and data['feedback_status'] in ('pending', 'resonated', 'rejected', 'refined'):
            trait.feedback_status = data['feedback_status']

        if 'feedback_note' in data:
            trait.feedback_note = (str(data['feedback_note']).strip() or None) if data['feedback_note'] is not None else None

        db.session.commit()

        return jsonify({
            "id": trait.id,
            "label": trait.label,
            "slug": slugify_trait(trait.label),
            "value": str(trait.value) if trait.value is not None else "",
            "type": trait.trait_type,
            "position": trait.position,
            "ai_generated": trait.ai_generated,
            "is_confirmed": trait.is_confirmed,
            "reason": trait.reason,
            "feedback_status": trait.feedback_status,
            "feedback_note": trait.feedback_note,
        }), 200

    except Exception as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 500


# ==========================================================
# 🔥 INTERACTIVE TRAIT FEEDBACK & "WHAT CHANGED"
# ==========================================================
@bp.route('/trait/<trait_id>/feedback', methods=['POST'])
@jwt_required_custom
def submit_trait_feedback(trait_id):
    """
    Handles interactive observation feedback:
      - action = "resonate" ("Yes, this resonates")
      - action = "reject"   ("Not quite")
      - action = "refine"   ("Tell OSCILL more")
    Returns updated trait, refreshed trait detail, and structured `what_changed`
    confirmation payload.
    """
    try:
        user_id = request.current_user['user_id']
        data = request.get_json(silent=True) or {}
        action = (data.get('action') or '').strip().lower()
        note = (data.get('note') or '').strip()
        explicit_label = (data.get('new_label') or '').strip()

        if action not in ('resonate', 'reject', 'refine'):
            return jsonify({"error": "action must be resonate, reject, or refine"}), 400
        if action == 'refine' and not note and not explicit_label:
            return jsonify({"error": "Please share a note or updated wording to refine this trait"}), 400

        trait = IdentityTrait.query.get(trait_id)
        if not trait:
            return jsonify({"error": "Trait not found"}), 404
        if trait.template.user_id != user_id:
            return jsonify({"error": "Unauthorized"}), 403

        # Snapshot before state
        _, catalog_before = _load_user_trait_catalog(user_id)
        before_detail = trait_state_service.find_trait_detail(catalog_before, trait.id) or {}
        art = Artwork.query.filter_by(id=trait.template.artwork_id, user_id=user_id).first() if trait.template.artwork_id else None
        art_title = art.title if art else None

        before_trait_dict = {
            'id': trait.id,
            'label': trait.label,
            'reason': trait.reason or before_detail.get('reason') or '',
            'is_confirmed': trait.is_confirmed,
            'feedback_status': trait.feedback_status,
        }

        if action == 'resonate':
            trait.is_confirmed = True
            trait.feedback_status = 'resonated'
            if note:
                trait.feedback_note = note
            db.session.add(EditEvent(
                user_id=user_id,
                trait_label=trait.label,
                action='confirm',
                note=note or None,
            ))

        elif action == 'reject':
            trait.is_confirmed = False
            trait.feedback_status = 'rejected'
            if note:
                trait.feedback_note = note
            db.session.add(EditEvent(
                user_id=user_id,
                trait_label=trait.label,
                action='reject',
                note=note or None,
            ))

        else:  # refine ("Tell OSCILL more")
            trait.is_confirmed = True
            trait.feedback_status = 'refined'
            trait.feedback_note = note or trait.feedback_note
            if explicit_label:
                trait.label = explicit_label[:120]
                if note:
                    _, refined_reason = _refine_trait_caption_with_note(
                        trait.label, before_trait_dict['reason'], note, art_title
                    )
                    trait.reason = refined_reason
            elif note:
                refined_label, refined_reason = _refine_trait_caption_with_note(
                    trait.label, before_trait_dict['reason'], note, art_title
                )
                trait.label = refined_label
                trait.reason = refined_reason

            db.session.add(EditEvent(
                user_id=user_id,
                trait_label=trait.label,
                action='refine',
                note=note or explicit_label or None,
            ))

        db.session.commit()

        # Recompute state machine after the change
        _, catalog_after = _load_user_trait_catalog(user_id)
        after_detail = trait_state_service.find_trait_detail(catalog_after, trait.id) or {}

        after_trait_dict = {
            'id': trait.id,
            'label': trait.label,
            'slug': slugify_trait(trait.label),
            'value': str(trait.value) if trait.value is not None else '',
            'type': trait.trait_type,
            'is_confirmed': trait.is_confirmed,
            'reason': trait.reason or after_detail.get('reason') or '',
            'feedback_status': trait.feedback_status,
            'feedback_note': trait.feedback_note,
            'state': after_detail.get('state', 'Early'),
            'state_caption': after_detail.get('state_caption', ''),
        }

        what_changed = trait_state_service.build_what_changed(
            action=action,
            before_trait=before_trait_dict,
            after_trait=after_trait_dict,
            before_state_info=before_detail,
            after_state_info=after_detail,
            user_note=note or None,
        )

        return jsonify({
            'trait': after_trait_dict,
            'trait_detail': after_detail,
            'what_changed': what_changed,
        }), 200

    except Exception as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 500


# ==========================================================
# 🔥 DEDICATED EDITORIAL TRAIT DETAIL ENDPOINT
# ==========================================================
@bp.route('/trait-detail/<path:trait_key>', methods=['GET'])
@jwt_required_custom
def get_trait_detail(trait_key):
    try:
        user_id = request.current_user['user_id']
        _, catalog = _load_user_trait_catalog(user_id)
        detail = trait_state_service.find_trait_detail(catalog, trait_key)
        if not detail:
            return jsonify({"error": "Trait not found"}), 404

        return jsonify({"trait": detail}), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ==========================================================
# ✅ M2-03: SAVE IDENTITY VERSION (SNAPSHOT)
# ==========================================================
@bp.route('/version/save/<template_id>', methods=['POST'])
@jwt_required_custom
def save_version(template_id):
    try:
        user_id = request.current_user['user_id']

        template = IdentityTemplate.query.filter_by(
            id=template_id, user_id=user_id
        ).first()

        if not template:
            return jsonify({"error": "Template not found"}), 404

        # Get next version number
        last = IdentityVersion.query.filter_by(template_id=template_id)\
            .order_by(IdentityVersion.version_number.desc()).first()
        next_version = (last.version_number + 1) if last else 1

        # M2-12: Only include confirmed traits, reflect latest edited state
        confirmed_traits = [
            t for t in sorted(template.traits, key=lambda t: t.position)
            if t.is_confirmed
        ]

        # Build structured snapshot with user-edited values
        trait_snapshot = [
            {
                "label": t.label,
                "value": t.value,
                "trait_type": t.trait_type,
                "position": t.position,
                "ai_generated": t.ai_generated
            }
            for t in confirmed_traits
        ]

        # Extract core identity from text traits - skip empty/None values
        core_identity = next(
            (t.value for t in confirmed_traits
             if t.trait_type == "text" and t.value and t.value.lower() != "none"),
            None
        )

        snapshot = {
            "traits": trait_snapshot,
            "core_identity": core_identity
        }

        version = IdentityVersion(
            template_id=template_id,
            version_number=next_version,
            snapshot_json=snapshot
        )
        db.session.add(version)
        db.session.commit()

        return jsonify({
            "message": "Version saved",
            "version": version.to_dict()
        }), 201

    except Exception as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 500


# ==========================================================
# ✅ M2-03: GET VERSION HISTORY
# ==========================================================
@bp.route('/version/history/<template_id>', methods=['GET'])
@jwt_required_custom
def get_version_history(template_id):
    try:
        user_id = request.current_user['user_id']

        template = IdentityTemplate.query.filter_by(
            id=template_id, user_id=user_id
        ).first()

        if not template:
            return jsonify({"error": "Template not found"}), 404

        versions = IdentityVersion.query.filter_by(template_id=template_id)\
            .order_by(IdentityVersion.version_number.asc()).all()

        return jsonify({
            "versions": [v.to_dict() for v in versions]
        }), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ==========================================================
# 🔥 M3-19: EXPORT IDENTITY SUMMARY
# Read-only, own-data-only. Exports only CONFIRMED traits — unconfirmed AI
# suggestions are not the user's authorized meaning (CLAUDE.md Section 2)
# and must never appear in something they might keep or share.
# ==========================================================
@bp.route('/export', methods=['GET'])
@jwt_required_custom
def export_identity():
    try:
        user_id = request.current_user['user_id']
        from app.models.user import User as UserModel
        from app.models.artwork import Artwork

        user = UserModel.query.get(user_id)
        if not user:
            return jsonify({"error": "User not found"}), 404

        templates = (
            IdentityTemplate.query
            .filter_by(user_id=user_id)
            .order_by(IdentityTemplate.created_at.asc())
            .all()
        )

        # Top artworks linked to the identity — most recent ones that
        # actually contributed a template, ownership-scoped via user_id.
        artwork_ids = [t.artwork_id for t in templates if t.artwork_id]
        artworks = []
        if artwork_ids:
            artworks = (
                Artwork.query
                .filter(Artwork.id.in_(artwork_ids), Artwork.user_id == user_id)
                .order_by(Artwork.created_at.desc())
                .limit(5)
                .all()
            )

        export = identity_export_service.build_export(user, templates, artworks)
        return jsonify(export), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ==========================================================
# 🔥 M3-15: MICRO-NOTES ON IDENTITY VERSIONS
# Deliberately separate from the identity template/trait structure — notes
# are metadata about a moment, never fed into identity generation, pattern
# detection, or any prompt-building code. Create + delete only, no edit.
# ==========================================================

def _owned_version_or_none(version_id, user_id):
    """Ownership-checked version lookup, shared by all three note routes."""
    return (
        IdentityVersion.query
        .join(IdentityTemplate, IdentityVersion.template_id == IdentityTemplate.id)
        .filter(IdentityVersion.id == version_id, IdentityTemplate.user_id == user_id)
        .first()
    )


@bp.route('/<version_id>/note', methods=['POST'])
@jwt_required_custom
def add_identity_note(version_id):
    try:
        user_id = request.current_user['user_id']
        data = request.get_json() or {}
        note_text = (data.get('note_text') or '').strip()

        if not note_text:
            return jsonify({"error": "note_text is required"}), 400
        if len(note_text) > 280:
            return jsonify({"error": "note_text must be 280 characters or fewer"}), 400

        version = _owned_version_or_none(version_id, user_id)
        if not version:
            return jsonify({"error": "Identity version not found"}), 404

        note = IdentityNote(
            user_id=user_id,
            identity_version_id=version_id,
            note_text=note_text
        )
        db.session.add(note)
        db.session.commit()

        return jsonify({"note": note.to_dict()}), 201

    except Exception as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 500


@bp.route('/<version_id>/notes', methods=['GET'])
@jwt_required_custom
def get_identity_notes(version_id):
    try:
        user_id = request.current_user['user_id']

        version = _owned_version_or_none(version_id, user_id)
        if not version:
            return jsonify({"error": "Identity version not found"}), 404

        notes = (
            IdentityNote.query
            .filter_by(identity_version_id=version_id)
            .order_by(IdentityNote.created_at.asc())
            .all()
        )
        return jsonify({"notes": [n.to_dict() for n in notes]}), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route('/note/<note_id>', methods=['DELETE'])
@jwt_required_custom
def delete_identity_note(note_id):
    try:
        user_id = request.current_user['user_id']

        note = IdentityNote.query.filter_by(id=note_id, user_id=user_id).first()
        if not note:
            return jsonify({"error": "Note not found"}), 404

        db.session.delete(note)
        db.session.commit()

        return jsonify({"message": "Note deleted"}), 200

    except Exception as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 500


# ==========================================================
# ✅ GENERATE IDENTITY (OPTIONAL)
# ==========================================================
@bp.route('/generate', methods=['POST'])
@jwt_required_custom
def generate_identity():
    try:
        data = request.get_json(silent=True) or {}
        reflection = data.get("reflection")
        artwork_id = data.get("artwork_id")

        if not reflection:
            return jsonify({"error": "Reflection required"}), 400

        user_id = request.current_user['user_id']

        result = identity_service.generate_identity(
            reflection,
            user_id=user_id,
            artwork_id=artwork_id
        )

        return jsonify({
            "identity": result
        }), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ==========================================================
# 🔥 REFINE IDENTITY (INTELLIGENT — UPDATED)
# ==========================================================
@bp.route('/refine', methods=['POST'])
@jwt_required_custom
def refine_identity():
    try:
        data = request.get_json(silent=True) or {}

        identity = data.get("identity")
        user_input = data.get("input")

        if not identity or not user_input:
            return jsonify({"error": "Missing data"}), 400

        user_id = request.current_user['user_id']

        intent = intent_service.detect_intent(user_input)

        if intent == "REFINE":
            result = identity_refinement_service.refine_identity(identity, user_input)
        else:
            result = identity_service.apply_user_edit(
                identity,
                user_input,
                intent,
                user_id
            )

        return jsonify({
            "identity": result,
            "intent": intent
        }), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ==========================================================
# ✅ PATTERN DETECTION (MANUAL)
# ==========================================================
@bp.route('/patterns', methods=['POST'])
@jwt_required_custom
def get_patterns():
    try:
        data = request.get_json(silent=True) or {}
        identities = data.get("identities", [])

        if not identities:
            return jsonify({"error": "No identities provided"}), 400

        result = pattern_service.detect_patterns(identities)

        return jsonify(result), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ==========================================================
# 🔥 PROFILE DATA (FINAL — FULL ML OUTPUT)
# ==========================================================
@bp.route('/profile-data', methods=['GET'])
@jwt_required_custom
def get_profile_data():
    try:
        user_id = request.current_user['user_id']

        templates, trait_catalog = _load_user_trait_catalog(user_id)

        if not templates:
            return jsonify({
                "identities": [],
                "patterns": {
                    "traits": [],
                    "emotions": [],
                    "themes": []
                },
                "trend": {
                    "new_traits": [],
                    "dropped_traits": []
                },
                "dynamics": {
                    "persistent": [],
                    "strengthening": [],
                    "one_off": [],
                    "emerging": [],
                    "fading": []
                },
                "trait_states": [],
                "trait_states_by_label": {},
                "clusters": [],
                "embedding_clusters": [],
                "similarities": [],
                "insights": []
            }), 200

        identities = [t.to_dict() for t in templates]

        patterns = pattern_service.detect_patterns(identities)
        trend = pattern_service.detect_trend(identities)
        dynamics = pattern_service.classify_trait_dynamics(identities)
        dynamics["strengthening"] = [
            item["label"] for item in trait_catalog if item["state"] == "Strengthening"
        ][:5]

        # Compact per-trait summaries for Identity Overview, History, and Home
        trait_states = [
            {
                "slug": item["slug"],
                "label": item["label"],
                "trait_type": item["trait_type"],
                "state": item["state"],
                "previous_state": item["previous_state"],
                "transitions": item["transitions"],
                "reason": item["reason"],
                "state_caption": item["state_caption"],
                "count": item["count"],
                "total_works": item["total_works"],
                "is_confirmed": item["is_confirmed"],
                "feedback_status": item["feedback_status"],
                "latest_trait_id": item["latest_trait_id"],
                "latest_artwork_id": item["latest_artwork_id"],
                "artwork_ids": item["artwork_ids"],
                "first_seen": item["first_seen"],
                "last_seen": item["last_seen"],
            }
            for item in trait_catalog
        ]
        trait_states_by_label = {item["label"].lower(): item for item in trait_states}

        clusters = pattern_service.cluster_identities(identities)
        embedding_clusters = pattern_service.cluster_embeddings(identities)
        similarities = pattern_service.similarity_matrix(identities)
        insights = pattern_service.generate_insights(patterns, trend, dynamics)

        return jsonify({
            "identities": identities,
            "patterns": patterns,
            "trend": trend,
            "dynamics": dynamics,
            "trait_states": trait_states,
            "trait_states_by_label": trait_states_by_label,
            "clusters": clusters,
            "embedding_clusters": embedding_clusters,
            "similarities": similarities,
            "insights": insights
        }), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500