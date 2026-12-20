import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import path from 'path';
import axios from 'axios';
import dotenv from 'dotenv';
import {
  createId,
  ensureTenantDefaults,
  getDb,
  getTenantPlan,
  getTenantUsage,
  sanitizeUser,
  saveDb,
} from './server/store.ts';
import {
  createSession,
  extractBearerToken,
  hashPassword,
  requireAuth,
  requireRole,
  revokeSession,
  verifyEnvPasscode,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { generateAgentReply, isGeminiConfigured, type AITurn } from './server/ai.ts';
import type { StoredTenantPrefs } from './server/store.ts';
import type {
  ChatMessage,
  UserRole,
  WebhookConfig,
  WebhookFieldOption,
  WhatsAppNumber,
  WhatsAppStats,
  WhatsAppTemplate,
} from './src/types.ts';

dotenv.config();

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

const META_API_VERSION = 'v21.0';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizePhone(input: string): string {
  const digits = input.replace(/[^\d+]/g, '');
  if (!digits) return '';
  return digits.startsWith('+') ? digits : `+${digits}`;
}

function getWhatsAppConfig() {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
  const businessId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim() || '';
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
  const metaAppSecret = process.env.META_APP_SECRET?.trim() || '';
  const verifyToken = process.env.VERIFY_TOKEN?.trim() || '';
  const isLive = Boolean(accessToken && phoneNumberId);
  return { accessToken, businessId, phoneNumberId, metaAppSecret, verifyToken, isLive };
}

function computeCallbackUrl(req: Request): string {
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && appUrl !== 'MY_APP_URL') {
    return `${appUrl.replace(/\/$/, '')}/webhook`;
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
  return `${proto}://${host}/webhook`;
}

const DEFAULT_WEBHOOK_FIELDS: WebhookFieldOption[] = ['messages', 'message_template_status_update'];
const ALLOWED_WEBHOOK_FIELDS: WebhookFieldOption[] = [
  'messages',
  'message_template_status_update',
  'phone_number_quality_update',
  'account_update',
];

function validateHttpsWebhookUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (trimmed.length > 500) return null;
    return trimmed;
  } catch {
    return null;
  }
}

function getEffectiveWebhookFields(prefs?: StoredTenantPrefs): WebhookFieldOption[] {
  if (!Array.isArray(prefs?.webhookFields) || prefs.webhookFields.length === 0) {
    return [...DEFAULT_WEBHOOK_FIELDS];
  }
  const filtered = prefs.webhookFields.filter((f): f is WebhookFieldOption =>
    ALLOWED_WEBHOOK_FIELDS.includes(f as WebhookFieldOption)
  );
  return filtered.length > 0 ? filtered : [...DEFAULT_WEBHOOK_FIELDS];
}

function getEffectiveLogLimit(prefs?: StoredTenantPrefs): number {
  const n = Number(prefs?.webhookLogLimit);
  if (Number.isFinite(n) && n >= 50 && n <= 500) return Math.round(n);
  return 200;
}

function buildWebhookConfig(
  req: Request,
  prefs: StoredTenantPrefs,
  cfg: ReturnType<typeof getWhatsAppConfig>
): WebhookConfig {
  const defaultCallbackUrl = computeCallbackUrl(req);
  const customCallbackUrl = (prefs.customCallbackUrl || '').trim();
  const activeCallbackUrl = customCallbackUrl || defaultCallbackUrl;
  const customVerifyToken = (prefs.customVerifyToken || '').trim();
  const verifyTokenSource: WebhookConfig['verifyTokenSource'] = customVerifyToken
    ? 'custom'
    : cfg.verifyToken
      ? 'default'
      : 'unset';
  const activeVerifyToken = customVerifyToken || cfg.verifyToken;
  const verifyTokenHint = activeVerifyToken
    ? `${activeVerifyToken.slice(0, 3)}••• (${verifyTokenSource === 'custom' ? 'Custom' : 'Default Env'})`
    : 'Set custom verify token or VERIFY_TOKEN in Secrets';

  return {
    defaultCallbackUrl,
    customCallbackUrl,
    activeCallbackUrl,
    verifyTokenSource,
    verifyTokenHint,
    webhookEnabled: prefs.webhookEnabled !== false,
    webhookFields: getEffectiveWebhookFields(prefs),
    webhookLogLimit: getEffectiveLogLimit(prefs),
  };
}

function verifyMetaSignature(req: RawBodyRequest, appSecret: string): boolean {
  if (!appSecret) return true; // Signature check activates automatically once META_APP_SECRET is configured
  const header = req.headers['x-hub-signature-256'];
  if (!header || typeof header !== 'string' || !header.startsWith('sha256=') || !req.rawBody) {
    return false;
  }
  const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(req.rawBody).digest('hex')}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function renderTemplateText(content: string, variables: string[]): string {
  return content.replace(/\{\{(\d+)\}\}/g, (_match, idxStr: string) => {
    const idx = Number(idxStr) - 1;
    return variables[idx] !== undefined && variables[idx] !== '' ? variables[idx] : `{{${idxStr}}}`;
  });
}

