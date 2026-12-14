from flask import Blueprint, request, jsonify
from app.middleware.auth import jwt_required_custom
from app.services.llm_provider import llm_provider
from app.services.identity_context_service import identity_context_service
from app.services.conversation_guardrails import conversation_guardrails
from app.services.suggested_prompts_service import suggested_prompts_service
from app.services.personalization_service import personalization_service
from app.services.pattern_service import pattern_service
from app.models.identity import IdentityTemplate
from app.models.identity_version import IdentityVersion
from app.models.artwork import Artwork
from app.models.chat_message import ChatMessage
from app.models.chat_thread import ChatThread
from app.models.user import User, default_ai_settings
from app import db
from datetime import datetime
import logging

bp = Blueprint('chat', __name__)
logger = logging.getLogger(__name__)
_llm = llm_provider

# Chat history is paginated in pages of this size (both the default fetch and
# each "load earlier messages" page).
HISTORY_PAGE_SIZE = 50
HISTORY_PAGE_SIZE_MAX = 200


# Phrases that signal an identity-level question ("what does my art say about
# ME / my collection as a whole") rather than a question about the one artwork
# currently open in the chat UI (Round-1 brief, Issue 7).
_IDENTITY_QUESTION_MARKERS = (
    "about me", "say about me", "who am i", "my identity", "my personality",
    "my art say", "my work say", "my collection", "my artworks", "across",
    "in general", "overall", "as a whole", "patterns", "what i choose",
    "what do you see in what i", "my taste", "over time",
)


def _is_identity_level_question(message: str) -> bool:
    """Heuristic: does this read as a question about the user's overall identity
    across their collection, rather than about the single active artwork?"""
    text = (message or "").lower()
    return any(marker in text for marker in _IDENTITY_QUESTION_MARKERS)


def _get_user_ai_settings(user_id: str) -> dict:
    user = User.query.get(user_id)
    if not user:
        return default_ai_settings()
    return {**default_ai_settings(), **(user.ai_settings or {})}


def _derive_thread_title(message: str, max_len: int = 56) -> str:
    cleaned = " ".join((message or "").split()).strip()
    if not cleaned:
        return "General conversation"
    if len(cleaned) <= max_len:
        return cleaned
    cut = cleaned[:max_len].rsplit(" ", 1)[0].strip()
    return (cut or cleaned[:max_len]).rstrip(".,;:!?") + "…"


def _ensure_legacy_general_thread(user_id: str):
    """
    If this user has legacy general messages (artwork_id IS NULL, thread_id IS NULL)
    from before multi-thread support, migrate them into a single ChatThread once.
    """
    orphan = (
        ChatMessage.query
        .filter_by(user_id=user_id, artwork_id=None, thread_id=None)
        .order_by(ChatMessage.created_at.asc())
        .first()
    )
    if not orphan:
        return None

    first_user = (
        ChatMessage.query
        .filter_by(user_id=user_id, artwork_id=None, thread_id=None, role='user')
        .order_by(ChatMessage.created_at.asc())
        .first()
    )
    latest = (
        ChatMessage.query
        .filter_by(user_id=user_id, artwork_id=None, thread_id=None)
        .order_by(ChatMessage.created_at.desc())
        .first()
    )
    thread = ChatThread(
        user_id=user_id,
        artwork_id=None,
        title=_derive_thread_title(first_user.content) if first_user else "Your identity",
        created_at=orphan.created_at or datetime.utcnow(),
        updated_at=(latest.created_at if latest else None) or datetime.utcnow(),
    )
    db.session.add(thread)
    db.session.flush()
    ChatMessage.query.filter_by(
        user_id=user_id, artwork_id=None, thread_id=None
    ).update({'thread_id': thread.id}, synchronize_session=False)
    db.session.commit()
    return thread


