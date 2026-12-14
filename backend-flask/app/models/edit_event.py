from app import db
import uuid
from datetime import datetime

class EditEvent(db.Model):
    __tablename__ = "edit_events"

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(db.String(36))
    trait_label = db.Column(db.String(255))
    action = db.Column(db.String(50))  # confirm / reject / refine / update_value / update_label
    note = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'user_id': self.user_id,
            'trait_label': self.trait_label,
            'action': self.action,
            'note': self.note,
            'created_at': self.created_at.isoformat() + 'Z' if self.created_at else None,
        }