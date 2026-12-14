from flask import Blueprint, request, jsonify, current_app
from app.middleware.auth import jwt_required_custom
from app import db
import threading

bp = Blueprint('artwork', __name__, url_prefix='/api/artwork')

ALLOWED_RELATIONSHIPS = {'created', 'collected', 'discovered'}


def _clean_optional_str(value, max_len=255):
    """Normalize optional string/int metadata to a trimmed string or None."""
    if value is None:
        return None
    cleaned = str(value).strip()
    if not cleaned:
        return None
    return cleaned[:max_len]


def _clean_relationship(value):
    """Validate optional relationship value against allowed enum values."""
    if value is None:
        return None, None
    cleaned = str(value).strip().lower()
    if not cleaned:
        return None, None
    if cleaned not in ALLOWED_RELATIONSHIPS:
        return None, 'Invalid relationship. Allowed values: created, collected, discovered'
    return cleaned, None


def _run_reflection_and_identity(app, artwork_id, user_id, user_role, ai_provider=None):
    """
    Background thread: generate reflection + identity for a newly uploaded
    artwork using the user's selected AI provider, then flip artwork.status
    to 'completed'.
    """
    with app.app_context():
        try:
            from app.models.artwork import Artwork
            from app.services.reflection_service import reflection_service
            from app.services.identity_service import identity_service
            from app.services.llm_provider import use_llm_provider

            artwork = Artwork.query.get(artwork_id)
            if not artwork:
                return

            with use_llm_provider(ai_provider):
                # 1. Generate reflection
                reflection = reflection_service.generate_for_artwork(artwork)

                # 2. Generate identity (non-blocking on failure)
                if reflection:
                    try:
                        identity_service.generate_for_reflection(
                            user_id=user_id,
                            artwork_id=artwork_id,
                            reflection_text=reflection.content,
                            user_role=user_role,
                        )
                    except Exception as ie:
                        current_app.logger.warning(
                            f"Identity generation failed (non-blocking): {ie}"
                        )

            # 3. Mark artwork as completed
            artwork.status = 'completed'
            db.session.commit()
            current_app.logger.info(
                f"Artwork {artwork_id} processing complete"
            )

        except Exception as e:
            current_app.logger.error(
                f"Background processing failed for artwork {artwork_id}: {e}"
            )
            # Still flip to completed so the card doesn't spin forever
            try:
                from app.models.artwork import Artwork
                artwork = Artwork.query.get(artwork_id)
                if artwork:
                    artwork.status = 'completed'
                    db.session.commit()
            except Exception:
                pass


# ==========================================================
# ✅ CREATE ARTWORK (WITH IMAGE UPLOAD)
# ==========================================================
@bp.route('/', methods=['POST'])
@jwt_required_custom
def create_artwork():
    try:
        user_id = request.current_user['user_id']

        from app.models.artwork import Artwork
        from app.models.user import User as UserModel

        payload = request.get_json(silent=True) or {} if request.is_json else request.form
        defer_reflection = str(payload.get('defer_reflection', '')).strip().lower() in ('1', 'true', 'yes')

        title = payload.get('title')
        description_raw = payload.get('description')
        description = str(description_raw).strip() or None if description_raw is not None else None
        artwork_type = _clean_optional_str(payload.get('artwork_type'), 20) or 'image'

        artist = _clean_optional_str(payload.get('artist'), 255)
        year = _clean_optional_str(payload.get('year'), 50)
        where_encountered = _clean_optional_str(payload.get('where_encountered'), 255)
        relationship, rel_err = _clean_relationship(payload.get('relationship'))
        if rel_err:
            return jsonify({'error': rel_err}), 400

        if not title or not str(title).strip():
            return jsonify({'error': 'Title is required'}), 400

        # When defer_reflection=true (Upload -> Guided Conversation -> Reflection),
        # save the artwork as completed immediately so the user enters the guided
        # conversation first, then triggers reflection synthesis afterward.
        artwork = Artwork(
            user_id=user_id,
            title=str(title).strip(),
            description=description,
            artwork_type=artwork_type,
            artist=artist,
            year=year,
            where_encountered=where_encountered,
            relationship=relationship,
            status='completed' if defer_reflection else 'processing',
        )

        # ── Handle image upload (synchronous — fast) ─────────────
        image_file = request.files.get('imageFile')
        if image_file and image_file.filename:
            try:
                from app.services.s3_service import s3_service
                file_bytes = image_file.read()
                mime_type = image_file.mimetype or 'image/jpeg'
                result = s3_service.upload_file(
                    file_buffer=file_bytes,
                    original_filename=image_file.filename,
                    mime_type=mime_type,
                    user_id=user_id,
                )
                artwork.image_url = f"/api/images/{result['object_key']}"
                artwork.s3_object_key = result['object_key']
                current_app.logger.info(f"Image uploaded: {result['object_key']}")
            except Exception as upload_err:
                current_app.logger.error(
                    f"Image upload failed: {upload_err}"
                )
                return jsonify({'error': 'Failed to upload image to storage'}), 500

        db.session.add(artwork)
        db.session.commit()

        # ── Kick off reflection + identity in background (unless deferred for guided conversation) ──
        if not defer_reflection:
            user_obj = UserModel.query.get(user_id)
            user_role = user_obj.user_role if user_obj else None
            user_provider = (user_obj.ai_settings or {}).get('ai_provider') if (user_obj and isinstance(user_obj.ai_settings, dict)) else None

            t = threading.Thread(
                target=_run_reflection_and_identity,
                args=(current_app._get_current_object(), artwork.id, user_id, user_role, user_provider),
                daemon=True,
            )
            t.start()

        return jsonify({
            "artwork": artwork.to_dict()
        }), 201

    except Exception as e:
        current_app.logger.error(f'Artwork creation failed: {str(e)}')
        return jsonify({'error': 'Failed to create artwork'}), 500


