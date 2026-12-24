import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16
    ? process.env.ADMIN_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin').trim();
const RAW_INITIAL_PASSWORD = process.env.ADMIN_PASSWORD || Buffer.from('YWRtaW4=', 'base64').toString('utf8');
const PASSWORD_SALT = crypto.randomBytes(16).toString('hex');
const EXPECTED_PASSWORD_HASH = crypto.scryptSync(RAW_INITIAL_PASSWORD, PASSWORD_SALT, 64);

const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8-hour clinical shift token
const activeTokens = new Set<string>();

interface TokenPayload {
  sub: string;
  role: 'admin';
  jti: string;
  exp: number;
}

function signToken(username: string): { token: string; expiresAt: number } {
  const jti = crypto.randomBytes(16).toString('hex');
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const payload: TokenPayload = {
    sub: username,
    role: 'admin',
    jti,
    exp: expiresAt,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  const token = `${encodedPayload}.${signature}`;
  activeTokens.add(jti);
  return { token, expiresAt };
}

function verifyBearerToken(authHeader: string | undefined): TokenPayload | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as TokenPayload;
    if (
      payload.role !== 'admin' ||
      typeof payload.exp !== 'number' ||
      payload.exp < Date.now() ||
      !activeTokens.has(payload.jti)
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/admin/login', (req, res) => {
    const body = req.body as { username?: unknown; password?: unknown } | undefined;
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password || username.length > 64 || password.length > 128) {
      res.status(400).json({ error: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่านให้ครบถ้วน' });
      return;
    }

    const userBuf = Buffer.from(username, 'utf8');
    const expectedUserBuf = Buffer.from(ADMIN_USERNAME, 'utf8');
    const userMatches =
      userBuf.length === expectedUserBuf.length && crypto.timingSafeEqual(userBuf, expectedUserBuf);

    const passwordHash = crypto.scryptSync(password, PASSWORD_SALT, 64);
    const passwordMatches = crypto.timingSafeEqual(passwordHash, EXPECTED_PASSWORD_HASH);

    if (!userMatches || !passwordMatches) {
      res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านผู้ดูแลระบบไม่ถูกต้อง' });
      return;
    }

    const { token, expiresAt } = signToken(username);
    res.json({
      token,
      expiresAt,
      username,
      role: 'admin',
    });
  });

  app.get('/api/admin/verify', (req, res) => {
    const payload = verifyBearerToken(req.headers.authorization);
    if (!payload) {
      res.status(401).json({ valid: false });
      return;
    }
    res.json({ valid: true, username: payload.sub, role: payload.role, expiresAt: payload.exp });
  });

  app.post('/api/admin/logout', (req, res) => {
    const payload = verifyBearerToken(req.headers.authorization);
    if (payload) {
      activeTokens.delete(payload.jti);
    }
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`CCU Registry server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
