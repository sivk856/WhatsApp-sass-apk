import React, { useEffect, useState } from 'react';
import { Phone, Plus, Trash2, X, Loader2, AlertTriangle } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { WhatsAppNumber } from '../types';
import { useToast } from '../context/ToastContext';
import { cn } from '../lib/utils';

export function Numbers() {
  const { showToast } = useToast();
  const [numbers, setNumbers] = useState<WhatsAppNumber[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ display_phone_number: '', verified_name: '', id: '' });
  const [saving, setSaving] = useState(false);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<WhatsAppNumber[]>('/whatsapp/numbers')
      .then((res) => {
        setNumbers(res.data);
        const warning = res.headers['x-meta-sync-warning'];
        setSyncWarning(typeof warning === 'string' && warning.trim() ? warning : null);
      })
      .catch((err) => showToast(getErrorMessage(err), 'error'))
      .finally(() => setLoading(false));
  }, [showToast]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post<WhatsAppNumber>('/whatsapp/numbers', form);
      setNumbers((prev) => [...prev, res.data]);
      setShowAdd(false);
      setForm({ display_phone_number: '', verified_name: '', id: '' });
      showToast('Phone number registered', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/whatsapp/numbers/${id}`);
      setNumbers((prev) => prev.filter((n) => n.id !== id));
      showToast('Phone number removed', 'info');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'CONNECTED':
        return 'text-[#25D366] bg-[#25D366]/10';
      case 'DISCONNECTED':
        return 'text-red-400 bg-red-500/10';
      default:
        return 'text-amber-400 bg-amber-500/10';
    }
  };

  const getQualityColor = (rating: string) => {
    switch (rating) {
      case 'GREEN':
        return 'bg-[#25D366]';
      case 'YELLOW':
        return 'bg-amber-400';
      case 'RED':
        return 'bg-red-500';
      default:
        return 'bg-gray-500';
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Phone Numbers</h1>
          <p className="text-gray-400 text-sm mt-1">Manage registered WhatsApp Business numbers and quality ratings</p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="bg-[#25D366] hover:bg-[#25D366]/90 text-black font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Register Number
        </button>
      </header>

      {syncWarning && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-3 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <p className="text-xs sm:text-sm text-amber-200 leading-relaxed">{syncWarning}</p>
        </div>
      )}

      <div className="bg-[#141414] border border-[#242424] rounded-2xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[600px]">
          <thead>
            <tr className="border-b border-[#242424] bg-white/[0.02]">
              <th className="p-4 text-[11px] font-bold text-gray-400 uppercase tracking-widest">Phone Number</th>
              <th className="p-4 text-[11px] font-bold text-gray-400 uppercase tracking-widest">Display Name</th>
              <th className="p-4 text-[11px] font-bold text-gray-400 uppercase tracking-widest">Status</th>
              <th className="p-4 text-[11px] font-bold text-gray-400 uppercase tracking-widest">Quality</th>
              <th className="p-4 text-[11px] font-bold text-gray-400 uppercase tracking-widest text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1f1f1f]">
            {loading ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-gray-400 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Loading numbers...
                </td>
              </tr>
            ) : numbers.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-gray-500 text-sm">No numbers registered yet.</td>
              </tr>
            ) : (
              numbers.map((num) => (
                <tr key={num.id} className="hover:bg-white/[0.03] transition-colors">
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 bg-[#222222] rounded-lg flex items-center justify-center">
                        <Phone className="w-4 h-4 text-[#25D366]" />
                      </div>
                      <span className="text-white text-sm font-mono">{num.display_phone_number}</span>
                    </div>
                  </td>
                  <td className="p-4 text-gray-300 text-sm font-medium">{num.verified_name}</td>
                  <td className="p-4">
                    <span className={cn('px-2.5 py-1 rounded-full text-[10px] font-bold uppercase', getStatusColor(num.status))}>
                      {num.status}
                    </span>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <div className={cn('w-2.5 h-2.5 rounded-full', getQualityColor(num.quality_rating))} />
                      <span className="text-xs text-gray-300">{num.quality_rating}</span>
                    </div>
                  </td>
                  <td className="p-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleDelete(num.id)}
                      className="p-2 hover:bg-red-500/15 rounded-lg text-gray-500 hover:text-red-400 transition-colors"
                      title="Remove number"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#181818] border border-[#2a2a2a] rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-[#2a2a2a] flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Register Phone Number</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="text-gray-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAdd} className="p-5 space-y-4">
              <input
                type="text"
                required
                placeholder="+91 98765 43210"
                value={form.display_phone_number}
                onChange={(e) => setForm({ ...form, display_phone_number: e.target.value })}
                className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
              />
              <input
                type="text"
                required
                placeholder="Verified display name"
                value={form.verified_name}
                onChange={(e) => setForm({ ...form, verified_name: e.target.value })}
                className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
              />
              <input
                type="text"
                placeholder="Meta Phone Number ID (optional)"
                value={form.id}
                onChange={(e) => setForm({ ...form, id: e.target.value })}
                className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
              />
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="flex-1 py-2.5 rounded-xl text-sm font-bold text-gray-400 hover:bg-white/5">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-xl text-sm font-bold bg-[#25D366] text-black disabled:opacity-50">
                  {saving ? 'Adding...' : 'Register'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
