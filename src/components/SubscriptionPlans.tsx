import React, { useState, useEffect } from 'react';
import { Check, Crown, Loader2 } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { SubscriptionPlan, TenantUsage } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { cn } from '../lib/utils';

export function SubscriptionPlans() {
  const { currentUser } = useAuth();
  const { showToast } = useToast();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [usage, setUsage] = useState<TenantUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const canChange = currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'ADMIN';

  const loadData = async () => {
    setLoading(true);
    try {
      const [pRes, uRes] = await Promise.all([
        api.get<SubscriptionPlan[]>('/saas/plans'),
        api.get<TenantUsage>('/saas/subscription'),
      ]);
      setPlans(pRes.data);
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

  const handleSelectPlan = async (plan: SubscriptionPlan) => {
    if (!canChange || usage?.plan.id === plan.id) return;
    setSwitchingId(plan.id);
    try {
      const res = await api.post<TenantUsage>('/saas/subscription/change', { planId: plan.id });
      setUsage(res.data);
      showToast(`Workspace switched to ${plan.name} plan`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSwitchingId(null);
    }
  };

  const meter = (used: number, limit: number) => {
    if (limit === -1) return { pct: 15, label: `${used} / Unlimited` };
    const pct = Math.min(100, Math.round((used / Math.max(limit, 1)) * 100));
    return { pct, label: `${used} / ${limit.toLocaleString()}` };
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <header className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Subscription &amp; Usage</h1>
        <p className="text-gray-400 text-sm">Track plan limits and switch tiers anytime</p>
      </header>

      {usage && (
        <div className="bg-[#141414] border border-[#242424] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Active Workspace Plan</p>
              <h2 className="text-xl font-bold text-white mt-0.5">
                {usage.plan.name}{' '}
                <span className="text-xs font-bold text-[#25D366] bg-[#25D366]/10 px-2 py-0.5 rounded-full ml-1">
                  {usage.tenant.status}
                </span>
              </h2>
            </div>
            <p className="text-2xl font-bold text-white">
              ${usage.plan.price}
              <span className="text-xs text-gray-500 font-normal">/{usage.plan.interval}</span>
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { title: 'Messages Sent', ...meter(usage.messagesUsed, usage.plan.limits.messages) },
              { title: 'CRM Contacts', ...meter(usage.contactsUsed, usage.plan.limits.contacts) },
              { title: 'Team Agents', ...meter(usage.agentsUsed, usage.plan.limits.agents) },
            ].map((item) => (
              <div key={item.title} className="bg-[#0d0d0d] border border-[#222222] rounded-xl p-4 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-gray-400 font-medium">{item.title}</span>
                  <span className="text-white font-bold tabular-nums">{item.label}</span>
                </div>
                <div className="h-2 bg-[#222222] rounded-full overflow-hidden">
                  <div
                    className={cn('h-full rounded-full transition-all', item.pct >= 90 ? 'bg-red-500' : 'bg-[#25D366]')}
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {loading ? (
          <div className="col-span-full text-center py-12 text-gray-500 text-sm">
            <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Loading plans...
          </div>
        ) : (
          plans.map((plan) => {
            const isCurrent = usage?.plan.id === plan.id;
            return (
              <div
                key={plan.id}
                className={cn(
                  'bg-[#141414] border rounded-2xl p-6 flex flex-col transition-all',
                  isCurrent ? 'border-[#25D366] ring-1 ring-[#25D366]/50' : 'border-[#242424] hover:border-gray-600'
                )}
              >
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-white">{plan.name}</h3>
                  {isCurrent ? (
                    <span className="bg-[#25D366]/15 text-[#25D366] text-[10px] font-bold uppercase px-2.5 py-1 rounded-full">
                      Current
                    </span>
                  ) : plan.name === 'Professional' ? (
                    <span className="bg-white/10 text-gray-200 text-[10px] font-bold uppercase px-2.5 py-1 rounded-full">
                      Popular
                    </span>
                  ) : null}
                </div>

                <div className="flex items-baseline gap-1 mb-6">
                  <span className="text-3xl font-bold text-white">${plan.price}</span>
                  <span className="text-gray-500 text-xs">/{plan.interval}</span>
                </div>

                <ul className="space-y-3 flex-1 mb-6">
                  {plan.features.map((feature, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-xs text-gray-300">
                      <Check className="w-4 h-4 text-[#25D366] shrink-0 mt-0.5" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  disabled={isCurrent || !canChange || switchingId === plan.id}
                  onClick={() => handleSelectPlan(plan)}
                  className={cn(
                    'w-full py-3 rounded-xl font-bold text-sm transition-colors cursor-pointer disabled:opacity-50',
                    isCurrent
                      ? 'bg-[#222222] text-gray-400 cursor-default'
                      : 'bg-[#25D366] text-black hover:bg-[#25D366]/90'
                  )}
                >
                  {isCurrent ? 'Active Plan' : switchingId === plan.id ? 'Updating...' : `Switch to ${plan.name}`}
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="bg-[#141414] border border-[#242424] rounded-2xl p-5 flex items-center gap-4">
        <div className="w-12 h-12 bg-[#25D366]/10 rounded-xl flex items-center justify-center shrink-0">
          <Crown className="w-6 h-6 text-[#25D366]" />
        </div>
        <p className="text-xs text-gray-300 leading-relaxed">
          Plan limits are enforced live on contacts, team seats, and outgoing messages. Connect Razorpay or Stripe billing webhooks on your deployment server to automate recurring renewals.
        </p>
      </div>
    </div>
  );
}
