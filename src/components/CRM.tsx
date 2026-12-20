import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  UserPlus,
  Tag,
  MessageSquare,
  Phone,
  Calendar,
  Pencil,
  Trash2,
  X,
  Upload,
  Download,
  Loader2,
  Ban,
} from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { Contact } from '../types';
import { useToast } from '../context/ToastContext';
import { cn } from '../lib/utils';

export function CRM() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<Contact> | null>(null);
  const [tagText, setTagText] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchContacts = () => {
    setLoading(true);
    api
      .get<Contact[]>('/whatsapp/contacts')
      .then((res) => setContacts(res.data))
      .catch((err) => showToast(getErrorMessage(err), 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchContacts();
  }, []);

  const allTags = Array.from(new Set(contacts.flatMap((c) => c.tags))).sort();

  const filteredContacts = contacts.filter((c) => {
    const q = search.toLowerCase();
    const matchesQuery =
      c.name.toLowerCase().includes(q) ||
      c.phone.includes(search) ||
      (c.email || '').toLowerCase().includes(q);
    const matchesTag =
      tagFilter === 'ALL'
        ? true
        : tagFilter === 'OPTED_OUT'
        ? c.optedOut
        : c.tags.includes(tagFilter);
    return matchesQuery && matchesTag;
  });

  const openAdd = () => {
    setEditing({ name: '', phone: '', email: '', tags: [], notes: '', optedOut: false });
    setTagText('');
  };

  const openEdit = (contact: Contact) => {
    setEditing({ ...contact });
    setTagText(contact.tags.join(', '));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    const parsedTags = tagText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      if (editing.id) {
        const res = await api.put<Contact>(`/whatsapp/contacts/${editing.id}`, {
          ...editing,
          tags: parsedTags,
        });
        setContacts((prev) => prev.map((c) => (c.id === res.data.id ? res.data : c)));
        showToast('Contact updated', 'success');
      } else {
        const res = await api.post<Contact>('/whatsapp/contacts', {
          ...editing,
          tags: parsedTags,
        });
        setContacts((prev) => [res.data, ...prev]);
        showToast('Contact added', 'success');
      }
      setEditing(null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/whatsapp/contacts/${id}`);
      setContacts((prev) => prev.filter((c) => c.id !== id));
      showToast('Contact deleted', 'info');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleOpenChat = async (contact: Contact) => {
    try {
      const res = await api.post<{ id: string }>('/whatsapp/conversations/start', {
        contactId: contact.id,
      });
      navigate(`/messages?conv=${encodeURIComponent(res.data.id)}`);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleExportCsv = () => {
    const headers = ['name', 'phone', 'email', 'tags', 'optedOut', 'notes'];
    const lines = [
      headers.join(','),
      ...contacts.map((c) =>
        [
          `"${c.name.replace(/"/g, '""')}"`,
          c.phone,
          c.email || '',
          `"${c.tags.join(';')}"`,
          c.optedOut ? 'true' : 'false',
          `"${(c.notes || '').replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wa-cloud-contacts.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const rows = text.split(/\r?\n/).filter((l) => l.trim());
      if (rows.length < 2) {
        showToast('CSV needs a header row and at least one contact.', 'error');
        return;
      }
      const headers = rows[0].split(',').map((h) => h.trim().toLowerCase());
      const payload = rows.slice(1).map((line) => {
        const cols = line.split(',').map((col) => col.trim().replace(/^"|"$/g, ''));
        const obj: Record<string, string> = {};
        headers.forEach((h, i) => {
          obj[h] = cols[i] || '';
        });
        return {
          name: obj.name,
          phone: obj.phone,
          email: obj.email,
          tags: obj.tags,
          notes: obj.notes,
        };
      });
      const res = await api.post<{ imported: number; skipped: number }>('/whatsapp/contacts/import', {
        contacts: payload,
      });
      showToast(`Imported ${res.data.imported} contacts (${res.data.skipped} skipped).`, 'success');
      fetchContacts();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">CRM & Contacts</h1>
          <p className="text-gray-400 text-sm mt-1">Manage customer tags, notes, opt-outs, and CSV lists</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={fileInputRef} type="file" accept=".csv" onChange={handleImportCsv} className="hidden" />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="bg-[#1a1a1a] border border-[#2a2a2a] hover:border-gray-600 text-gray-200 text-xs font-bold py-2.5 px-3.5 rounded-xl flex items-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4" /> Import CSV
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="bg-[#1a1a1a] border border-[#2a2a2a] hover:border-gray-600 text-gray-200 text-xs font-bold py-2.5 px-3.5 rounded-xl flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Export
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="bg-[#25D366] hover:bg-[#25D366]/90 text-black text-xs font-bold py-2.5 px-4 rounded-xl flex items-center gap-2 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" /> Add Contact
          </button>
        </div>
      </header>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          <input
            type="text"
            placeholder="Search by name, phone, or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#141414] border border-[#242424] rounded-xl py-2.5 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-[#25D366]/50"
          />
        </div>
        <select
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          className="bg-[#141414] border border-[#242424] rounded-xl px-4 py-2.5 text-sm text-gray-200 focus:outline-none focus:border-[#25D366]/50"
        >
          <option value="ALL">All Contacts ({contacts.length})</option>
          {allTags.map((tag) => (
            <option key={tag} value={tag}>Tag: {tag}</option>
          ))}
          <option value="OPTED_OUT">Opted Out ({contacts.filter((c) => c.optedOut).length})</option>
        </select>
      </div>

      <div className="bg-[#141414] border border-[#242424] rounded-2xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="border-b border-[#242424] bg-white/[0.02]">
              <th className="p-4 text-[11px] font-bold text-gray-400 uppercase tracking-widest">Contact</th>
              <th className="p-4 text-[11px] font-bold text-gray-400 uppercase tracking-widest">Tags</th>
              <th className="p-4 text-[11px] font-bold text-gray-400 uppercase tracking-widest">Last Interaction</th>
              <th className="p-4 text-[11px] font-bold text-gray-400 uppercase tracking-widest text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-gray-500 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Loading contacts...
                </td>
              </tr>
            ) : filteredContacts.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-gray-500 text-sm">
                  No contacts match your search.
                </td>
              </tr>
            ) : (
              filteredContacts.map((contact) => (
                <tr key={contact.id} className="border-b border-[#1f1f1f] hover:bg-white/[0.03] transition-colors">
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-[#25D366]/12 rounded-full flex items-center justify-center text-[#25D366] font-bold text-sm shrink-0">
                        {contact.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-sm text-white">{contact.name}</p>
                          {contact.optedOut && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 text-red-300 text-[10px] font-bold uppercase">
                              <Ban className="w-2.5 h-2.5" /> Opt-Out
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-400 flex items-center gap-1.5">
                          <Phone className="w-3 h-3" /> {contact.phone}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex flex-wrap gap-1.5">
                      {contact.tags.length === 0 ? (
                        <span className="text-xs text-gray-600">No tags</span>
                      ) : (
                        contact.tags.map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-[#242424] text-gray-300 text-[10px] font-bold rounded-md uppercase tracking-wider inline-flex items-center gap-1"
                          >
                            <Tag className="w-2.5 h-2.5" />
                            {tag}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center gap-2 text-xs text-gray-400">
                      <Calendar className="w-3.5 h-3.5" />
                      {new Date(contact.lastInteraction).toLocaleDateString()}
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => handleOpenChat(contact)}
                        title="Open in Shared Inbox"
                        className="p-2 hover:bg-[#25D366]/15 rounded-lg text-gray-400 hover:text-[#25D366] transition-colors"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(contact)}
                        title="Edit Contact"
                        className="p-2 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(contact.id)}
                        title="Delete Contact"
                        className="p-2 hover:bg-red-500/15 rounded-lg text-gray-400 hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Contact Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#181818] border border-[#2a2a2a] rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-[#2a2a2a] flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">{editing.id ? 'Edit Contact' : 'Add Contact'}</h2>
              <button type="button" onClick={() => setEditing(null)} className="text-gray-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Full Name</label>
                <input
                  type="text"
                  required
                  value={editing.name || ''}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">WhatsApp Phone</label>
                <input
                  type="text"
                  required
                  placeholder="+919876543210"
                  value={editing.phone || ''}
                  onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                  className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Email (optional)</label>
                <input
                  type="email"
                  value={editing.email || ''}
                  onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                  className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Tags (comma separated)</label>
                <input
                  type="text"
                  placeholder="VIP, Lead, Customer"
                  value={tagText}
                  onChange={(e) => setTagText(e.target.value)}
                  className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Notes</label>
                <textarea
                  rows={3}
                  value={editing.notes || ''}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60 resize-none"
                />
              </div>
              {editing.id && (
                <label className="flex items-center gap-2.5 text-xs text-gray-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editing.optedOut)}
                    onChange={(e) => setEditing({ ...editing, optedOut: e.target.checked })}
                    className="rounded accent-[#25D366]"
                  />
                  Opted out from marketing broadcasts
                </label>
              )}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="flex-1 py-2.5 rounded-xl text-sm font-bold text-gray-400 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={cn(
                    'flex-1 py-2.5 rounded-xl text-sm font-bold bg-[#25D366] text-black hover:bg-[#25D366]/90 disabled:opacity-50'
                  )}
                >
                  {saving ? 'Saving...' : 'Save Contact'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
