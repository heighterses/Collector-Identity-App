"""M2-04 add edit_events table

Revision ID: b1c2d3e4f5a6
Revises: a42b70029408
Create Date: 2026-04-21 03:10:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'b1c2d3e4f5a6'
down_revision = 'a42b70029408'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('edit_events',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('user_id', sa.String(length=36), nullable=True),
        sa.Column('trait_label', sa.String(length=255), nullable=True),
        sa.Column('action', sa.String(length=50), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_edit_events_user_id', 'edit_events', ['user_id'])


def downgrade():
    op.drop_index('ix_edit_events_user_id', table_name='edit_events')
    op.drop_table('edit_events')
