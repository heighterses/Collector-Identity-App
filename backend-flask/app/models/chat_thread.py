from app import db
from datetime import datetime
import uuid


class ChatThread(db.Model):
    """
    Represents a distinct general (identity-level) chat conversation thread so
    users can maintain multiple independent general conversations alongside
    per-artwork threads.
    """
    __tablename__ = 'chat_threads'

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(db.String(36), db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    artwork_id = db.Column(db.String(36), db.ForeignKey('artworks.id', ondelete='CASCADE'), nullable=True)
    title = db.Column(db.String(160), default='New conversation', nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    messages = db.relationship(
        'ChatMessage',
        backref='thread',
        lazy=True,
        cascade='all, delete-orphan',
        order_by='ChatMessage.created_at'
    )

    def to_dict(self):
        return {
            'id': self.id,
            'thread_id': self.id,
            'user_id': self.user_id,
            'artwork_id': self.artwork_id,
            'title': self.title,
            'is_identity': self.artwork_id is None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None,
        }

    def __repr__(self):
        return f'<ChatThread {self.id} {self.title!r}>'
