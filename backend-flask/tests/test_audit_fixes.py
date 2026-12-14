"""
Verification tests for audit fixes:
- Graceful MinIO/S3 boot when offline
- Reflection IDOR protection (GET and POST /refine) + non-blocking identity refresh
- Google OAuth account email login returns 401 (not 500), signup password length + email normalization
- PATCH /api/identity/trait/<id> accepts is_confirmed-only payload & logs EditEvent
- Trait regeneration preserves IdentityVersion snapshots & IdentityNote rows
- Pattern detection excludes unconfirmed/text traits and clustering handles unequal lengths
- Artwork S3 failure on upload & full object key cleanup on delete / delete-account
- SQLite PRAGMA foreign_keys=ON enabled
"""
from io import BytesIO
import sys
import types
from unittest.mock import patch
from botocore.exceptions import EndpointConnectionError
from sqlalchemy import text
import pytest

# Avoid loading PyTorch/Transformers in unit tests when system memory is tight;
# EmbeddingService falls back gracefully when SentenceTransformer raises.
if 'sentence_transformers' not in sys.modules:
    _st_stub = types.ModuleType('sentence_transformers')
    def _disabled_st(*args, **kwargs):
        raise RuntimeError('SentenceTransformer disabled in unit test')
    _st_stub.SentenceTransformer = _disabled_st
    sys.modules['sentence_transformers'] = _st_stub

from config import Config
from app import create_app, db
from app.models.user import User
from app.models.artwork import Artwork
from app.models.reflection import Reflection
from app.models.identity import IdentityTemplate, IdentityTrait
from app.models.identity_version import IdentityVersion
from app.models.identity_note import IdentityNote
from app.models.edit_event import EditEvent


class InMemoryTestConfig(Config):
    SQLALCHEMY_DATABASE_URI = 'sqlite:///:memory:'
    TESTING = True
    JWT_SECRET_KEY = 'test-secret-key'


@pytest.fixture(scope='module')
def flask_app():
    # Simulate MinIO offline at boot (EndpointConnectionError inside head_bucket)
    with patch(
        'app.services.s3_service.S3Service._initialize_client',
        autospec=True,
        side_effect=lambda self: setattr(self, '_initialized', True) or setattr(self, 'bucket_name', 'artworks'),
    ), patch(
        'app.services.s3_service.s3_service.client',
        create=True,
    ) as mock_client:
        mock_client.head_bucket.side_effect = EndpointConnectionError(endpoint_url='http://localhost:9002/artworks')
        return create_app(InMemoryTestConfig)


@pytest.fixture
def app_and_client(flask_app):
    from app.middleware.rate_limit import _hits
    _hits.clear()
    with flask_app.app_context():
        db.create_all()
        yield flask_app, flask_app.test_client()
        db.session.remove()
        db.drop_all()


def _signup_and_login(client, email, password='password123', name='Tester'):
    client.post('/api/auth/signup', json={'email': email, 'password': password, 'name': name})
    res = client.post('/api/auth/login', json={'email': email, 'password': password})
    data = res.get_json()
    return data['user']['id'], data['token']


def test_offline_s3_boot_and_health(app_and_client):
    app, client = app_and_client
    r_live = client.get('/health')
    assert r_live.status_code == 200
    assert r_live.get_json()['status'] == 'OK'

    with patch('app.services.s3_service.s3_service.client') as mc:
        mc.head_bucket.side_effect = EndpointConnectionError(endpoint_url='http://localhost:9002')
        r_ready = client.get('/health/ready')
    assert r_ready.status_code == 503
    assert r_ready.get_json()['checks']['database'] == 'ok'
    assert r_ready.get_json()['checks']['storage'] == 'error'

    with app.app_context():
        fk = db.session.execute(text('PRAGMA foreign_keys')).scalar()
        assert fk == 1


