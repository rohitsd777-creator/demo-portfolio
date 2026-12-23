/**
 * Simple zero-dependency Node.js backend for Rohit SD's Portfolio.
 *
 * Storage Modes:
 *   - Cloud (Supabase): Automatically used when SUPABASE_URL and
 *     SUPABASE_SERVICE_ROLE_KEY are set. Edits persist permanently in
 *     Supabase Postgres & uploaded images go to Supabase Storage.
 *   - Local (JSON):     Default when running locally without Supabase env vars.
 *     Saves to data/portfolio.json, syncs data.js, and stores images in uploads/.
 *
 * Run:
 *   node server.js
 *   (or: npm start)
 *
 * URLs:
 *   Portfolio:    http://127.0.0.1:3000/
 *   Admin Editor: http://127.0.0.1:3000/admin.html
 *   API:          http://127.0.0.1:3000/api/portfolio
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = __dirname;

// Load optional .env file for local development (never overrides existing env vars)
function loadDotEnv() {
    const envPath = path.join(ROOT_DIR, '.env');
    if (!fs.existsSync(envPath)) return;
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const key = line.slice(0, eq).trim();
        let val = line.slice(eq + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1);
        }
        if (!(key in process.env)) {
            process.env[key] = val;
        }
    }
}

loadDotEnv();

const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');
const DATA_JSON_PATH = path.join(DATA_DIR, 'portfolio.json');
const BACKUP_JSON_PATH = path.join(DATA_DIR, 'portfolio.bak.json');
const DATA_JS_PATH = path.join(ROOT_DIR, 'data.js');

const IS_CLOUD_PORT = Boolean(process.env.PORT);
const HOST = process.env.HOST || (IS_CLOUD_PORT ? '0.0.0.0' : '127.0.0.1');
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const SUPABASE_BUCKET = process.env.SUPABASE_BUCKET || 'portfolio-media';
const SUPABASE_TABLE = process.env.SUPABASE_TABLE || 'portfolio_data';
const SUPABASE_ROW_ID = process.env.SUPABASE_ROW_ID || 'main';
const USE_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);

const MAX_BODY_BYTES = 12 * 1024 * 1024; // 12 MB
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB decoded

const REQUIRED_SECTIONS = [
    'meta', 'brand', 'nav', 'profile', 'agent', 'stats',
    'about', 'experience', 'projects', 'certificates',
    'aiDev', 'skills', 'contact', 'footer'
];

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.pdf': 'application/pdf',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2'
};

const IMAGE_CONTENT_TYPES = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif'
};

const BLOCKED_EXACT = new Set([
    'settings.json',
    'server.js',
    'package.json',
    'package-lock.json',
    'claude.md',
    'render.yaml'
]);

const BLOCKED_PREFIXES = ['.git', 'data', 'node_modules', 'supabase'];

function ensureLocalDirs() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });

    if (!fs.existsSync(DATA_JSON_PATH) && fs.existsSync(DATA_JS_PATH)) {
        const vm = require('vm');
        const sandbox = { window: {} };
        vm.runInNewContext(fs.readFileSync(DATA_JS_PATH, 'utf8'), sandbox);
        if (sandbox.window.PORTFOLIO_DATA) {
            fs.writeFileSync(DATA_JSON_PATH, JSON.stringify(sandbox.window.PORTFOLIO_DATA, null, 2) + '\n', 'utf8');
        }
    }
}

function sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
    });
    res.end(body);
}

function readJsonBody(req) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];

        req.on('data', chunk => {
            size += chunk.length;
            if (size > MAX_BODY_BYTES) {
                reject(Object.assign(new Error('Request payload too large'), { statusCode: 413 }));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });

        req.on('end', () => {
            try {
                const text = Buffer.concat(chunks).toString('utf8');
                resolve(JSON.parse(text));
            } catch {
                reject(Object.assign(new Error('Invalid JSON body'), { statusCode: 400 }));
            }
        });

        req.on('error', reject);
    });
}

function isAuthorized(req) {
    if (!ADMIN_PASSWORD) {
        return HOST !== '0.0.0.0';
    }

    const header = req.headers['authorization'] || '';
    const custom = req.headers['x-admin-password'] || '';
    let candidate = '';

    if (typeof custom === 'string' && custom) {
        candidate = custom;
    } else if (header.startsWith('Bearer ')) {
        candidate = header.slice(7);
    } else if (header.startsWith('Basic ')) {
        const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
        const idx = decoded.indexOf(':');
        candidate = idx >= 0 ? decoded.slice(idx + 1) : decoded;
    }

    const a = Buffer.from(candidate);
    const b = Buffer.from(ADMIN_PASSWORD);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

function checkWriteAccess(req, res) {
    if (!ADMIN_PASSWORD && HOST === '0.0.0.0') {
        sendJson(res, 503, {
            error: 'ADMIN_PASSWORD must be configured before saving changes on a publicly bound server.'
        });
        return false;
    }
    if (!isAuthorized(req)) {
        res.setHeader('WWW-Authenticate', 'Basic realm="Portfolio Admin"');
        sendJson(res, 401, { error: 'Unauthorized' });
        return false;
    }
    return true;
}

function validatePortfolioData(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return 'Portfolio data must be a JSON object.';
    }
    const missing = REQUIRED_SECTIONS.filter(key => !(key in payload));
    if (missing.length > 0) {
        return `Missing required sections: ${missing.join(', ')}`;
    }
    if (!Array.isArray(payload.projects?.items)) return 'projects.items must be an array.';
    if (!Array.isArray(payload.certificates?.items)) return 'certificates.items must be an array.';
    if (!Array.isArray(payload.skills?.groups)) return 'skills.groups must be an array.';
    if (!Array.isArray(payload.experience?.items)) return 'experience.items must be an array.';
    if (!Array.isArray(payload.about?.education)) return 'about.education must be an array.';
    return null;
}

// -------------------------------------------------------------------------
// Local JSON Storage Helpers
// -------------------------------------------------------------------------
function readLocalPortfolio() {
    const raw = fs.readFileSync(DATA_JSON_PATH, 'utf8');
    return JSON.parse(raw);
}

function getLocalUpdatedAt() {
    try {
        return fs.statSync(DATA_JSON_PATH).mtime.toISOString();
    } catch {
        return null;
    }
}

function saveLocalPortfolio(payload) {
    if (fs.existsSync(DATA_JSON_PATH)) {
        fs.copyFileSync(DATA_JSON_PATH, BACKUP_JSON_PATH);
    }

    const tmpJson = DATA_JSON_PATH + '.tmp';
    const jsonText = JSON.stringify(payload, null, 2) + '\n';
    fs.writeFileSync(tmpJson, jsonText, 'utf8');
    fs.renameSync(tmpJson, DATA_JSON_PATH);

    const jsHeader = [
        '/**',
        ' * Portfolio Data Configuration',
        ' * Automatically synced by server.js whenever changes are saved via /admin.html.',
        ' * Also used as fallback when opening index.html directly without the backend.',
        ' */',
        'window.PORTFOLIO_DATA = '
    ].join('\n');
    const tmpJs = DATA_JS_PATH + '.tmp';
    fs.writeFileSync(tmpJs, jsHeader + jsonText.trimEnd() + ';\n', 'utf8');
    fs.renameSync(tmpJs, DATA_JS_PATH);

    return getLocalUpdatedAt();
}

