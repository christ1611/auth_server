// apps/auth-service/src/routes/auth.js
const express = require('express');
const argon2 = require('argon2');
const { ensureDefaultUserRole } = require('../lib/roles');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const { uploadImage, publicUrl, uploadRoot } = require('../services/uploads');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { sequelize, User, Session, VerificationSession, IdentityVerification } = require('../../models');
const requireAuth = require('../middlewares/requireAuth');
const {
    signAccessToken,
    generateRefreshToken,
    hashToken,
    addDaysUTC,
} = require('../lib/tokens');

const router = express.Router();

const AVATAR_PICK_TTL_MS = 10 * 60 * 1000;
const avatarPickSessions = new Map();

function newCallbackId() {
    return (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));
}

// e.g. birth_day = "19900101" → age in years
function calcAge(birth_day) {
    if (!birth_day || birth_day.length < 8) return null;
    const y = parseInt(birth_day.slice(0, 4), 10);
    const m = parseInt(birth_day.slice(4, 6), 10) - 1;
    const d = parseInt(birth_day.slice(6, 8), 10);
    if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
    const today = new Date();
    let age = today.getFullYear() - y;
    if (today.getMonth() < m || (today.getMonth() === m && today.getDate() < d)) age--;
    return age;
}

const RESERVED = new Set(['admin', 'administrator', '운영자', '관리자', 'moderator']);
const normalize = s => String(s || '').trim();
const isValidNickname = (n) => /^[가-힣A-Za-z0-9_-]{2,20}$/.test(n);
const normalizeUsername = (u) => normalize(u).toLowerCase();
const isValidUsername = (u) => /^[A-Za-z0-9]{1,10}$/.test(u);

function normalizePhoneE164KR(input) {
    const raw = String(input || '').trim();
    if (!raw) return '';
    if (raw.startsWith('+')) {
        const p = '+' + raw.replace(/[^0-9]/g, '');
        return /^\+\d{10,15}$/.test(p) ? p : '';
    }
    const digits = raw.replace(/[^0-9]/g, '');
    if (!/^0\d{9,10}$/.test(digits)) return '';
    const noLeading0 = digits.replace(/^0/, '');
    const e164 = `+82${noLeading0}`;
    return /^\+\d{10,15}$/.test(e164) ? e164 : '';
}

function maskUsername(username) {
    const u = String(username || '');
    if (!u) return '';
    if (u.length <= 2) return u[0] + '*';
    const keep = Math.min(4, Math.max(1, u.length - 4));
    const head = u.slice(0, keep);
    const tail = u.slice(-2);
    return head + '*'.repeat(Math.max(3, u.length - keep - 2)) + tail;
}

function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function makeNicknameCandidate() {
    const adj  = ['책', '독서', '북', '리더', '페이지', '문장', '서재', '작가', '낭독', '토크'];
    const noun = ['러', '러버', '덕후', '메이트', '친구', '모임', '산책', '기록', '여정', '클럽'];
    return `${adj[randInt(0, adj.length - 1)]}${noun[randInt(0, noun.length - 1)]}${randInt(10, 9999)}`;
}

async function generateUniqueNickname(User, sequelize, reservedSet) {
    for (let i = 0; i < 30; i++) {
        const cand = makeNicknameCandidate();
        if (!isValidNickname(cand)) continue;
        if (reservedSet.has(cand.toLowerCase())) continue;
        const dup = await User.findOne({
            where: sequelize.where(sequelize.fn('lower', sequelize.col('nickname')), cand.toLowerCase()),
            attributes: ['id'],
        });
        if (!dup) return cand;
    }
    return `북톡${crypto.randomUUID().replace(/-/g, '').slice(0, 6)}`.slice(0, 20);
}

function now14() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function addMinutes(date, minutes) {
    const d = new Date(date);
    d.setMinutes(d.getMinutes() + minutes);
    return d;
}

function sha256hex(v) {
    return crypto.createHash('sha256').update(String(v || ''), 'utf8').digest('hex');
}

function calcAge(birthDayYYYYMMDD) {
    const s = String(birthDayYYYYMMDD || '');
    if (!/^\d{8}$/.test(s)) return null;
    const y = Number(s.slice(0, 4)), m = Number(s.slice(4, 6)), d = Number(s.slice(6, 8));
    const today = new Date();
    let age = today.getFullYear() - y;
    const hadBirthday = (today.getMonth() + 1 > m) || (today.getMonth() + 1 === m && today.getDate() >= d);
    if (!hadBirthday) age -= 1;
    return age;
}

// ── Phone verification ────────────────────────────────────────────────────────

