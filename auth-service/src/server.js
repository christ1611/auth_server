// apps/auth-service/src/server.js
// Standalone authentication service — handles login, registration,
// password reset, phone verification, and avatar management.
//
// Other services (BookTox backend, future apps) validate the JWTs this
// service issues using the shared JWT_SECRET.  They do NOT need to mount
// any auth routes themselves.
//
// Port:  AUTH_PORT env var  (default 5801)
// DB:    same PostgreSQL instance as backend (shared auth tables)
// CORS:  AUTH_CORS_ORIGIN env var (comma-separated) — set to your frontend origin(s)

require('./loadEnv');
const express = require('express');
const cors    = require('cors');
const app     = express();
const { sequelize } = require('./db');
const authRoutes = require('./routes/auth');
const path = require('path');

const allowedOrigins = (process.env.AUTH_CORS_ORIGIN || process.env.CORS_ORIGIN || '')
    .split(',').map(s => s.trim()).filter(Boolean);

const corsOptions = {
    origin: allowedOrigins.length
        ? (origin, cb) => {
            if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
            cb(new Error(`CORS: origin ${origin} not allowed`));
        }
        : true,
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
};

app.use(cors(corsOptions));
// Handle preflight for all routes
app.options(/.*/, cors(corsOptions));
app.use(express.json());

// Serve uploaded avatars (shared upload dir with backend)
const uploadRoot = process.env.UPLOAD_DIR || path.resolve(__dirname, '../../../uploads');
app.use('/uploads', express.static(uploadRoot));

app.get('/health', (_req, res) =>
    res.json({ ok: true, service: 'auth-service', env: process.env.NODE_ENV || 'dev' })
);

app.get('/health/db', async (_req, res) => {
    try { await sequelize.authenticate(); res.json({ ok: true, db: 'connected' }); }
    catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.use('/api', authRoutes);
app.use('/auth', authRoutes);

// Test UI — served only for convenience; remove in production if desired
const publicDir = path.resolve(__dirname, '../public');
app.use(express.static(publicDir));
app.get('/', (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));

const port = Number(process.env.AUTH_PORT || 5801);
app.listen(port, () => console.log(`[auth-service] listening on http://localhost:${port}`));
