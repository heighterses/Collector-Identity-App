from datetime import datetime, timedelta
from unittest.mock import patch
import jwt
import pytest

from app import create_app, db
from app.models.user import User
from app.models.artwork import Artwork
from app.models.reflection import Reflection
from app.models.identity import IdentityTemplate, IdentityTrait
from app.models.identity_version import IdentityVersion
from app.models.identity_note import IdentityNote
from app.models.artwork_collection import ArtworkCollection
from app.models.chat_thread import ChatThread
from app.models.chat_message import ChatMessage
from app.services.identity_parser import parse_identity_response
from app.services.trait_state_service import trait_state_service
from config import Config


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = 'sqlite:///:memory:'
    JWT_SECRET_KEY = 'test-secret'


@pytest.fixture
def client():
    with patch('app.services.s3_service.s3_service.initialize', return_value=None):
        app = create_app(TestConfig)
    with app.app_context():
        db.create_all()
        yield app.test_client(), app
        db.session.remove()
        db.drop_all()


def _make_user_and_headers(app, email='collector@example.com'):
    with app.app_context():
        user = User(email=email, name='Test Collector', auth_provider='email')
        db.session.add(user)
        db.session.commit()
        token = jwt.encode(
            {'userId': user.id, 'email': user.email, 'exp': datetime.utcnow() + timedelta(hours=1)},
            app.config['JWT_SECRET_KEY'],
            algorithm='HS256',
        )
        return user.id, {'Authorization': f'Bearer {token}'}


def _seed_artwork_with_traits(app, user_id, title, traits, created_at=None, reflection_text='Quiet coastal light.'):
    with app.app_context():
        ts = created_at or datetime.utcnow()
        art = Artwork(user_id=user_id, title=title, description='Notes', artwork_type='image', status='completed', created_at=ts)
        db.session.add(art)
        db.session.flush()
        refl = Reflection(artwork_id=art.id, content=reflection_text, type='initial', created_at=ts)
        db.session.add(refl)
        tpl = IdentityTemplate(user_id=user_id, artwork_id=art.id, version=1, created_at=ts)
        db.session.add(tpl)
        db.session.flush()
        trait_ids = []
        for idx, (label, reason) in enumerate(traits):
            tr = IdentityTrait(
                template_id=tpl.id,
                label=label,
                value='1.0',
                trait_type='chip',
                position=idx,
                is_confirmed=True,
                reason=reason,
                created_at=ts,
            )
            db.session.add(tr)
            db.session.flush()
            trait_ids.append(tr.id)
        db.session.commit()
        return art.id, tpl.id, trait_ids


def test_ai_settings_selective_delete_and_full_export(client):
    c, app = client
    user_id, headers = _make_user_and_headers(app)
    art_id, tpl_id, _ = _seed_artwork_with_traits(
        app, user_id, 'Harbor Study', [('Quiet Stillness', 'Anchored by calm horizons.')]
    )

    with app.app_context():
        col = ArtworkCollection(user_id=user_id, name='Favorites')
        db.session.add(col)
        ver = IdentityVersion(template_id=tpl_id, version_number=1, snapshot_json={'traits': [], 'core_identity': 'Quiet observer'})
        db.session.add(ver)
        db.session.flush()
        db.session.add(IdentityNote(user_id=user_id, identity_version_id=ver.id, note_text='Spring snapshot'))
        th = ChatThread(user_id=user_id, title='My first chat')
        db.session.add(th)
        db.session.flush()
        db.session.add(ChatMessage(user_id=user_id, thread_id=th.id, role='user', content='What patterns are emerging?'))
        db.session.commit()

    # 1. Update AI & privacy toggles
    res = c.put('/api/auth/preferences', json={
        'ai_settings': {'ai_memory': False, 'personalization': False, 'save_chat_history': False},
        'privacy_settings': {'analytics': False},
    }, headers=headers)
    assert res.status_code == 200
    u = res.get_json()['user']
    assert u['ai_settings'] == {
        'ai_memory': False,
        'personalization': False,
        'save_chat_history': False,
        'ai_provider': 'hybrid_openai_deepseek',
    }
    assert u['privacy_settings']['analytics'] is False

    # 2. Full archive export includes collections, identity history, and conversations
    exp = c.get('/api/auth/export-data', headers=headers)
    assert exp.status_code == 200
    payload = exp.get_json()
    assert payload['version'] == '2.0'
    assert len(payload['artworks']) == 1
    assert len(payload['collections']) == 1
    assert len(payload['identity']['templates']) == 1
    assert len(payload['identity']['versions']) == 1
    assert len(payload['identity']['notes']) == 1
    assert len(payload['conversations']['threads']) == 1
    assert len(payload['conversations']['messages']) == 1

    # 3. Selective delete: chat, reflections, memory
    r_chat = c.delete('/api/auth/data/chat', headers=headers)
    assert r_chat.status_code == 200
    assert r_chat.get_json()['deleted']['threads'] == 1

    r_refl = c.delete('/api/auth/data/reflections', headers=headers)
    assert r_refl.status_code == 200
    assert r_refl.get_json()['deleted']['reflections'] == 1

    r_mem = c.delete('/api/auth/data/memory', headers=headers)
    assert r_mem.status_code == 200
    assert r_mem.get_json()['deleted']['templates'] == 1

    # Artwork itself remains intact
    with app.app_context():
        assert Artwork.query.filter_by(id=art_id).first() is not None


