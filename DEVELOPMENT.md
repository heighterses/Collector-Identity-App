# Development Guide

## Quick Start

1. **Clone and Setup**
   ```bash
   git clone <your-repo-url>
   cd collector-identity
   python setup.py
   ```

2. **Start Development Servers**
   ```bash
   # Terminal 1: Start MinIO
   docker-compose up minio -d
   
   # Terminal 2: Start Flask Backend
   cd backend-flask
   python run.py
   
   # Terminal 3: Start React Frontend
   cd frontend
   npm run dev
   ```

3. **Access Application**
   - Frontend: http://localhost:3000
   - Backend API: http://localhost:3001 (liveness: `/health`, readiness: `/health/ready`)
   - MinIO Console: http://localhost:9003 (S3 API: http://localhost:9002)

## Project Structure

```
collector-identity/
├── backend-flask/           # Flask API backend
│   ├── app/                # Application modules
│   │   ├── models/         # Database models
│   │   ├── routes/         # API endpoints
│   │   ├── services/       # Business logic
│   │   └── middleware/     # Auth middleware
│   ├── config.py          # Configuration
│   ├── run.py             # Application entry point
│   └── requirements.txt   # Python dependencies
├── frontend/               # React frontend
│   ├── src/               # Source code
│   │   ├── components/    # Reusable components
│   │   ├── pages/         # Page components
│   │   └── styles.css     # Global styles
│   ├── package.json       # Node.js dependencies
│   └── vite.config.js     # Vite configuration
├── docker-compose.yml      # Docker services
└── setup.py               # Quick setup script
```

## Development Workflow

### Backend Development
- Flask app with auto-reload enabled
- SQLite database (created automatically)
- API endpoints under `/api/`
- Logs in `backend-flask/logs/`

### Frontend Development
- React with Vite (fast HMR)
- Proxy setup for API calls
- Minimal design system
- Mobile-responsive layout

### Database Changes
- Models in `backend-flask/app/models/`
- Migrations handled by Flask-Migrate
- Reset database: delete `instance/dev.db` and restart

### Adding New Features
1. Backend: Add routes in `app/routes/`
2. Frontend: Add components in `src/components/` or `src/pages/`
3. Update API calls in `src/api.js`

## Environment Variables

Copy `env.example` (at repo root) to `backend-flask/.env` and update:
- `JWT_SECRET`: Replace placeholder with a strong secret
- `S3_*`: MinIO/S3 configuration (`http://localhost:9002` locally, `http://minio:9000` in Docker)
- `DATABASE_URL`: Database connection (default `sqlite:///dev.db`)
- `FRONTEND_URL`: Frontend origin for CORS (`http://localhost:3000`)
- `AI_PROVIDER`: `ollama` (default, using `OLLAMA_MODEL=gemma3:4b` and `OLLAMA_VISION_MODEL=gemma3:4b`) or `openai` (`OPENAI_API_KEY`)

## Testing

```bash
# Backend unit & integration tests
cd backend-flask
python -m pytest -v

# Frontend production build check
cd frontend
npm run build
```

## Deployment

### Docker
```bash
docker-compose up -d
```

### Manual
1. Set environment variables
2. Install dependencies
3. Initialize database
4. Build frontend: `npm run build`
5. Start services

## Troubleshooting

### Port Conflicts
- Frontend runs on port 3000 (auto-selects next available port if busy)
- Backend uses port 3001 (configurable via `PORT`)
- MinIO uses host ports 9002 (S3 API) and 9003 (Console) via `docker-compose.yml`

### Database Issues
- Delete `backend-flask/instance/dev.db` to reset
- Check logs in `backend-flask/logs/`

### File Upload & Offline Storage Issues
- Flask starts cleanly even when MinIO or Ollama are stopped; check `GET /health/ready` for dependency status
- Ensure MinIO is running (`docker-compose up minio -d`) for image uploads and fetches (otherwise `/api/auth/avatar` and `/api/images/*` return `503`)
- Check `S3_*` configuration in `backend-flask/.env`