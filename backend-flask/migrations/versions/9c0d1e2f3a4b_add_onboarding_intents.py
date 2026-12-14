"""add onboarding_intents to users

Revision ID: 9c0d1e2f3a4b
Revises: 8b9c0d1e2f3a
Create Date: 2026-12-14 22:10:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = '9c0d1e2f3a4b'
down_revision = '8b9c0d1e2f3a'
branch_labels = None
depends_on = None


def _has_column(table, col):
    insp = sa.inspect(op.get_bind())
    if table not in insp.get_table_names():
        return False
    return col in [c['name'] for c in insp.get_columns(table)]


def upgrade():
    if not _has_column('users', 'onboarding_intents'):
        op.add_column('users', sa.Column('onboarding_intents', sa.JSON(), nullable=True))


def downgrade():
    if _has_column('users', 'onboarding_intents'):
        op.drop_column('users', 'onboarding_intents')