def _persist_turn(user_id, artwork_id, thread_id, user_message, assistant_response):
    """
    Save one user/assistant exchange to chat_messages, scoped to
    (user_id, artwork_id) or (user_id, thread_id).
    Best-effort: a persistence failure shouldn't break the chat response
    that's already been generated.
    """
    try:
        now = datetime.utcnow()
        db.session.add(ChatMessage(
            user_id=user_id,
            artwork_id=artwork_id,
            thread_id=thread_id,
            role='user',
            content=user_message,
            created_at=now,
        ))
        db.session.add(ChatMessage(
            user_id=user_id,
            artwork_id=artwork_id,
            thread_id=thread_id,
            role='assistant',
            content=assistant_response,
            created_at=datetime.utcnow(),
        ))
        if thread_id:
            thread = ChatThread.query.filter_by(id=thread_id, user_id=user_id).first()
            if thread:
                thread.updated_at = datetime.utcnow()
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        logger.error(f"Failed to persist chat turn: {str(e)}")


def _resolve_or_create_general_thread(user_id: str, thread_id: str, first_message: str, save_history: bool):
    """
    For general (artwork_id is None) messages:
      - If thread_id is passed and owned by user, reuse it (auto-titling if still default).
      - Otherwise, if save_history is enabled, create a fresh ChatThread titled from first_message.
    """
    if thread_id:
        thread = ChatThread.query.filter_by(id=thread_id, user_id=user_id, artwork_id=None).first()
        if thread:
            if thread.title in ("New conversation", "General conversation", "") and first_message:
                thread.title = _derive_thread_title(first_message)
                thread.updated_at = datetime.utcnow()
                db.session.commit()
            return thread

    if not save_history:
        return None

    thread = ChatThread(
        user_id=user_id,
        artwork_id=None,
        title=_derive_thread_title(first_message),
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    db.session.add(thread)
    db.session.commit()
    return thread


@bp.route('/threads', methods=['POST'])
@jwt_required_custom
def create_thread():
    """Create a new empty general conversation thread."""
    try:
        user_id = request.current_user['user_id']
        data = request.get_json(silent=True) or {}
        title = (data.get('title') or '').strip() or 'New conversation'
        if len(title) > 160:
            title = title[:160]

        thread = ChatThread(
            user_id=user_id,
            artwork_id=None,
            title=title,
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow(),
        )
        db.session.add(thread)
        db.session.commit()
        return jsonify({"thread": thread.to_dict()}), 201
    except Exception as e:
        db.session.rollback()
        logger.error(f"Create chat thread failed: {str(e)}")
        return jsonify({"error": str(e)}), 500


@bp.route('/threads/<thread_id>', methods=['PATCH'])
@jwt_required_custom
def rename_thread(thread_id):
    """Rename an owned general conversation thread."""
    try:
        user_id = request.current_user['user_id']
        data = request.get_json(silent=True) or {}
        title = (data.get('title') or '').strip()
        if not title:
            return jsonify({"error": "Title is required"}), 400
        if len(title) > 160:
            title = title[:160]

        thread = ChatThread.query.filter_by(id=thread_id, user_id=user_id).first()
        if not thread:
            return jsonify({"error": "Conversation not found"}), 404

        thread.title = title
        thread.updated_at = datetime.utcnow()
        db.session.commit()
        return jsonify({"thread": thread.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        logger.error(f"Rename chat thread failed: {str(e)}")
        return jsonify({"error": str(e)}), 500


@bp.route('/threads/<thread_id>', methods=['DELETE'])
@jwt_required_custom
def delete_thread(thread_id):
    """Delete an owned general conversation thread and all of its messages."""
    try:
        user_id = request.current_user['user_id']
        thread = ChatThread.query.filter_by(id=thread_id, user_id=user_id).first()
        if not thread:
            return jsonify({"error": "Conversation not found"}), 404

        ChatMessage.query.filter_by(user_id=user_id, thread_id=thread.id).delete(synchronize_session=False)
        db.session.delete(thread)
        db.session.commit()
        return jsonify({"message": "Conversation deleted", "thread_id": thread_id}), 200
    except Exception as e:
        db.session.rollback()
        logger.error(f"Delete chat thread failed: {str(e)}")
        return jsonify({"error": str(e)}), 500


@bp.route('/message', methods=['POST'])
@jwt_required_custom
def send_message():
    """
    M3-03: Main chat endpoint.
    Body: { "message": "...", "history": [{"role": "user"|"assistant", "content": "..."}],
            "artwork_id": "..." (optional — artwork conversation),
            "thread_id": "..."  (optional — specific general conversation thread) }
    """
    try:
        user_id = request.current_user['user_id']
        data = request.get_json(silent=True) or {}

        user_message = (data.get('message') or '').strip()
        history = data.get('history', [])
        artwork_id = data.get('artwork_id') or None
        thread_id = data.get('thread_id') or None

        if not user_message:
            return jsonify({"error": "Message is required"}), 400

        ai_settings = _get_user_ai_settings(user_id)
        use_memory = bool(ai_settings.get('ai_memory', True))
        use_personalization = bool(ai_settings.get('personalization', True))
        save_history = bool(ai_settings.get('save_chat_history', True))
        user_obj = User.query.get(user_id)
        onboarding_intents = list(user_obj.onboarding_intents or []) if user_obj else []

        # Validate artwork_id ownership if provided
        owned_artwork = None
        if artwork_id:
            owned_artwork = Artwork.query.filter_by(id=artwork_id, user_id=user_id).first()
            if not owned_artwork:
                artwork_id = None

        # Resolve or create a general ChatThread when not chatting on a specific artwork
        active_thread = None
        if artwork_id is None:
            active_thread = _resolve_or_create_general_thread(
                user_id, thread_id, user_message, save_history
            )
            thread_id = active_thread.id if active_thread else None
        else:
            thread_id = None

        # M3-09: off-topic guard before touching the LLM
        guard = conversation_guardrails.enforce_focus(user_message)
        if not guard["allowed"]:
            if save_history:
                _persist_turn(user_id, artwork_id, thread_id, user_message, guard["redirect"])
            return jsonify({
                "response": guard["redirect"],
                "suggested_prompts": suggested_prompts_service.generate_prompts(
                    guard["redirect"], "", count=4
                ),
                "guardrail_triggered": True,
                "thread_id": thread_id,
                "thread_title": active_thread.title if active_thread else None,
                "history_saved": save_history,
            }), 200

        # M3-06: fetch identity context (honoring user's AI memory toggle)
        template_dicts = []
        version_dicts = []
        if use_memory:
            templates = (
                IdentityTemplate.query
                .filter_by(user_id=user_id)
                .order_by(IdentityTemplate.created_at.asc())
                .all()
            )
            template_dicts = [t.to_dict() for t in templates]

            if templates:
                versions = (
                    IdentityVersion.query
                    .filter(IdentityVersion.template_id.in_([t.id for t in templates]))
                    .order_by(IdentityVersion.version_number.asc())
                    .all()
                )
                version_dicts = [v.to_dict() for v in versions]

        is_identity_question = _is_identity_level_question(user_message)

        active_artwork = None
        if owned_artwork and not is_identity_question:
            reflection_content = owned_artwork.reflection.content if owned_artwork.reflection else None
            active_artwork = {
                "title": owned_artwork.title,
                "reflection_excerpt": reflection_content[:300] if reflection_content else None,
            }

        identity_context = identity_context_service.build_system_context(
            template_dicts, version_dicts, active_artwork
        )

        if not use_memory:
            identity_context = (
                "The user has paused cross-archive AI memory for now; respond thoughtfully to "
                "this message and the current artwork (if any) without assuming prior archive patterns."
            )
            if active_artwork:
                identity_context += "\n" + identity_context_service._format_active_artwork(active_artwork)

        if use_memory and is_identity_question and len(template_dicts) > 1:
            dynamics = pattern_service.classify_trait_dynamics(template_dicts)
            hints = []
            if dynamics.get("persistent"):
                hints.append(f"recurring across works: {', '.join(dynamics['persistent'])}")
            if dynamics.get("emerging"):
                hints.append(f"emerging recently: {', '.join(dynamics['emerging'])}")
            if dynamics.get("fading"):
                hints.append(f"fading: {', '.join(dynamics['fading'])}")
            if hints:
                identity_context += "\nPatterns across the collection — " + "; ".join(hints) + "."
            identity_context += (
                "\nThis is an identity-level question: answer by looking across ALL of the "
                "user's artworks and the patterns above, not by re-interpreting a single image."
            )

        system_prompt = identity_context_service.build_chat_system_prompt(
            identity_context,
            onboarding_intents=onboarding_intents,
        )

        # Build conversation history string (last 6 turns)
        history_text = ""
        for turn in history[-6:]:
            role = turn.get("role", "user").capitalize()
            content = turn.get("content", "")
            history_text += f"\n{role}: {content}"

        full_prompt = (
            f"{system_prompt}\n\n"
            f"Conversation so far:{history_text}\n\n"
            f"User: {user_message}\n"
            f"Assistant:"
        )

        raw_response = _llm.generate(full_prompt)

        # M3-09: post-filter
        response = conversation_guardrails.validate_response(raw_response, identity_context)

        # M3-11: personalize if enabled and response scored as generic
        all_traits = []
        for t in template_dicts:
            all_traits.extend(t.get("traits", []))

        if use_memory and use_personalization and all_traits and personalization_service.score_genericness(response) > 0.4:
            response = personalization_service.personalize_response(response, all_traits)

        # M3-05: suggested follow-up prompts
        identity_summary = identity_context[:300] if identity_context else ""
        suggested = suggested_prompts_service.generate_prompts(response, identity_summary, count=4)

        if save_history:
            _persist_turn(user_id, artwork_id, thread_id, user_message, response)

        return jsonify({
            "response": response,
            "suggested_prompts": suggested,
            "guardrail_triggered": False,
            "thread_id": thread_id,
            "thread_title": active_thread.title if active_thread else None,
            "history_saved": save_history,
        }), 200

    except Exception as e:
        logger.error(f"Chat message failed: {str(e)}")
        return jsonify({"error": str(e)}), 500


@bp.route('/history', methods=['GET'])
@jwt_required_custom
def get_chat_history():
    """
    Returns persisted chat history for the current user, scoped to:
      - a specific artwork (?artwork_id=...)
      - a specific general conversation thread (?thread_id=...)
      - or the most recent general conversation when neither is specified.
    Always chronological (oldest first).
    """
    try:
        user_id = request.current_user['user_id']
        artwork_id = request.args.get('artwork_id') or None
        thread_id = request.args.get('thread_id') or None

        try:
            limit = int(request.args.get('limit', HISTORY_PAGE_SIZE))
        except (TypeError, ValueError):
            limit = HISTORY_PAGE_SIZE
        limit = max(1, min(limit, HISTORY_PAGE_SIZE_MAX))

        if artwork_id:
            owns_artwork = Artwork.query.filter_by(id=artwork_id, user_id=user_id).first()
            if not owns_artwork:
                return jsonify({"messages": [], "has_more": False}), 200
            query = ChatMessage.query.filter_by(user_id=user_id, artwork_id=artwork_id)
        else:
            _ensure_legacy_general_thread(user_id)
            if thread_id:
                thread = ChatThread.query.filter_by(id=thread_id, user_id=user_id, artwork_id=None).first()
                if not thread:
                    return jsonify({"messages": [], "has_more": False, "thread_id": None}), 200
                query = ChatMessage.query.filter_by(user_id=user_id, thread_id=thread.id)
            else:
                latest_thread = (
                    ChatThread.query
                    .filter_by(user_id=user_id, artwork_id=None)
                    .order_by(ChatThread.updated_at.desc())
                    .first()
                )
                if not latest_thread:
                    return jsonify({"messages": [], "has_more": False, "thread_id": None}), 200
                thread_id = latest_thread.id
                query = ChatMessage.query.filter_by(user_id=user_id, thread_id=latest_thread.id)

        before = request.args.get('before')
        if before:
            try:
                before_dt = datetime.fromisoformat(before)
                query = query.filter(ChatMessage.created_at < before_dt)
            except ValueError:
                pass

        rows = (
            query.order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
            .limit(limit + 1)
            .all()
        )
        has_more = len(rows) > limit
        rows = rows[:limit]
        rows.reverse()

        return jsonify({
            "messages": [m.to_dict() for m in rows],
            "has_more": has_more,
            "thread_id": thread_id,
        }), 200

    except Exception as e:
        logger.error(f"Chat history fetch failed: {str(e)}")
        return jsonify({"error": str(e)}), 500


@bp.route('/conversations', methods=['GET'])
@jwt_required_custom
def list_conversations():
    """
    Lists the current user's chat threads for the sidebar, newest activity first:
      - One entry per general ChatThread (artwork_id = NULL, is_identity = True, thread_id set)
      - One entry per artwork the user has chatted about (artwork_id set, is_identity = False)
    """
    try:
        from sqlalchemy import func

        user_id = request.current_user['user_id']
        _ensure_legacy_general_thread(user_id)

        conversations = []

        # 1. General threads (multiple supported)
        general_threads = (
            ChatThread.query
            .filter_by(user_id=user_id, artwork_id=None)
            .order_by(ChatThread.updated_at.desc())
            .all()
        )
        if general_threads:
            thread_ids = [th.id for th in general_threads]
            thread_stats = (
                db.session.query(
                    ChatMessage.thread_id.label('tid'),
                    func.max(ChatMessage.created_at).label('last_at'),
                    func.count(ChatMessage.id).label('cnt'),
                )
                .filter(ChatMessage.user_id == user_id, ChatMessage.thread_id.in_(thread_ids))
                .group_by(ChatMessage.thread_id)
                .all()
            )
            stats_by_tid = {s.tid: s for s in thread_stats}

            preview_by_tid = {}
            last_ats = [s.last_at for s in thread_stats if s.last_at]
            if last_ats:
                preview_rows = (
                    ChatMessage.query
                    .filter(
                        ChatMessage.user_id == user_id,
                        ChatMessage.thread_id.in_(thread_ids),
                        ChatMessage.created_at.in_(last_ats),
                    )
                    .with_entities(ChatMessage.thread_id, ChatMessage.content, ChatMessage.created_at)
                    .all()
                )
                for tid, content, created in sorted(preview_rows, key=lambda r: r[2], reverse=True):
                    if tid not in preview_by_tid:
                        preview_by_tid[tid] = content

            for th in general_threads:
                st = stats_by_tid.get(th.id)
                content = preview_by_tid.get(th.id) or ''
                preview = (content[:90] + '…') if len(content) > 90 else content
                last_at = (st.last_at if st and st.last_at else th.updated_at or th.created_at)
                conversations.append({
                    'id': th.id,
                    'thread_id': th.id,
                    'artwork_id': None,
                    'title': th.title or 'General conversation',
                    'is_identity': True,
                    'preview': preview or 'New conversation',
                    'last_message_at': last_at.isoformat() if last_at else None,
                    'message_count': st.cnt if st else 0,
                })

        # 2. Artwork threads (one per artwork)
        grouped = (
            db.session.query(
                ChatMessage.artwork_id.label('aid'),
                func.max(ChatMessage.created_at).label('last_at'),
                func.count(ChatMessage.id).label('cnt'),
            )
            .filter(ChatMessage.user_id == user_id, ChatMessage.artwork_id.isnot(None))
            .group_by(ChatMessage.artwork_id)
            .all()
        )

        artwork_ids = [g.aid for g in grouped if g.aid]
        titles = {}
        if artwork_ids:
            arts = (
                Artwork.query
                .filter(Artwork.id.in_(artwork_ids), Artwork.user_id == user_id)
                .all()
            )
            titles = {a.id: a.title for a in arts}

        last_ats = [grp.last_at for grp in grouped if grp.last_at]
        preview_by_aid = {}
        if last_ats:
            preview_rows = (
                ChatMessage.query
                .filter(
                    ChatMessage.user_id == user_id,
                    ChatMessage.artwork_id.isnot(None),
                    ChatMessage.created_at.in_(last_ats),
                )
                .with_entities(ChatMessage.artwork_id, ChatMessage.content, ChatMessage.created_at)
                .all()
            )
            for aid, content, created in sorted(preview_rows, key=lambda r: r[2], reverse=True):
                if aid not in preview_by_aid:
                    preview_by_aid[aid] = content

        for grp in grouped:
            content = preview_by_aid.get(grp.aid) or ''
            preview = (content[:90] + '…') if len(content) > 90 else content
            conversations.append({
                'id': grp.aid,
                'thread_id': None,
                'artwork_id': grp.aid,
                'title': titles.get(grp.aid) or 'Untitled artwork',
                'is_identity': False,
                'preview': preview,
                'last_message_at': grp.last_at.isoformat() if grp.last_at else None,
                'message_count': grp.cnt,
            })

        conversations.sort(key=lambda c: c['last_message_at'] or '', reverse=True)

        return jsonify({"conversations": conversations}), 200

    except Exception as e:
        logger.error(f"Chat conversations fetch failed: {str(e)}")
        return jsonify({"error": str(e)}), 500


@bp.route('/context', methods=['GET'])
@jwt_required_custom
def get_chat_context():
    """
    Returns a compact identity summary for the chat UI header.
    """
    try:
        user_id = request.current_user['user_id']

        templates = (
            IdentityTemplate.query
            .filter_by(user_id=user_id)
            .order_by(IdentityTemplate.created_at.asc())
            .all()
        )

        if not templates:
            return jsonify({"has_identity": False, "summary": None}), 200

        template_dicts = [t.to_dict() for t in templates]
        context = identity_context_service.build_system_context(template_dicts)

        return jsonify({
            "has_identity": True,
            "summary": context,
            "template_count": len(templates)
        }), 200

    except Exception as e:
        logger.error(f"Chat context fetch failed: {str(e)}")
        return jsonify({"error": str(e)}), 500


@bp.route('/guided-opener/<artwork_id>', methods=['GET'])
@jwt_required_custom
def get_guided_opener(artwork_id):
    """
    Returns (and persists on first visit) an intention-tailored opening question
    and starter replies for the Artwork Upload -> Guided Conversation step.
    """
    try:
        user_id = request.current_user['user_id']
        artwork = Artwork.query.filter_by(id=artwork_id, user_id=user_id).first()
        if not artwork:
            return jsonify({"error": "Artwork not found"}), 404

        user = User.query.get(user_id)
        user_role = user.user_role if user else None
        intents = list(user.onboarding_intents or []) if user else []

        opener = identity_context_service.build_guided_opener(
            artwork_title=artwork.title,
            artwork_description=artwork.description,
            user_role=user_role,
            onboarding_intents=intents,
        )

        existing = (
            ChatMessage.query
            .filter_by(user_id=user_id, artwork_id=artwork.id)
            .order_by(ChatMessage.created_at.asc())
            .all()
        )
        if not existing:
            ai_settings = _get_user_ai_settings(user_id)
            if ai_settings.get('save_chat_history', True):
                msg = ChatMessage(
                    user_id=user_id,
                    artwork_id=artwork.id,
                    thread_id=None,
                    role='assistant',
                    content=opener['opening_message'],
                )
                db.session.add(msg)
                db.session.commit()
                existing = [msg]
            else:
                existing = [{
                    'id': 'opener',
                    'artwork_id': artwork.id,
                    'role': 'assistant',
                    'content': opener['opening_message'],
                    'created_at': datetime.utcnow().isoformat(),
                }]

        messages_out = [
            m.to_dict() if hasattr(m, 'to_dict') else m
            for m in existing
        ]

        return jsonify({
            "artwork_id": artwork.id,
            "opening_message": opener["opening_message"],
            "starter_replies": opener["starter_replies"],
            "messages": messages_out,
        }), 200

    except Exception as e:
        db.session.rollback()
        logger.error(f"Guided opener failed: {str(e)}")
        return jsonify({"error": str(e)}), 500