// -------------------------------------------------------------------------
// Supabase Storage Helpers (zero external dependencies — built-in fetch)
// -------------------------------------------------------------------------
function supabaseHeaders(extra = {}) {
    const headers = {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        ...extra
    };
    // New sb_secret_... keys are not JWTs and must only use the apikey header;
    // legacy service_role JWT keys also expect Authorization: Bearer.
    if (!SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_secret_')) {
        headers.Authorization = `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`;
    }
    return headers;
}

async function fetchSupabaseRow() {
    const url = `${SUPABASE_URL}/rest/v1/${encodeURIComponent(SUPABASE_TABLE)}?id=eq.${encodeURIComponent(SUPABASE_ROW_ID)}&select=data,updated_at`;
    const res = await fetch(url, { headers: supabaseHeaders() });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Supabase read failed (${res.status}): ${text}`);
    }
    const rows = await res.json();
    return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function upsertSupabaseRow(payload) {
    const updatedAt = new Date().toISOString();
    const url = `${SUPABASE_URL}/rest/v1/${encodeURIComponent(SUPABASE_TABLE)}?on_conflict=id`;
    const res = await fetch(url, {
        method: 'POST',
        headers: supabaseHeaders({
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=representation'
        }),
        body: JSON.stringify([{
            id: SUPABASE_ROW_ID,
            data: payload,
            updated_at: updatedAt
        }])
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Supabase save failed (${res.status}): ${text}`);
    }
    const rows = await res.json().catch(() => []);
    return (Array.isArray(rows) && rows[0]?.updated_at) || updatedAt;
}