router.post('/phone/start', async (req, res) => {
    try {
        const KMC_GATEWAY_BASE = process.env.KMC_GATEWAY_BASE || 'http://127.0.0.1:9000';
        const return_url = String(req.body?.return_url || '');
        const sid = crypto.randomUUID();
        const session = await VerificationSession.create({
            session_id: sid, app_id: 'booktalk', state: 'STARTED',
            expires_at: addMinutes(new Date(), 10),
            return_url: return_url || null,
        });
        const certNum = session.session_id;
        const requestDate14 = now14();
        session.cert_num = certNum;
        session.request_date14 = requestDate14;
        await session.save();
        const r = await axios.post(`${KMC_GATEWAY_BASE}/v1/verifications/start`, {
            app_id: 'booktalk', session_id: session.session_id,
            cert_num: certNum, request_date14: requestDate14,
            return_url: return_url || null,
        });
        return res.json({ session_id: session.session_id, kmc: r.data });
    } catch (e) {
        console.error('[auth/phone/start]', e?.response?.data || e?.message || e);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

router.post('/phone/confirm', async (req, res) => {
    try {
        const KMC_GATEWAY_BASE = process.env.KMC_GATEWAY_BASE || 'http://127.0.0.1:9000';
        const session_id = String(req.body?.session_id || '');
        if (!session_id) return res.status(400).json({ error: 'REQUIRED', fields: ['session_id'] });

        const session = await VerificationSession.findByPk(session_id);
        if (!session) return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
        if (new Date(session.expires_at).getTime() < Date.now()) {
            return res.status(400).json({ error: 'SESSION_EXPIRED' });
        }

        if (session.state === 'VERIFIED') {
            const existing = await IdentityVerification.findOne({ where: { session_id } });
            if (existing && existing.phone_e164) {
                const proofSecret = process.env.KMC_PROOF_SECRET || process.env.JWT_SECRET;
                const verifiedAt = existing.verified_at ? new Date(existing.verified_at) : new Date();
                const phone_proof = jwt.sign(
                    { session_id, phone_e164: existing.phone_e164, verified_at: verifiedAt.toISOString() },
                    proofSecret, { expiresIn: '10m' }
                );
                return res.json({ ok: true, session_id, phone_e164: existing.phone_e164, gender: existing.gender || '', birth_day: existing.birth_day || '', phone_proof });
            }
        }

        const ex = await axios.post(`${KMC_GATEWAY_BASE}/v1/verifications/exchange`, { session_id });
        const result = ex.data?.result || ex.data;
        const phone_e164_raw = String(result.phone_e164 || '');
        const birth_day_raw  = String(result.birth_day || '');
        const gender         = String(result.gender || '');
        const phone_corp     = String(result.phone_corp || '');
        const phone_no_raw   = String(result.phone_no || '');


        if (!phone_e164_raw || !/^\+\d{10,15}$/.test(phone_e164_raw)) {
            return res.status(400).json({ error: 'INVALID_RESULT_FROM_GATEWAY' });
        }

        const phone_e164_hash = sha256hex(phone_e164_raw);
        const phone_no_hash   = phone_no_raw ? sha256hex(phone_no_raw) : null;
        const birth_day_hash  = birth_day_raw ? sha256hex(birth_day_raw) : '';
        const verifiedAt      = result.verified_at ? new Date(result.verified_at) : new Date();

        await sequelize.transaction(async (t) => {
            session.state = 'VERIFIED';
            session.verified_at = verifiedAt;
            await session.save({ transaction: t });

            const existing = await IdentityVerification.findOne({ where: { session_id: session.session_id }, transaction: t });
            const payload = {
                session_id: session.session_id, user_id: null, app_id: 'booktalk',
                status: 'SUCCESS', cert_num: session.cert_num, verified_at: verifiedAt,
                phone_no: phone_no_hash, phone_e164: phone_e164_hash, gender,
                birth_day: birth_day_hash, age_at_verification: calcAge(birth_day_raw), phone_corp,
                ci_hash: result.ci ? sha256hex(result.ci) : null,
                di_hash: result.di ? sha256hex(result.di) : null,
                fail_code: null,
            };
            if (existing) {
                await existing.update(payload, { transaction: t });
            } else {
                await IdentityVerification.create(payload, { transaction: t });
            }
        });

        const proofSecret = process.env.KMC_PROOF_SECRET || process.env.JWT_SECRET;
        const phone_proof = jwt.sign(
            { session_id, phone_e164: phone_e164_hash, verified_at: verifiedAt.toISOString() },
            proofSecret, { expiresIn: '10m' }
        );
        return res.json({ ok: true, session_id, phone_e164: phone_e164_hash, gender, birth_day: birth_day_hash, phone_proof });
    } catch (e) {
        const pgCode = e?.original?.code;
        if (pgCode === '23505') {
            try {
                const session_id = String(req.body?.session_id || '');
                const existing = await IdentityVerification.findOne({ where: { session_id } });
                if (existing && existing.phone_e164) {
                    const verifiedAt  = existing.verified_at ? new Date(existing.verified_at) : new Date();
                    const proofSecret = process.env.KMC_PROOF_SECRET || process.env.JWT_SECRET;
                    const phone_proof = jwt.sign(
                        { session_id, phone_e164: existing.phone_e164, verified_at: verifiedAt.toISOString() },
                        proofSecret, { expiresIn: '10m' }
                    );
                    return res.json({ ok: true, session_id, phone_e164: existing.phone_e164, gender: existing.gender || '', birth_day: existing.birth_day || '', phone_proof });
                }
            } catch {}
        }
        const detail = e?.response?.data || e?.errors?.map(x => x.message).join(', ') || e?.message || e;
        console.error('[auth/phone/confirm]', detail, 'pgCode:', e?.original?.code, 'sql:', e?.sql || '');
        return res.status(500).json({ error: 'SERVER_ERROR', detail: String(detail) });
    }
});

// ── Registration ──────────────────────────────────────────────────────────────

router.post('/register', async (req, res) => {
    try {
        const { username, password, name, nickname, phone_proof } = req.body || {};
        const agreements = req.body?.agreements || {};

        if (!username || !password || !phone_proof) {
            return res.status(400).json({ error: 'REQUIRED', fields: ['username', 'password', 'phone_proof'] });
        }
        if (!agreements?.terms_version || !agreements?.privacy_version) {
            return res.status(400).json({ error: 'AGREEMENTS_REQUIRED' });
        }

        let verifiedPhone = null;
        let proofPayload  = null;
        try {
            const proofSecret = process.env.KMC_PROOF_SECRET || process.env.JWT_SECRET;
            proofPayload  = jwt.verify(String(phone_proof), proofSecret);
            verifiedPhone = String(proofPayload.phone_e164 || '');
            if (!/^[0-9a-f]{64}$/.test(verifiedPhone) && !/^\+\d{10,15}$/.test(verifiedPhone)) throw new Error('bad phone');
        } catch {
            return res.status(400).json({ error: 'PHONE_VERIFICATION_REQUIRED' });
        }

        if (proofPayload?.session_id) {
            const vs = await VerificationSession.findByPk(String(proofPayload.session_id));
            if (!vs || vs.state !== 'VERIFIED') {
                return res.status(400).json({ error: 'PHONE_VERIFICATION_REQUIRED' });
            }
        }

        const nameFinal = normalize(name) || normalize(username);
        if (!nameFinal) return res.status(400).json({ error: 'REQUIRED', fields: ['name'] });

        let nick = normalize(nickname);
        if (!nick) nick = await generateUniqueNickname(User, sequelize, RESERVED);
        if (!isValidNickname(nick))             return res.status(400).json({ error: 'INVALID_NICKNAME', message: '2~20자, 한글/영문/숫자/_/- 만 허용' });
        if (RESERVED.has(nick.toLowerCase()))   return res.status(400).json({ error: 'RESERVED_NICKNAME' });

        const usernameNorm = normalizeUsername(username);
        if (!isValidUsername(usernameNorm))            return res.status(400).json({ error: 'INVALID_USERNAME', message: '아이디는 영문/숫자만, 최대 10자' });
        if (RESERVED.has(usernameNorm.toLowerCase()))  return res.status(400).json({ error: 'RESERVED_USERNAME' });

        const userDup = await User.findOne({ where: sequelize.where(sequelize.fn('lower', sequelize.col('username')), usernameNorm), attributes: ['id'] });
        if (userDup) return res.status(409).json({ error: 'USERNAME_TAKEN' });

        const phoneDup = await User.findOne({ where: { phone_e164: verifiedPhone }, attributes: ['id'] });
        if (phoneDup) return res.status(409).json({ error: 'PHONE_TAKEN' });

        let diHash = null;
        if (proofPayload?.session_id) {
            const iv = await IdentityVerification.findOne({ where: { session_id: String(proofPayload.session_id) }, attributes: ['di_hash'] });
            diHash = iv?.di_hash || null;
            if (diHash) {
                const diDup = await User.findOne({ where: { di_hash: diHash }, attributes: ['id'] });
                if (diDup) return res.status(409).json({ error: 'DI_TAKEN' });
            }
        }

        const nickDup = await User.findOne({ where: sequelize.where(sequelize.fn('lower', sequelize.col('nickname')), nick.toLowerCase()), attributes: ['id'] });
        if (nickDup) {
            if (!normalize(nickname)) nick = await generateUniqueNickname(User, sequelize, RESERVED);
            const nickDup2 = await User.findOne({ where: sequelize.where(sequelize.fn('lower', sequelize.col('nickname')), nick.toLowerCase()), attributes: ['id'] });
            if (nickDup2) return res.status(409).json({ error: 'NICKNAME_TAKEN' });
        }

        const password_hash = await argon2.hash(password, { type: argon2.argon2id });
        const user = await User.create({
            username: usernameNorm, email: null, password_hash, name: nameFinal, nickname: nick,
            di_hash: diHash, phone_e164: verifiedPhone, phone_verified_at: new Date(),
        });

        if (proofPayload?.session_id) {
            await sequelize.transaction(async (t) => {
                await VerificationSession.update({ state: 'CONSUMED', consumed_at: new Date() }, { where: { session_id: String(proofPayload.session_id) }, transaction: t });
                await IdentityVerification.update({ user_id: user.id }, { where: { session_id: String(proofPayload.session_id) }, transaction: t });
            });
        }

        // Sync user + assign default role in booktalk DB via backend internal API
        try {
            const backendBase = (process.env.BACKEND_BASE || 'http://api:5800').replace(/\/+$/, '');
            const headers = { 'x-internal-secret': process.env.JWT_SECRET };
            await axios.post(`${backendBase}/app/internal/sync-user`,
                {
                    id: user.id, email: user.email, username: user.username,
                    name: user.name, nickname: user.nickname, avatar_url: user.avatar_url,
                    phone_e164: user.phone_e164, di_hash: user.di_hash, status: user.status,
                },
                { headers, timeout: 5000 }
            );
            await axios.post(`${backendBase}/app/internal/assign-user-role`,
                { user_id: user.id, role_id: 4 },
                { headers, timeout: 5000 }
            );
        } catch (e) {
            console.warn('[register] backend sync failed (non-fatal):', e?.message);
        }

        try {
            await sequelize.query(
                `INSERT INTO user_consents (user_id, code, version, agreed_at, meta)
                 VALUES ($1,'terms',$2,NOW(),'{}'), ($1,'privacy',$3,NOW(),'{}')`,
                { bind: [user.id, String(agreements.terms_version), String(agreements.privacy_version)] }
            );
            if (!!agreements.marketing_sms) {
                await sequelize.query(`UPDATE users SET sms_opt_in = true, sms_opt_in_at = NOW() WHERE id = $1`, { bind: [user.id] });
            }
        } catch (e) {
            console.warn('[consent-save skipped]', e?.message);
        }

        return res.status(201).json({
            user: { id: user.id, username: user.username, name: user.name, nickname: user.nickname },
        });
    } catch (e) {
        const msg = String(e?.original?.detail || e?.message || '').toLowerCase();
        if (e?.name === 'SequelizeUniqueConstraintError' || e?.original?.code === '23505') {
            if (msg.includes('nickname'))   return res.status(409).json({ error: 'NICKNAME_TAKEN' });
            if (msg.includes('username'))   return res.status(409).json({ error: 'USERNAME_TAKEN' });
            if (msg.includes('phone_e164')) return res.status(409).json({ error: 'PHONE_TAKEN' });
            if (msg.includes('di_hash'))    return res.status(409).json({ error: 'DI_TAKEN' });
            if (msg.includes('email'))      return res.status(409).json({ error: 'EMAIL_TAKEN' });
            console.error('[register] unhandled unique constraint:', e?.original?.detail || e?.message);
            return res.status(409).json({ error: 'CONFLICT', detail: e?.original?.detail || '' });
        }
        console.error(e);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

// ── Login / Session ───────────────────────────────────────────────────────────

router.post('/login', async (req, res) => {
    try {
        const { identifier, username, email, password, app_id } = req.body || {};
        const id = String(identifier || username || email || '').trim();
        if (!id || !password) return res.status(400).json({ error: 'REQUIRED' });
        if (!app_id || !String(app_id).trim()) return res.status(400).json({ error: 'REQUIRED', fields: ['app_id'] });

        const isEmail = id.includes('@');
        const keyNorm = id.toLowerCase();
        const user = await User.findOne({
            where: isEmail
                ? sequelize.where(sequelize.fn('lower', sequelize.col('email')), keyNorm)
                : sequelize.where(sequelize.fn('lower', sequelize.col('username')), keyNorm),
        });
        if (!user || !user.password_hash) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
        if (user.status === 'SUSPENDED')  return res.status(403).json({ error: 'SUSPENDED' });
        if (user.status === 'DELETED')    return res.status(403).json({ error: 'ACCOUNT HAS BEEN DELETED' });

        const ok = await argon2.verify(user.password_hash, password);
        if (!ok) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });

        // TODO: roles/user_roles tables not yet in inno_auth — commented temporarily
        // await ensureDefaultUserRole(sequelize, user.id);

        const access_token      = signAccessToken(user);
        const refresh_token     = generateRefreshToken();
        const refresh_token_hash = hashToken(refresh_token);
        const ttlDays           = Number(process.env.REFRESH_TTL_DAYS || 30);
        const expires_at        = addDaysUTC(new Date(), ttlDays);

        try {
            await Session.create({
                user_id: user.id,
                app_id: String(app_id).trim(),
                device_id: req.header('x-device-id') || null,
                refresh_token_hash,
                expires_at,
            });
        } catch (e) {
            console.error('[auth/login] Session.create failed:', e?.original?.message || e?.message || e);
            return res.status(500).json({ error: 'SERVER_ERROR' });
        }

        return res.json({
            access_token, refresh_token,
            user: { id: user.id, username: user.username, name: user.name, nickname: user.nickname },
        });
    } catch (e) {
        console.error(e);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

router.post('/refresh', async (req, res) => {
    try {
        const token = req.body?.refresh_token || req.header('x-refresh-token');
        if (!token) return res.status(400).json({ error: 'NO_REFRESH_TOKEN' });

        const h = hashToken(token);
        const session = await Session.findOne({ where: { refresh_token_hash: h } });
        if (!session)              return res.status(401).json({ error: 'INVALID_REFRESH' });
        if (session.revoked_at)    return res.status(401).json({ error: 'REVOKED' });
        if (new Date(session.expires_at).getTime() < Date.now()) return res.status(401).json({ error: 'EXPIRED' });

        const user = await User.findByPk(session.user_id);
        if (!user || user.status === 'SUSPENDED') return res.status(401).json({ error: 'USER_INVALID' });

        const new_refresh = generateRefreshToken();
        const new_hash    = hashToken(new_refresh);
        const ttlDays     = Number(process.env.REFRESH_TTL_DAYS || 30);
        session.refresh_token_hash = new_hash;
        session.expires_at = addDaysUTC(new Date(), ttlDays);
        await session.save();

        const access_token = signAccessToken(user);
        return res.json({ access_token, refresh_token: new_refresh });
    } catch (e) {
        console.error(e);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

router.post('/logout', async (req, res) => {
    try {
        const token = req.body?.refresh_token || req.header('x-refresh-token');
        if (!token) return res.status(400).json({ error: 'NO_REFRESH_TOKEN' });
        const h = hashToken(token);
        const session = await Session.findOne({ where: { refresh_token_hash: h } });
        if (session && !session.revoked_at) { session.revoked_at = new Date(); await session.save(); }
        return res.json({ ok: true });
    } catch (e) {
        console.error(e);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

// ── Availability checks ───────────────────────────────────────────────────────

router.get('/username/available', async (req, res) => {
    const u = normalizeUsername(String(req.query.username || ''));
    if (!isValidUsername(u) || RESERVED.has(u)) return res.json({ ok: true, available: false });
    const dup = await User.findOne({ where: sequelize.where(sequelize.fn('lower', sequelize.col('username')), u), attributes: ['id'] });
    return res.json({ ok: true, available: !dup });
});

router.get('/nickname/available', async (req, res) => {
    const nick = normalize(String(req.query.nickname || ''));
    if (!isValidNickname(nick) || RESERVED.has(nick.toLowerCase())) return res.json({ ok: true, available: false });
    const dup = await User.findOne({ where: sequelize.where(sequelize.fn('lower', sequelize.col('nickname')), nick.toLowerCase()), attributes: ['id'] });
    return res.json({ ok: true, available: !dup });
});

router.get('/email/available', async (req, res) => {
    const raw = String(req.query.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return res.json({ ok: true, available: false });
    const dup = await User.findOne({ where: sequelize.where(sequelize.fn('lower', sequelize.col('email')), raw), attributes: ['id'] });
    return res.json({ ok: true, available: !dup });
});

// ── Account recovery ──────────────────────────────────────────────────────────

router.post('/find/username', async (req, res) => {
    try {
        const phone = String(req.body?.phone || '');
        const phone_e164_raw = normalizePhoneE164KR(phone);
        if (!phone_e164_raw) return res.status(400).json({ error: 'INVALID_PHONE' });
        const phone_e164 = sha256hex(phone_e164_raw);
        const user = await User.findOne({ where: { phone_e164 }, attributes: ['id', 'username', 'createdAt'] });
        if (!user || !user.username) return res.status(404).json({ error: 'NOT_FOUND' });
        return res.json({ ok: true, username: user.username, username_masked: maskUsername(user.username), joined_at: user.createdAt });
    } catch (e) {
        console.error('[auth/find/username]', e);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

router.post('/password/start', async (req, res) => {
    try {
        const KMC_GATEWAY_BASE = process.env.KMC_GATEWAY_BASE || 'http://127.0.0.1:9000';
        const username = normalizeUsername(req.body?.username);
        if (!username || !isValidUsername(username)) return res.status(400).json({ error: 'INVALID_USERNAME' });

        const user = await User.findOne({ where: sequelize.where(sequelize.fn('lower', sequelize.col('username')), username), attributes: ['id'] });
        if (!user) return res.status(404).json({ error: 'USER_NOT_FOUND' });

        const sid = crypto.randomUUID();
        const session = await VerificationSession.create({
            session_id: sid, app_id: 'booktalk', state: 'STARTED',
            expires_at: new Date(Date.now() + 10 * 60 * 1000),
            return_url: `pwreset:${username}`,
        });
        const certNum = session.session_id;
        const requestDate14 = now14();
        session.cert_num = certNum;
        session.request_date14 = requestDate14;
        await session.save();

        const r = await axios.post(`${KMC_GATEWAY_BASE}/v1/verifications/start`, {
            app_id: 'booktalk', session_id: session.session_id,
            cert_num: certNum, request_date14: requestDate14,
            return_url: null,
        });
        return res.json({ session_id: session.session_id, kmc: r.data });
    } catch (e) {
        console.error('[auth/password/start]', e?.response?.data || e?.message || e);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

router.post('/password/confirm', async (req, res) => {
    try {
        const KMC_GATEWAY_BASE = process.env.KMC_GATEWAY_BASE || 'http://127.0.0.1:9000';
        const session_id = String(req.body?.session_id || '');
        if (!session_id) return res.status(400).json({ error: 'REQUIRED', fields: ['session_id'] });

        const session = await VerificationSession.findByPk(session_id);
        if (!session) return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
        if (new Date(session.expires_at).getTime() < Date.now()) return res.status(400).json({ error: 'SESSION_EXPIRED' });

        const tag = String(session.return_url || '');
        if (!tag.startsWith('pwreset:')) return res.status(400).json({ error: 'INVALID_SESSION_PURPOSE' });
        const username = normalizeUsername(tag.slice('pwreset:'.length));
        if (!username || !isValidUsername(username)) return res.status(400).json({ error: 'INVALID_SESSION_DATA' });

        const user = await User.findOne({ where: sequelize.where(sequelize.fn('lower', sequelize.col('username')), username), attributes: ['id', 'di_hash'] });
        if (!user) return res.status(404).json({ error: 'USER_NOT_FOUND' });

        const ex = await axios.post(`${KMC_GATEWAY_BASE}/v1/verifications/exchange`, { session_id });
        const result = ex.data?.result || ex.data;
        const verifiedAt = result.verified_at ? new Date(result.verified_at) : new Date();
        const diHash = result.di ? sha256hex(result.di) : null;

        if (!diHash) {
            session.state = 'FAILED'; session.fail_code = 'NO_DI'; session.fail_message = 'di missing';
            await session.save();
            return res.status(400).json({ error: 'INVALID_RESULT_FROM_GATEWAY' });
        }

        const matched = !!(user.di_hash && user.di_hash === diHash);

        await sequelize.transaction(async (t) => {
            session.state = matched ? 'PW_RESET_TOKEN_ISSUED' : 'VERIFIED';
            session.verified_at = verifiedAt;
            session.fail_code = matched ? null : 'MISMATCH';
            session.fail_message = matched ? null : 'username/di mismatch';
            await session.save({ transaction: t });

            await IdentityVerification.upsert({
                session_id: session.session_id, user_id: matched ? user.id : null,
                app_id: 'booktalk', status: matched ? 'SUCCESS' : 'FAIL',
                cert_num: session.cert_num, verified_at: verifiedAt,
                phone_no:   result.phone_no   ? sha256hex(String(result.phone_no))   : null,
                phone_e164: result.phone_e164 ? sha256hex(String(result.phone_e164)) : null,
                gender: String(result.gender || ''),
                birth_day: result.birth_day ? sha256hex(String(result.birth_day)) : '',
                age_at_verification: calcAge(String(result.birth_day || '')),
                phone_corp: String(result.phone_corp || ''),
                ci_hash: result.ci ? sha256hex(result.ci) : null,
                di_hash: diHash,
                fail_code: matched ? null : 'MISMATCH',
            }, { transaction: t });
        });

        if (!matched) return res.status(400).json({ error: 'MISMATCH' });

        const secret = process.env.KMC_PROOF_SECRET || process.env.JWT_SECRET;
        const reset_token = jwt.sign({ purpose: 'PASSWORD_RESET', session_id, user_id: user.id }, secret, { expiresIn: '15m' });
        return res.json({ ok: true, reset_token, username });
    } catch (e) {
        console.error('[auth/password/confirm]', e?.response?.data || e?.message || e);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

router.post('/password/reset', async (req, res) => {
    try {
        const reset_token  = String(req.body?.reset_token || '');
        const new_password = String(req.body?.new_password || '');
        if (!reset_token || !new_password) return res.status(400).json({ error: 'REQUIRED' });
        if (!/^(?=.*[A-Za-z])(?=.*\d).{4,20}$/.test(new_password)) return res.status(400).json({ error: 'INVALID_PASSWORD_POLICY' });

        const secret = process.env.KMC_PROOF_SECRET || process.env.JWT_SECRET;
        let payload;
        try { payload = jwt.verify(reset_token, secret); } catch { return res.status(400).json({ error: 'INVALID_TOKEN' }); }
        if (payload?.purpose !== 'PASSWORD_RESET') return res.status(400).json({ error: 'INVALID_TOKEN' });

        const session_id = String(payload.session_id || '');
        const user_id    = Number(payload.user_id || 0);
        if (!session_id || !user_id) return res.status(400).json({ error: 'INVALID_TOKEN' });

        const session = await VerificationSession.findByPk(session_id);
        if (!session) return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
        if (new Date(session.expires_at).getTime() < Date.now()) return res.status(400).json({ error: 'SESSION_EXPIRED' });
        if (session.state !== 'PW_RESET_TOKEN_ISSUED') return res.status(400).json({ error: 'TOKEN_ALREADY_USED' });

        const user = await User.findByPk(user_id);
        if (!user) return res.status(404).json({ error: 'USER_NOT_FOUND' });

        const password_hash = await argon2.hash(new_password, { type: argon2.argon2id });
        await sequelize.transaction(async (t) => {
            user.password_hash = password_hash; await user.save({ transaction: t });
            session.state = 'PW_RESET_DONE'; session.consumed_at = new Date(); await session.save({ transaction: t });
        });
        return res.json({ ok: true });
    } catch (e) {
        console.error('[auth/password/reset]', e?.message || e);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

// ── Profile ───────────────────────────────────────────────────────────────────

router.get('/me', requireAuth, async (req, res) => {
    const user = await User.findByPk(req.user.id, { attributes: ['id', 'username', 'email', 'name', 'nickname', 'avatar_url', 'status'] });
    res.json({ user, roles: [] });
});

router.delete('/me', requireAuth, async (req, res) => {
    try {
        const user = await User.findByPk(req.user.id);
        if (!user) return res.status(404).json({ error: 'USER_NOT_FOUND' });
        await user.update({ status: 'DELETED' });
        res.json({ ok: true });
    } catch (e) {
        console.error('[auth/delete-me]', e);
        res.status(500).json({ error: 'DELETE_FAILED', message: e.message });
    }
});

// ── Avatar ────────────────────────────────────────────────────────────────────

router.post('/avatar/pick/init', requireAuth, async (req, res) => {
    const callback_id = newCallbackId();
    avatarPickSessions.set(callback_id, { userId: req.user.id, expiresAt: Date.now() + AVATAR_PICK_TTL_MS });
    return res.json({ ok: true, callback_id });
});

router.post(
    '/avatar/pick/complete',
    (req, res, next) => {
        uploadImage.single('file')(req, res, (err) => {
            if (err) return res.status(400).json({ ok: false, error: String(err.message || err) });
            next();
        });
    },
    async (req, res) => {
        const callback_id = String(req.body.callback_id || '').trim();
        if (!callback_id) return res.status(400).json({ ok: false, error: 'CALLBACK_ID_REQUIRED' });
        const sess = avatarPickSessions.get(callback_id);
        if (!sess) return res.status(404).json({ ok: false, error: 'SESSION_NOT_FOUND' });
        if (Date.now() > sess.expiresAt) { avatarPickSessions.delete(callback_id); return res.status(410).json({ ok: false, error: 'SESSION_EXPIRED' }); }
        const temp_url = `/uploads/${req.file.filename}`;
        sess.filename = req.file.filename;
        sess.temp_url = temp_url;
        avatarPickSessions.set(callback_id, sess);
        return res.json({ ok: true, callback_id, temp_url });
    }
);

router.post('/avatar/pick/commit', requireAuth, async (req, res) => {
    const callback_id = String(req.body?.callback_id || '').trim();
    if (!callback_id) return res.status(400).json({ ok: false, error: 'CALLBACK_ID_REQUIRED' });
    const sess = avatarPickSessions.get(callback_id);
    if (!sess) return res.status(404).json({ ok: false, error: 'SESSION_NOT_FOUND' });
    if (Date.now() > sess.expiresAt) { avatarPickSessions.delete(callback_id); return res.status(410).json({ ok: false, error: 'SESSION_EXPIRED' }); }
    if (sess.userId !== req.user.id) return res.status(403).json({ ok: false, error: 'FORBIDDEN' });
    if (!sess.filename) return res.status(400).json({ ok: false, error: 'NO_TEMP_FILE' });

    const ext = path.extname(sess.filename).toLowerCase() || '.jpg';
    const avatarDir = path.join(uploadRoot, 'avatars');
    fs.mkdirSync(avatarDir, { recursive: true });
    const newFilename = `u${req.user.id}${ext}`;
    const prefix = `u${req.user.id}.`;
    try { for (const f of fs.readdirSync(avatarDir)) { if (f.startsWith(prefix)) fs.unlinkSync(path.join(avatarDir, f)); } } catch {}
    fs.renameSync(path.join(uploadRoot, sess.filename), path.join(avatarDir, newFilename));

    const avatar_url = `/uploads/avatars/${newFilename}?v=${Date.now()}`;
    await User.update({ avatar_url }, { where: { id: req.user.id } });
    avatarPickSessions.delete(callback_id);
    // sync to backend
    try {
        const backendBase = (process.env.BACKEND_BASE || 'http://api:5800').replace(/\/+$/, '');
        await axios.patch(`${backendBase}/app/internal/user-avatar`,
            { user_id: req.user.id, avatar_url },
            { headers: { 'x-internal-secret': process.env.JWT_SECRET }, timeout: 3000 }
        );
    } catch {}
    return res.json({ ok: true, avatar_url });
});

router.post('/avatar/reset', requireAuth, async (req, res) => {
    try {
        const avatarDir = path.join(uploadRoot, 'avatars');
        const prefix = `u${req.user.id}.`;
        try { for (const f of fs.readdirSync(avatarDir)) { if (f.startsWith(prefix)) fs.unlinkSync(path.join(avatarDir, f)); } } catch {}
        await User.update({ avatar_url: null }, { where: { id: req.user.id } });
        // sync to backend
        try {
            const backendBase = (process.env.BACKEND_BASE || 'http://api:5800').replace(/\/+$/, '');
            await axios.patch(`${backendBase}/app/internal/user-avatar`,
                { user_id: req.user.id, avatar_url: null },
                { headers: { 'x-internal-secret': process.env.JWT_SECRET }, timeout: 3000 }
            );
        } catch {}
        res.json({ ok: true, avatar_url: null });
    } catch (e) {
        console.error('Avatar reset error:', e);
        res.status(500).json({ ok: false, error: 'RESET_FAILED' });
    }
});

// ── Internal: sync nickname from backend ──
router.patch('/internal/user-nickname', async (req, res) => {
    const secret = process.env.JWT_SECRET;
    if (!secret || req.headers['x-internal-secret'] !== secret) {
        return res.status(401).json({ error: 'UNAUTHORIZED' });
    }
    const { user_id, nickname } = req.body || {};
    if (!user_id || !nickname) return res.status(400).json({ error: 'user_id and nickname required' });
    try {
        await User.update({ nickname }, { where: { id: user_id } });
        return res.json({ ok: true });
    } catch (e) {
        console.error('[internal/user-nickname]', e.message);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

// ── Internal: sync avatar_url from backend ──
router.patch('/internal/user-avatar', async (req, res) => {
    const secret = process.env.JWT_SECRET;
    if (!secret || req.headers['x-internal-secret'] !== secret) {
        return res.status(401).json({ error: 'UNAUTHORIZED' });
    }
    const { user_id, avatar_url } = req.body || {};
    if (!user_id) return res.status(400).json({ error: 'user_id required' });
    try {
        await User.update({ avatar_url: avatar_url || null }, { where: { id: user_id } });
        return res.json({ ok: true });
    } catch (e) {
        console.error('[internal/user-avatar]', e.message);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

// ── Internal: verify connectivity to backend api container ──
router.get('/internal/ping-backend', async (req, res) => {
    try {
        const backendBase = (process.env.BACKEND_BASE || 'http://api:5800').replace(/\/+$/, '');
        const response = await axios.get(`${backendBase}/app/internal/user-roles`, {
            headers: { 'x-internal-secret': process.env.JWT_SECRET },
            timeout: 5000,
        });
        return res.json({ ok: true, backend: backendBase, data: response.data });
    } catch (e) {
        return res.status(502).json({ ok: false, error: e?.message, backend: process.env.BACKEND_BASE || 'http://api:5800' });
    }
});

// ── Nickname availability check ──
router.get('/me/nickname/available', requireAuth, async (req, res) => {
    const nickname = String(req.query.nickname || '').trim();
    if (!nickname) return res.status(400).json({ error: 'BAD_REQUEST' });
    try {
        const exists = await User.findOne({
            where: sequelize.where(sequelize.fn('lower', sequelize.col('nickname')), nickname.toLowerCase()),
            attributes: ['id'],
        });
        const available = !exists || Number(exists.id) === Number(req.user.id);
        return res.json({ available });
    } catch (e) {
        console.error('[GET /me/nickname/available]', e);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

// ── Update nickname ──
router.patch('/me', requireAuth, async (req, res) => {
    const nickname = String(req.body?.nickname || '').trim();
    if (!nickname) return res.status(400).json({ error: 'BAD_REQUEST' });
    try {
        const exists = await User.findOne({
            where: sequelize.where(sequelize.fn('lower', sequelize.col('nickname')), nickname.toLowerCase()),
            attributes: ['id'],
        });
        if (exists && Number(exists.id) !== Number(req.user.id)) {
            return res.status(409).json({ error: 'NICKNAME_TAKEN' });
        }

        await User.update({ nickname }, { where: { id: req.user.id } });

        // sync to backend booktalk DB
        try {
            const backendBase = (process.env.BACKEND_BASE || 'http://api:5800').replace(/\/+$/, '');
            await axios.patch(`${backendBase}/app/internal/user-nickname`,
                { user_id: req.user.id, nickname },
                { headers: { 'x-internal-secret': process.env.JWT_SECRET }, timeout: 3000 }
            );
        } catch {}

        const user = await User.findByPk(req.user.id, { attributes: ['id', 'username', 'nickname', 'avatar_url'] });
        return res.json({ ok: true, user });
    } catch (e) {
        console.error('[PATCH /me]', e);
        return res.status(500).json({ error: 'SERVER_ERROR' });
    }
});

module.exports = router;
