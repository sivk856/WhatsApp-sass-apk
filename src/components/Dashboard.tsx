import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from 'recharts';
import {
  Send,
  CheckCircle2,
  Eye,
  DollarSign,
  MessageSquare,
  UserSquare2,
  Bot,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { WhatsAppStats } from '../types';
import { useAuth } from '../context/AuthContext';

export function Dashboard() {
  const { currentUser, currentTenant } = useAuth();
  const [stats, setStats] = useState<WhatsAppStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .get<WhatsAppStats>('/whatsapp/stats')
      .then((res) => setStats(res.data))
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [currentTenant?.id]);

  if (loading) {
    return (
      <div className="p-8 flex items-center gap-3 text-gray-400">
        <Loader2 className="w-5 h-5 animate-spin text-[#25D366]" />
        <span>Loading live metrics...</span>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="p-8 text-red-400 text-sm">
        {error || 'Failed to load dashboard metrics.'}
      </div>
    );
  }

  const readRate = stats.delivered > 0 ? ((stats.read / stats.delivered) * 100).toFixed(1) : '0.0';

  const cards = [
    { label: 'Messages Sent', value: stats.sent.toLocaleString(), icon: Send, color: 'text-blue-400' },
    { label: 'Delivered', value: stats.delivered.toLocaleString(), icon: CheckCircle2, color: 'text-[#25D366]' },
    { label: 'Read Rate', value: `${readRate}%`, icon: Eye, color: 'text-purple-400' },
    { label: 'Estimated Cost', value: `$${stats.cost.toFixed(2)}`, icon: DollarSign, color: 'text-amber-400' },
  ];

  const quickActions = [
    { label: 'Open Shared Inbox', meta: `${stats.activeConversations} active chats`, to: '/messages', icon: MessageSquare },
    { label: 'Launch Broadcast', meta: `${stats.totalContacts - stats.optedOutContacts} opted-in`, to: '/broadcast', icon: Send },
    { label: 'Manage CRM', meta: `${stats.totalContacts} contacts`, to: '/crm', icon: UserSquare2 },
    { label: 'Configure AI Agent', meta: 'Gemini auto-reply', to: '/ai-agent', icon: Bot },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[#25D366] text-[11px] font-bold uppercase tracking-widest mb-1.5">
            <span className="w-1.5 h-1.5 bg-[#25D366] rounded-full" />
            {currentUser?.role.replace('_', ' ')} • {currentTenant?.name}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Welcome back, {currentUser?.name.split(' ')[0]}
          </h1>
          <p className="text-gray-400 text-sm mt-1">
            Live messaging metrics across the last 7 days
          </p>
        </div>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        {cards.map((card) => (
          <div
            key={card.label}
            className="bg-[#141414] border border-[#242424] p-4 sm:p-5 rounded-2xl hover:border-[#25D366]/40 transition-colors"
          >
            <div className="flex items-center justify-between mb-3">
              <card.icon className={`w-5 h-5 ${card.color}`} />
              <span className="text-[10px] font-mono text-gray-500 uppercase tracking-widest">Live</span>
            </div>
            <p className="text-gray-400 text-xs font-medium">{card.label}</p>
            <p className="text-xl sm:text-2xl font-bold text-white mt-1 tabular-nums">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {quickActions.map((action) => (
          <Link
            key={action.to}
            to={action.to}
            className="bg-[#141414] border border-[#242424] rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-[#25D366]/50 hover:bg-[#181818] transition-colors group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#25D366]/10 text-[#25D366] flex items-center justify-center shrink-0">
                <action.icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">{action.label}</p>
                <p className="text-[11px] text-gray-400 truncate">{action.meta}</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-gray-500 group-hover:text-[#25D366] shrink-0 transition-colors" />
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[#141414] border border-[#242424] p-5 rounded-2xl">
          <h3 className="text-base font-bold text-white mb-4">Message Volume (7 Days)</h3>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.daily}>
                <defs>
                  <linearGradient id="colorSent" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#25D366" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#25D366" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#242424" vertical={false} />
                <XAxis
                  dataKey="date"
                  stroke="#6b7280"
                  fontSize={11}
                  tickFormatter={(val) =>
                    new Date(`${val}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' })
                  }
                />
                <YAxis stroke="#6b7280" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#141414', border: '1px solid #2a2a2a', borderRadius: '10px', fontSize: 12 }}
                  itemStyle={{ color: '#fff' }}
                />
                <Area type="monotone" dataKey="sent" name="Sent" stroke="#25D366" strokeWidth={2} fillOpacity={1} fill="url(#colorSent)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#141414] border border-[#242424] p-5 rounded-2xl">
          <h3 className="text-base font-bold text-white mb-4">Delivered vs Read</h3>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.daily}>
                <CartesianGrid strokeDasharray="3 3" stroke="#242424" vertical={false} />
                <XAxis
                  dataKey="date"
                  stroke="#6b7280"
                  fontSize={11}
                  tickFormatter={(val) =>
                    new Date(`${val}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' })
                  }
                />
                <YAxis stroke="#6b7280" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#141414', border: '1px solid #2a2a2a', borderRadius: '10px', fontSize: 12 }}
                  itemStyle={{ color: '#fff' }}
                />
                <Bar dataKey="delivered" name="Delivered" fill="#25D366" radius={[4, 4, 0, 0]} />
                <Bar dataKey="read" name="Read" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
