import React, { useState, useEffect } from 'react';
import { Save, Bell, ShieldCheck, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { AppSettings } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CloudSyncCard } from './CloudSyncCard';
import { WebhookConfigCard } from './WebhookConfigCard';
import { cn } from '../lib/utils';

export function Settings() {
  const { currentUser } = useAuth();
  const { showToast } = useToast();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [businessName, setBusinessName] = useState('');
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [pushNotifications, setPushNotifications] = useState(false);
  const [optOutText, setOptOutText] = useState('');
  const [saving, setSaving] = useState(false);

  const canEdit = currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'ADMIN';
  const canSyncCloud = canEdit || currentUser?.role === 'MANAGER';

  useEffect(() => {
    api
      .get<AppSettings>('/whatsapp/settings')
      .then((res) => {
        setSettings(res.data);
        setBusinessName(res.data.businessName);
        setEmailNotifications(res.data.emailNotifications);
        setPushNotifications(res.data.pushNotifications);
        setOptOutText((res.data.optOutKeywords || []).join(', '));
      })
      .catch((err) => showToast(getErrorMessage(err), 'error'));
  }, [showToast]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const optOutKeywords = optOutText
        .split(',')
        .map((k) => k.trim().toUpperCase())
        .filter(Boolean);
      const res = await api.put<AppSettings>('/whatsapp/settings', {
        businessName,
        emailNotifications,
        pushNotifications,
        optOutKeywords,
      });
      setSettings(res.data);
      showToast('Settings saved successfully', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return (
      <div className="p-8 flex items-center gap-2 text-gray-400 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-[#25D366]" /> Loading settings...
      </div>
    );
  }

  const secretItems = [
    { label: 'WHATSAPP_ACCESS_TOKEN', ok: settings.credentialsConfigured.whatsappToken },
    { label: 'WHATSAPP_PHONE_NUMBER_ID', ok: settings.credentialsConfigured.phoneNumberId },
    { label: 'WHATSAPP_BUSINESS_ACCOUNT_ID', ok: settings.credentialsConfigured.businessAccountId },
    { label: 'META_APP_SECRET (Webhook HMAC)', ok: settings.credentialsConfigured.metaAppSecret },
    { label: 'VERIFY_TOKEN', ok: settings.credentialsConfigured.verifyToken },
    { label: 'GEMINI_API_KEY (AI Agent)', ok: settings.credentialsConfigured.geminiApiKey },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-4xl mx-auto">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Settings</h1>
          <p className="text-gray-400 text-sm mt-1">Manage workspace preferences, webhook endpoints, and server connection status</p>
        </div>
        <span
          className={cn(
            'self-start px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border',
            settings.mode === 'LIVE'
              ? 'bg-[#25D366]/10 text-[#25D366] border-[#25D366]/30'
              : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
          )}
        >
          {settings.mode === 'LIVE' ? 'Meta API Live' : 'Sandbox Mode'}
        </span>
      </header>

      {/* Server Environment Secrets Status (Read-only) */}
      <section className="bg-[#141414] border border-[#242424] rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-[#242424] flex items-center gap-2.5 bg-white/[0.02]">
          <ShieldCheck className="w-5 h-5 text-[#25D366]" />
          <h3 className="font-bold text-sm text-white">Server Credentials Status</h3>
        </div>
        <div className="p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {secretItems.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-2 bg-[#0d0d0d] border border-[#222222] rounded-xl px-3.5 py-2.5"
              >
                <span className="text-xs font-mono text-gray-300 truncate">{item.label}</span>
                {item.ok ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#25D366] shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" /> SET
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 shrink-0">
                    <AlertCircle className="w-3.5 h-3.5" /> MISSING
                  </span>
                )}
              </div>
            ))}
          </div>
          <p className="text-[11px] text-gray-500">
            For security, API keys and Meta tokens are managed exclusively via server environment variables in <strong>Settings &gt; Secrets</strong> (or your server <code>.env</code> file).
          </p>
        </div>
      </section>

      {/* Firebase Cloud Backup & Sync */}
      <CloudSyncCard workspaceName={businessName || settings.businessName} canSync={canSyncCloud} />

      {/* Editable Webhook Configuration */}
      <WebhookConfigCard
        canEdit={canEdit}
        initialConfig={settings.webhookConfig}
        onUpdated={(webhookConfig) =>
          setSettings((prev) =>
            prev
              ? {
                  ...prev,
                  webhookConfig,
                  callbackUrl: webhookConfig.activeCallbackUrl,
                  verifyTokenHint: webhookConfig.verifyTokenHint,
                }
              : prev
          )
        }
      />

      {/* Workspace Preferences */}
      <section className="bg-[#141414] border border-[#242424] rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-[#242424] flex items-center gap-2.5 bg-white/[0.02]">
          <Bell className="w-5 h-5 text-amber-400" />
          <h3 className="font-bold text-sm text-white">Workspace &amp; Compliance Preferences</h3>
        </div>
        <div className="p-5 space-y-5">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Business Name</label>
            <input
              type="text"
              disabled={!canEdit}
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl py-2.5 px-3.5 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-[#25D366]/60"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Auto Opt-Out Keywords</label>
            <input
              type="text"
              disabled={!canEdit}
              value={optOutText}
              onChange={(e) => setOptOutText(e.target.value)}
              placeholder="STOP, UNSUBSCRIBE, CANCEL"
              className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl py-2.5 px-3.5 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-[#25D366]/60"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[#222222]">
            <div>
              <p className="text-sm font-bold text-white">Email Summaries</p>
              <p className="text-xs text-gray-500">Receive daily campaign and inbox summary reports.</p>
            </div>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setEmailNotifications((v) => !v)}
              className={cn('w-11 h-6 rounded-full relative transition-colors', emailNotifications ? 'bg-[#25D366]' : 'bg-gray-600')}
            >
              <div className={cn('w-4 h-4 bg-white rounded-full absolute top-1 transition-all', emailNotifications ? 'left-6' : 'left-1')} />
            </button>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[#222222]">
            <div>
              <p className="text-sm font-bold text-white">Browser Push Alerts</p>
              <p className="text-xs text-gray-500">Get instant alerts for new incoming customer messages.</p>
            </div>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setPushNotifications((v) => !v)}
              className={cn('w-11 h-6 rounded-full relative transition-colors', pushNotifications ? 'bg-[#25D366]' : 'bg-gray-600')}
            >
              <div className={cn('w-4 h-4 bg-white rounded-full absolute top-1 transition-all', pushNotifications ? 'left-6' : 'left-1')} />
            </button>
          </div>
        </div>
      </section>

      {canEdit && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="bg-[#25D366] hover:bg-[#25D366]/90 disabled:opacity-50 text-black font-bold text-sm py-3 px-8 rounded-xl flex items-center gap-2 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Changes
          </button>
        </div>
      )}
    </div>
  );
}
