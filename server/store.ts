import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AIAgentConfig,
  BroadcastCampaign,
  ChatMessage,
  Contact,
  Conversation,
  SubscriptionPlan,
  Tenant,
  User,
  WebhookLog,
  WhatsAppNumber,
  WhatsAppTemplate,
} from '../src/types.ts';

export interface StoredUser extends User {
  passwordHash: string;
}

export interface StoredTenantPrefs {
  tenantId: string;
  businessName: string;
  emailNotifications: boolean;
  pushNotifications: boolean;
  optOutKeywords: string[];
  customCallbackUrl?: string;
  customVerifyToken?: string;
  webhookEnabled?: boolean;
  webhookFields?: string[];
  webhookLogLimit?: number;
}

export interface AppDatabase {
  users: StoredUser[];
  tenants: Tenant[];
  plans: SubscriptionPlan[];
  numbers: WhatsAppNumber[];
  templates: WhatsAppTemplate[];
  contacts: Contact[];
  conversations: Conversation[];
  messages: ChatMessage[];
  broadcasts: BroadcastCampaign[];
  aiConfigs: AIAgentConfig[];
  webhookLogs: WebhookLog[];
  tenantPrefs: StoredTenantPrefs[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'app-store.json');

function assertConfinedPath(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return resolved;
}

export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function createDefaultPlans(): SubscriptionPlan[] {
  return [
    {
      id: 'p1',
      name: 'Starter',
      price: 29,
      interval: 'month',
      features: [
        '1,000 Messages / month',
        'Up to 500 CRM Contacts',
        '1 Team Agent Slot',
        'Template Manager & Preview',
      ],
      limits: { messages: 1000, contacts: 500, agents: 1 },
    },
    {
      id: 'p2',
      name: 'Professional',
      price: 79,
      interval: 'month',
      features: [
        '10,000 Messages / month',
        'Up to 5,000 CRM Contacts',
        '5 Team Agent Slots',
        'AI Support Agent & Auto-Reply',
        'Broadcast Campaigns & Analytics',
      ],
      limits: { messages: 10000, contacts: 5000, agents: 5 },
    },
    {
      id: 'p3',
      name: 'Enterprise',
      price: 199,
      interval: 'month',
      features: [
        'Unlimited Messages',
        'Unlimited CRM Contacts',
        'Unlimited Agent Slots',
        'Priority Webhook Monitoring',
        'Reseller & Multi-Tenant Tools',
      ],
      limits: { messages: -1, contacts: -1, agents: -1 },
    },
  ];
}

function createInitialDb(): AppDatabase {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

  return {
    users: [],
    plans: createDefaultPlans(),
    tenants: [
      {
        id: 't1',
        name: 'Primary Workspace',
        email: 'owner@wacloud.local',
        status: 'ACTIVE',
        planId: 'p3',
        createdAt: hoursAgo(24 * 45),
      },
      {
        id: 't2',
        name: 'Global Tech Solutions',
        email: 'admin@globaltech.com',
        status: 'ACTIVE',
        planId: 'p2',
        createdAt: hoursAgo(24 * 30),
      },
      {
        id: 't3',
        name: 'Fresh Foods Ltd',
        email: 'owner@freshfoods.io',
        status: 'TRIAL',
        planId: 'p1',
        createdAt: hoursAgo(24 * 6),
      },
    ],
    numbers: [
      {
        id: '1092384756',
        tenantId: 't1',
        display_phone_number: '+91 98765 43210',
        verified_name: 'Main Support Line',
        status: 'CONNECTED',
        quality_rating: 'GREEN',
      },
      {
        id: '2938475610',
        tenantId: 't1',
        display_phone_number: '+91 98765 00112',
        verified_name: 'Sales & Broadcast',
        status: 'CONNECTED',
        quality_rating: 'YELLOW',
      },
    ],
    templates: [
      {
        id: 'tpl_1',
        tenantId: 't1',
        name: 'welcome_message',
        status: 'APPROVED',
        category: 'UTILITY',
        language: 'en_US',
        content: 'Welcome to {{1}}! We are excited to have you on board. Reply anytime and our team will assist you.',
      },
      {
        id: 'tpl_2',
        tenantId: 't1',
        name: 'order_update',
        status: 'APPROVED',
        category: 'UTILITY',
        language: 'en_US',
        content: 'Hi {{1}}, your order #{{2}} has been shipped and is on its way! Track it here: {{3}}',
      },
      {
        id: 'tpl_3',
        tenantId: 't1',
        name: 'festive_offer',
        status: 'PENDING',
        category: 'MARKETING',
        language: 'en_US',
        content: 'Special Offer for {{1}}! Enjoy {{2}}% off your next order. Reply STOP to unsubscribe.',
      },
    ],
    contacts: [
      {
        id: 'c1',
        tenantId: 't1',
        name: 'Aarav Verma',
        phone: '+919811100001',
        email: 'aarav@example.com',
        tags: ['VIP', 'Customer'],
        optedOut: false,
        lastInteraction: hoursAgo(1),
        notes: 'Interested in annual Professional plan upgrade.',
      },
      {
        id: 'c2',
        tenantId: 't1',
        name: 'Neha Kapoor',
        phone: '+919811100002',
        email: 'neha@example.com',
        tags: ['Lead'],
        optedOut: false,
        lastInteraction: hoursAgo(28),
        notes: 'Requested product demo brochure.',
      },
      {
        id: 'c3',
        tenantId: 't1',
        name: 'Rohan Mehta',
        phone: '+919811100003',
        email: 'rohan@example.com',
        tags: ['Support', 'Customer'],
        optedOut: false,
        lastInteraction: hoursAgo(5),
        notes: 'Order #1248 tracking inquiry.',
      },
    ],
    conversations: [
      {
        id: 'conv_1',
        tenantId: 't1',
        contactId: 'c1',
        contactName: 'Aarav Verma',
        contactPhone: '+919811100001',
        lastMessage: 'Hi, can you share details of your annual plan?',
        lastMessageAt: hoursAgo(1),
        lastCustomerMessageAt: hoursAgo(1),
        unread: 1,
        assignedAgentId: null,
        status: 'OPEN',
        aiPaused: false,
      },
      {
        id: 'conv_2',
        tenantId: 't1',
        contactId: 'c2',
        contactName: 'Neha Kapoor',
        contactPhone: '+919811100002',
        lastMessage: 'Thanks for the quick response!',
        lastMessageAt: hoursAgo(28),
        lastCustomerMessageAt: hoursAgo(28),
        unread: 0,
        assignedAgentId: null,
        status: 'OPEN',
        aiPaused: false,
      },
      {
        id: 'conv_3',
        tenantId: 't1',
        contactId: 'c3',
        contactName: 'Rohan Mehta',
        contactPhone: '+919811100003',
        lastMessage: 'Can I get tracking for order #1248?',
        lastMessageAt: hoursAgo(5),
        lastCustomerMessageAt: hoursAgo(5),
        unread: 1,
        assignedAgentId: null,
        status: 'OPEN',
        aiPaused: false,
      },
    ],
    messages: [
      {
        id: 'msg_1',
        conversationId: 'conv_1',
        tenantId: 't1',
        text: 'Hello Aarav! Welcome to WA Cloud support. How can we help?',
        sender: 'me',
        status: 'READ',
        messageType: 'text',
        timestamp: hoursAgo(1.2),
      },
      {
        id: 'msg_2',
        conversationId: 'conv_1',
        tenantId: 't1',
        text: 'Hi, can you share details of your annual plan?',
        sender: 'them',
        status: 'READ',
        messageType: 'text',
        timestamp: hoursAgo(1),
      },
      {
        id: 'msg_3',
        conversationId: 'conv_2',
        tenantId: 't1',
        text: 'Here is our updated brochure link for the Pro tier.',
        sender: 'me',
        status: 'READ',
        messageType: 'text',
        timestamp: hoursAgo(29),
      },
      {
        id: 'msg_4',
        conversationId: 'conv_2',
        tenantId: 't1',
        text: 'Thanks for the quick response!',
        sender: 'them',
        status: 'READ',
        messageType: 'text',
        timestamp: hoursAgo(28),
      },
      {
        id: 'msg_5',
        conversationId: 'conv_3',
        tenantId: 't1',
        text: 'Can I get tracking for order #1248?',
        sender: 'them',
        status: 'READ',
        messageType: 'text',
        timestamp: hoursAgo(5),
      },
    ],
    broadcasts: [
      {
        id: 'bc_1',
        tenantId: 't1',
        name: 'Welcome Onboarding Batch',
        templateId: 'tpl_1',
        templateName: 'welcome_message',
        audienceTag: 'Customer',
        variables: ['WA Cloud'],
        scheduledFor: null,
        status: 'COMPLETED',
        totalRecipients: 2,
        sentCount: 2,
        deliveredCount: 2,
        readCount: 1,
        failedCount: 0,
        createdAt: hoursAgo(48),
      },
    ],
    aiConfigs: [
      {
        tenantId: 't1',
        enabled: false,
        systemPrompt:
          'You are a friendly, concise WhatsApp Business support assistant. Answer customer questions clearly in the language they write in (English or Hindi/Hinglish). If a customer asks for a human agent or billing refund, let them know a team member will take over shortly.',
        knowledgeBase:
          'Support Hours: Monday to Saturday, 9:00 AM - 7:00 PM IST.\nStarter Plan: $29/mo (1,000 msgs, 500 contacts, 1 agent).\nProfessional Plan: $79/mo (10,000 msgs, 5,000 contacts, 5 agents, AI Agent).\nEnterprise Plan: $199/mo (Unlimited msgs, contacts, agents).',
        handoffKeywords: ['agent', 'human', 'manager', 'refund', 'complaint'],
        greetingMessage: 'Hi! I am your automated support assistant. How can I help you today?',
        updatedAt: hoursAgo(12),
      },
    ],
    webhookLogs: [
      {
        id: 'wl_1',
        tenantId: 't1',
        event: 'messages',
        status: 'SUCCESS',
        signatureVerified: true,
        timestamp: hoursAgo(1),
        payload: JSON.stringify({
          object: 'whatsapp_business_account',
          entry: [{ id: '106555', changes: [{ field: 'messages', value: { messages: [{ from: '919811100001', type: 'text', text: { body: 'Hi, can you share details of your annual plan?' } }] } }] }],
        }),
      },
      {
        id: 'wl_2',
        tenantId: 't1',
        event: 'message_template_status_update',
        status: 'SUCCESS',
        signatureVerified: true,
        timestamp: hoursAgo(18),
        payload: JSON.stringify({
          event: 'APPROVED',
          message_template_name: 'order_update',
          message_template_language: 'en_US',
        }),
      },
    ],
    tenantPrefs: [
      {
        tenantId: 't1',
        businessName: 'WA Cloud Workspace',
        emailNotifications: true,
        pushNotifications: false,
        optOutKeywords: ['STOP', 'UNSUBSCRIBE', 'CANCEL'],
      },
    ],
  };
}

let dbInstance: AppDatabase | null = null;

export function getDb(): AppDatabase {
  if (dbInstance) return dbInstance;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const safePath = assertConfinedPath(STORE_PATH);
    if (fs.existsSync(safePath)) {
      const raw = fs.readFileSync(safePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<AppDatabase>;
      const fallback = createInitialDb();
      dbInstance = {
        users: Array.isArray(parsed.users) ? parsed.users : fallback.users,
        tenants: Array.isArray(parsed.tenants) && parsed.tenants.length > 0 ? parsed.tenants : fallback.tenants,
        plans: Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : fallback.plans,
        numbers: Array.isArray(parsed.numbers) ? parsed.numbers : fallback.numbers,
        templates: Array.isArray(parsed.templates) ? parsed.templates : fallback.templates,
        contacts: Array.isArray(parsed.contacts) ? parsed.contacts : fallback.contacts,
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : fallback.conversations,
        messages: Array.isArray(parsed.messages) ? parsed.messages : fallback.messages,
        broadcasts: Array.isArray(parsed.broadcasts) ? parsed.broadcasts : fallback.broadcasts,
        aiConfigs: Array.isArray(parsed.aiConfigs) ? parsed.aiConfigs : fallback.aiConfigs,
        webhookLogs: Array.isArray(parsed.webhookLogs) ? parsed.webhookLogs : fallback.webhookLogs,
        tenantPrefs: Array.isArray(parsed.tenantPrefs) ? parsed.tenantPrefs : fallback.tenantPrefs,
      };
      return dbInstance;
    }
  } catch (err) {
    console.warn('Initializing fresh app store:', err);
  }
  dbInstance = createInitialDb();
  saveDb();
  return dbInstance;
}

export function saveDb(): void {
  if (!dbInstance) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const safePath = assertConfinedPath(STORE_PATH);
    const tmpPath = assertConfinedPath(path.resolve(DATA_DIR, 'app-store.json.tmp'));
    fs.writeFileSync(tmpPath, JSON.stringify(dbInstance, null, 2), 'utf-8');
    fs.renameSync(tmpPath, safePath);
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

export function sanitizeUser(user: StoredUser): User {
  const { passwordHash: _ignored, ...safe } = user;
  return safe;
}

export function ensureTenantDefaults(db: AppDatabase, tenantId: string, businessName: string): void {
  if (!db.aiConfigs.some((c) => c.tenantId === tenantId)) {
    db.aiConfigs.push({
      tenantId,
      enabled: false,
      systemPrompt:
        'You are a friendly, concise WhatsApp Business support assistant. Answer customer questions clearly in the language they write in.',
      knowledgeBase: `Business: ${businessName}. Support available Monday to Saturday.`,
      handoffKeywords: ['agent', 'human', 'manager', 'refund'],
      greetingMessage: `Hi! Welcome to ${businessName}. How can we help you today?`,
      updatedAt: new Date().toISOString(),
    });
  }
  if (!db.tenantPrefs.some((p) => p.tenantId === tenantId)) {
    db.tenantPrefs.push({
      tenantId,
      businessName,
      emailNotifications: true,
      pushNotifications: false,
      optOutKeywords: ['STOP', 'UNSUBSCRIBE', 'CANCEL'],
    });
  }
  if (!db.templates.some((t) => t.tenantId === tenantId)) {
    db.templates.push({
      id: createId('tpl'),
      tenantId,
      name: 'welcome_message',
      status: 'APPROVED',
      category: 'UTILITY',
      language: 'en_US',
      content: `Welcome to ${businessName}! How can we assist you today?`,
    });
  }
}

export function getTenantPlan(db: AppDatabase, tenantId: string): { tenant: Tenant; plan: SubscriptionPlan } | null {
  const tenant = db.tenants.find((t) => t.id === tenantId);
  if (!tenant) return null;
  const plan = db.plans.find((p) => p.id === tenant.planId) || db.plans[0];
  return { tenant, plan };
}

export function getTenantUsage(db: AppDatabase, tenantId: string) {
  const found = getTenantPlan(db, tenantId);
  if (!found) return null;
  const contactsUsed = db.contacts.filter((c) => c.tenantId === tenantId).length;
  const agentsUsed = db.users.filter((u) => u.tenantId === tenantId).length;
  const messagesUsed = db.messages.filter(
    (m) => m.tenantId === tenantId && (m.sender === 'me' || m.sender === 'ai') && m.messageType !== 'note'
  ).length;
  return {
    tenant: found.tenant,
    plan: found.plan,
    contactsUsed,
    agentsUsed,
    messagesUsed,
  };
}
