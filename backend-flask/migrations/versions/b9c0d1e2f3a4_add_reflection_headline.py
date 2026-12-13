"""Add nullable reflection headline column to reflections table

Revision ID: b9c0d1e2f3a4
Revises: a8b9c0d1e2f3
Create Date: 2026-12-13 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'b9c0d1e2f3a4'
down_revision = 'a8b9c0d1e2f3'
branch_labels = None
depends_on = None


def _column_exists(table, column):
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if table not in inspector.get_table_names():
        return False
    return column in [c['name'] for c in inspector.get_columns(table)]


def upgrade():
    if not _column_exists('reflections', 'headline'):
        op.add_column('reflections', sa.Column('headline', sa.String(length=255), nullable=True))


def downgrade():
    if _column_exists('reflections', 'headline'):
        op.drop_column('reflections', 'headline')