async function dispatchMetaTextMessage(params: {
  to: string;
  body: string;
}): Promise<{ ok: boolean; metaMessageId?: string; mode: 'LIVE' | 'SANDBOX'; error?: string }> {
  const cfg = getWhatsAppConfig();
  if (!cfg.isLive) {
    return { ok: true, mode: 'SANDBOX' };
  }
  try {
    const toDigits = params.to.replace(/\D/g, '');
    const resp = await axios.post(
      `https://graph.facebook.com/${META_API_VERSION}/${cfg.phoneNumberId}/messages`,
      {
        messaging_product: 'whatsapp',
        to: toDigits,
        type: 'text',
        text: { body: params.body },
      },
      {
        headers: {
          Authorization: `Bearer ${cfg.accessToken}`,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      }
    );
    return {
      ok: true,
      mode: 'LIVE',
      metaMessageId: resp.data?.messages?.[0]?.id,
    };
  } catch (err: any) {
    const msg = err?.response?.data?.error?.message || err?.message || 'Meta API request failed';
    return { ok: false, mode: 'LIVE', error: msg };
  }
}

async function dispatchMetaTemplateMessage(params: {
  to: string;
  templateName: string;
  language: string;
  variables: string[];
}): Promise<{ ok: boolean; metaMessageId?: string; mode: 'LIVE' | 'SANDBOX'; error?: string }> {
  const cfg = getWhatsAppConfig();
  if (!cfg.isLive) {
    return { ok: true, mode: 'SANDBOX' };
  }
  try {
    const toDigits = params.to.replace(/\D/g, '');
    const components =
      params.variables.length > 0
        ? [
            {
              type: 'body',
              parameters: params.variables.map((v) => ({ type: 'text', text: v })),
            },
          ]
        : [];
    const resp = await axios.post(
      `https://graph.facebook.com/${META_API_VERSION}/${cfg.phoneNumberId}/messages`,
      {
        messaging_product: 'whatsapp',
        to: toDigits,
        type: 'template',
        template: {
          name: params.templateName,
          language: { code: params.language },
          ...(components.length > 0 ? { components } : {}),
        },
      },
      {
        headers: {
          Authorization: `Bearer ${cfg.accessToken}`,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      }
    );
    return {
      ok: true,
      mode: 'LIVE',
      metaMessageId: resp.data?.messages?.[0]?.id,
    };
  } catch (err: any) {
    const msg = err?.response?.data?.error?.message || err?.message || 'Meta API template request failed';
    return { ok: false, mode: 'LIVE', error: msg };
  }
}

function formatMetaApiError(err: any): {
  status?: number;
  code?: number;
  message: string;
  isAuthError: boolean;
} {
  const status = typeof err?.response?.status === 'number' ? err.response.status : undefined;
  const metaErr = err?.response?.data?.error;
  const code = typeof metaErr?.code === 'number' ? metaErr.code : undefined;
  const message =
    typeof metaErr?.message === 'string' && metaErr.message.trim()
      ? metaErr.message.trim()
      : typeof err?.message === 'string' && err.message.trim()
        ? err.message.trim()
        : 'Meta API request failed';
  const isAuthError = status === 401 || code === 190;
  return { status, code, message, isAuthError };
}

function extractIncomingMessageText(m: any): string {
  if (!m || typeof m !== 'object') return '[Message]';
  if (typeof m.text?.body === 'string' && m.text.body.trim()) return m.text.body.trim();
  if (typeof m.button?.text === 'string' && m.button.text.trim()) return m.button.text.trim();
  if (m.interactive?.button_reply?.title) return String(m.interactive.button_reply.title);
  if (m.interactive?.list_reply?.title) return String(m.interactive.list_reply.title);
  if (m.image) return m.image.caption ? `[Image] ${m.image.caption}` : '[Image received]';
  if (m.video) return m.video.caption ? `[Video] ${m.video.caption}` : '[Video received]';
  if (m.document) {
    const label = m.document.filename ? ` ${m.document.filename}` : '';
    return m.document.caption ? `[Document${label}] ${m.document.caption}` : `[Document${label}]`;
  }
  if (m.audio) return '[Voice / Audio message received]';
  if (m.sticker) return '[Sticker received]';
  if (m.location) {
    const locName = m.location.name || `${m.location.latitude ?? ''}, ${m.location.longitude ?? ''}`;
    return `[Location] ${locName}`.trim();
  }
  if (Array.isArray(m.contacts) && m.contacts[0]?.name?.formatted_name) {
    return `[Contact] ${m.contacts[0].name.formatted_name}`;
  }
  if (m.reaction?.emoji) return `[Reaction] ${m.reaction.emoji}`;
  return `[${m.type || 'media'} message]`;
}

async function processIncomingMessage(params: {
  tenantId: string;
  fromPhone: string;
  senderName: string;
  textBody: string;
  metaMessageId?: string;
  skipAi?: boolean;
}): Promise<{ conversationId: string; aiReply?: string; optedOut?: boolean; handoffTriggered?: boolean; duplicate?: boolean }> {
  const db = getDb();
  if (params.metaMessageId && db.messages.some((x) => x.metaMessageId === params.metaMessageId)) {
    const existingMsg = db.messages.find((x) => x.metaMessageId === params.metaMessageId)!;
    return { conversationId: existingMsg.conversationId, duplicate: true };
  }

  const phone = normalizePhone(params.fromPhone);
  const nowIso = new Date().toISOString();

  let contact = db.contacts.find((c) => c.tenantId === params.tenantId && normalizePhone(c.phone) === phone);
  if (!contact) {
    contact = {
      id: createId('c'),
      tenantId: params.tenantId,
      name: params.senderName || phone,
      phone,
      tags: ['Lead'],
      optedOut: false,
      lastInteraction: nowIso,
      notes: 'Created automatically from incoming WhatsApp message.',
    };
    db.contacts.push(contact);
  } else {
    contact.lastInteraction = nowIso;
    if (params.senderName && contact.name === contact.phone && params.senderName !== phone) {
      contact.name = params.senderName;
    }
  }

  let conversation = db.conversations.find(
    (c) => c.tenantId === params.tenantId && c.contactId === contact!.id
  );
  if (!conversation) {
    conversation = {
      id: createId('conv'),
      tenantId: params.tenantId,
      contactId: contact.id,
      contactName: contact.name,
      contactPhone: contact.phone,
      lastMessage: params.textBody,
      lastMessageAt: nowIso,
      lastCustomerMessageAt: nowIso,
      unread: 1,
      assignedAgentId: null,
      status: 'OPEN',
      aiPaused: false,
    };
    db.conversations.unshift(conversation);
  } else {
    conversation.lastMessage = params.textBody;
    conversation.lastMessageAt = nowIso;
    conversation.lastCustomerMessageAt = nowIso;
    conversation.unread += 1;
    conversation.status = 'OPEN';
  }

  const incomingMsg: ChatMessage = {
    id: createId('msg'),
    conversationId: conversation.id,
    tenantId: params.tenantId,
    text: params.textBody,
    sender: 'them',
    status: 'DELIVERED',
    messageType: 'text',
    timestamp: nowIso,
    metaMessageId: params.metaMessageId,
  };
  db.messages.push(incomingMsg);

  // Check opt-out compliance keywords
  const prefs = db.tenantPrefs.find((p) => p.tenantId === params.tenantId);
  const optOutKeywords = (prefs?.optOutKeywords || ['STOP', 'UNSUBSCRIBE']).map((k) => k.trim().toUpperCase());
  const normalizedUpper = params.textBody.trim().toUpperCase();
  if (optOutKeywords.includes(normalizedUpper)) {
    contact.optedOut = true;
    db.messages.push({
      id: createId('msg'),
      conversationId: conversation.id,
      tenantId: params.tenantId,
      text: 'Contact opted out from promotional broadcasts via keyword.',
      sender: 'system',
      status: 'DELIVERED',
      messageType: 'note',
      timestamp: new Date().toISOString(),
    });
    saveDb();
    return { conversationId: conversation.id, optedOut: true };
  }

  // Allow opt-in back via START
  if (normalizedUpper === 'START' && contact.optedOut) {
    contact.optedOut = false;
  }

  // AI auto-reply if enabled and not paused
  const aiConfig = db.aiConfigs.find((c) => c.tenantId === params.tenantId);
  if (aiConfig?.enabled && !conversation.aiPaused) {
    const lowerText = params.textBody.toLowerCase();
    const shouldHandoff = aiConfig.handoffKeywords.some(
      (kw) => kw.trim() && lowerText.includes(kw.trim().toLowerCase())
    );
    if (shouldHandoff) {
      conversation.aiPaused = true;
      const handoffNote: ChatMessage = {
        id: createId('msg'),
        conversationId: conversation.id,
        tenantId: params.tenantId,
        text: 'AI paused: customer requested human support. Ready for an agent.',
        sender: 'system',
        status: 'DELIVERED',
        messageType: 'note',
        timestamp: new Date().toISOString(),
      };
      db.messages.push(handoffNote);
      saveDb();
      return { conversationId: conversation.id, handoffTriggered: true };
    }

    if (isGeminiConfigured()) {
      try {
        const recentHistory: AITurn[] = db.messages
          .filter((m) => m.conversationId === conversation!.id && (m.sender === 'them' || m.sender === 'ai'))
          .slice(-8, -1)
          .map((m) => ({
            role: m.sender === 'them' ? 'user' : 'agent',
            content: m.text,
          }));
        const replyText = await generateAgentReply({
          message: params.textBody,
          systemPrompt: aiConfig.systemPrompt,
          knowledgeBase: aiConfig.knowledgeBase,
          history: recentHistory,
        });
        const sendRes = await dispatchMetaTextMessage({ to: contact.phone, body: replyText });
        const aiMsg: ChatMessage = {
          id: createId('msg'),
          conversationId: conversation.id,
          tenantId: params.tenantId,
          text: replyText,
          sender: 'ai',
          status: sendRes.ok ? 'SENT' : 'FAILED',
          messageType: 'text',
          timestamp: new Date().toISOString(),
          metaMessageId: sendRes.metaMessageId,
        };
        db.messages.push(aiMsg);
        conversation.lastMessage = replyText;
        conversation.lastMessageAt = aiMsg.timestamp;
        saveDb();
        return { conversationId: conversation.id, aiReply: replyText };
      } catch (err) {
        console.error('AI auto-reply failed:', err);
      }
    }
  }

  saveDb();
  return { conversationId: conversation.id };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);

  app.use(
    express.json({
      limit: '2mb',
      verify: (req: RawBodyRequest, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  // Initialize store on boot
  getDb();

  // --- Health ---
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: getWhatsAppConfig().isLive ? 'LIVE' : 'SANDBOX' });
  });

  // --- Authentication & First-Run Bootstrap ---
  app.get('/api/auth/status', (_req, res) => {
    const db = getDb();
    const hasUsers = db.users.length > 0;
    const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
    res.json({
      needsBootstrap: !hasUsers && !envPasscodeConfigured,
      envPasscodeConfigured,
      userCount: db.users.length,
    });
  });

  app.post('/api/auth/bootstrap', (req, res) => {
    const db = getDb();
    const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
    if (envPasscodeConfigured || db.users.length > 0) {
      res.status(409).json({ error: 'Workspace administrator is already configured. Please sign in.' });
      return;
    }

    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const businessName = String(req.body?.businessName || 'Primary Workspace').trim();

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    const defaultTenant = db.tenants[0];
    if (defaultTenant) {
      defaultTenant.name = businessName;
      defaultTenant.email = email;
    }
    ensureTenantDefaults(db, defaultTenant.id, businessName);

    const newUser = {
      id: createId('u'),
      tenantId: defaultTenant.id,
      name,
      email,
      role: 'SUPER_ADMIN' as UserRole,
      avatar: name
        .split(/\s+/)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase(),
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    db.users.push(newUser);
    saveDb();

    const session = createSession({
      userId: newUser.id,
      tenantId: newUser.tenantId,
      role: newUser.role,
    });

    res.status(201).json({
      token: session.token,
      user: sanitizeUser(newUser),
      tenant: defaultTenant,
    });
  });

  app.post('/api/auth/register', (req, res) => {
    const db = getDb();
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const businessName = String(req.body?.businessName || '').trim();

    if (name.length < 2 || businessName.length < 2) {
      res.status(400).json({ error: 'Name and business name are required.' });
      return;
    }
    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const tenantId = createId('t');
    const tenant = {
      id: tenantId,
      name: businessName,
      email,
      status: 'TRIAL' as const,
      planId: 'p1',
      createdAt: new Date().toISOString(),
    };
    db.tenants.push(tenant);
    ensureTenantDefaults(db, tenantId, businessName);

    const user = {
      id: createId('u'),
      tenantId,
      name,
      email,
      role: 'ADMIN' as UserRole,
      avatar: name
        .split(/\s+/)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase(),
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    db.users.push(user);
    saveDb();

    const session = createSession({ userId: user.id, tenantId, role: user.role });
    res.status(201).json({
      token: session.token,
      user: sanitizeUser(user),
      tenant,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const db = getDb();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    // Optional env override for super-admin access
    if (process.env.ADMIN_PASSCODE?.trim() && verifyEnvPasscode(password)) {
      let owner = db.users.find((u) => u.role === 'SUPER_ADMIN');
      if (!owner) {
        const defaultTenant = db.tenants[0];
        owner = {
          id: createId('u'),
          tenantId: defaultTenant.id,
          name: 'Platform Owner',
          email: email && EMAIL_RE.test(email) ? email : defaultTenant.email,
          role: 'SUPER_ADMIN',
          avatar: 'PO',
          passwordHash: hashPassword(password),
          createdAt: new Date().toISOString(),
        };
        db.users.push(owner);
        saveDb();
      }
      const tenant = db.tenants.find((t) => t.id === owner!.tenantId) || db.tenants[0];
      const session = createSession({ userId: owner.id, tenantId: tenant.id, role: 'SUPER_ADMIN' });
      res.json({ token: session.token, user: sanitizeUser(owner), tenant });
      return;
    }

    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const tenant = db.tenants.find((t) => t.id === user.tenantId);
    if (!tenant) {
      res.status(403).json({ error: 'Associated workspace not found.' });
      return;
    }
    if (tenant.status === 'SUSPENDED' && user.role !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Your workspace is suspended. Please contact support.' });
      return;
    }

    const session = createSession({ userId: user.id, tenantId: user.tenantId, role: user.role });
    res.json({
      token: session.token,
      user: sanitizeUser(user),
      tenant,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) revokeSession(token);
    res.json({ success: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenant = db.tenants.find((t) => t.id === req.currentUser!.tenantId);
    res.json({
      user: req.currentUser,
      tenant,
      isImpersonating: Boolean(req.session?.impersonatingFromUserId),
    });
  });

  app.post('/api/auth/stop-impersonation', requireAuth, (req: AuthenticatedRequest, res) => {
    const origId = req.session?.impersonatingFromUserId;
    if (!origId) {
      res.status(400).json({ error: 'Not currently impersonating a tenant.' });
      return;
    }
    const db = getDb();
    const origUser = db.users.find((u) => u.id === origId);
    if (!origUser) {
      res.status(404).json({ error: 'Original admin user not found.' });
      return;
    }
    revokeSession(req.session!.token);
    const session = createSession({
      userId: origUser.id,
      tenantId: origUser.tenantId,
      role: origUser.role,
    });
    const tenant = db.tenants.find((t) => t.id === origUser.tenantId);
    res.json({
      token: session.token,
      user: sanitizeUser(origUser),
      tenant,
      isImpersonating: false,
    });
  });

  // --- Stats Endpoint ---
  app.get('/api/whatsapp/stats', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;

    const tenantMessages = db.messages.filter((m) => m.tenantId === tenantId && m.messageType !== 'note');
    const outbound = tenantMessages.filter((m) => m.sender === 'me' || m.sender === 'ai');
    const delivered = outbound.filter((m) => m.status === 'DELIVERED' || m.status === 'READ').length;
    const read = outbound.filter((m) => m.status === 'READ').length;
    const failed = outbound.filter((m) => m.status === 'FAILED').length;
    const contacts = db.contacts.filter((c) => c.tenantId === tenantId);
    const activeConversations = db.conversations.filter(
      (c) => c.tenantId === tenantId && c.status === 'OPEN'
    ).length;

    const broadcasts = db.broadcasts.filter((b) => b.tenantId === tenantId);
    const bcSent = broadcasts.reduce((sum, b) => sum + b.sentCount, 0);
    const bcDelivered = broadcasts.reduce((sum, b) => sum + b.deliveredCount, 0);
    const bcRead = broadcasts.reduce((sum, b) => sum + b.readCount, 0);
    const bcFailed = broadcasts.reduce((sum, b) => sum + b.failedCount, 0);

    const totalSent = outbound.length + bcSent;
    const totalDelivered = delivered + bcDelivered;
    const totalRead = read + bcRead;
    const totalFailed = failed + bcFailed;

    // Build last 7 days buckets from real timestamps
    const daily: WhatsAppStats['daily'] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const dayKey = d.toISOString().slice(0, 10);
      const dayMsgs = outbound.filter((m) => m.timestamp.slice(0, 10) === dayKey);
      const dayBcs = broadcasts.filter((b) => b.createdAt.slice(0, 10) === dayKey);
      daily.push({
        date: dayKey,
        sent: dayMsgs.length + dayBcs.reduce((s, b) => s + b.sentCount, 0),
        delivered:
          dayMsgs.filter((m) => m.status === 'DELIVERED' || m.status === 'READ').length +
          dayBcs.reduce((s, b) => s + b.deliveredCount, 0),
        read:
          dayMsgs.filter((m) => m.status === 'READ').length +
          dayBcs.reduce((s, b) => s + b.readCount, 0),
      });
    }

    const stats: WhatsAppStats = {
      sent: totalSent,
      delivered: totalDelivered,
      read: totalRead,
      failed: totalFailed,
      cost: Number((totalSent * 0.012).toFixed(2)),
      currency: 'USD',
      activeConversations,
      totalContacts: contacts.length,
      optedOutContacts: contacts.filter((c) => c.optedOut).length,
      daily,
    };

    res.json(stats);
  });

  // --- Phone Numbers ---
  app.get('/api/whatsapp/numbers', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const cfg = getWhatsAppConfig();

    if (cfg.accessToken && cfg.businessId) {
      try {
        const response = await axios.get(
          `https://graph.facebook.com/${META_API_VERSION}/${cfg.businessId}/phone_numbers`,
          { headers: { Authorization: `Bearer ${cfg.accessToken}` }, timeout: 10000 }
        );
        const mapped = (response.data?.data || []).map((n: any) => ({
          id: String(n.id),
          tenantId,
          display_phone_number: String(n.display_phone_number || ''),
          verified_name: String(n.verified_name || 'WhatsApp Business'),
          status: n.code_verification_status === 'VERIFIED' ? 'CONNECTED' : 'PENDING',
          quality_rating: n.quality_rating || 'UNKNOWN',
        }));
        res.json(mapped);
        return;
      } catch (err) {
        const metaErr = formatMetaApiError(err);
        console.warn(
          `Meta numbers sync unavailable${metaErr.status ? ` (HTTP ${metaErr.status})` : ''}: ${metaErr.message}`
        );
        const warning = metaErr.isAuthError
          ? 'Meta access token is expired or invalid (401). Update WHATSAPP_ACCESS_TOKEN in Settings > Secrets to sync live numbers.'
          : `Could not sync live numbers from Meta (${metaErr.status || 'network error'}). Showing saved numbers.`;
        res.setHeader('X-Meta-Sync-Warning', warning);
      }
    }

    res.json(db.numbers.filter((n) => n.tenantId === tenantId));
  });

  app.post('/api/whatsapp/numbers', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const display_phone_number = String(req.body?.display_phone_number || '').trim();
    const verified_name = String(req.body?.verified_name || '').trim();
    const phoneId = String(req.body?.id || '').trim() || createId('num');

    if (!display_phone_number || !verified_name) {
      res.status(400).json({ error: 'Phone number and display name are required.' });
      return;
    }

    const newNumber: WhatsAppNumber = {
      id: phoneId,
      tenantId,
      display_phone_number,
      verified_name,
      status: 'PENDING',
      quality_rating: 'GREEN',
    };
    db.numbers.push(newNumber);
    saveDb();
    res.status(201).json(newNumber);
  });

  app.delete('/api/whatsapp/numbers/:id', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const idx = db.numbers.findIndex((n) => n.id === req.params.id && n.tenantId === tenantId);
    if (idx === -1) {
      res.status(404).json({ error: 'Phone number not found.' });
      return;
    }
    db.numbers.splice(idx, 1);
    saveDb();
    res.json({ success: true });
  });

  // --- Templates CRUD ---
  app.get('/api/whatsapp/templates', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const syncMeta = req.query.sync === 'true';
    const cfg = getWhatsAppConfig();

    if (syncMeta && cfg.accessToken && cfg.businessId) {
      try {
        const response = await axios.get(
          `https://graph.facebook.com/${META_API_VERSION}/${cfg.businessId}/message_templates`,
          { headers: { Authorization: `Bearer ${cfg.accessToken}` }, timeout: 10000 }
        );
        const remote = response.data?.data || [];
        for (const item of remote) {
          const bodyComp = (item.components || []).find((c: any) => c.type === 'BODY');
          const existing = db.templates.find(
            (t) => t.tenantId === tenantId && t.name === item.name && t.language === item.language
          );
          if (existing) {
            existing.status = item.status;
            existing.category = item.category;
            if (bodyComp?.text) existing.content = bodyComp.text;
          } else {
            db.templates.push({
              id: String(item.id || createId('tpl')),
              tenantId,
              name: String(item.name),
              status: item.status || 'PENDING',
              category: item.category || 'UTILITY',
              language: String(item.language || 'en_US'),
              content: String(bodyComp?.text || ''),
            });
          }
        }
        saveDb();
      } catch (err) {
        const metaErr = formatMetaApiError(err);
        console.warn(
          `Meta template sync unavailable${metaErr.status ? ` (HTTP ${metaErr.status})` : ''}: ${metaErr.message}`
        );
        const warning = metaErr.isAuthError
          ? 'Meta access token is expired or invalid (401). Update WHATSAPP_ACCESS_TOKEN in Settings > Secrets to sync templates.'
          : `Could not sync templates from Meta (${metaErr.status || 'network error'}). Showing saved templates.`;
        res.setHeader('X-Meta-Sync-Warning', warning);
      }
    }

    res.json(db.templates.filter((t) => t.tenantId === tenantId));
  });

  app.post('/api/whatsapp/templates', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const name = String(req.body?.name || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const content = String(req.body?.content || '').trim();
    const category = ['MARKETING', 'UTILITY', 'AUTHENTICATION'].includes(req.body?.category)
      ? req.body.category
      : 'UTILITY';
    const language = String(req.body?.language || 'en_US').trim();
    const status = ['APPROVED', 'PENDING', 'REJECTED'].includes(req.body?.status)
      ? req.body.status
      : 'PENDING';

    if (!name || !content) {
      res.status(400).json({ error: 'Template name and message content are required.' });
      return;
    }

    const tpl: WhatsAppTemplate = {
      id: createId('tpl'),
      tenantId,
      name,
      content,
      category,
      language,
      status,
    };
    db.templates.unshift(tpl);
    saveDb();
    res.status(201).json(tpl);
  });

  app.put('/api/whatsapp/templates/:id', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const tpl = db.templates.find((t) => t.id === req.params.id && t.tenantId === tenantId);
    if (!tpl) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }

    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      tpl.name = req.body.name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    }
    if (typeof req.body?.content === 'string') {
      tpl.content = req.body.content.trim();
    }
    if (['MARKETING', 'UTILITY', 'AUTHENTICATION'].includes(req.body?.category)) {
      tpl.category = req.body.category;
    }
    if (typeof req.body?.language === 'string' && req.body.language.trim()) {
      tpl.language = req.body.language.trim();
    }
    if (['APPROVED', 'PENDING', 'REJECTED'].includes(req.body?.status)) {
      tpl.status = req.body.status;
    }

    saveDb();
    res.json(tpl);
  });

  app.delete('/api/whatsapp/templates/:id', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const idx = db.templates.findIndex((t) => t.id === req.params.id && t.tenantId === tenantId);
    if (idx === -1) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    db.templates.splice(idx, 1);
    saveDb();
    res.json({ success: true });
  });

  // --- CRM Contacts CRUD & Bulk Import ---
  app.get('/api/whatsapp/contacts', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    res.json(db.contacts.filter((c) => c.tenantId === tenantId));
  });

  app.post('/api/whatsapp/contacts', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const usage = getTenantUsage(db, tenantId);
    if (usage && usage.plan.limits.contacts !== -1 && usage.contactsUsed >= usage.plan.limits.contacts) {
      res.status(403).json({
        error: `Contact limit reached for the ${usage.plan.name} plan (${usage.plan.limits.contacts}). Upgrade to add more contacts.`,
      });
      return;
    }

    const name = String(req.body?.name || '').trim();
    const phone = normalizePhone(String(req.body?.phone || ''));
    const email = String(req.body?.email || '').trim();
    const tags = Array.isArray(req.body?.tags)
      ? req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 10)
      : [];
    const notes = String(req.body?.notes || '').trim();

    if (!name || phone.length < 8) {
      res.status(400).json({ error: 'Valid name and phone number are required.' });
      return;
    }

    const existing = db.contacts.find((c) => c.tenantId === tenantId && normalizePhone(c.phone) === phone);
    if (existing) {
      res.status(409).json({ error: 'A contact with this phone number already exists.' });
      return;
    }

    const contact = {
      id: createId('c'),
      tenantId,
      name,
      phone,
      ...(email ? { email } : {}),
      tags,
      optedOut: false,
      lastInteraction: new Date().toISOString(),
      notes,
    };
    db.contacts.unshift(contact);
    saveDb();
    res.status(201).json(contact);
  });

  app.post('/api/whatsapp/contacts/import', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const rows = Array.isArray(req.body?.contacts) ? req.body.contacts.slice(0, 500) : [];
    const usage = getTenantUsage(db, tenantId);
    const limit = usage?.plan.limits.contacts ?? -1;

    let imported = 0;
    let skipped = 0;
    for (const row of rows) {
      const name = String(row?.name || '').trim();
      const phone = normalizePhone(String(row?.phone || ''));
      if (!name || phone.length < 8) {
        skipped++;
        continue;
      }
      if (db.contacts.some((c) => c.tenantId === tenantId && normalizePhone(c.phone) === phone)) {
        skipped++;
        continue;
      }
      const currentCount = db.contacts.filter((c) => c.tenantId === tenantId).length;
      if (limit !== -1 && currentCount >= limit) {
        skipped++;
        continue;
      }
      const tags = Array.isArray(row?.tags)
        ? row.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
        : String(row?.tags || '')
            .split(/[;|]/)
            .map((t) => t.trim())
            .filter(Boolean);
      db.contacts.push({
        id: createId('c'),
        tenantId,
        name,
        phone,
        email: String(row?.email || '').trim() || undefined,
        tags,
        optedOut: false,
        lastInteraction: new Date().toISOString(),
        notes: String(row?.notes || '').trim(),
      });
      imported++;
    }
    saveDb();
    res.json({ imported, skipped });
  });

  app.put('/api/whatsapp/contacts/:id', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const contact = db.contacts.find((c) => c.id === req.params.id && c.tenantId === tenantId);
    if (!contact) {
      res.status(404).json({ error: 'Contact not found.' });
      return;
    }

    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      contact.name = req.body.name.trim();
    }
    if (typeof req.body?.phone === 'string' && normalizePhone(req.body.phone).length >= 8) {
      contact.phone = normalizePhone(req.body.phone);
    }
    if (typeof req.body?.email === 'string') {
      contact.email = req.body.email.trim() || undefined;
    }
    if (Array.isArray(req.body?.tags)) {
      contact.tags = req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 10);
    }
    if (typeof req.body?.notes === 'string') {
      contact.notes = req.body.notes.trim();
    }
    if (typeof req.body?.optedOut === 'boolean') {
      contact.optedOut = req.body.optedOut;
    }

    // Keep linked conversation name/phone in sync
    const conv = db.conversations.find((c) => c.tenantId === tenantId && c.contactId === contact.id);
    if (conv) {
      conv.contactName = contact.name;
      conv.contactPhone = contact.phone;
    }

    saveDb();
    res.json(contact);
  });

  app.delete('/api/whatsapp/contacts/:id', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const idx = db.contacts.findIndex((c) => c.id === req.params.id && c.tenantId === tenantId);
    if (idx === -1) {
      res.status(404).json({ error: 'Contact not found.' });
      return;
    }
    db.contacts.splice(idx, 1);
    saveDb();
    res.json({ success: true });
  });

  // --- Shared Inbox Conversations & Messages ---
  app.get('/api/whatsapp/conversations', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const list = db.conversations
      .filter((c) => c.tenantId === tenantId)
      .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
    res.json(list);
  });

  app.post('/api/whatsapp/conversations/start', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const contactId = String(req.body?.contactId || '').trim();
    const contact = db.contacts.find((c) => c.id === contactId && c.tenantId === tenantId);
    if (!contact) {
      res.status(404).json({ error: 'Contact not found.' });
      return;
    }
    let conv = db.conversations.find((c) => c.tenantId === tenantId && c.contactId === contact.id);
    if (!conv) {
      const nowIso = new Date().toISOString();
      conv = {
        id: createId('conv'),
        tenantId,
        contactId: contact.id,
        contactName: contact.name,
        contactPhone: contact.phone,
        lastMessage: 'Conversation started',
        lastMessageAt: nowIso,
        lastCustomerMessageAt: new Date(0).toISOString(),
        unread: 0,
        assignedAgentId: req.currentUser!.id,
        status: 'OPEN',
        aiPaused: false,
      };
      db.conversations.unshift(conv);
      saveDb();
    }
    res.json(conv);
  });

  app.get('/api/whatsapp/conversations/:id/messages', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const conv = db.conversations.find((c) => c.id === req.params.id && c.tenantId === tenantId);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    if (conv.unread > 0) {
      conv.unread = 0;
      saveDb();
    }
    const messages = db.messages
      .filter((m) => m.conversationId === conv.id && m.tenantId === tenantId)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    res.json(messages);
  });

  app.patch('/api/whatsapp/conversations/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const conv = db.conversations.find((c) => c.id === req.params.id && c.tenantId === tenantId);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    if (req.body?.assignedAgentId === null || typeof req.body?.assignedAgentId === 'string') {
      conv.assignedAgentId = req.body.assignedAgentId;
    }
    if (req.body?.status === 'OPEN' || req.body?.status === 'RESOLVED') {
      conv.status = req.body.status;
    }
    if (typeof req.body?.aiPaused === 'boolean') {
      conv.aiPaused = req.body.aiPaused;
    }
    saveDb();
    res.json(conv);
  });

  app.post('/api/whatsapp/conversations/:id/messages', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const conv = db.conversations.find((c) => c.id === req.params.id && c.tenantId === tenantId);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const messageType = req.body?.messageType === 'template' || req.body?.messageType === 'note'
      ? req.body.messageType
      : 'text';
    const text = String(req.body?.text || '').trim();
    const templateId = String(req.body?.templateId || '').trim();
    const variables = Array.isArray(req.body?.variables)
      ? req.body.variables.map((v: unknown) => String(v))
      : [];

    if (messageType === 'note') {
      if (!text) {
        res.status(400).json({ error: 'Note text cannot be empty.' });
        return;
      }
      const noteMsg: ChatMessage = {
        id: createId('msg'),
        conversationId: conv.id,
        tenantId,
        text,
        sender: 'system',
        status: 'DELIVERED',
        messageType: 'note',
        timestamp: new Date().toISOString(),
      };
      db.messages.push(noteMsg);
      saveDb();
      res.status(201).json(noteMsg);
      return;
    }

    // Enforce plan message limit
    const usage = getTenantUsage(db, tenantId);
    if (usage && usage.plan.limits.messages !== -1 && usage.messagesUsed >= usage.plan.limits.messages) {
      res.status(403).json({
        error: `Monthly message limit reached for the ${usage.plan.name} plan (${usage.plan.limits.messages}).`,
      });
      return;
    }

    // Enforce 24-hour customer care window for free-form text
    const hoursSinceCustomerMsg =
      (Date.now() - new Date(conv.lastCustomerMessageAt).getTime()) / (1000 * 60 * 60);
    if (messageType === 'text' && hoursSinceCustomerMsg > 24) {
      res.status(400).json({
        error: '24-hour customer service window has expired. Please send an approved template message instead.',
        code: 'WINDOW_EXPIRED',
      });
      return;
    }

    let finalBody = text;
    let sendResult: { ok: boolean; metaMessageId?: string; mode: 'LIVE' | 'SANDBOX'; error?: string };
    let templateName: string | undefined;

    if (messageType === 'template') {
      const tpl = db.templates.find(
        (t) => t.id === templateId && t.tenantId === tenantId && t.status === 'APPROVED'
      );
      if (!tpl) {
        res.status(400).json({ error: 'Please select an approved template.' });
        return;
      }
      templateName = tpl.name;
      finalBody = renderTemplateText(tpl.content, variables);
      sendResult = await dispatchMetaTemplateMessage({
        to: conv.contactPhone,
        templateName: tpl.name,
        language: tpl.language,
        variables,
      });
    } else {
      if (!text) {
        res.status(400).json({ error: 'Message text cannot be empty.' });
        return;
      }
      sendResult = await dispatchMetaTextMessage({
        to: conv.contactPhone,
        body: text,
      });
    }

    const msg: ChatMessage = {
      id: createId('msg'),
      conversationId: conv.id,
      tenantId,
      text: finalBody,
      sender: 'me',
      status: sendResult.ok ? 'SENT' : 'FAILED',
      messageType,
      templateName,
      timestamp: new Date().toISOString(),
      metaMessageId: sendResult.metaMessageId,
    };
    db.messages.push(msg);
    conv.lastMessage = finalBody;
    conv.lastMessageAt = msg.timestamp;
    const contact = db.contacts.find((c) => c.id === conv.contactId && c.tenantId === tenantId);
    if (contact) contact.lastInteraction = msg.timestamp;
    saveDb();

    if (!sendResult.ok) {
      res.status(502).json({ error: sendResult.error || 'Failed to send message via WhatsApp API.', message: msg });
      return;
    }
    res.status(201).json(msg);
  });

  // --- Broadcast Campaigns ---
  app.get('/api/whatsapp/broadcasts', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const list = db.broadcasts
      .filter((b) => b.tenantId === tenantId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json(list);
  });

  app.post('/api/whatsapp/broadcasts', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const name = String(req.body?.name || '').trim();
    const templateId = String(req.body?.templateId || '').trim();
    const audienceTag = String(req.body?.audienceTag || 'ALL').trim();
    const variables = Array.isArray(req.body?.variables)
      ? req.body.variables.map((v: unknown) => String(v))
      : [];
    const scheduledFor = req.body?.scheduledFor ? String(req.body.scheduledFor) : null;

    if (!name || !templateId) {
      res.status(400).json({ error: 'Broadcast name and template are required.' });
      return;
    }

    const template = db.templates.find(
      (t) => t.id === templateId && t.tenantId === tenantId && t.status === 'APPROVED'
    );
    if (!template) {
      res.status(400).json({ error: 'Selected template must be approved.' });
      return;
    }

    const eligibleContacts = db.contacts.filter((c) => {
      if (c.tenantId !== tenantId || c.optedOut) return false;
      if (audienceTag === 'ALL') return true;
      return c.tags.includes(audienceTag);
    });

    if (eligibleContacts.length === 0) {
      res.status(400).json({ error: 'No opted-in contacts match the selected audience.' });
      return;
    }

    const usage = getTenantUsage(db, tenantId);
    if (
      usage &&
      usage.plan.limits.messages !== -1 &&
      usage.messagesUsed + eligibleContacts.length > usage.plan.limits.messages
    ) {
      res.status(403).json({
        error: `This campaign (${eligibleContacts.length} msgs) exceeds your remaining ${usage.plan.name} plan quota.`,
      });
      return;
    }

    if (scheduledFor && new Date(scheduledFor).getTime() > Date.now()) {
      const scheduledCampaign = {
        id: createId('bc'),
        tenantId,
        name,
        templateId: template.id,
        templateName: template.name,
        audienceTag,
        variables,
        scheduledFor,
        status: 'SCHEDULED' as const,
        totalRecipients: eligibleContacts.length,
        sentCount: 0,
        deliveredCount: 0,
        readCount: 0,
        failedCount: 0,
        createdAt: new Date().toISOString(),
      };
      db.broadcasts.unshift(scheduledCampaign);
      saveDb();
      res.status(201).json(scheduledCampaign);
      return;
    }

    let sentCount = 0;
    let deliveredCount = 0;
    let failedCount = 0;
    const isLive = getWhatsAppConfig().isLive;

    for (const contact of eligibleContacts) {
      const personalizedVars = variables.map((v) =>
        v.replace(/\{name\}/gi, contact.name).replace(/\{phone\}/gi, contact.phone)
      );
      const sendRes = await dispatchMetaTemplateMessage({
        to: contact.phone,
        templateName: template.name,
        language: template.language,
        variables: personalizedVars,
      });
      if (sendRes.ok) {
        sentCount++;
        if (!isLive) deliveredCount++;
      } else {
        failedCount++;
      }
    }

    const campaign = {
      id: createId('bc'),
      tenantId,
      name,
      templateId: template.id,
      templateName: template.name,
      audienceTag,
      variables,
      scheduledFor: null,
      status: failedCount === eligibleContacts.length ? ('FAILED' as const) : ('COMPLETED' as const),
      totalRecipients: eligibleContacts.length,
      sentCount,
      deliveredCount,
      readCount: 0,
      failedCount,
      createdAt: new Date().toISOString(),
    };
    db.broadcasts.unshift(campaign);
    saveDb();
    res.status(201).json(campaign);
  });

  // --- AI Agent Config & Server-Side Gemini Chat ---
  app.get('/api/whatsapp/ai-agent', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    ensureTenantDefaults(db, tenantId, 'Workspace');
    const config = db.aiConfigs.find((c) => c.tenantId === tenantId);
    res.json({
      ...config,
      geminiConfigured: isGeminiConfigured(),
    });
  });

  app.put('/api/whatsapp/ai-agent', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    ensureTenantDefaults(db, tenantId, 'Workspace');
    const config = db.aiConfigs.find((c) => c.tenantId === tenantId)!;

    if (typeof req.body?.enabled === 'boolean') config.enabled = req.body.enabled;
    if (typeof req.body?.systemPrompt === 'string') config.systemPrompt = req.body.systemPrompt.trim();
    if (typeof req.body?.knowledgeBase === 'string') config.knowledgeBase = req.body.knowledgeBase.trim();
    if (typeof req.body?.greetingMessage === 'string') config.greetingMessage = req.body.greetingMessage.trim();
    if (Array.isArray(req.body?.handoffKeywords)) {
      config.handoffKeywords = req.body.handoffKeywords
        .map((k: unknown) => String(k).trim())
        .filter(Boolean)
        .slice(0, 20);
    }
    config.updatedAt = new Date().toISOString();
    saveDb();

    res.json({
      ...config,
      geminiConfigured: isGeminiConfigured(),
    });
  });

  app.post('/api/ai/chat', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), async (req: AuthenticatedRequest, res) => {
    const message = String(req.body?.message || '').trim();
    const systemPrompt = String(req.body?.systemPrompt || '').trim();
    const knowledgeBase = String(req.body?.knowledgeBase || '').trim();
    const history: AITurn[] = Array.isArray(req.body?.history)
      ? req.body.history
          .filter((h: any) => h && (h.role === 'user' || h.role === 'agent') && typeof h.content === 'string')
          .slice(-10)
      : [];

    if (!message) {
      res.status(400).json({ error: 'Message is required.' });
      return;
    }

    if (!isGeminiConfigured()) {
      res.status(503).json({
        error: 'Gemini API key is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    try {
      const reply = await generateAgentReply({
        message,
        systemPrompt: systemPrompt || 'You are a helpful WhatsApp Business customer support assistant.',
        knowledgeBase,
        history,
      });
      res.json({ reply });
    } catch (err: any) {
      console.error('Gemini API error:', err);
      const status = err?.status || err?.code || 500;
      const errMsg = err?.message || 'Failed to generate AI response.';
      res.status(status === 429 ? 429 : status === 403 ? 403 : 500).json({
        error: errMsg,
      });
    }
  });

  // --- Team Management ---
  app.get('/api/whatsapp/team', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const members = db.users
      .filter((u) => u.tenantId === tenantId)
      .map(sanitizeUser);
    res.json(members);
  });

  app.post('/api/whatsapp/team', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const usage = getTenantUsage(db, tenantId);
    if (usage && usage.plan.limits.agents !== -1 && usage.agentsUsed >= usage.plan.limits.agents) {
      res.status(403).json({
        error: `Team slot limit reached for the ${usage.plan.name} plan (${usage.plan.limits.agents}). Upgrade to invite more agents.`,
      });
      return;
    }

    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const role: UserRole =
      req.body?.role === 'ADMIN' || req.body?.role === 'MANAGER' || req.body?.role === 'AGENT'
        ? req.body.role
        : 'AGENT';

    if (name.length < 2 || !EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Valid name and email are required.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Temporary password must be at least 8 characters.' });
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'A user with this email already exists.' });
      return;
    }

    const member = {
      id: createId('u'),
      tenantId,
      name,
      email,
      role,
      avatar: name
        .split(/\s+/)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase(),
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    db.users.push(member);
    saveDb();
    res.status(201).json(sanitizeUser(member));
  });

  app.put('/api/whatsapp/team/:id', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const member = db.users.find((u) => u.id === req.params.id && u.tenantId === tenantId);
    if (!member) {
      res.status(404).json({ error: 'Team member not found.' });
      return;
    }
    if (member.role === 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Cannot modify Super Admin role here.' });
      return;
    }
    if (req.body?.role === 'ADMIN' || req.body?.role === 'MANAGER' || req.body?.role === 'AGENT') {
      member.role = req.body.role;
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      member.name = req.body.name.trim();
    }
    saveDb();
    res.json(sanitizeUser(member));
  });

  app.delete('/api/whatsapp/team/:id', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    if (req.params.id === req.currentUser!.id) {
      res.status(400).json({ error: 'You cannot remove your own account.' });
      return;
    }
    const idx = db.users.findIndex((u) => u.id === req.params.id && u.tenantId === tenantId);
    if (idx === -1) {
      res.status(404).json({ error: 'Team member not found.' });
      return;
    }
    if (db.users[idx].role === 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Cannot remove the Super Admin account.' });
      return;
    }
    db.users.splice(idx, 1);
    saveDb();
    res.json({ success: true });
  });

  // --- Settings (safe: never exposes raw secrets) ---
  app.get('/api/whatsapp/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    ensureTenantDefaults(db, tenantId, 'Workspace');
    const prefs = db.tenantPrefs.find((p) => p.tenantId === tenantId)!;
    const cfg = getWhatsAppConfig();
    const webhookConfig = buildWebhookConfig(req, prefs, cfg);
    res.json({
      tenantId,
      businessName: prefs.businessName,
      emailNotifications: prefs.emailNotifications,
      pushNotifications: prefs.pushNotifications,
      optOutKeywords: prefs.optOutKeywords,
      callbackUrl: webhookConfig.activeCallbackUrl,
      webhookConfig,
      credentialsConfigured: {
        whatsappToken: Boolean(cfg.accessToken),
        phoneNumberId: Boolean(cfg.phoneNumberId),
        businessAccountId: Boolean(cfg.businessId),
        metaAppSecret: Boolean(cfg.metaAppSecret),
        verifyToken: Boolean(prefs.customVerifyToken || cfg.verifyToken),
        geminiApiKey: isGeminiConfigured(),
      },
      verifyTokenHint: webhookConfig.verifyTokenHint,
      mode: cfg.isLive ? 'LIVE' : 'SANDBOX',
    });
  });

  app.put('/api/whatsapp/settings', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    ensureTenantDefaults(db, tenantId, 'Workspace');
    const prefs = db.tenantPrefs.find((p) => p.tenantId === tenantId)!;

    if (typeof req.body?.businessName === 'string' && req.body.businessName.trim()) {
      prefs.businessName = req.body.businessName.trim();
      const tenant = db.tenants.find((t) => t.id === tenantId);
      if (tenant) tenant.name = prefs.businessName;
    }
    if (typeof req.body?.emailNotifications === 'boolean') {
      prefs.emailNotifications = req.body.emailNotifications;
    }
    if (typeof req.body?.pushNotifications === 'boolean') {
      prefs.pushNotifications = req.body.pushNotifications;
    }
    if (Array.isArray(req.body?.optOutKeywords)) {
      prefs.optOutKeywords = req.body.optOutKeywords
        .map((k: unknown) => String(k).trim().toUpperCase())
        .filter(Boolean)
        .slice(0, 15);
    }
    saveDb();

    const cfg = getWhatsAppConfig();
    const webhookConfig = buildWebhookConfig(req, prefs, cfg);
    res.json({
      tenantId,
      businessName: prefs.businessName,
      emailNotifications: prefs.emailNotifications,
      pushNotifications: prefs.pushNotifications,
      optOutKeywords: prefs.optOutKeywords,
      callbackUrl: webhookConfig.activeCallbackUrl,
      webhookConfig,
      credentialsConfigured: {
        whatsappToken: Boolean(cfg.accessToken),
        phoneNumberId: Boolean(cfg.phoneNumberId),
        businessAccountId: Boolean(cfg.businessId),
        metaAppSecret: Boolean(cfg.metaAppSecret),
        verifyToken: Boolean(prefs.customVerifyToken || cfg.verifyToken),
        geminiApiKey: isGeminiConfigured(),
      },
      verifyTokenHint: webhookConfig.verifyTokenHint,
      mode: cfg.isLive ? 'LIVE' : 'SANDBOX',
    });
  });

  // --- Editable Webhook Configuration (defaults preserved from server env) ---
  app.get('/api/whatsapp/webhooks/config', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    ensureTenantDefaults(db, tenantId, 'Workspace');
    const prefs = db.tenantPrefs.find((p) => p.tenantId === tenantId)!;
    res.json(buildWebhookConfig(req, prefs, getWhatsAppConfig()));
  });

  app.put('/api/whatsapp/webhooks/config', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    ensureTenantDefaults(db, tenantId, 'Workspace');
    const prefs = db.tenantPrefs.find((p) => p.tenantId === tenantId)!;

    if (req.body?.resetToDefault === true) {
      delete prefs.customCallbackUrl;
      delete prefs.customVerifyToken;
      delete prefs.webhookEnabled;
      delete prefs.webhookFields;
      delete prefs.webhookLogLimit;
      saveDb();
      res.json(buildWebhookConfig(req, prefs, getWhatsAppConfig()));
      return;
    }

    if (req.body?.customCallbackUrl !== undefined) {
      const validated = validateHttpsWebhookUrl(String(req.body.customCallbackUrl || ''));
      if (validated === null) {
        res.status(400).json({ error: 'Callback URL must be a valid https:// or http:// URL.' });
        return;
      }
      if (validated) prefs.customCallbackUrl = validated;
      else delete prefs.customCallbackUrl;
    }

    if (req.body?.clearCustomVerifyToken === true) {
      delete prefs.customVerifyToken;
    } else if (typeof req.body?.customVerifyToken === 'string' && req.body.customVerifyToken.trim()) {
      const tokenVal = req.body.customVerifyToken.trim();
      if (tokenVal.length < 4 || tokenVal.length > 128) {
        res.status(400).json({ error: 'Verify token must be between 4 and 128 characters.' });
        return;
      }
      prefs.customVerifyToken = tokenVal;
    }

    if (typeof req.body?.webhookEnabled === 'boolean') {
      prefs.webhookEnabled = req.body.webhookEnabled;
    }

    if (Array.isArray(req.body?.webhookFields)) {
      const filtered = req.body.webhookFields
        .map((f: unknown) => String(f).trim())
        .filter((f: string): f is WebhookFieldOption =>
          ALLOWED_WEBHOOK_FIELDS.includes(f as WebhookFieldOption)
        );
      if (filtered.length === 0) {
        res.status(400).json({ error: 'Select at least one webhook field to subscribe.' });
        return;
      }
      prefs.webhookFields = Array.from(new Set(filtered));
    }

    if (req.body?.webhookLogLimit !== undefined) {
      const n = Number(req.body.webhookLogLimit);
      if (!Number.isFinite(n) || n < 50 || n > 500) {
        res.status(400).json({ error: 'Log retention limit must be between 50 and 500.' });
        return;
      }
      prefs.webhookLogLimit = Math.round(n);
    }

    saveDb();
    res.json(buildWebhookConfig(req, prefs, getWhatsAppConfig()));
  });

  // --- Webhook Logs & Simulator ---
  app.get('/api/whatsapp/webhooks', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const logs = db.webhookLogs
      .filter((l) => l.tenantId === tenantId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 100);
    res.json(logs);
  });

  app.post('/api/whatsapp/webhooks/simulate', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenantId = req.currentUser!.tenantId;
    const fromPhone = normalizePhone(String(req.body?.fromPhone || '+919811100001'));
    const senderName = String(req.body?.senderName || 'Test Customer').trim();
    const textBody = String(req.body?.text || '').trim();

    if (!textBody) {
      res.status(400).json({ error: 'Test message body is required.' });
      return;
    }

    const simulatedPayload = {
      object: 'whatsapp_business_account',
      simulated: true,
      entry: [
        {
          id: 'sandbox_entry',
          changes: [
            {
              field: 'messages',
              value: {
                contacts: [{ profile: { name: senderName }, wa_id: fromPhone.replace(/\D/g, '') }],
                messages: [{ id: createId('wamid'), from: fromPhone, type: 'text', text: { body: textBody } }],
              },
            },
          ],
        },
      ],
    };

    db.webhookLogs.unshift({
      id: createId('wl'),
      tenantId,
      event: 'messages (simulated)',
      status: 'SUCCESS',
      signatureVerified: true,
      timestamp: new Date().toISOString(),
      payload: JSON.stringify(simulatedPayload),
    });

    const result = await processIncomingMessage({
      tenantId,
      fromPhone,
      senderName,
      textBody,
    });

    res.json({ success: true, ...result });
  });

  // --- SaaS Plans, Subscription & Super Admin Tenants ---
  app.get('/api/saas/plans', (_req, res) => {
    res.json(getDb().plans);
  });

  app.get('/api/saas/subscription', requireAuth, (req: AuthenticatedRequest, res) => {
    const usage = getTenantUsage(getDb(), req.currentUser!.tenantId);
    if (!usage) {
      res.status(404).json({ error: 'Workspace subscription not found.' });
      return;
    }
    res.json(usage);
  });

  app.post('/api/saas/subscription/change', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const planId = String(req.body?.planId || '');
    const plan = db.plans.find((p) => p.id === planId);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const tenant = db.tenants.find((t) => t.id === req.currentUser!.tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }
    tenant.planId = plan.id;
    tenant.status = 'ACTIVE';
    saveDb();
    res.json(getTenantUsage(db, tenant.id));
  });

  app.get('/api/saas/tenants', requireAuth, requireRole('SUPER_ADMIN'), (_req, res) => {
    const db = getDb();
    const enriched = db.tenants.map((t) => {
      const plan = db.plans.find((p) => p.id === t.planId) || db.plans[0];
      return {
        ...t,
        planName: plan.name,
        mrr: t.status === 'ACTIVE' ? plan.price : 0,
        contactsCount: db.contacts.filter((c) => c.tenantId === t.id).length,
        agentsCount: db.users.filter((u) => u.tenantId === t.id).length,
      };
    });
    res.json(enriched);
  });

  app.post('/api/saas/tenants', requireAuth, requireRole('SUPER_ADMIN'), (req, res) => {
    const db = getDb();
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const planId = String(req.body?.planId || 'p1');
    const status = ['ACTIVE', 'TRIAL', 'SUSPENDED'].includes(req.body?.status) ? req.body.status : 'TRIAL';

    if (name.length < 2 || !EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Company name and valid email are required.' });
      return;
    }
    const tenant = {
      id: createId('t'),
      name,
      email,
      planId: db.plans.some((p) => p.id === planId) ? planId : 'p1',
      status,
      createdAt: new Date().toISOString(),
    };
    db.tenants.unshift(tenant);
    ensureTenantDefaults(db, tenant.id, tenant.name);
    saveDb();
    res.status(201).json(tenant);
  });

  app.put('/api/saas/tenants/:id', requireAuth, requireRole('SUPER_ADMIN'), (req, res) => {
    const db = getDb();
    const tenant = db.tenants.find((t) => t.id === req.params.id);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found.' });
      return;
    }
    if (['ACTIVE', 'TRIAL', 'SUSPENDED'].includes(req.body?.status)) {
      tenant.status = req.body.status;
    }
    if (typeof req.body?.planId === 'string' && db.plans.some((p) => p.id === req.body.planId)) {
      tenant.planId = req.body.planId;
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      tenant.name = req.body.name.trim();
    }
    saveDb();
    res.json(tenant);
  });

  app.post('/api/saas/tenants/:id/impersonate', requireAuth, requireRole('SUPER_ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tenant = db.tenants.find((t) => t.id === req.params.id);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found.' });
      return;
    }
    const adminUser = db.users.find((u) => u.id === req.currentUser!.id)!;
    const session = createSession({
      userId: adminUser.id,
      tenantId: tenant.id,
      role: 'ADMIN',
      impersonatingFromUserId: adminUser.id,
    });
    res.json({
      token: session.token,
      user: { ...sanitizeUser(adminUser), tenantId: tenant.id, role: 'ADMIN' as UserRole },
      tenant,
      isImpersonating: true,
    });
  });

  // --- Meta WhatsApp Cloud API Webhooks ---
  app.get('/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const db = getDb();
    const defaultTenantId = db.tenants[0]?.id || 't1';
    const defaultPrefs = db.tenantPrefs.find((p) => p.tenantId === defaultTenantId);
    const expectedToken = (defaultPrefs?.customVerifyToken || '').trim() || getWhatsAppConfig().verifyToken;

    if (!mode || !token) {
      res.status(400).send('Missing hub.mode or hub.verify_token');
      return;
    }

    if (mode === 'subscribe' && expectedToken && token === expectedToken) {
      console.log('WEBHOOK_VERIFIED');
      res.status(200).send(String(challenge || ''));
      return;
    }
    res.sendStatus(403);
  });

  app.post('/webhook', (req: RawBodyRequest, res) => {
    const cfg = getWhatsAppConfig();
    const signatureValid = verifyMetaSignature(req, cfg.metaAppSecret);

    const db = getDb();
    const defaultTenantId = db.tenants[0]?.id || 't1';

    if (!signatureValid) {
      db.webhookLogs.unshift({
        id: createId('wl'),
        tenantId: defaultTenantId,
        event: 'signature_mismatch',
        status: 'FAILED',
        signatureVerified: false,
        timestamp: new Date().toISOString(),
        payload: JSON.stringify({ error: 'Invalid X-Hub-Signature-256 header' }),
      });
      saveDb();
      res.sendStatus(403);
      return;
    }

    const body = req.body;

    // Immediately acknowledge Meta so retries/timeouts do not duplicate messages
    res.status(200).send('EVENT_RECEIVED');

    setImmediate(async () => {
      try {
        const entries = Array.isArray(body?.entry) ? body.entry : [];
        if (entries.length === 0) {
          db.webhookLogs.unshift({
            id: createId('wl'),
            tenantId: defaultTenantId,
            event: 'ping',
            status: 'SUCCESS',
            signatureVerified: Boolean(cfg.metaAppSecret),
            timestamp: new Date().toISOString(),
            payload: JSON.stringify(body || {}),
          });
          saveDb();
          return;
        }

        for (const entry of entries) {
          const changes = Array.isArray(entry?.changes) ? entry.changes : [];
          for (const change of changes) {
            const field = String(change?.field || 'messages');
            const value = change?.value;

            // Route to matching tenant using metadata.phone_number_id when available
            const incomingPhoneId = value?.metadata?.phone_number_id ? String(value.metadata.phone_number_id) : '';
            const matchedNum = incomingPhoneId ? db.numbers.find((n) => n.id === incomingPhoneId) : undefined;
            const targetTenantId = matchedNum?.tenantId || defaultTenantId;
            const targetPrefs = db.tenantPrefs.find((p) => p.tenantId === targetTenantId);
            const activeFields = getEffectiveWebhookFields(targetPrefs);
            const logLimit = getEffectiveLogLimit(targetPrefs);
            const isWebhookActive = targetPrefs?.webhookEnabled !== false;

            db.webhookLogs.unshift({
              id: createId('wl'),
              tenantId: targetTenantId,
              event: isWebhookActive ? field : `${field} (paused)`,
              status: 'SUCCESS',
              signatureVerified: Boolean(cfg.metaAppSecret),
              timestamp: new Date().toISOString(),
              payload: JSON.stringify({ entryId: entry?.id, field, value }),
            });
            if (db.webhookLogs.length > logLimit) {
              db.webhookLogs = db.webhookLogs.slice(0, logLimit);
            }

            if (!isWebhookActive || !activeFields.includes(field as WebhookFieldOption)) {
              continue;
            }

            if (field === 'messages' && value) {
              const messages = Array.isArray(value.messages) ? value.messages : [];
              const contacts = Array.isArray(value.contacts) ? value.contacts : [];
              for (const m of messages) {
                const fromPhone = String(m.from || '');
                const matchedContact = contacts.find((c: any) => String(c.wa_id) === fromPhone);
                const senderName = String(matchedContact?.profile?.name || fromPhone);
                const textBody = extractIncomingMessageText(m);
                if (fromPhone) {
                  await processIncomingMessage({
                    tenantId: targetTenantId,
                    fromPhone,
                    senderName,
                    textBody,
                    metaMessageId: m.id ? String(m.id) : undefined,
                  });
                }
              }

              // Delivery / Read status updates
              const statuses = Array.isArray(value.statuses) ? value.statuses : [];
              for (const st of statuses) {
                const msg = db.messages.find((x) => x.metaMessageId && x.metaMessageId === st.id);
                if (msg && st.status) {
                  const upper = String(st.status).toUpperCase();
                  if (upper === 'SENT' || upper === 'DELIVERED' || upper === 'READ' || upper === 'FAILED') {
                    msg.status = upper;
                  }
                }
              }
            }

            if (field === 'message_template_status_update' && value?.message_template_name) {
              const tpl = db.templates.find(
                (t) => t.tenantId === targetTenantId && t.name === value.message_template_name
              );
              if (tpl && value.event) {
                const upper = String(value.event).toUpperCase();
                if (upper === 'APPROVED' || upper === 'PENDING' || upper === 'REJECTED') {
                  tpl.status = upper;
                }
              }
            }

            if (field === 'phone_number_quality_update' && value?.display_phone_number) {
              const num = db.numbers.find(
                (n) =>
                  n.tenantId === targetTenantId &&
                  normalizePhone(n.display_phone_number) === normalizePhone(String(value.display_phone_number))
              );
              if (num && value.current_limit) {
                num.quality_rating = value.event === 'FLAGGED' ? 'YELLOW' : 'GREEN';
              }
            }
          }
        }
        saveDb();
      } catch (err) {
        console.error('Webhook processing error:', err);
      }
    });
  });

  // --- Vite / Static Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
    if (!getWhatsAppConfig().isLive) {
      console.log('WhatsApp Cloud API running in SANDBOX mode until WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID are set.');
    }
  });
}

startServer();
