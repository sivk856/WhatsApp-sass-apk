import React, { useState, useEffect } from 'react';
import { UserPlus, Mail, Shield, Search, ShieldCheck, ShieldAlert, Trash2, X, Loader2 } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { TenantUsage, User, UserRole } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { cn } from '../lib/utils';

export function Team() {
  const { currentUser } = useAuth();
  const { showToast } = useToast();
  const [members, setMembers] = useState<User[]>([]);
  const [usage, setUsage] = useState<TenantUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'AGENT' as UserRole });
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [mRes, uRes] = await Promise.all([
        api.get<User[]>('/whatsapp/team'),
        api.get<TenantUsage>('/saas/subscription'),
      ]);
      setMembers(mRes.data);
      setUsage(uRes.data);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post<User>('/whatsapp/team', form);
      setMembers((prev) => [...prev, res.data]);
      setShowInvite(false);
      setForm({ name: '', email: '', password: '', role: 'AGENT' });
      showToast('Team member added successfully', 'success');
      loadData();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (member: User, nextRole: UserRole) => {
    try {
      const res = await api.put<User>(`/whatsapp/team/${member.id}`, { role: nextRole });
      setMembers((prev) => prev.map((m) => (m.id === res.data.id ? res.data : m)));
      showToast(`Updated ${member.name}'s role to ${nextRole}`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleRemove = async (member: User) => {
    try {
      await api.delete(`/whatsapp/team/${member.id}`);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      showToast(`Removed ${member.name}`, 'info');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const getRoleIcon = (role: UserRole) => {
    switch (role) {
      case 'SUPER_ADMIN':
      case 'ADMIN':
        return <ShieldAlert className="w-3.5 h-3.5 text-red-400" />;
      case 'MANAGER':
        return <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />;
      default:
        return <Shield className="w-3.5 h-3.5 text-[#25D366]" />;
    }
  };

  const filteredMembers = members.filter(
    (m) =>
      m.name.toLowerCase().includes(search.toLowerCase()) ||
      m.email.toLowerCase().includes(search.toLowerCase())
  );

  const agentLimit = usage?.plan.limits.agents ?? -1;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Team Management</h1>
          <p className="text-gray-400 text-sm mt-1">
            Add agents, assign permissions, and manage seat limits
            {usage && (
              <span className="ml-2 text-[#25D366] font-semibold">
                ({members.length} / {agentLimit === -1 ? 'Unlimited' : agentLimit} seats)
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowInvite(true)}
          className="bg-[#25D366] hover:bg-[#25D366]/90 text-black font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 self-start sm:self-auto cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          Add Member
        </button>
      </header>

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
        <input
          type="text"
          placeholder="Search team members by name or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full bg-[#141414] border border-[#242424] rounded-xl py-2.5 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-[#25D366]/50"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {loading ? (
          <div className="col-span-full text-center py-12 text-gray-500 text-sm">
            <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Loading team...
          </div>
        ) : (
          filteredMembers.map((member) => (
            <div key={member.id} className="bg-[#141414] border border-[#242424] rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between">
                <div className="w-11 h-11 bg-[#25D366]/12 rounded-xl flex items-center justify-center text-[#25D366] font-bold">
                  {member.avatar || member.name.slice(0, 2).toUpperCase()}
                </div>
                {member.id !== currentUser?.id && member.role !== 'SUPER_ADMIN' && (
                  <button
                    type="button"
                    onClick={() => handleRemove(member)}
                    className="p-2 hover:bg-red-500/15 rounded-lg text-gray-500 hover:text-red-400 transition-colors"
                    title="Remove member"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="space-y-1 min-w-0">
                <h3 className="text-base font-bold text-white truncate">{member.name}</h3>
                <div className="flex items-center gap-2 text-gray-400 text-xs truncate">
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{member.email}</span>
                </div>
              </div>

              <div className="pt-4 border-t border-[#222222] flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-200">
                  {getRoleIcon(member.role)}
                  {member.role.replace('_', ' ')}
                </div>

                {member.role !== 'SUPER_ADMIN' && member.id !== currentUser?.id && (
                  <select
                    value={member.role}
                    onChange={(e) => handleRoleChange(member, e.target.value as UserRole)}
                    className={cn(
                      'bg-[#0a0a0a] border border-[#2a2a2a] rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none'
                    )}
                  >
                    <option value="ADMIN">Admin</option>
                    <option value="MANAGER">Manager</option>
                    <option value="AGENT">Agent</option>
                  </select>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {showInvite && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#181818] border border-[#2a2a2a] rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-[#2a2a2a] flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Add Team Member</h2>
              <button type="button" onClick={() => setShowInvite(false)} className="text-gray-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleInvite} className="p-5 space-y-4">
              <input
                type="text"
                required
                placeholder="Full name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
              />
              <input
                type="email"
                required
                placeholder="Email address"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Temporary password (min 8 chars)"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
              />
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
              >
                <option value="AGENT">Support Agent (Shared Inbox only)</option>
                <option value="MANAGER">Manager (Inbox, CRM, Broadcast, Templates, AI)</option>
                <option value="ADMIN">Admin (Full Workspace Access)</option>
              </select>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowInvite(false)} className="flex-1 py-2.5 rounded-xl text-sm font-bold text-gray-400 hover:bg-white/5">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="flex-1 py-2.5 rounded-xl text-sm font-bold bg-[#25D366] text-black disabled:opacity-50">
                  {submitting ? 'Adding...' : 'Add Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
