export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'AGENT';

export interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  interval: 'month' | 'year';
  features: string[];
  limits: {
    messages: number; // -1 for unlimited
    contacts: number;
    agents: number;
  };
}

export interface Tenant {
  id: string;
  name: string;
  email: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'TRIAL';
  planId: string;
  createdAt: string;
}

export interface TenantUsage {
  messagesUsed: number;
  contactsUsed: number;
  agentsUsed: number;
  plan: SubscriptionPlan;
  tenant: Tenant;
}

export interface User {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  role: UserRole;
  avatar?: string;
  createdAt?: string;
}

export interface Contact {
  id: string;
  tenantId: string;
  name: string;
  phone: string;
  email?: string;
  tags: string[];
  optedOut: boolean;
  lastInteraction: string;
  notes?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  tenantId: string;
  text: string;
  sender: 'me' | 'them' | 'ai' | 'system';
  status: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  messageType: 'text' | 'template' | 'note';
  templateName?: string;
  timestamp: string;
  metaMessageId?: string;
}

export interface Conversation {
  id: string;
  tenantId: string;
  contactId: string;
  contactName: string;
  contactPhone: string;
  lastMessage: string;
  lastMessageAt: string;
  lastCustomerMessageAt: string;
  unread: number;
  assignedAgentId?: string | null;
  status: 'OPEN' | 'RESOLVED';
  aiPaused: boolean;
}

export interface WhatsAppStats {
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  cost: number;
  currency: string;
  activeConversations: number;
  totalContacts: number;
  optedOutContacts: number;
  daily: {
    date: string;
    sent: number;
    delivered: number;
    read: number;
  }[];
}

export interface WhatsAppNumber {
  id: string;
  tenantId: string;
  display_phone_number: string;
  verified_name: string;
  status: 'CONNECTED' | 'DISCONNECTED' | 'PENDING' | 'FLAGGED';
  quality_rating: 'GREEN' | 'YELLOW' | 'RED' | 'UNKNOWN';
}

export interface WhatsAppTemplate {
  id: string;
  tenantId: string;
  name: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
  language: string;
  content: string;
}

export interface BroadcastCampaign {
  id: string;
  tenantId: string;
  name: string;
  templateId: string;
  templateName: string;
  audienceTag: string; // 'ALL' or specific tag
  variables: string[];
  scheduledFor?: string | null;
  status: 'COMPLETED' | 'SCHEDULED' | 'RUNNING' | 'FAILED';
  totalRecipients: number;
  sentCount: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  createdAt: string;
}

export interface AIAgentConfig {
  tenantId: string;
  enabled: boolean;
  systemPrompt: string;
  knowledgeBase: string;
  handoffKeywords: string[];
  greetingMessage: string;
  updatedAt: string;
}

export interface WebhookLog {
  id: string;
  tenantId: string;
  event: string;
  status: 'SUCCESS' | 'FAILED' | 'PENDING';
  signatureVerified: boolean;
  timestamp: string;
  payload: string;
}

export type WebhookFieldOption =
  | 'messages'
  | 'message_template_status_update'
  | 'phone_number_quality_update'
  | 'account_update';

export interface WebhookConfig {
  defaultCallbackUrl: string;
  customCallbackUrl: string;
  activeCallbackUrl: string;
  verifyTokenSource: 'default' | 'custom' | 'unset';
  verifyTokenHint: string;
  webhookEnabled: boolean;
  webhookFields: WebhookFieldOption[];
  webhookLogLimit: number;
}

export interface AppSettings {
  tenantId: string;
  businessName: string;
  emailNotifications: boolean;
  pushNotifications: boolean;
  optOutKeywords: string[];
  callbackUrl: string;
  webhookConfig: WebhookConfig;
  credentialsConfigured: {
    whatsappToken: boolean;
    phoneNumberId: boolean;
    businessAccountId: boolean;
    metaAppSecret: boolean;
    verifyToken: boolean;
    geminiApiKey: boolean;
  };
  verifyTokenHint: string;
  mode: 'LIVE' | 'SANDBOX';
}