# ==========================================================
# ✅ GET ALL USER ARTWORKS
# ==========================================================
@bp.route('/mine', methods=['GET'])
@jwt_required_custom
def get_my_artworks():
    try:
        user_id = request.current_user['user_id']

        from app.models.artwork import Artwork

        artworks = (
            Artwork.query
            .filter_by(user_id=user_id)
            .order_by(Artwork.created_at.desc())
            .all()
        )

        return jsonify({
            "artworks": [a.to_dict() for a in artworks]
        }), 200

    except Exception as e:
        current_app.logger.error(f'Fetch artworks failed: {str(e)}')
        return jsonify({'error': 'Failed to fetch artworks'}), 500


# ==========================================================
# ✅ GET SINGLE ARTWORK
# ==========================================================
@bp.route('/<artwork_id>', methods=['GET'])
@jwt_required_custom
def get_artwork(artwork_id):
    try:
        user_id = request.current_user['user_id']

        from app.models.artwork import Artwork

        artwork = Artwork.query.filter_by(id=artwork_id, user_id=user_id).first()
        if not artwork:
            return jsonify({'error': 'Artwork not found'}), 404

        return jsonify({
            "artwork": artwork.to_dict()
        }), 200

    except Exception as e:
        current_app.logger.error(f'Fetch artwork failed: {str(e)}')
        return jsonify({'error': 'Failed to fetch artwork'}), 500


# ==========================================================
# ✅ UPDATE SINGLE ARTWORK (PUT / PATCH)
# ==========================================================
@bp.route('/<artwork_id>', methods=['PUT', 'PATCH'])
@jwt_required_custom
def update_artwork(artwork_id):
    try:
        user_id = request.current_user['user_id']

        from app.models.artwork import Artwork

        artwork = Artwork.query.filter_by(id=artwork_id, user_id=user_id).first()
        if not artwork:
            return jsonify({'error': 'Artwork not found'}), 404

        payload = request.get_json(silent=True) if request.is_json else request.form.to_dict()
        if payload is None:
            payload = {}

        if 'title' in payload:
            new_title = payload.get('title')
            if not new_title or not str(new_title).strip():
                return jsonify({'error': 'Title is required'}), 400
            artwork.title = str(new_title).strip()

        if 'description' in payload:
            desc_val = payload.get('description')
            artwork.description = str(desc_val).strip() or None if desc_val is not None else None

        if 'artist' in payload:
            artwork.artist = _clean_optional_str(payload.get('artist'), 255)

        if 'year' in payload:
            artwork.year = _clean_optional_str(payload.get('year'), 50)

        if 'where_encountered' in payload:
            artwork.where_encountered = _clean_optional_str(payload.get('where_encountered'), 255)

        if 'relationship' in payload:
            rel_val, rel_err = _clean_relationship(payload.get('relationship'))
            if rel_err:
                return jsonify({'error': rel_err}), 400
            artwork.relationship = rel_val

        if 'reflection_headline' in payload or 'headline' in payload:
            from datetime import datetime
            from app.services.reflection_service import validate_headline_input

            raw_headline = (
                payload.get('reflection_headline')
                if 'reflection_headline' in payload
                else payload.get('headline')
            )
            cleaned_headline, hl_err = validate_headline_input(raw_headline)
            if hl_err:
                return jsonify({'error': hl_err}), 400
            if not artwork.reflection:
                return jsonify({'error': 'No reflection found for this artwork'}), 404
            artwork.reflection.headline = cleaned_headline
            artwork.reflection.updated_at = datetime.utcnow()

        db.session.commit()

        return jsonify({
            "artwork": artwork.to_dict()
        }), 200

    except Exception as e:
        db.session.rollback()
        current_app.logger.error(f'Update artwork failed: {str(e)}')
        return jsonify({'error': 'Failed to update artwork'}), 500


