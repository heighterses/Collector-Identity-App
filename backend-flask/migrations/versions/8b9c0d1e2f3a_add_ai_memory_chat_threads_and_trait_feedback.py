"""add ai_settings, chat_threads, and trait feedback/reason columns

Revision ID: 8b9c0d1e2f3a
Revises: b9c0d1e2f3a4
Create Date: 2026-12-04 23:25:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = '8b9c0d1e2f3a'
down_revision = 'b9c0d1e2f3a4'
branch_labels = None
depends_on = None


def _has_table(name):
    return name in sa.inspect(op.get_bind()).get_table_names()


def _has_column(table, col):
    if not _has_table(table):
        return False
    return col in [c['name'] for c in sa.inspect(op.get_bind()).get_columns(table)]


def upgrade():
    if _has_table('users') and not _has_column('users', 'ai_settings'):
        op.add_column('users', sa.Column('ai_settings', sa.JSON(), nullable=True))

    if not _has_table('chat_threads'):
        op.create_table(
            'chat_threads',
            sa.Column('id', sa.String(length=36), nullable=False),
            sa.Column('user_id', sa.String(length=36), nullable=False),
            sa.Column('artwork_id', sa.String(length=36), nullable=True),
            sa.Column('title', sa.String(length=160), nullable=False, server_default='New conversation'),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
            sa.ForeignKeyConstraint(['artwork_id'], ['artworks.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index('ix_chat_threads_user_id', 'chat_threads', ['user_id'])

    if _has_table('chat_messages') and not _has_column('chat_messages', 'thread_id'):
        op.add_column('chat_messages', sa.Column('thread_id', sa.String(length=36), nullable=True))
        op.create_index(
            'ix_chat_messages_user_thread_created',
            'chat_messages',
            ['user_id', 'thread_id', 'created_at'],
        )

    if _has_table('identity_traits'):
        if not _has_column('identity_traits', 'reason'):
            op.add_column('identity_traits', sa.Column('reason', sa.Text(), nullable=True))
        if not _has_column('identity_traits', 'feedback_status'):
            op.add_column('identity_traits', sa.Column('feedback_status', sa.String(length=20), nullable=True))
        if not _has_column('identity_traits', 'feedback_note'):
            op.add_column('identity_traits', sa.Column('feedback_note', sa.Text(), nullable=True))

    if _has_table('edit_events') and not _has_column('edit_events', 'note'):
        op.add_column('edit_events', sa.Column('note', sa.Text(), nullable=True))


def downgrade():
    if _has_column('edit_events', 'note'):
        op.drop_column('edit_events', 'note')
    if _has_column('identity_traits', 'feedback_note'):
        op.drop_column('identity_traits', 'feedback_note')
    if _has_column('identity_traits', 'feedback_status'):
        op.drop_column('identity_traits', 'feedback_status')
    if _has_column('identity_traits', 'reason'):
        op.drop_column('identity_traits', 'reason')
    if _has_column('chat_messages', 'thread_id'):
        op.drop_index('ix_chat_messages_user_thread_created', table_name='chat_messages')
        op.drop_column('chat_messages', 'thread_id')
    if _has_table('chat_threads'):
        op.drop_index('ix_chat_threads_user_id', table_name='chat_threads')
        op.drop_table('chat_threads')
    if _has_column('users', 'ai_settings'):
        op.drop_column('users', 'ai_settings')
