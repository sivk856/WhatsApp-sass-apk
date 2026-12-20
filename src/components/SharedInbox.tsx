import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search,
  Send,
  User,
  MessageSquare,
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  FileText,
  StickyNote,
  Bot,
  PauseCircle,
  PlayCircle,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
} from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { ChatMessage, Conversation, WhatsAppTemplate } from '../types';
import { useToast } from '../context/ToastContext';
import { cn } from '../lib/utils';

export function SharedInbox() {
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get('conv'));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'OPEN' | 'RESOLVED'>('ALL');
  const [composerMode, setComposerMode] = useState<'text' | 'note'>('text');
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateVars, setTemplateVars] = useState<string[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await api.get<Conversation[]>('/whatsapp/conversations');
      setConversations(res.data);
      if (!selectedId && window.innerWidth >= 1024 && res.data.length > 0) {
        setSelectedId(res.data[0].id);
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoadingList(false);
    }
  }, [selectedId, showToast]);

  const loadMessages = useCallback(async (convId: string) => {
    try {
      const res = await api.get<ChatMessage[]>(`/whatsapp/conversations/${convId}/messages`);
      setMessages(res.data);
      setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, unread: 0 } : c)));
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }, [showToast]);

  useEffect(() => {
    loadConversations();
    api.get<WhatsAppTemplate[]>('/whatsapp/templates').then((res) => {
      setTemplates(res.data.filter((t) => t.status === 'APPROVED'));
    }).catch(() => {});
  }, [loadConversations]);

  useEffect(() => {
    const paramConv = searchParams.get('conv');
    if (paramConv) setSelectedId(paramConv);
  }, [searchParams]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    loadMessages(selectedId);
  }, [selectedId, loadMessages]);

  // Live polling every 5 seconds for incoming webhook messages
  useEffect(() => {
    const timer = setInterval(() => {
      api.get<Conversation[]>('/whatsapp/conversations').then((res) => setConversations(res.data)).catch(() => {});
      if (selectedId) {
        api.get<ChatMessage[]>(`/whatsapp/conversations/${selectedId}/messages`).then((res) => setMessages(res.data)).catch(() => {});
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [selectedId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedId]);

  const activeConversation = conversations.find((c) => c.id === selectedId) || null;

  const isWindowExpired = activeConversation
    ? (Date.now() - new Date(activeConversation.lastCustomerMessageAt).getTime()) / (1000 * 60 * 60) > 24
    : false;

  const filteredConversations = conversations.filter((c) => {
    const matchesSearch =
      c.contactName.toLowerCase().includes(search.toLowerCase()) ||
      c.contactPhone.includes(search) ||
      c.lastMessage.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = filterStatus === 'ALL' || c.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeConversation || !newMessage.trim() || sending) return;
    setSending(true);
    try {
      const res = await api.post<ChatMessage>(`/whatsapp/conversations/${activeConversation.id}/messages`, {
        messageType: composerMode,
        text: newMessage.trim(),
      });
      setMessages((prev) => [...prev, res.data]);
      setNewMessage('');
      if (composerMode === 'text') {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversation.id
              ? { ...c, lastMessage: res.data.text, lastMessageAt: res.data.timestamp }
              : c
          )
        );
      } else {
        showToast('Internal note added', 'success');
      }
    } catch (err: any) {
      if (err?.response?.data?.code === 'WINDOW_EXPIRED') {
        setShowTemplateModal(true);
      }
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleSendTemplate = async () => {
    if (!activeConversation || !selectedTemplateId) return;
    setSending(true);
    try {
      const res = await api.post<ChatMessage>(`/whatsapp/conversations/${activeConversation.id}/messages`, {
        messageType: 'template',
        templateId: selectedTemplateId,
        variables: templateVars,
      });
      setMessages((prev) => [...prev, res.data]);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? { ...c, lastMessage: res.data.text, lastMessageAt: res.data.timestamp }
            : c
        )
      );
      setShowTemplateModal(false);
      setSelectedTemplateId('');
      setTemplateVars([]);
      showToast('Template message sent', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleToggleAI = async () => {
    if (!activeConversation) return;
    try {
      const res = await api.patch<Conversation>(`/whatsapp/conversations/${activeConversation.id}`, {
        aiPaused: !activeConversation.aiPaused,
      });
      setConversations((prev) => prev.map((c) => (c.id === res.data.id ? res.data : c)));
      showToast(res.data.aiPaused ? 'AI paused for this chat' : 'AI auto-reply resumed', 'info');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleToggleStatus = async () => {
    if (!activeConversation) return;
    const nextStatus = activeConversation.status === 'OPEN' ? 'RESOLVED' : 'OPEN';
    try {
      const res = await api.patch<Conversation>(`/whatsapp/conversations/${activeConversation.id}`, {
        status: nextStatus,
      });
      setConversations((prev) => prev.map((c) => (c.id === res.data.id ? res.data : c)));
      showToast(`Conversation marked ${nextStatus.toLowerCase()}`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId);
  const varMatches = selectedTemplate?.content.match(/\{\{(\d+)\}\}/g) || [];
  const varCount = new Set(varMatches).size;

  const renderStatusTick = (status: ChatMessage['status']) => {
    if (status === 'READ') return <CheckCheck className="w-3.5 h-3.5 text-sky-400" />;
    if (status === 'DELIVERED') return <CheckCheck className="w-3.5 h-3.5 text-gray-300/70" />;
    if (status === 'FAILED') return <AlertTriangle className="w-3.5 h-3.5 text-red-400" />;
    return <Check className="w-3.5 h-3.5 text-gray-300/70" />;
  };

  return (
    <div className="flex h-full bg-[#0a0a0a] overflow-hidden">
      {/* Conversations List */}
      <div
        className={cn(
          'w-full lg:w-80 xl:w-96 border-r border-[#222222] flex flex-col bg-[#101010] shrink-0',
          selectedId ? 'hidden lg:flex' : 'flex'
        )}
      >
        <div className="p-4 border-b border-[#222222] space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">Shared Inbox</h2>
            <span className="text-[11px] font-bold text-[#25D366] bg-[#25D366]/10 px-2 py-0.5 rounded-full">
              {conversations.filter((c) => c.unread > 0).length} unread
            </span>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, message..."
              className="w-full bg-[#191919] border border-[#2a2a2a] rounded-xl py-2 pl-9 pr-3 text-sm text-white focus:outline-none focus:border-[#25D366]/50"
            />
          </div>
          <div className="flex gap-1.5">
            {(['ALL', 'OPEN', 'RESOLVED'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilterStatus(status)}
                className={cn(
                  'flex-1 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors',
                  filterStatus === status
                    ? 'bg-[#25D366] text-black'
                    : 'bg-[#191919] text-gray-400 hover:text-white'
                )}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loadingList ? (
            <div className="p-8 text-center text-gray-500 text-sm flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading chats...
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-gray-500 text-sm">
              No conversations found.
            </div>
          ) : (
            filteredConversations.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => setSelectedId(conv.id)}
                className={cn(
                  'w-full p-3.5 flex gap-3 hover:bg-white/5 transition-colors text-left border-b border-[#1d1d1d]',
                  selectedId === conv.id && 'bg-[#25D366]/8 border-l-2 border-l-[#25D366]'
                )}
              >
                <div className="w-11 h-11 bg-[#222222] rounded-full flex items-center justify-center shrink-0 text-[#25D366] font-bold text-sm">
                  {conv.contactName.slice(0, 1).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-center gap-2 mb-0.5">
                    <span className="font-bold text-sm text-white truncate">{conv.contactName}</span>
                    <span className="text-[10px] text-gray-500 shrink-0">
                      {new Date(conv.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-gray-400 truncate">{conv.lastMessage}</p>
                    {conv.unread > 0 && (
                      <span className="min-w-5 h-5 px-1.5 bg-[#25D366] rounded-full flex items-center justify-center text-[10px] font-bold text-black shrink-0">
                        {conv.unread}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Chat Window */}
      <div className={cn('flex-1 flex flex-col min-w-0 relative', !selectedId && 'hidden lg:flex')}>
        {activeConversation ? (
          <>
            {/* Chat Header */}
            <div className="px-3 sm:px-5 py-3 border-b border-[#222222] flex items-center justify-between gap-2 bg-[#141414] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="lg:hidden p-1.5 rounded-lg text-gray-300 hover:bg-white/10"
                  aria-label="Back to chats"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="w-9 h-9 bg-[#25D366]/15 rounded-full flex items-center justify-center shrink-0">
                  <User className="w-4 h-4 text-[#25D366]" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-sm text-white truncate">{activeConversation.contactName}</h3>
                  <p className="text-[11px] text-gray-400 truncate">{activeConversation.contactPhone}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleAI}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors',
                    activeConversation.aiPaused
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                      : 'bg-[#25D366]/10 border-[#25D366]/30 text-[#25D366]'
                  )}
                  title={activeConversation.aiPaused ? 'Resume AI auto-reply' : 'Pause AI for manual reply'}
                >
                  {activeConversation.aiPaused ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{activeConversation.aiPaused ? 'Resume AI' : 'AI Active'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleStatus}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors',
                    activeConversation.status === 'RESOLVED'
                      ? 'bg-blue-500/10 border-blue-500/30 text-blue-300'
                      : 'bg-white/5 border-[#2a2a2a] text-gray-300 hover:text-white'
                  )}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{activeConversation.status === 'RESOLVED' ? 'Reopen' : 'Resolve'}</span>
                </button>
              </div>
            </div>

            {/* 24-Hour Service Window Banner */}
            {isWindowExpired && (
              <div className="px-4 py-2 bg-amber-500/12 border-b border-amber-500/25 flex items-center justify-between gap-2 text-xs text-amber-200 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span className="truncate">24-hour window expired. Send an approved template to re-engage.</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTemplateModal(true)}
                  className="shrink-0 bg-amber-500 text-black font-bold px-2.5 py-1 rounded-lg text-[11px] hover:bg-amber-400"
                >
                  Send Template
                </button>
              </div>
            )}

            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 bg-[#0a0a0a]">
              {messages.map((msg) => {
                if (msg.messageType === 'note' || msg.sender === 'system') {
                  return (
                    <div key={msg.id} className="flex justify-center">
                      <div className="max-w-md px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs flex items-center gap-2">
                        <StickyNote className="w-3.5 h-3.5 shrink-0" />
                        <span>{msg.text}</span>
                      </div>
                    </div>
                  );
                }

                const outgoing = msg.sender === 'me' || msg.sender === 'ai';
                return (
                  <div
                    key={msg.id}
                    className={cn('flex flex-col max-w-[82%] sm:max-w-[70%]', outgoing ? 'ml-auto items-end' : 'items-start')}
                  >
                    <div
                      className={cn(
                        'px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed shadow-sm',
                        outgoing
                          ? 'bg-[#075e54] text-white rounded-tr-sm'
                          : 'bg-[#1f1f1f] text-gray-100 rounded-tl-sm'
                      )}
                    >
                      {msg.sender === 'ai' && (
                        <div className="flex items-center gap-1 text-[10px] font-bold text-[#6df3a0] uppercase tracking-wider mb-1">
                          <Bot className="w-3 h-3" /> AI Reply
                        </div>
                      )}
                      {msg.messageType === 'template' && msg.templateName && (
                        <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-200/80 uppercase tracking-wider mb-1">
                          <FileText className="w-3 h-3" /> {msg.templateName}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                      <div className="mt-1 flex items-center justify-end gap-1">
                        <span className="text-[10px] opacity-60">
                          {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        {outgoing && renderStatusTick(msg.status)}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            <form onSubmit={handleSend} className="p-3 bg-[#141414] border-t border-[#222222] space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setComposerMode('text')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors',
                      composerMode === 'text' ? 'bg-[#25D366]/15 text-[#25D366]' : 'text-gray-400 hover:text-white'
                    )}
                  >
                    WhatsApp Reply
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerMode('note')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1',
                      composerMode === 'note' ? 'bg-amber-500/15 text-amber-300' : 'text-gray-400 hover:text-white'
                    )}
                  >
                    <StickyNote className="w-3 h-3" /> Internal Note
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTemplateModal(true)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-gray-300 hover:text-[#25D366] hover:bg-white/5 flex items-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5" /> Template
                </button>
              </div>

              <div className="flex items-center gap-2 bg-[#222222] rounded-xl px-3 py-1.5">
                <input
                  type="text"
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder={
                    composerMode === 'note'
                      ? 'Add a private note for your team...'
                      : isWindowExpired
                      ? '24h window expired — use Template button'
                      : 'Type a WhatsApp reply...'
                  }
                  className="flex-1 bg-transparent border-none focus:outline-none text-white text-sm py-2"
                />
                <button
                  type="submit"
                  disabled={!newMessage.trim() || sending}
                  className={cn(
                    'p-2 rounded-lg transition-colors cursor-pointer disabled:opacity-40',
                    composerMode === 'note'
                      ? 'bg-amber-500 text-black'
                      : newMessage.trim()
                      ? 'bg-[#25D366] text-black'
                      : 'text-gray-500'
                  )}
                  aria-label="Send message"
                >
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-gray-500 space-y-3 p-6 text-center">
            <div className="w-16 h-16 bg-[#181818] rounded-2xl flex items-center justify-center">
              <MessageSquare className="w-8 h-8 text-gray-600" />
            </div>
            <p className="text-sm font-medium text-gray-300">Select a conversation to start chatting</p>
            <p className="text-xs text-gray-500 max-w-xs">
              Incoming WhatsApp messages and AI auto-replies appear here in real time.
            </p>
          </div>
        )}
      </div>

      {/* Approved Template Sender Modal */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#181818] border border-[#2a2a2a] rounded-2xl overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-[#2a2a2a] flex items-center justify-between">
              <h3 className="font-bold text-white">Send Approved Template</h3>
              <button type="button" onClick={() => setShowTemplateModal(false)} className="text-gray-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {templates.length === 0 ? (
                  <p className="text-xs text-gray-500">No approved templates available.</p>
                ) : (
                  templates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setSelectedTemplateId(tpl.id);
                        const matches = new Set(tpl.content.match(/\{\{(\d+)\}\}/g) || []);
                        setTemplateVars(Array.from({ length: matches.size }, () => ''));
                      }}
                      className={cn(
                        'w-full text-left p-3 rounded-xl border transition-colors',
                        selectedTemplateId === tpl.id
                          ? 'bg-[#25D366]/10 border-[#25D366]'
                          : 'bg-[#0f0f0f] border-[#262626] hover:border-gray-600'
                      )}
                    >
                      <p className="text-sm font-bold text-white">{tpl.name}</p>
                      <p className="text-xs text-gray-400 mt-1 line-clamp-2">{tpl.content}</p>
                    </button>
                  ))
                )}
              </div>

              {selectedTemplate && varCount > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Template Variables</p>
                  {Array.from({ length: varCount }).map((_, idx) => (
                    <input
                      key={idx}
                      type="text"
                      placeholder={`Value for {{${idx + 1}}}`}
                      value={templateVars[idx] || ''}
                      onChange={(e) => {
                        const copy = [...templateVars];
                        copy[idx] = e.target.value;
                        setTemplateVars(copy);
                      }}
                      className="w-full bg-[#0f0f0f] border border-[#2a2a2a] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
                    />
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={!selectedTemplateId || sending}
                onClick={handleSendTemplate}
                className="w-full bg-[#25D366] text-black font-bold py-3 rounded-xl disabled:opacity-50 hover:bg-[#25D366]/90"
              >
                {sending ? 'Sending...' : 'Send Template Message'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