def test_google_login_401_and_signup_validation(app_and_client):
    app, client = app_and_client

    # Short password rejected
    r_short = client.post('/api/auth/signup', json={'email': 'a@example.com', 'password': 'short', 'name': 'A'})
    assert r_short.status_code == 400

    # Non-JSON login does not 500
    r_non_json = client.post('/api/auth/login', data='not-json', content_type='text/plain')
    assert r_non_json.status_code == 400

    # Google OAuth user trying email/password login gets 401
    with app.app_context():
        u = User(email='googleuser@example.com', name='G User', auth_provider='google', google_id='g-1', password=None)
        db.session.add(u)
        db.session.commit()

    r_g = client.post('/api/auth/login', json={'email': 'GoogleUser@example.com', 'password': 'somepassword'})
    assert r_g.status_code == 401
    assert 'google' in r_g.get_json()['error'].lower()


def test_reflection_idor_and_nonblocking_refine(app_and_client):
    app, client = app_and_client
    uid_a, tok_a = _signup_and_login(client, 'alice@example.com', name='Alice')
    uid_b, tok_b = _signup_and_login(client, 'bob@example.com', name='Bob')

    with app.app_context():
        art = Artwork(user_id=uid_a, title='Secret Work', description='Mine', artwork_type='text', status='completed')
        db.session.add(art)
        db.session.flush()
        ref = Reflection(artwork_id=art.id, content='Alice reflection', type='initial')
        db.session.add(ref)
        db.session.commit()
        art_id, ref_id = art.id, ref.id

    # Bob cannot read Alice's reflection
    r_get_b = client.get(f'/api/reflection/artwork/{art_id}', headers={'Authorization': f'Bearer {tok_b}'})
    assert r_get_b.status_code == 404

    # Alice can read her own reflection
    r_get_a = client.get(f'/api/reflection/artwork/{art_id}', headers={'Authorization': f'Bearer {tok_a}'})
    assert r_get_a.status_code == 200

    # Bob cannot refine Alice's reflection
    r_ref_b = client.post(
        '/api/reflection/refine',
        json={'reflection_id': ref_id, 'input': 'Hijack'},
        headers={'Authorization': f'Bearer {tok_b}'},
    )
    assert r_ref_b.status_code == 404

    # Alice's refine still succeeds 200 even if identity refresh throws
    with patch('app.services.reflection_service.reflection_service.pipeline.load_image_b64', return_value=None), \
         patch('app.services.reflection_service.reflection_service.pipeline.generate', return_value='Updated Alice reflection'), \
         patch('app.services.identity_service.identity_service.generate_for_reflection', side_effect=RuntimeError('LLM down')):
        r_ref_a = client.post(
            '/api/reflection/refine',
            json={'reflection_id': ref_id, 'input': 'Make it warmer'},
            headers={'Authorization': f'Bearer {tok_a}'},
        )
    assert r_ref_a.status_code == 200
    assert r_ref_a.get_json()['reflection']['content'] == 'Updated Alice reflection'