def test_multiple_general_chat_threads(client):
    c, app = client
    user_id, headers = _make_user_and_headers(app)

    with patch('app.routes.chat._llm.generate', return_value='Your archive shows calm focus and subtle texture. What drew you to that quiet tone?'), \
         patch('app.services.suggested_prompts_service.suggested_prompts_service.generate_prompts', return_value=['Tell me more?']):
        # Send first message without thread_id -> creates general thread 1
        r1 = c.post('/api/chat/message', json={'message': 'What patterns are emerging in my collection?'}, headers=headers)
        assert r1.status_code == 200
        d1 = r1.get_json()
        assert d1['thread_id']
        tid1 = d1['thread_id']

        # Send second message without thread_id -> creates separate general thread 2
        r2 = c.post('/api/chat/message', json={'message': 'Help me reflect on my creative direction'}, headers=headers)
        assert r2.status_code == 200
        d2 = r2.get_json()
        tid2 = d2['thread_id']
        assert tid2 and tid2 != tid1

        # Continue thread 1 explicitly
        r3 = c.post('/api/chat/message', json={'message': 'Tell me more about those patterns', 'thread_id': tid1}, headers=headers)
        assert r3.status_code == 200
        assert r3.get_json()['thread_id'] == tid1

    # Conversations list contains both distinct general threads
    convs = c.get('/api/chat/conversations', headers=headers).get_json()['conversations']
    gen_ids = [item['thread_id'] for item in convs if item['is_identity']]
    assert set(gen_ids) == {tid1, tid2}

    # History isolation per thread
    h1 = c.get(f'/api/chat/history?thread_id={tid1}', headers=headers).get_json()['messages']
    h2 = c.get(f'/api/chat/history?thread_id={tid2}', headers=headers).get_json()['messages']
    assert len(h1) == 4  # 2 turns
    assert len(h2) == 2  # 1 turn

    # Delete thread 2 only
    del_res = c.delete(f'/api/chat/threads/{tid2}', headers=headers)
    assert del_res.status_code == 200
    convs_after = c.get('/api/chat/conversations', headers=headers).get_json()['conversations']
    assert [item['thread_id'] for item in convs_after if item['is_identity']] == [tid1]


