import React, { useState, useEffect } from 'react';
import { Users, FileText, Play, Calendar, CheckCircle2, Clock, AlertTriangle, Loader2 } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { BroadcastCampaign, Contact, WhatsAppTemplate } from '../types';
import { useToast } from '../context/ToastContext';
import { cn } from '../lib/utils';

export function Broadcast() {
  const { showToast } = useToast();
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [campaigns, setCampaigns] = useState<BroadcastCampaign[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [broadcastName, setBroadcastName] = useState('');
  const [audienceTag, setAudienceTag] = useState('ALL');
  const [variables, setVariables] = useState<string[]>([]);
  const [scheduledFor, setScheduledFor] = useState('');
  const [isSending, setIsSending] = useState(false);

  const loadData = async () => {
    try {
      const [tplRes, ctRes, bcRes] = await Promise.all([
        api.get<WhatsAppTemplate[]>('/whatsapp/templates'),
        api.get<Contact[]>('/whatsapp/contacts'),
        api.get<BroadcastCampaign[]>('/whatsapp/broadcasts'),
      ]);
      setTemplates(tplRes.data.filter((t) => t.status === 'APPROVED'));
      setContacts(ctRes.data);
      setCampaigns(bcRes.data);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const allTags = Array.from(new Set(contacts.flatMap((c) => c.tags))).sort();
  const eligibleCount = contacts.filter((c) => {
    if (c.optedOut) return false;
    return audienceTag === 'ALL' || c.tags.includes(audienceTag);
  }).length;

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId);
  const varCount = new Set(selectedTemplate?.content.match(/\{\{(\d+)\}\}/g) || []).size;

  const handleSelectTemplate = (tpl: WhatsAppTemplate) => {
    setSelectedTemplateId(tpl.id);
    const count = new Set(tpl.content.match(/\{\{(\d+)\}\}/g) || []).size;
    setVariables(Array.from({ length: count }, (_, idx) => (idx === 0 ? '{name}' : '')));
  };

  const handleLaunch = async () => {
    if (!broadcastName.trim() || !selectedTemplateId) return;
    setIsSending(true);
    try {
      const res = await api.post<BroadcastCampaign>('/whatsapp/broadcasts', {
        name: broadcastName.trim(),
        templateId: selectedTemplateId,
        audienceTag,
        variables,
        scheduledFor: scheduledFor || null,
      });
      setCampaigns((prev) => [res.data, ...prev]);
      setBroadcastName('');
      setSelectedTemplateId('');
      setVariables([]);
      setScheduledFor('');
      showToast(
        res.data.status === 'SCHEDULED'
          ? `Broadcast scheduled for ${res.data.totalRecipients} contacts`
          : `Broadcast dispatched: ${res.data.sentCount} sent, ${res.data.failedCount} failed`,
        res.data.failedCount > 0 && res.data.sentCount === 0 ? 'error' : 'success'
      );
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-6xl mx-auto">
      <header>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Broadcast Campaigns</h1>
        <p className="text-gray-400 text-sm mt-1">Send or schedule bulk WhatsApp template campaigns to opted-in contacts</p>
      </header>

      <div className="bg-[#141414] border border-[#242424] rounded-2xl p-5 sm:p-7 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">1. Campaign Name</label>
            <input
              type="text"
              value={broadcastName}
              onChange={(e) => setBroadcastName(e.target.value)}
              placeholder="e.g., Festive Promo Wave 1"
              className="w-full bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl py-2.5 px-4 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">2. Audience Segment</label>
            <div className="flex items-center gap-2">
              <select
                value={audienceTag}
                onChange={(e) => setAudienceTag(e.target.value)}
                className="flex-1 bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl py-2.5 px-3 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
              >
                <option value="ALL">All Opted-In Contacts</option>
                {allTags.map((tag) => (
                  <option key={tag} value={tag}>Tag: {tag}</option>
                ))}
              </select>
              <span className="inline-flex items-center gap-1.5 bg-[#25D366]/10 text-[#25D366] text-xs font-bold px-3 py-2.5 rounded-xl shrink-0">
                <Users className="w-4 h-4" /> {eligibleCount}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">3. Select Approved Template</label>
          {templates.length === 0 ? (
            <p className="text-xs text-gray-500">Approve a template first in the Templates page.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleSelectTemplate(tpl)}
                  className={cn(
                    'p-4 rounded-xl border text-left transition-all',
                    selectedTemplateId === tpl.id
                      ? 'bg-[#25D366]/10 border-[#25D366]'
                      : 'bg-[#0a0a0a] border-[#242424] hover:border-gray-600'
                  )}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <FileText className={cn('w-4 h-4', selectedTemplateId === tpl.id ? 'text-[#25D366]' : 'text-gray-500')} />
                    <span className="text-[10px] font-bold text-gray-500 uppercase">{tpl.category}</span>
                  </div>
                  <p className="font-bold text-sm text-white truncate">{tpl.name}</p>
                  <p className="text-xs text-gray-400 mt-1 line-clamp-2">{tpl.content}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        {selectedTemplate && varCount > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-[#0d0d0d] border border-[#242424]">
            <p className="sm:col-span-2 text-[11px] font-bold text-gray-400 uppercase tracking-widest">
              4. Map Template Variables (use {'{name}'} or {'{phone}'} for personalization)
            </p>
            {Array.from({ length: varCount }).map((_, idx) => (
              <input
                key={idx}
                type="text"
                value={variables[idx] || ''}
                onChange={(e) => {
                  const copy = [...variables];
                  copy[idx] = e.target.value;
                  setVariables(copy);
                }}
                placeholder={`Value for {{${idx + 1}}}`}
                className="bg-[#161616] border border-[#2a2a2a] rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
              />
            ))}
          </div>
        )}

        <div className="pt-4 border-t border-[#222222] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-gray-300">
            <Calendar className="w-4 h-4 text-gray-500 shrink-0" />
            <span>Schedule (optional):</span>
            <input
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="bg-[#0a0a0a] border border-[#2a2a2a] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleLaunch}
            disabled={!selectedTemplateId || !broadcastName.trim() || eligibleCount === 0 || isSending}
            className="bg-[#25D366] hover:bg-[#25D366]/90 disabled:opacity-40 text-black font-bold text-sm py-3 px-7 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
            {scheduledFor ? 'Schedule Broadcast' : `Send to ${eligibleCount} Contacts`}
          </button>
        </div>
      </div>

      {/* Campaign History */}
      <div className="bg-[#141414] border border-[#242424] rounded-2xl overflow-x-auto">
        <div className="p-5 border-b border-[#242424]">
          <h3 className="text-base font-bold text-white">Campaign History & Delivery Reports</h3>
        </div>
        <table className="w-full text-left border-collapse min-w-[640px]">
          <thead>
            <tr className="border-b border-[#242424] text-[10px] font-bold text-gray-400 uppercase tracking-widest">
              <th className="p-4">Campaign</th>
              <th className="p-4">Audience</th>
              <th className="p-4">Status</th>
              <th className="p-4">Sent / Deliv / Read / Fail</th>
              <th className="p-4">Date</th>
            </tr>
          </thead>
          <tbody>
            {campaigns.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-gray-500 text-sm">
                  No campaigns launched yet.
                </td>
              </tr>
            ) : (
              campaigns.map((c) => (
                <tr key={c.id} className="border-b border-[#1e1e1e] hover:bg-white/[0.02]">
                  <td className="p-4">
                    <p className="font-bold text-sm text-white">{c.name}</p>
                    <p className="text-xs text-gray-500">{c.templateName}</p>
                  </td>
                  <td className="p-4 text-xs text-gray-300">
                    {c.audienceTag} ({c.totalRecipients})
                  </td>
                  <td className="p-4">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase',
                        c.status === 'COMPLETED' && 'bg-[#25D366]/12 text-[#25D366]',
                        c.status === 'SCHEDULED' && 'bg-blue-500/12 text-blue-300',
                        c.status === 'FAILED' && 'bg-red-500/12 text-red-300'
                      )}
                    >
                      {c.status === 'COMPLETED' && <CheckCircle2 className="w-3 h-3" />}
                      {c.status === 'SCHEDULED' && <Clock className="w-3 h-3" />}
                      {c.status === 'FAILED' && <AlertTriangle className="w-3 h-3" />}
                      {c.status}
                    </span>
                  </td>
                  <td className="p-4 text-xs font-mono text-gray-300">
                    {c.sentCount} / {c.deliveredCount} / {c.readCount} /{' '}
                    <span className={c.failedCount > 0 ? 'text-red-400' : 'text-gray-500'}>{c.failedCount}</span>
                  </td>
                  <td className="p-4 text-xs text-gray-500">
                    {new Date(c.scheduledFor || c.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