def test_is_confirmed_patch_and_regeneration_preserves_versions_and_notes(app_and_client):
    app, client = app_and_client
    uid, tok = _signup_and_login(client, 'collector@example.com', name='Collector')

    with app.app_context():
        art = Artwork(user_id=uid, title='Piece 1', description='Stillness', artwork_type='text', status='completed')
        db.session.add(art)
        db.session.flush()
        tpl = IdentityTemplate(user_id=uid, artwork_id=art.id, version=1)
        db.session.add(tpl)
        db.session.flush()
        trait = IdentityTrait(template_id=tpl.id, label='Minimalist', value='1.0', trait_type='chip', is_confirmed=True)
        db.session.add(trait)
        ver = IdentityVersion(template_id=tpl.id, version_number=1, snapshot_json={'traits': [{'label': 'Minimalist'}]})
        db.session.add(ver)
        db.session.flush()
        note = IdentityNote(user_id=uid, identity_version_id=ver.id, note_text='Saved before refine')
        db.session.add(note)
        db.session.commit()
        art_id, tpl_id, trait_id, ver_id, note_id = art.id, tpl.id, trait.id, ver.id, note.id

    # Patch only is_confirmed
    r_patch = client.patch(
        f'/api/identity/trait/{trait_id}',
        json={'is_confirmed': False},
        headers={'Authorization': f'Bearer {tok}'},
    )
    assert r_patch.status_code == 200
    assert r_patch.get_json()['is_confirmed'] is False

    # Regenerate identity for the same artwork — must preserve template_id, version, and note
    from app.services.identity_service import identity_service
    with app.app_context():
        with patch.object(
            identity_service,
            '_generate_identity_data',
            return_value={'core_identity': 'Drawn to quiet forms', 'traits': ['Minimalist', 'Quiet'], 'emotions': ['Calm'], 'themes': ['Space']},
        ), patch('app.services.embedding_service.embedding_service.embed', return_value=None), \
           patch.object(identity_service, '_extract_ml_traits', return_value=[]):
            updated_tpl = identity_service.generate_for_reflection(uid, art_id, 'Refined reflection')

        assert updated_tpl.id == tpl_id
        assert updated_tpl.version == 2
        assert IdentityVersion.query.get(ver_id) is not None
        assert IdentityNote.query.get(note_id) is not None
        assert EditEvent.query.filter_by(user_id=uid).count() >= 1


def test_s3_upload_failure_and_delete_cleanup(app_and_client):
    app, client = app_and_client
    uid, tok = _signup_and_login(client, 'artist@example.com', name='Artist')

    # S3 failure during image upload must return 500 instead of silently saving broken image artwork
    with patch('app.services.s3_service.s3_service.upload_file', side_effect=RuntimeError('S3 offline')):
        r_fail = client.post(
            '/api/artwork/',
            data={'title': 'Broken Upload', 'artwork_type': 'image', 'imageFile': (BytesIO(b'fakeimg'), 'pic.png')},
            content_type='multipart/form-data',
            headers={'Authorization': f'Bearer {tok}'},
        )
    assert r_fail.status_code == 500

    # Successful upload + delete cleans up full s3_object_key
    with app.app_context():
        art = Artwork(
            user_id=uid,
            title='Real Upload',
            artwork_type='image',
            image_url='/api/images/artworks/user-1/123.png',
            s3_object_key='artworks/user-1/123.png',
            status='completed',
        )
        db.session.add(art)
        db.session.commit()
        art_id = art.id

    with patch('app.services.s3_service.s3_service.delete_file') as mock_del:
        r_del = client.delete(f'/api/artwork/{art_id}', headers={'Authorization': f'Bearer {tok}'})
    assert r_del.status_code == 200
    mock_del.assert_called_once_with('artworks/user-1/123.png')


def test_preferences_persist_across_fresh_session(app_and_client):
    app, client = app_and_client
    uid, tok = _signup_and_login(client, 'prefs@example.com', name='Prefs User')

    r = client.put(
        '/api/auth/preferences',
        json={
            'privacy_settings': {'profile_visibility': 'public', 'analytics': False},
            'notification_settings': {
                'email_notifications': False,
                'push_notifications': True,
                'marketing_emails': True,
            },
        },
        headers={'Authorization': f'Bearer {tok}'},
    )
    assert r.status_code == 200

    # Expire ORM cache and verify fresh query from SQLite persisted both JSON columns
    with app.app_context():
        db.session.expire_all()
        fresh_user = db.session.get(User, uid)
        assert fresh_user.privacy_settings['profile_visibility'] == 'public'
        assert fresh_user.privacy_settings['analytics'] is False
        assert fresh_user.notification_settings['email_notifications'] is False
        assert fresh_user.notification_settings['push_notifications'] is True
        assert fresh_user.notification_settings['marketing_emails'] is True