async function uploadToSupabaseStorage(savedName, buffer, contentType) {
    const encodedPath = encodeURIComponent(savedName);
    const url = `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(SUPABASE_BUCKET)}/${encodedPath}`;
    const res = await fetch(url, {
        method: 'POST',
        headers: supabaseHeaders({
            'Content-Type': contentType,
            'x-upsert': 'true'
        }),
        body: buffer
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Supabase Storage upload failed (${res.status}): ${text}`);
    }
    return `${SUPABASE_URL}/storage/v1/object/public/${encodeURIComponent(SUPABASE_BUCKET)}/${encodedPath}`;
}

async function getPortfolioWithMeta() {
    if (USE_SUPABASE) {
        let row = await fetchSupabaseRow();
        if (!row && fs.existsSync(DATA_JSON_PATH)) {
            // Auto-seed Supabase on first run from the repo's initial portfolio.json
            const seed = readLocalPortfolio();
            const updatedAt = await upsertSupabaseRow(seed);
            row = { data: seed, updated_at: updatedAt };
        }
        if (!row) {
            throw new Error('Supabase portfolio row is empty and no local seed file was found.');
        }
        return { data: row.data, updatedAt: row.updated_at || null };
    }
    return { data: readLocalPortfolio(), updatedAt: getLocalUpdatedAt() };
}

async function savePortfolio(payload) {
    if (USE_SUPABASE) {
        return upsertSupabaseRow(payload);
    }
    return saveLocalPortfolio(payload);
}

// -------------------------------------------------------------------------
// Utilities & Static File Server
// -------------------------------------------------------------------------
function sanitizeBaseName(filename) {
    const ext = path.extname(filename).toLowerCase();
    const base = path.basename(filename, ext)
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'image';
    return { base, ext };
}

function isBlockedRelativePath(relPosix) {
    const parts = relPosix.split('/').filter(Boolean);
    if (parts.length === 0) return false;
    if (parts.some(p => p.startsWith('.'))) return true;
    const first = parts[0].toLowerCase();
    if (BLOCKED_PREFIXES.includes(first)) return true;
    if (parts.length === 1 && BLOCKED_EXACT.has(first)) return true;
    return false;
}

function serveStaticFile(req, res, pathname) {
    let decoded;
    try {
        decoded = decodeURIComponent(pathname);
    } catch {
        res.writeHead(400);
        res.end('Bad Request');
        return;
    }

    if (decoded === '/') decoded = '/index.html';

    const rel = decoded.replace(/^\/+/, '');
    const resolved = path.resolve(ROOT_DIR, rel);

    if (!resolved.startsWith(ROOT_DIR + path.sep) && resolved !== ROOT_DIR) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
    }

    const relPosix = path.relative(ROOT_DIR, resolved).split(path.sep).join('/');
    if (isBlockedRelativePath(relPosix)) {
        res.writeHead(404);
        res.end('Not Found');
        return;
    }

    fs.stat(resolved, (err, stat) => {
        if (err || !stat.isFile()) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Not Found');
            return;
        }

        const ext = path.extname(resolved).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const isCodeOrHtml = ext === '.html' || ext === '.js' || ext === '.css' || ext === '.json';

        res.writeHead(200, {
            'Content-Type': contentType,
            'Cache-Control': isCodeOrHtml ? 'no-cache' : 'public, max-age=3600',
            'X-Content-Type-Options': 'nosniff'
        });

        if (req.method === 'HEAD') {
            res.end();
            return;
        }

        fs.createReadStream(resolved).pipe(res);
    });
}

// -------------------------------------------------------------------------
// API Router
// -------------------------------------------------------------------------
async function handleApi(req, res, pathname) {
    if (pathname === '/api/health' && req.method === 'GET') {
        try {
            let updatedAt = null;
            if (USE_SUPABASE) {
                const row = await fetchSupabaseRow();
                updatedAt = row?.updated_at || null;
            } else {
                updatedAt = getLocalUpdatedAt();
            }
            return sendJson(res, 200, {
                status: 'ok',
                mode: 'backend',
                storage: USE_SUPABASE ? 'supabase' : 'local',
                authRequired: Boolean(ADMIN_PASSWORD),
                updatedAt
            });
        } catch (err) {
            return sendJson(res, 500, {
                status: 'error',
                storage: USE_SUPABASE ? 'supabase' : 'local',
                error: err.message
            });
        }
    }

    if (pathname === '/api/portfolio' && req.method === 'GET') {
        try {
            const { data } = await getPortfolioWithMeta();
            return sendJson(res, 200, data);
        } catch (err) {
            return sendJson(res, 500, { error: 'Failed to read portfolio data.', details: err.message });
        }
    }

    if (pathname === '/api/portfolio' && req.method === 'PUT') {
        if (!checkWriteAccess(req, res)) return;
        try {
            const payload = await readJsonBody(req);
            const validationError = validatePortfolioData(payload);
            if (validationError) {
                return sendJson(res, 400, { error: validationError });
            }
            const updatedAt = await savePortfolio(payload);
            return sendJson(res, 200, {
                ok: true,
                storage: USE_SUPABASE ? 'supabase' : 'local',
                updatedAt,
                message: USE_SUPABASE
                    ? 'Changes saved to Supabase database.'
                    : 'Changes saved to backend.'
            });
        } catch (err) {
            return sendJson(res, err.statusCode || 500, { error: err.message || 'Failed to save portfolio data.' });
        }
    }

    if (pathname === '/api/upload' && req.method === 'POST') {
        if (!checkWriteAccess(req, res)) return;
        try {
            const body = await readJsonBody(req);
            const { filename, contentBase64 } = body || {};
            if (typeof filename !== 'string' || typeof contentBase64 !== 'string' || !contentBase64) {
                return sendJson(res, 400, { error: 'filename and contentBase64 are required.' });
            }

            const { base, ext } = sanitizeBaseName(filename);
            const contentType = IMAGE_CONTENT_TYPES[ext];
            if (!contentType) {
                return sendJson(res, 400, { error: 'Only PNG, JPG, JPEG, WEBP, and GIF images are allowed.' });
            }

            const stripped = contentBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
            const buffer = Buffer.from(stripped, 'base64');
            if (buffer.length === 0) {
                return sendJson(res, 400, { error: 'Empty image data.' });
            }
            if (buffer.length > MAX_UPLOAD_BYTES) {
                return sendJson(res, 413, { error: 'Image must be 8 MB or smaller.' });
            }

            const savedName = `${Date.now()}-${base}${ext}`;
            if (USE_SUPABASE) {
                const publicUrl = await uploadToSupabaseStorage(savedName, buffer, contentType);
                return sendJson(res, 201, { ok: true, storage: 'supabase', path: publicUrl });
            }

            const targetPath = path.join(UPLOADS_DIR, savedName);
            fs.writeFileSync(targetPath, buffer);
            return sendJson(res, 201, { ok: true, storage: 'local', path: `uploads/${savedName}` });
        } catch (err) {
            return sendJson(res, err.statusCode || 500, { error: err.message || 'Upload failed.' });
        }
    }

    return sendJson(res, 404, { error: 'API endpoint not found' });
}

ensureLocalDirs();

const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    if (pathname.startsWith('/api/')) {
        handleApi(req, res, pathname);
        return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
    }

    serveStaticFile(req, res, pathname);
});

server.listen(PORT, HOST, () => {
    console.log('');
    console.log('  Portfolio Backend Running');
    console.log(`  - Live Site:    http://${HOST}:${PORT}/`);
    console.log(`  - Admin Editor: http://${HOST}:${PORT}/admin.html`);
    console.log(`  - Data API:     http://${HOST}:${PORT}/api/portfolio`);
    console.log(`  - Storage:      ${USE_SUPABASE ? `Supabase (${SUPABASE_TABLE} + bucket "${SUPABASE_BUCKET}")` : 'Local JSON (data/portfolio.json + data.js)'}`);
    if (ADMIN_PASSWORD) {
        console.log('  - Auth:         ADMIN_PASSWORD enabled for writes');
    } else if (HOST === '0.0.0.0') {
        console.log('  - WARNING:      ADMIN_PASSWORD is NOT set; write endpoints are locked until you set it.');
    } else {
        console.log('  - Auth:         Local-only mode (bound to 127.0.0.1)');
    }
    console.log('');
});
