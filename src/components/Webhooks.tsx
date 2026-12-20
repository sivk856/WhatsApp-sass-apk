import React, { useState, useEffect, useCallback } from 'react';
import { Activity, RefreshCw, CheckCircle2, XCircle, Clock, Send, Copy, Check, ShieldCheck } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { WebhookLog } from '../types';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { WebhookConfigCard } from './WebhookConfigCard';
import { cn } from '../lib/utils';

export function Webhooks() {
  const { currentUser } = useAuth();
  const canEdit = currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'ADMIN';
  const { showToast } = useToast();
  const [logs, setLogs] = useState<WebhookLog[]>([]);
  const [selectedLog, setSelectedLog] = useState<WebhookLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const [simPhone, setSimPhone] = useState('+919811100001');
  const [simName, setSimName] = useState('Aarav Verma');
  const [simText, setSimText] = useState('Hi, what are your plan prices?');
  const [simulating, setSimulating] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<WebhookLog[]>('/whatsapp/webhooks');
      setLogs(res.data);
      if (!selectedLog && res.data.length > 0) setSelectedLog(res.data[0]);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedLog, showToast]);

  useEffect(() => {
    loadLogs();
  }, []);

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simText.trim()) return;
    setSimulating(true);
    try {
      const res = await api.post<{
        conversationId: string;
        aiReply?: string;
        optedOut?: boolean;
        handoffTriggered?: boolean;
      }>('/whatsapp/webhooks/simulate', {
        fromPhone: simPhone,
        senderName: simName,
        text: simText.trim(),
      });
      if (res.data.optedOut) {
        showToast('Contact opted out via keyword and logged in Inbox', 'info');
      } else if (res.data.handoffTriggered) {
        showToast('Human handoff triggered — AI paused for this chat', 'info');
      } else if (res.data.aiReply) {
        showToast('Incoming webhook processed + AI auto-reply sent!', 'success');
      } else {
        showToast('Incoming webhook message saved to Shared Inbox!', 'success');
      }
      await loadLogs();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSimulating(false);
    }
  };

  const formatJson = (raw: string) => {
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  };

  const handleCopy = () => {
    if (!selectedLog) return;
    navigator.clipboard.writeText(formatJson(selectedLog.payload));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Activity className="w-7 h-7 text-blue-400" />
            Webhook Monitor
          </h1>
          <p className="text-gray-400 text-sm mt-1">Inspect live Meta webhook payloads and test incoming messages</p>
        </div>
        <button
          type="button"
          onClick={loadLogs}
          className="bg-[#1a1a1a] hover:bg-[#222222] text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 border border-[#2a2a2a] self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          Refresh Logs
        </button>
      </header>

      <WebhookConfigCard canEdit={canEdit} />

      {/* Incoming Webhook Simulator */}
      <form
        onSubmit={handleSimulate}
        className="bg-[#141414] border border-[#242424] rounded-2xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
      >
        <div className="md:col-span-12 flex items-center gap-2 text-xs font-bold text-[#25D366] uppercase tracking-wider mb-1">
          <Send className="w-3.5 h-3.5" /> Test Incoming Webhook (delivers straight to Shared Inbox &amp; AI Agent)
        </div>
        <input
          type="text"
          value={simName}
          onChange={(e) => setSimName(e.target.value)}
          placeholder="Customer name"
          className="md:col-span-2 bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
        />
        <input
          type="text"
          value={simPhone}
          onChange={(e) => setSimPhone(e.target.value)}
          placeholder="+919811100001"
          className="md:col-span-3 bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
        />
        <input
          type="text"
          value={simText}
          onChange={(e) => setSimText(e.target.value)}
          placeholder="Type message or STOP..."
          className="md:col-span-5 bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={simulating}
          className="md:col-span-2 bg-[#25D366] text-black font-bold text-xs py-2.5 px-4 rounded-xl hover:bg-[#25D366]/90 disabled:opacity-50 cursor-pointer"
        >
          {simulating ? 'Sending...' : 'Simulate'}
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#141414] border border-[#242424] rounded-2xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[520px]">
            <thead>
              <tr className="border-b border-[#242424] text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                <th className="p-4">Status</th>
                <th className="p-4">Event</th>
                <th className="p-4">Signature</th>
                <th className="p-4">Time</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-gray-500 text-sm">
                    No webhook events recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr
                    key={log.id}
                    onClick={() => setSelectedLog(log)}
                    className={cn(
                      'border-b border-[#1e1e1e] hover:bg-white/[0.04] cursor-pointer transition-colors',
                      selectedLog?.id === log.id && 'bg-white/[0.05]'
                    )}
                  >
                    <td className="p-4">
                      {log.status === 'SUCCESS' ? (
                        <CheckCircle2 className="w-4 h-4 text-[#25D366]" />
                      ) : log.status === 'FAILED' ? (
                        <XCircle className="w-4 h-4 text-red-400" />
                      ) : (
                        <Clock className="w-4 h-4 text-amber-400" />
                      )}
                    </td>
                    <td className="p-4 text-xs font-bold text-white">{log.event}</td>
                    <td className="p-4">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full',
                          log.signatureVerified ? 'bg-[#25D366]/10 text-[#25D366]' : 'bg-red-500/10 text-red-400'
                        )}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        {log.signatureVerified ? 'Verified' : 'Failed'}
                      </span>
                    </td>
                    <td className="p-4 text-xs text-gray-400">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="bg-[#141414] border border-[#242424] rounded-2xl overflow-hidden flex flex-col max-h-[480px]">
          <div className="p-4 border-b border-[#242424] flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Payload Inspector</h3>
            {selectedLog && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#25D366] hover:underline"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            )}
          </div>
          <div className="flex-1 p-4 overflow-auto">
            {selectedLog ? (
              <pre className="bg-[#0a0a0a] rounded-xl p-3.5 font-mono text-[11px] text-[#6df3a0] overflow-x-auto border border-[#222222]">
                {formatJson(selectedLog.payload)}
              </pre>
            ) : (
              <p className="text-xs text-gray-500 text-center py-8">Select an event to inspect JSON.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