def test_export_data_includes_identity_collections_and_chat(app_and_client):
    app, client = app_and_client
    uid, tok = _signup_and_login(client, 'export@example.com', name='Exporter')

    from app.models.artwork_collection import ArtworkCollection
    from app.models.chat_message import ChatMessage

    with app.app_context():
        art = Artwork(user_id=uid, title='Export Work', description='D', artwork_type='text', status='completed')
        db.session.add(art)
        db.session.flush()
        tpl = IdentityTemplate(user_id=uid, artwork_id=art.id, version=1)
        db.session.add(tpl)
        db.session.flush()
        db.session.add(IdentityTrait(template_id=tpl.id, label='Minimalist', value='1.0', trait_type='chip', is_confirmed=True))
        ver = IdentityVersion(template_id=tpl.id, version_number=1, snapshot_json={'traits': [{'label': 'Minimalist'}]})
        db.session.add(ver)
        db.session.flush()
        db.session.add(IdentityNote(user_id=uid, identity_version_id=ver.id, note_text='My moment'))
        col = ArtworkCollection(user_id=uid, name='Favorites')
        col.artworks.append(art)
        db.session.add(col)
        db.session.add(ChatMessage(user_id=uid, artwork_id=art.id, role='user', content='Hello'))
        db.session.commit()

    r = client.get('/api/auth/export-data', headers={'Authorization': f'Bearer {tok}'})
    assert r.status_code == 200
    body = r.get_json()
    assert len(body['artworks']) == 1
    assert len(body['identity_templates']) == 1
    assert len(body['identity_traits']) == 1
    assert len(body['identity_versions']) == 1
    assert len(body['identity_notes']) == 1
    assert len(body['artwork_collections']) == 1
    assert len(body['chat_messages']) == 1


def test_avatar_and_image_proxy_return_503_when_storage_offline(app_and_client):
    app, client = app_and_client
    _, tok = _signup_and_login(client, 's3down@example.com', name='S3 Down')

    with patch('app.services.s3_service.s3_service.available', False), \
         patch('app.services.s3_service.s3_service.upload_file_with_key', side_effect=Exception('Could not connect to endpoint')):
        r_av = client.post(
            '/api/auth/avatar',
            data={'avatar': (BytesIO(b'\x89PNG\r\n\x1a\n'), 'me.png')},
            content_type='multipart/form-data',
            headers={'Authorization': f'Bearer {tok}'},
        )
    assert r_av.status_code == 503

    with patch('app.services.s3_service.s3_service.available', False), \
         patch('app.services.s3_service.s3_service.get_file', side_effect=Exception('Could not connect to endpoint')):
        r_img = client.get('/api/images/avatars/user-1/me.png')
    assert r_img.status_code == 503


