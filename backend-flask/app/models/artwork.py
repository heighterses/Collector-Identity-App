from app import db
from datetime import datetime
import uuid

class Artwork(db.Model):
    __tablename__ = 'artworks'
    
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(db.String(36), db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    title = db.Column(db.String(255), nullable=False)
    description = db.Column(db.Text, nullable=True)
    artwork_type = db.Column(db.String(20), nullable=False, default='image')  # 'image' or 'text'
    image_url = db.Column(db.String(500), nullable=True)
    s3_object_key = db.Column(db.String(500), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)
    
    # Optional additional artwork details (Feature #23)
    artist = db.Column(db.String(255), nullable=True)
    year = db.Column(db.String(50), nullable=True)
    where_encountered = db.Column(db.String(255), nullable=True)
    relationship = db.Column(db.String(20), nullable=True)  # 'created', 'collected', 'discovered', or None

    # Processing status: 'processing' while reflection is being generated, 'completed' when done
    status = db.Column(db.String(20), default='completed', nullable=False)
    
    # Relationships
    reflection = db.relationship('Reflection', backref='artwork', uselist=False, cascade='all, delete-orphan')
    identity_template = db.relationship('IdentityTemplate', backref='artwork', uselist=False, cascade='all, delete-orphan')
    
    def to_dict(self, include_user=False):
        data = {
            'id': self.id,
            'title': self.title,
            'description': self.description,
            'artwork_type': self.artwork_type,
            'image_url': self.image_url,
            'artist': self.artist,
            'year': self.year,
            'where_encountered': self.where_encountered,
            'relationship': self.relationship,
            'reflection_headline': self.reflection.headline if self.reflection else None,
            'status': self.status,
            'created_at': self.created_at.isoformat() if self.created_at else None
        }
        
        if include_user and self.user:
            data['user'] = {
                'id': self.user.id,
                'name': self.user.name,
                'email': self.user.email
            }
            
        return data
    
    def __repr__(self):
        return f'<Artwork {self.title}>'