# ==========================================================
# ✅ DELETE SINGLE ARTWORK
# ==========================================================
@bp.route('/<artwork_id>', methods=['DELETE'])
@jwt_required_custom
def delete_artwork(artwork_id):
    try:
        user_id = request.current_user['user_id']

        from app.models.artwork import Artwork

        artwork = Artwork.query.filter_by(id=artwork_id, user_id=user_id).first()

        if not artwork:
            return jsonify({'error': 'Artwork not found'}), 404

        object_key = artwork.s3_object_key
        if not object_key and artwork.image_url:
            if artwork.image_url.startswith('/api/images/'):
                object_key = artwork.image_url.replace('/api/images/', '', 1)
            else:
                from app.services.s3_service import s3_service
                object_key = s3_service.extract_object_key_from_url(artwork.image_url)

        if object_key:
            try:
                from app.services.s3_service import s3_service
                s3_service.delete_file(object_key)
            except Exception as s3_err:
                current_app.logger.warning(f'Failed to delete S3 object {object_key}: {s3_err}')

        db.session.delete(artwork)
        db.session.commit()

        return jsonify({'message': 'Artwork deleted'}), 200

    except Exception as e:
        current_app.logger.error(f'Delete artwork failed: {str(e)}')
        return jsonify({'error': 'Failed to delete artwork'}), 500


# ==========================================================
# 🔥 M3-16: ARTWORK COLLECTIONS
# Private, personal organization only — no sharing, no public collections,
# no follower mechanics. Every route below is scoped to request.current_user.
# ==========================================================
@bp.route('/collections', methods=['POST'])
@jwt_required_custom
def create_collection():
    try:
        user_id = request.current_user['user_id']
        from app.models.artwork_collection import ArtworkCollection

        data = request.get_json() or {}
        name = (data.get('name') or '').strip()
        description = (data.get('description') or '').strip() or None

        if not name:
            return jsonify({'error': 'Collection name is required'}), 400

        collection = ArtworkCollection(user_id=user_id, name=name, description=description)
        db.session.add(collection)
        db.session.commit()

        return jsonify({'collection': collection.to_dict(include_artwork_ids=True)}), 201

    except Exception as e:
        db.session.rollback()
        current_app.logger.error(f'Create collection failed: {str(e)}')
        return jsonify({'error': 'Failed to create collection'}), 500


@bp.route('/collections', methods=['GET'])
@jwt_required_custom
def list_collections():
    try:
        user_id = request.current_user['user_id']
        from app.models.artwork_collection import ArtworkCollection

        collections = (
            ArtworkCollection.query
            .filter_by(user_id=user_id)
            .order_by(ArtworkCollection.created_at.asc())
            .all()
        )
        return jsonify({
            'collections': [c.to_dict(include_artwork_ids=True) for c in collections]
        }), 200

    except Exception as e:
        current_app.logger.error(f'List collections failed: {str(e)}')
        return jsonify({'error': 'Failed to fetch collections'}), 500


@bp.route('/collections/<collection_id>/artworks/<artwork_id>', methods=['POST'])
@jwt_required_custom
def add_artwork_to_collection(collection_id, artwork_id):
    try:
        user_id = request.current_user['user_id']
        from app.models.artwork import Artwork
        from app.models.artwork_collection import ArtworkCollection

        collection = ArtworkCollection.query.filter_by(id=collection_id, user_id=user_id).first()
        if not collection:
            return jsonify({'error': 'Collection not found'}), 404

        art = Artwork.query.filter_by(id=artwork_id, user_id=user_id).first()
        if not art:
            return jsonify({'error': 'Artwork not found'}), 404

        if art not in collection.artworks:
            collection.artworks.append(art)
            db.session.commit()

        return jsonify({'collection': collection.to_dict(include_artwork_ids=True)}), 200

    except Exception as e:
        db.session.rollback()
        current_app.logger.error(f'Add artwork to collection failed: {str(e)}')
        return jsonify({'error': 'Failed to add artwork to collection'}), 500


@bp.route('/collections/<collection_id>/artworks/<artwork_id>', methods=['DELETE'])
@jwt_required_custom
def remove_artwork_from_collection(collection_id, artwork_id):
    try:
        user_id = request.current_user['user_id']
        from app.models.artwork import Artwork
        from app.models.artwork_collection import ArtworkCollection

        collection = ArtworkCollection.query.filter_by(id=collection_id, user_id=user_id).first()
        if not collection:
            return jsonify({'error': 'Collection not found'}), 404

        art = Artwork.query.filter_by(id=artwork_id, user_id=user_id).first()
        if not art:
            return jsonify({'error': 'Artwork not found'}), 404

        if art in collection.artworks:
            collection.artworks.remove(art)
            db.session.commit()

        return jsonify({'collection': collection.to_dict(include_artwork_ids=True)}), 200

    except Exception as e:
        db.session.rollback()
        current_app.logger.error(f'Remove artwork from collection failed: {str(e)}')
        return jsonify({'error': 'Failed to remove artwork from collection'}), 500