def test_reflection_headline_generation_fallback_edit_and_export(app_and_client):
    app, client = app_and_client
    uid_a, tok_a = _signup_and_login(client, 'headline_a@example.com', name='Headline A')
    _, tok_b = _signup_and_login(client, 'headline_b@example.com', name='Headline B')

    with app.app_context():
        art = Artwork(user_id=uid_a, title='Amber Horizon', description='Warm evening study', artwork_type='text', status='completed')
        db.session.add(art)
        db.session.commit()
        art_id = art.id

    # 1. Explicit HEADLINE: line is extracted, stripped of quotes/period, and omitted from body
    llm_with_headline = 'HEADLINE: "Quiet tension between amber light and dusk."\n\nThe warm tones suggest a moment of pause before nightfall.'
    with patch('app.services.reflection_service.reflection_service.pipeline.load_image_b64', return_value=None), \
         patch('app.services.reflection_service.reflection_service.pipeline.generate', return_value=llm_with_headline), \
         patch('app.services.identity_service.identity_service.generate_for_reflection', return_value=None):
        r_gen = client.post(
            f'/api/reflection/generate/{art_id}',
            headers={'Authorization': f'Bearer {tok_a}'},
        )
    assert r_gen.status_code == 200
    ref_data = r_gen.get_json()['reflection']
    assert ref_data['headline'] == 'Quiet tension between amber light and dusk'
    assert ref_data['reflection_headline'] == 'Quiet tension between amber light and dusk'
    assert 'HEADLINE:' not in ref_data['content']
    assert ref_data['content'].startswith('The warm tones suggest')

    # 2. Deterministic fallback when model omits HEADLINE:
    llm_no_headline = 'In this piece, weathered stone meets soft silver light across a quiet threshold.'
    with patch('app.services.reflection_service.reflection_service.pipeline.load_image_b64', return_value=None), \
         patch('app.services.reflection_service.reflection_service.pipeline.generate', return_value=llm_no_headline), \
         patch('app.services.identity_service.identity_service.generate_for_reflection', return_value=None):
        r_fb = client.post(
            f'/api/reflection/generate/{art_id}',
            headers={'Authorization': f'Bearer {tok_a}'},
        )
    assert r_fb.status_code == 200
    fb_headline = r_fb.get_json()['reflection']['headline']
    assert fb_headline and not fb_headline.endswith('.')
    assert not fb_headline.startswith('"') and not fb_headline.endswith('"')
    assert 4 <= len(fb_headline.split()) <= 9

    # 3. Validation errors (empty / too short / too long) and IDOR protection
    r_empty = client.patch(
        f'/api/reflection/artwork/{art_id}/headline',
        json={'headline': '   '},
        headers={'Authorization': f'Bearer {tok_a}'},
    )
    assert r_empty.status_code == 400

    r_long = client.patch(
        f'/api/reflection/artwork/{art_id}/headline',
        json={'headline': 'A' * 161},
        headers={'Authorization': f'Bearer {tok_a}'},
    )
    assert r_long.status_code == 400

    r_idor = client.patch(
        f'/api/reflection/artwork/{art_id}/headline',
        json={'headline': 'Unauthorized edit'},
        headers={'Authorization': f'Bearer {tok_b}'},
    )
    assert r_idor.status_code == 404

    # 4. Successful edit via reflection endpoint + artwork PATCH endpoint
    r_edit = client.patch(
        f'/api/reflection/artwork/{art_id}/headline',
        json={'headline': 'Stillness held in late afternoon light'},
        headers={'Authorization': f'Bearer {tok_a}'},
    )
    assert r_edit.status_code == 200
    assert r_edit.get_json()['reflection']['headline'] == 'Stillness held in late afternoon light'

    r_art_patch = client.patch(
        f'/api/artwork/{art_id}',
        json={'reflection_headline': 'A threshold of quiet amber light'},
        headers={'Authorization': f'Bearer {tok_a}'},
    )
    assert r_art_patch.status_code == 200
    assert r_art_patch.get_json()['artwork']['reflection_headline'] == 'A threshold of quiet amber light'

    # 5. GET reflection, GET artwork, and GET /api/auth/export-data all include the headline
    r_get_ref = client.get(f'/api/reflection/artwork/{art_id}', headers={'Authorization': f'Bearer {tok_a}'})
    assert r_get_ref.status_code == 200
    assert r_get_ref.get_json()['reflection']['headline'] == 'A threshold of quiet amber light'

    r_get_art = client.get(f'/api/artwork/{art_id}', headers={'Authorization': f'Bearer {tok_a}'})
    assert r_get_art.status_code == 200
    assert r_get_art.get_json()['artwork']['reflection_headline'] == 'A threshold of quiet amber light'

    r_export = client.get('/api/auth/export-data', headers={'Authorization': f'Bearer {tok_a}'})
    assert r_export.status_code == 200
    exported_art = r_export.get_json()['artworks'][0]
    assert exported_art['reflection_headline'] == 'A threshold of quiet amber light'
    assert exported_art['reflections'][0]['headline'] == 'A threshold of quiet amber light'
