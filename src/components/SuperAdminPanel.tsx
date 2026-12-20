import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, CreditCard, Activity, TrendingUp, Search, ExternalLink, Plus, X, Loader2 } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { SubscriptionPlan, Tenant } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { cn } from '../lib/utils';

interface EnrichedTenant extends Tenant {
  planName: string;
  mrr: number;
  contactsCount: number;
  agentsCount: number;
}

export function SuperAdminPanel() {
  const navigate = useNavigate();
  const { applyImpersonation } = useAuth();
  const { showToast } = useToast();
  const [tenants, setTenants] = useState<EnrichedTenant[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', planId: 'p1', status: 'TRIAL' as Tenant['status'] });
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [tRes, pRes] = await Promise.all([
        api.get<EnrichedTenant[]>('/saas/tenants'),
        api.get<SubscriptionPlan[]>('/saas/plans'),
      ]);
      setTenants(tRes.data);
      setPlans(pRes.data);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const totalMrr = tenants.reduce((sum, t) => sum + (t.mrr || 0), 0);
  const activeCount = tenants.filter((t) => t.status === 'ACTIVE').length;
  const trialCount = tenants.filter((t) => t.status === 'TRIAL').length;

  const filtered = tenants.filter(
    (t) =>
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.email.toLowerCase().includes(search.toLowerCase())
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/saas/tenants', form);
      setShowAdd(false);
      setForm({ name: '', email: '', planId: 'p1', status: 'TRIAL' });
      showToast('Customer tenant created', 'success');
      await loadData();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (id: string, patch: Partial<Tenant>) => {
    try {
      await api.put(`/saas/tenants/${id}`, patch);
      showToast('Tenant updated', 'success');
      await loadData();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleImpersonate = async (tenant: EnrichedTenant) => {
    try {
      const res = await api.post(`/saas/tenants/${tenant.id}/impersonate`);
      applyImpersonation(res.data);
      showToast(`Switched into ${tenant.name}`, 'info');
      navigate('/');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const stats = [
    { label: 'Total Customers', value: tenants.length, icon: Users, color: 'text-blue-400' },
    { label: 'Monthly Revenue', value: `$${totalMrr.toLocaleString()}`, icon: CreditCard, color: 'text-[#25D366]' },
    { label: 'Active Workspaces', value: activeCount, icon: TrendingUp, color: 'text-purple-400' },
    { label: 'Active Trials', value: trialCount, icon: Activity, color: 'text-amber-400' },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Super Admin Panel</h1>
          <p className="text-gray-400 text-sm mt-1">Manage reseller customer workspaces, plans, and revenue</p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="bg-[#25D366] hover:bg-[#25D366]/90 text-black font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Customer
        </button>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        {stats.map((stat) => (
          <div key={stat.label} className="bg-[#141414] border border-[#242424] p-4 sm:p-5 rounded-2xl">
            <div className={cn('w-9 h-9 bg-white/5 rounded-xl flex items-center justify-center mb-3', stat.color)}>
              <stat.icon className="w-5 h-5" />
            </div>
            <p className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">{stat.label}</p>
            <p className="text-xl sm:text-2xl font-bold text-white mt-1 tabular-nums">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-[#141414] border border-[#242424] rounded-2xl overflow-x-auto">
        <div className="p-4 sm:p-5 border-b border-[#242424] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-bold text-white">Customer Workspaces</h3>
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customers..."
              className="w-full bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl py-2 pl-9 pr-3 text-xs text-white focus:outline-none focus:border-[#25D366]/50"
            />
          </div>
        </div>

        <table className="w-full text-left border-collapse min-w-[740px]">
          <thead>
            <tr className="border-b border-[#242424] bg-white/[0.02] text-[10px] font-bold text-gray-400 uppercase tracking-widest">
              <th className="p-4">Company</th>
              <th className="p-4">Status</th>
              <th className="p-4">Plan</th>
              <th className="p-4">Usage</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-gray-500 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Loading customers...
                </td>
              </tr>
            ) : (
              filtered.map((tenant) => (
                <tr key={tenant.id} className="border-b border-[#1f1f1f] hover:bg-white/[0.03] transition-colors">
                  <td className="p-4">
                    <p className="font-bold text-sm text-white">{tenant.name}</p>
                    <p className="text-xs text-gray-500">{tenant.email}</p>
                  </td>
                  <td className="p-4">
                    <select
                      value={tenant.status}
                      onChange={(e) => handleUpdate(tenant.id, { status: e.target.value as Tenant['status'] })}
                      className={cn(
                        'px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border bg-[#0d0d0d] focus:outline-none',
                        tenant.status === 'ACTIVE' && 'text-[#25D366] border-[#25D366]/30',
                        tenant.status === 'TRIAL' && 'text-blue-300 border-blue-500/30',
                        tenant.status === 'SUSPENDED' && 'text-red-300 border-red-500/30'
                      )}
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="TRIAL">TRIAL</option>
                      <option value="SUSPENDED">SUSPENDED</option>
                    </select>
                  </td>
                  <td className="p-4">
                    <select
                      value={tenant.planId}
                      onChange={(e) => handleUpdate(tenant.id, { planId: e.target.value })}
                      className="bg-[#0d0d0d] border border-[#2a2a2a] rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>{p.name} (${p.price})</option>
                      ))}
                    </select>
                  </td>
                  <td className="p-4 text-xs text-gray-400">
                    {tenant.contactsCount} contacts • {tenant.agentsCount} users
                  </td>
                  <td className="p-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleImpersonate(tenant)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366]/10 hover:bg-[#25D366]/20 text-[#25D366] text-xs font-bold cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Panel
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
              <h2 className="text-lg font-bold text-white">Create Customer Tenant</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="text-gray-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-4">
              <input
                type="text"
                required
                placeholder="Company name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
              />
              <input
                type="email"
                required
                placeholder="Admin email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
              />
              <select
                value={form.planId}
                onChange={(e) => setForm({ ...form, planId: e.target.value })}
                className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} (${p.price}/{p.interval})</option>
                ))}
              </select>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as Tenant['status'] })}
                className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
              >
                <option value="TRIAL">TRIAL</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="SUSPENDED">SUSPENDED</option>
              </select>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="flex-1 py-2.5 rounded-xl text-sm font-bold text-gray-400 hover:bg-white/5">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-xl text-sm font-bold bg-[#25D366] text-black disabled:opacity-50">
                  {saving ? 'Creating...' : 'Create Tenant'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
