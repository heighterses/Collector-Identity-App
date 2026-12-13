"""Add optional additional artwork details columns (artist, year, where_encountered, relationship)

Revision ID: a8b9c0d1e2f3
Revises: 7448604c1a90
Create Date: 2026-12-13 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'a8b9c0d1e2f3'
down_revision = '7448604c1a90'
branch_labels = None
depends_on = None


def _column_exists(table, column):
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if table not in inspector.get_table_names():
        return False
    return column in [c['name'] for c in inspector.get_columns(table)]


def upgrade():
    columns = [
        ('artist', sa.Column('artist', sa.String(length=255), nullable=True)),
        ('year', sa.Column('year', sa.String(length=50), nullable=True)),
        ('where_encountered', sa.Column('where_encountered', sa.String(length=255), nullable=True)),
        ('relationship', sa.Column('relationship', sa.String(length=20), nullable=True)),
    ]
    for col_name, col_def in columns:
        if not _column_exists('artworks', col_name):
            op.add_column('artworks', col_def)


def downgrade():
    for col_name in ('relationship', 'where_encountered', 'year', 'artist'):
        if _column_exists('artworks', col_name):
            op.drop_column('artworks', col_name)
