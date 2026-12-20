import React, { useEffect, useState, useCallback } from 'react';
import {
  Globe,
  Copy,
  Check,
  Pencil,
  RotateCcw,
  Save,
  X,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { WebhookConfig, WebhookFieldOption } from '../types';
import { useToast } from '../context/ToastContext';
import { cn } from '../lib/utils';

const FIELD_OPTIONS: Array<{ key: WebhookFieldOption; label: string; desc: string }> = [
  { key: 'messages', label: 'messages', desc: 'Incoming chats & delivery/read status' },
  {
    key: 'message_template_status_update',
    label: 'message_template_status_update',
    desc: 'Template approval & rejection events',
  },
  {
    key: 'phone_number_quality_update',
    label: 'phone_number_quality_update',
    desc: 'Quality rating changes',
  },
  { key: 'account_update', label: 'account_update', desc: 'Business account status updates' },
];

interface WebhookConfigCardProps {
  canEdit: boolean;
  initialConfig?: WebhookConfig | null;
  onUpdated?: (cfg: WebhookConfig) => void;
}

export function WebhookConfigCard({ canEdit, initialConfig, onUpdated }: WebhookConfigCardProps) {
  const { showToast } = useToast();
  const [config, setConfig] = useState<WebhookConfig | null>(initialConfig ?? null);
  const [loading, setLoading] = useState(!initialConfig);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const [customCallbackUrl, setCustomCallbackUrl] = useState('');
  const [customVerifyToken, setCustomVerifyToken] = useState('');
  const [clearCustomVerifyToken, setClearCustomVerifyToken] = useState(false);
  const [webhookEnabled, setWebhookEnabled] = useState(true);
  const [webhookFields, setWebhookFields] = useState<WebhookFieldOption[]>([
    'messages',
    'message_template_status_update',
  ]);
  const [webhookLogLimit, setWebhookLogLimit] = useState(200);

  const syncForm = useCallback((cfg: WebhookConfig) => {
    setCustomCallbackUrl(cfg.customCallbackUrl || '');
    setCustomVerifyToken('');
    setClearCustomVerifyToken(false);
    setWebhookEnabled(cfg.webhookEnabled);
    setWebhookFields(cfg.webhookFields);
    setWebhookLogLimit(cfg.webhookLogLimit);
  }, []);

  useEffect(() => {
    if (initialConfig) {
      setConfig(initialConfig);
      syncForm(initialConfig);
      setLoading(false);
      return;
    }
    if (!canEdit) {
      setLoading(false);
      return;
    }
    api
      .get<WebhookConfig>('/whatsapp/webhooks/config')
      .then((res) => {
        setConfig(res.data);
        syncForm(res.data);
      })
      .catch((err) => showToast(getErrorMessage(err), 'error'))
      .finally(() => setLoading(false));
  }, [initialConfig, canEdit, showToast, syncForm]);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const toggleField = (field: WebhookFieldOption) => {
    setWebhookFields((prev) =>
      prev.includes(field) ? prev.filter((f) => f !== field) : [...prev, field]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (webhookFields.length === 0) {
      showToast('Select at least one webhook field.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        customCallbackUrl: customCallbackUrl.trim(),
        webhookEnabled,
        webhookFields,
        webhookLogLimit: Number(webhookLogLimit) || 200,
      };
      if (clearCustomVerifyToken) {
        payload.clearCustomVerifyToken = true;
      } else if (customVerifyToken.trim()) {
        payload.customVerifyToken = customVerifyToken.trim();
      }
      const res = await api.put<WebhookConfig>('/whatsapp/webhooks/config', payload);
      setConfig(res.data);
      syncForm(res.data);
      setEditing(false);
      onUpdated?.(res.data);
      showToast('Webhook configuration saved', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      const res = await api.put<WebhookConfig>('/whatsapp/webhooks/config', {
        resetToDefault: true,
      });
      setConfig(res.data);
      syncForm(res.data);
      setEditing(false);
      onUpdated?.(res.data);
      showToast('Webhook settings reset to defaults', 'info');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="bg-[#141414] border border-[#242424] rounded-2xl p-5 flex items-center gap-2 text-xs text-gray-400">
        <Loader2 className="w-4 h-4 animate-spin text-[#25D366]" /> Loading webhook configuration...
      </section>
    );
  }

  if (!config) return null;

  const hasCustomOverride =
    Boolean(config.customCallbackUrl) ||
    config.verifyTokenSource === 'custom' ||
    !config.webhookEnabled ||
    config.webhookLogLimit !== 200 ||
    config.webhookFields.length !== 2 ||
    !config.webhookFields.includes('messages') ||
    !config.webhookFields.includes('message_template_status_update');

  return (
    <section className="bg-[#141414] border border-[#242424] rounded-2xl overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-[#242424] flex flex-wrap items-center justify-between gap-3 bg-white/[0.02]">
        <div className="flex items-center gap-2.5 min-w-0">
          <Globe className="w-5 h-5 text-blue-400 shrink-0" />
          <h3 className="font-bold text-sm text-white truncate">Meta Webhook Configuration</h3>
          <span
            className={cn(
              'text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border shrink-0',
              hasCustomOverride
                ? 'bg-blue-500/10 text-blue-300 border-blue-500/30'
                : 'bg-[#25D366]/10 text-[#25D366] border-[#25D366]/30'
            )}
          >
            {hasCustomOverride ? 'Customized' : 'Default'}
          </span>
        </div>

        {canEdit && !editing && (
          <button
            type="button"
            onClick={() => {
              syncForm(config);
              setEditing(true);
            }}
            className="bg-[#222222] hover:bg-[#2c2c2c] text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 border border-[#2f2f2f] cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit
          </button>
        )}
      </div>

      {!editing ? (
        <div className="p-4 sm:p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">
                Active Callback URL
              </label>
              <span className="text-[10px] font-semibold text-gray-500">
                {config.customCallbackUrl ? 'Custom override' : 'Default URL'}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={config.activeCallbackUrl}
                readOnly
                className="flex-1 min-w-0 bg-[#0d0d0d] border border-[#242424] rounded-xl py-2.5 px-3 text-xs font-mono text-gray-200 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleCopy(config.activeCallbackUrl)}
                className="bg-[#222222] hover:bg-[#2c2c2c] text-white px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-[#25D366]" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-[#0d0d0d] border border-[#222222] rounded-xl p-3 space-y-1">
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                Verify Token
              </p>
              <p className="text-xs font-mono text-gray-200 truncate">{config.verifyTokenHint}</p>
            </div>
            <div className="bg-[#0d0d0d] border border-[#222222] rounded-xl p-3 flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                  Processing / Retention
                </p>
                <p className="text-xs text-gray-200 mt-0.5">
                  {config.webhookEnabled ? 'Active' : 'Paused'} · Last {config.webhookLogLimit} logs
                </p>
              </div>
              <span
                className={cn(
                  'w-2.5 h-2.5 rounded-full shrink-0',
                  config.webhookEnabled ? 'bg-[#25D366]' : 'bg-amber-400'
                )}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
              Subscribed Webhook Fields
            </p>
            <div className="flex flex-wrap gap-2">
              {config.webhookFields.map((field) => (
                <span
                  key={field}
                  className="text-[11px] font-mono bg-[#0d0d0d] border border-[#262626] text-[#a3f5c2] px-2.5 py-1 rounded-lg"
                >
                  {field}
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSave} className="p-4 sm:p-5 space-y-5">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">
              Callback URL (leave blank to use default)
            </label>
            <input
              type="url"
              value={customCallbackUrl}
              onChange={(e) => setCustomCallbackUrl(e.target.value)}
              placeholder={config.defaultCallbackUrl}
              className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl py-2.5 px-3.5 text-xs font-mono text-white focus:outline-none focus:border-[#25D366]/60"
            />
            <p className="text-[11px] text-gray-500 break-all">
              Default: <span className="font-mono text-gray-400">{config.defaultCallbackUrl}</span>
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">
                Custom Verify Token (optional)
              </label>
              {config.verifyTokenSource === 'custom' && !clearCustomVerifyToken && (
                <button
                  type="button"
                  onClick={() => {
                    setClearCustomVerifyToken(true);
                    setCustomVerifyToken('');
                  }}
                  className="text-[11px] text-amber-400 hover:underline font-semibold cursor-pointer"
                >
                  Use default env token
                </button>
              )}
            </div>
            <input
              type="password"
              value={customVerifyToken}
              disabled={clearCustomVerifyToken}
              onChange={(e) => {
                setCustomVerifyToken(e.target.value);
                setClearCustomVerifyToken(false);
              }}
              placeholder={
                clearCustomVerifyToken
                  ? 'Will revert to default server VERIFY_TOKEN on save'
                  : 'Leave blank to keep current verify token'
              }
              className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl py-2.5 px-3.5 text-xs font-mono text-white disabled:opacity-60 focus:outline-none focus:border-[#25D366]/60"
            />
            <p className="text-[11px] text-gray-500 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
              Current: {config.verifyTokenHint}
            </p>
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">
              Subscribed Webhook Fields
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {FIELD_OPTIONS.map((opt) => {
                const checked = webhookFields.includes(opt.key);
                return (
                  <label
                    key={opt.key}
                    className={cn(
                      'flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors',
                      checked
                        ? 'bg-[#25D366]/10 border-[#25D366]/35'
                        : 'bg-[#0d0d0d] border-[#242424] hover:border-[#333333]'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleField(opt.key)}
                      className="mt-0.5 accent-[#25D366]"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono font-bold text-white truncate">{opt.label}</p>
                      <p className="text-[11px] text-gray-400">{opt.desc}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-2 border-t border-[#222222]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-white">Process Incoming Events</p>
                <p className="text-[11px] text-gray-500">Pause to log events without creating chats.</p>
              </div>
              <button
                type="button"
                onClick={() => setWebhookEnabled((v) => !v)}
                className={cn(
                  'w-11 h-6 rounded-full relative transition-colors shrink-0 cursor-pointer',
                  webhookEnabled ? 'bg-[#25D366]' : 'bg-gray-600'
                )}
              >
                <div
                  className={cn(
                    'w-4 h-4 bg-white rounded-full absolute top-1 transition-all',
                    webhookEnabled ? 'left-6' : 'left-1'
                  )}
                />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">
                Log Retention Limit (50–500)
              </label>
              <input
                type="number"
                min={50}
                max={500}
                value={webhookLogLimit}
                onChange={(e) => setWebhookLogLimit(Number(e.target.value))}
                className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl py-2 px-3 text-xs text-white focus:outline-none focus:border-[#25D366]/60"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#222222]">
            <button
              type="button"
              onClick={handleReset}
              disabled={saving}
              className="text-xs font-bold text-amber-300 hover:bg-amber-500/10 px-3 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset to Default
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  syncForm(config);
                  setEditing(false);
                }}
                className="text-xs font-bold text-gray-400 hover:text-white hover:bg-white/5 px-3.5 py-2 rounded-xl flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="bg-[#25D366] hover:bg-[#25D366]/90 text-black text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save Config
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