def test_trait_state_machine_detail_and_feedback_what_changed(client):
    c, app = client
    user_id, headers = _make_user_and_headers(app)
    base = datetime(2026, 1, 1)

    _seed_artwork_with_traits(
        app, user_id, 'Work One',
        [('Quiet Stillness', 'Seen in open space.'), ('Warm Gold', 'Warm ochre highlights.')],
        created_at=base,
    )
    _seed_artwork_with_traits(
        app, user_id, 'Work Two',
        [('Quiet Stillness', 'Reappears in soft mist.')],
        created_at=base + timedelta(days=5),
    )
    _, _, work3_trait_ids = _seed_artwork_with_traits(
        app, user_id, 'Work Three',
        [('Quiet Stillness', 'Anchored across three pieces.'), ('Raw Texture', 'Heavy impasto ridges.')],
        created_at=base + timedelta(days=10),
    )

    # Profile data includes 5-state maturity machine + captions
    prof = c.get('/api/identity/profile-data', headers=headers)
    assert prof.status_code == 200
    pdata = prof.get_json()
    by_label = pdata['trait_states_by_label']
    assert by_label['quiet stillness']['state'] == 'Persistent'
    assert by_label['warm gold']['state'] == 'Fading'
    assert by_label['raw texture']['state'] == 'Early'
    assert by_label['raw texture']['reason'] == 'Heavy impasto ridges.'

    # Dedicated Trait Detail endpoint
    det = c.get('/api/identity/trait-detail/quiet-stillness', headers=headers)
    assert det.status_code == 200
    td = det.get_json()['trait']
    assert td['label'] == 'Quiet Stillness'
    assert td['state'] == 'Persistent'
    assert len(td['occurrences']) == 3
    assert len(td['transitions']) >= 2

    # Interactive feedback: "Yes, this resonates" on Early trait -> shifts Early -> Emerging + returns What Changed
    raw_trait_id = work3_trait_ids[1]
    fb_res = c.post(
        f'/api/identity/trait/{raw_trait_id}/feedback',
        json={'action': 'resonate'},
        headers=headers,
    )
    assert fb_res.status_code == 200
    fb_data = fb_res.get_json()
    assert fb_data['what_changed']['action'] == 'resonate'
    assert fb_data['what_changed']['before']['state'] == 'Early'
    assert fb_data['what_changed']['after']['state'] == 'Emerging'
    assert fb_data['what_changed']['state_changed'] is True

    # Interactive feedback: "Tell OSCILL more" (refine with new label + note)
    with patch('app.routes.identity.llm_provider.generate', side_effect=RuntimeError('offline')):
        fb_ref = c.post(
            f'/api/identity/trait/{raw_trait_id}/feedback',
            json={'action': 'refine', 'new_label': 'Tactile Impasto', 'note': 'I love physical brushwork.'},
            headers=headers,
        )
    assert fb_ref.status_code == 200
    ref_data = fb_ref.get_json()
    assert ref_data['trait']['label'] == 'Tactile Impasto'
    assert 'physical brushwork' in ref_data['trait']['reason']
    assert ref_data['what_changed']['before']['label'] == 'Raw Texture'
    assert ref_data['what_changed']['after']['label'] == 'Tactile Impasto'

    # Interactive feedback: "Not quite" (reject)
    fb_rej = c.post(
        f'/api/identity/trait/{raw_trait_id}/feedback',
        json={'action': 'reject', 'note': 'Not actually central for me'},
        headers=headers,
    )
    assert fb_rej.status_code == 200
    rej_data = fb_rej.get_json()
    assert rej_data['trait']['is_confirmed'] is False
    assert rej_data['what_changed']['after']['state'] == 'Fading'


def test_identity_parser_extracts_trait_reasons():
    raw = '''```json
    {
      "core_identity": "Drawn to quiet light.",
      "traits": ["Quiet Stillness"],
      "emotions": ["Calm"],
      "themes": ["Solitude"],
      "trait_reasons": {
        "Quiet Stillness": "Noticed in the hushed coastal horizon."
      }
    }
    ```'''
    parsed = parse_identity_response(raw)
    assert parsed['traits'] == ['Quiet Stillness']
    assert parsed['trait_reasons']['quiet stillness'] == 'Noticed in the hushed coastal horizon.'


def test_four_ai_provider_selection_and_hybrid_routing(client):
    from app.services.llm_provider import llm_provider, use_llm_provider

    c, app = client
    user_id, headers = _make_user_and_headers(app, email='models@example.com')

    # 1. GET /api/auth/ai-providers lists all 4 options
    res = c.get('/api/auth/ai-providers', headers=headers)
    assert res.status_code == 200
    body = res.get_json()
    assert body['active_provider'] == 'hybrid_openai_deepseek'
    ids = [p['id'] for p in body['providers']]
    assert ids == ['ollama', 'openai', 'claude', 'hybrid_openai_deepseek']

    # 2. Switch user preference across all 4 valid providers and reject invalid ones
    for pid in ('openai', 'claude', 'hybrid_openai_deepseek', 'ollama'):
        upd = c.put('/api/auth/preferences', json={'ai_settings': {'ai_provider': pid}}, headers=headers)
        assert upd.status_code == 200
        assert upd.get_json()['user']['ai_settings']['ai_provider'] == pid

    bad = c.put('/api/auth/preferences', json={'ai_settings': {'ai_provider': 'invalid-model'}}, headers=headers)
    assert bad.status_code == 400

    # 3. Verify Hybrid routes vision calls to OpenAI and text calls to DeepSeek
    with patch.object(llm_provider._openai, 'generate', return_value='openai-vision-reply') as mock_oa, \
         patch.object(llm_provider._deepseek, 'generate', return_value='deepseek-text-reply') as mock_ds, \
         patch.object(llm_provider._claude, 'generate', return_value='claude-reply') as mock_cl:
        with use_llm_provider('hybrid_openai_deepseek'):
            assert llm_provider.generate('Describe image', images=['ZmFrZQ==']) == 'openai-vision-reply'
            assert llm_provider.generate('Chat message') == 'deepseek-text-reply'
        with use_llm_provider('claude'):
            assert llm_provider.generate('Hello Claude', images=['ZmFrZQ==']) == 'claude-reply'
        mock_oa.assert_called_once()
        mock_ds.assert_called_once()
        mock_cl.assert_called_once()
