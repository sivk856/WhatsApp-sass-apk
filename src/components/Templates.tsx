import React, { useEffect, useState } from 'react';
import {
  FileText,
  CheckCircle,
  Clock,
  XCircle,
  Search,
  Plus,
  X,
  Save,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { WhatsAppTemplate } from '../types';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function Templates() {
  const { currentUser } = useAuth();
  const { showToast } = useToast();
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'APPROVED' | 'PENDING' | 'REJECTED'>('ALL');
  const [editingTemplate, setEditingTemplate] = useState<Partial<WhatsAppTemplate> | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<WhatsAppTemplate | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const canEdit =
    currentUser?.role === 'SUPER_ADMIN' ||
    currentUser?.role === 'ADMIN' ||
    currentUser?.role === 'MANAGER';

  const fetchTemplates = async (sync = false) => {
    if (sync) setSyncing(true);
    else setLoading(true);
    try {
      const res = await api.get<WhatsAppTemplate[]>(
        sync ? '/whatsapp/templates?sync=true' : '/whatsapp/templates'
      );
      setTemplates(res.data);
      const warning = res.headers['x-meta-sync-warning'];
      if (sync) {
        if (typeof warning === 'string' && warning.trim()) {
          showToast(warning, 'error');
        } else {
          showToast('Templates synced', 'success');
        }
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  };

  useEffect(() => {
    fetchTemplates(false);
  }, []);

  const filteredTemplates = templates.filter((tpl) => {
    const matchesSearch =
      tpl.name.toLowerCase().includes(search.toLowerCase()) ||
      tpl.content.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || tpl.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleOpenNew = () => {
    setEditingTemplate({
      name: '',
      content: '',
      category: 'UTILITY',
      language: 'en_US',
      status: 'PENDING',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTemplate) return;
    setIsSaving(true);
    try {
      if (editingTemplate.id) {
        const res = await api.put<WhatsAppTemplate>(
          `/whatsapp/templates/${editingTemplate.id}`,
          editingTemplate
        );
        setTemplates((prev) => prev.map((t) => (t.id === res.data.id ? res.data : t)));
        showToast('Template updated', 'success');
      } else {
        const res = await api.post<WhatsAppTemplate>('/whatsapp/templates', editingTemplate);
        setTemplates((prev) => [res.data, ...prev]);
        showToast('Template created', 'success');
      }
      setEditingTemplate(null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/whatsapp/templates/${id}`);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      showToast('Template deleted', 'info');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'APPROVED':
        return <CheckCircle className="w-3.5 h-3.5 text-[#25D366]" />;
      case 'PENDING':
        return <Clock className="w-3.5 h-3.5 text-amber-400" />;
      default:
        return <XCircle className="w-3.5 h-3.5 text-red-400" />;
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Message Templates</h1>
          <p className="text-gray-400 text-sm mt-1">Create, preview, edit, and sync pre-approved templates</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => fetchTemplates(true)}
            disabled={syncing}
            className="bg-[#1a1a1a] border border-[#2a2a2a] hover:border-gray-600 text-gray-200 font-bold text-xs py-2.5 px-3.5 rounded-xl flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={cn('w-4 h-4', syncing && 'animate-spin')} />
            Sync Meta
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={handleOpenNew}
              className="bg-[#25D366] hover:bg-[#25D366]/90 text-black font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Template
            </button>
          )}
        </div>
      </header>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search templates by name or text..."
            className="w-full bg-[#141414] border border-[#242424] rounded-xl py-2.5 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-[#25D366]/50"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="bg-[#141414] border border-[#242424] px-4 py-2.5 rounded-xl text-sm text-gray-200 focus:outline-none focus:border-[#25D366]/50"
        >
          <option value="ALL">All Statuses</option>
          <option value="APPROVED">Approved</option>
          <option value="PENDING">Pending</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {loading ? (
          <div className="col-span-full text-center py-12 text-gray-400 text-sm">Loading templates...</div>
        ) : filteredTemplates.length === 0 ? (
          <div className="col-span-full text-center py-12 text-gray-500 text-sm">No templates match your filter.</div>
        ) : (
          filteredTemplates.map((tpl) => (
            <div
              key={tpl.id}
              className="bg-[#141414] border border-[#242424] rounded-2xl p-5 hover:border-[#25D366]/35 transition-all flex flex-col"
            >
              <div className="flex items-start justify-between mb-3">
                <div className="p-2.5 bg-[#222222] rounded-xl">
                  <FileText className="w-5 h-5 text-[#25D366]" />
                </div>
                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-white/5 rounded-lg">
                  {getStatusIcon(tpl.status)}
                  <span className="text-[10px] font-bold text-gray-300 uppercase tracking-wider">{tpl.status}</span>
                </div>
              </div>

              <h3 className="text-white font-bold text-base mb-1 truncate">{tpl.name}</h3>
              <div className="flex items-center gap-2 text-[11px] text-gray-400 mb-3">
                <span className="px-2 py-0.5 bg-[#222222] rounded uppercase">{tpl.category}</span>
                <span>•</span>
                <span>{tpl.language}</span>
              </div>
              <p className="text-xs text-gray-400 line-clamp-2 flex-1 mb-4">{tpl.content}</p>

              <div className="pt-3 border-t border-[#222222] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(tpl)}
                  className="text-xs font-bold text-gray-300 hover:text-white transition-colors"
                >
                  Preview
                </button>
                {canEdit && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingTemplate({ ...tpl })}
                      className="text-xs font-bold text-[#25D366] hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(tpl.id)}
                      className="p-1 text-gray-500 hover:text-red-400 transition-colors"
                      title="Delete template"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Preview Modal */}
      <AnimatePresence>
        {previewTemplate && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              className="bg-[#181818] border border-[#2a2a2a] rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl"
            >
              <div className="p-5 border-b border-[#2a2a2a] flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-white">{previewTemplate.name}</h2>
                  <p className="text-[11px] text-gray-400 uppercase tracking-widest mt-0.5">
                    {previewTemplate.category} • {previewTemplate.language}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  className="p-2 hover:bg-white/5 rounded-full text-gray-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 bg-[#0a0a0a]">
                <div className="bg-[#075e54] rounded-2xl rounded-tl-sm p-4 max-w-sm shadow-lg">
                  <p className="text-white text-sm whitespace-pre-wrap leading-relaxed">
                    {previewTemplate.content || 'No content available.'}
                  </p>
                  <div className="mt-2 flex justify-end">
                    <span className="text-[10px] text-emerald-100/60 font-mono">12:45 PM</span>
                  </div>
                </div>
                <p className="text-xs text-gray-500 mt-5">
                  Preview of how this template renders inside WhatsApp.
                </p>
              </div>

              <div className="p-4 border-t border-[#2a2a2a] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  className="py-2 px-4 rounded-xl text-xs font-bold text-gray-300 hover:bg-white/5"
                >
                  Close
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      const tpl = previewTemplate;
                      setPreviewTemplate(null);
                      setEditingTemplate({ ...tpl });
                    }}
                    className="bg-[#25D366] hover:bg-[#25D366]/90 text-black font-bold text-xs py-2 px-5 rounded-xl"
                  >
                    Edit Template
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Create / Edit Modal */}
      <AnimatePresence>
        {editingTemplate && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              className="bg-[#181818] border border-[#2a2a2a] rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl"
            >
              <div className="p-5 border-b border-[#2a2a2a] flex items-center justify-between">
                <h2 className="text-lg font-bold text-white">
                  {editingTemplate.id ? 'Edit Template' : 'Create Template'}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingTemplate(null)}
                  className="p-2 hover:bg-white/5 rounded-full text-gray-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSave} className="p-5 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Template Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., order_confirmation"
                    value={editingTemplate.name || ''}
                    onChange={(e) => setEditingTemplate({ ...editingTemplate, name: e.target.value })}
                    className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl py-2.5 px-3.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Message Content</label>
                  <textarea
                    required
                    rows={4}
                    value={editingTemplate.content || ''}
                    onChange={(e) => setEditingTemplate({ ...editingTemplate, content: e.target.value })}
                    className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl py-2.5 px-3.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60 resize-none"
                    placeholder="Hi {{1}}, your order #{{2}} is confirmed!"
                  />
                  <p className="text-[11px] text-gray-500">Use {'{{1}}'}, {'{{2}}'} placeholders for dynamic values.</p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Category</label>
                    <select
                      value={editingTemplate.category || 'UTILITY'}
                      onChange={(e) => setEditingTemplate({ ...editingTemplate, category: e.target.value as any })}
                      className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl py-2.5 px-3 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
                    >
                      <option value="MARKETING">Marketing</option>
                      <option value="UTILITY">Utility</option>
                      <option value="AUTHENTICATION">Authentication</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Language</label>
                    <input
                      type="text"
                      required
                      value={editingTemplate.language || 'en_US'}
                      onChange={(e) => setEditingTemplate({ ...editingTemplate, language: e.target.value })}
                      className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl py-2.5 px-3 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Approval Status</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['APPROVED', 'PENDING', 'REJECTED'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setEditingTemplate({ ...editingTemplate, status })}
                        className={cn(
                          'py-2 rounded-xl text-[11px] font-bold border transition-colors',
                          editingTemplate.status === status
                            ? 'bg-[#25D366]/12 border-[#25D366] text-[#25D366]'
                            : 'border-[#2a2a2a] text-gray-400 hover:border-gray-500'
                        )}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-[#2a2a2a] flex gap-3">
                  <button
                    type="button"
                    onClick={() => setEditingTemplate(null)}
                    className="flex-1 py-2.5 rounded-xl text-sm font-bold text-gray-400 hover:bg-white/5"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="flex-1 bg-[#25D366] hover:bg-[#25D366]/90 disabled:opacity-50 text-black font-bold text-sm py-2.5 rounded-xl flex items-center justify-center gap-2"
                  >
                    <Save className="w-4 h-4" />
                    {isSaving ? 'Saving...' : 'Save Template'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
