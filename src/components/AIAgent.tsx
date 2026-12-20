import React, { useState, useEffect } from 'react';
import { Bot, Sparkles, Send, Settings2, ShieldCheck, Play, Save, Loader2, AlertCircle } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { chatWithAgent, PlaygroundMessage } from '../services/aiService';
import { useToast } from '../context/ToastContext';
import { cn } from '../lib/utils';

interface AIAgentResponse {
  enabled: boolean;
  systemPrompt: string;
  knowledgeBase: string;
  handoffKeywords: string[];
  greetingMessage: string;
  geminiConfigured: boolean;
}

export function AIAgent() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [knowledgeBase, setKnowledgeBase] = useState('');
  const [handoffText, setHandoffText] = useState('');
  const [isEnabled, setIsEnabled] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(true);

  const [testMessage, setTestMessage] = useState('');
  const [chatHistory, setChatHistory] = useState<PlaygroundMessage[]>([]);
  const [isTyping, setIsTyping] = useState(false);

  useEffect(() => {
    api
      .get<AIAgentResponse>('/whatsapp/ai-agent')
      .then((res) => {
        setIsEnabled(res.data.enabled);
        setSystemPrompt(res.data.systemPrompt);
        setKnowledgeBase(res.data.knowledgeBase);
        setHandoffText((res.data.handoffKeywords || []).join(', '));
        setGeminiConfigured(res.data.geminiConfigured);
      })
      .catch((err) => showToast(getErrorMessage(err), 'error'))
      .finally(() => setLoading(false));
  }, [showToast]);

  const handleSave = async (nextEnabled?: boolean) => {
    setSaving(true);
    try {
      const enabledVal = nextEnabled !== undefined ? nextEnabled : isEnabled;
      const keywords = handoffText
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      const res = await api.put<AIAgentResponse>('/whatsapp/ai-agent', {
        enabled: enabledVal,
        systemPrompt,
        knowledgeBase,
        handoffKeywords: keywords,
      });
      setIsEnabled(res.data.enabled);
      setGeminiConfigured(res.data.geminiConfigured);
      showToast(
        nextEnabled !== undefined
          ? res.data.enabled
            ? 'AI auto-reply enabled for incoming chats'
            : 'AI auto-reply paused'
          : 'AI Agent settings saved',
        'success'
      );
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testMessage.trim() || isTyping) return;

    const userMsg = testMessage.trim();
    const priorHistory = [...chatHistory];
    setTestMessage('');
    setChatHistory((prev) => [...prev, { role: 'user', content: userMsg }]);
    setIsTyping(true);

    try {
      const reply = await chatWithAgent({
        message: userMsg,
        systemPrompt,
        knowledgeBase,
        history: priorHistory,
      });
      setChatHistory((prev) => [...prev, { role: 'agent', content: reply }]);
    } catch (err) {
      const msg = getErrorMessage(err);
      showToast(msg, 'error');
      setChatHistory((prev) => [...prev, { role: 'agent', content: `Error: ${msg}` }]);
    } finally {
      setIsTyping(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 flex items-center gap-2 text-gray-400 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-[#25D366]" /> Loading AI Agent configuration...
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-6xl mx-auto">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Bot className="w-7 h-7 text-[#25D366]" />
            AI Support Agent
          </h1>
          <p className="text-gray-400 text-sm mt-1">Configure auto-replies, knowledge base, and human handoff</p>
        </div>

        <button
          type="button"
          onClick={() => handleSave(!isEnabled)}
          disabled={saving}
          className="flex items-center gap-3 bg-[#141414] border border-[#2a2a2a] rounded-xl px-4 py-2.5 self-start sm:self-auto cursor-pointer"
        >
          <span className="text-xs font-bold text-gray-300 uppercase tracking-wider">
            Auto-Reply: {isEnabled ? 'ON' : 'OFF'}
          </span>
          <div className={cn('w-11 h-6 rounded-full transition-colors relative', isEnabled ? 'bg-[#25D366]' : 'bg-gray-600')}>
            <div className={cn('w-4 h-4 bg-white rounded-full absolute top-1 transition-all', isEnabled ? 'left-6' : 'left-1')} />
          </div>
        </button>
      </header>

      {!geminiConfigured && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            Gemini is not yet attached in this environment. Check <strong>Settings &gt; Secrets</strong> to ensure your key is active before testing live replies.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Configuration */}
        <div className="space-y-5">
          <div className="bg-[#141414] border border-[#242424] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2 text-white font-bold">
              <Settings2 className="w-5 h-5 text-[#25D366]" />
              Agent Configuration
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">System Instruction</label>
              <textarea
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                rows={4}
                className="w-full bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl p-3.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60 resize-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Knowledge Base / FAQs</label>
              <textarea
                value={knowledgeBase}
                onChange={(e) => setKnowledgeBase(e.target.value)}
                rows={4}
                placeholder="Add pricing, support hours, return policy..."
                className="w-full bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl p-3.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60 resize-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Human Handoff Keywords</label>
              <input
                type="text"
                value={handoffText}
                onChange={(e) => setHandoffText(e.target.value)}
                placeholder="agent, human, manager, refund"
                className="w-full bg-[#0a0a0a] border border-[#2a2a2a] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
              />
              <p className="text-[11px] text-gray-500">When a customer uses these words, AI pauses automatically for an agent.</p>
            </div>

            <button
              type="button"
              onClick={() => handleSave()}
              disabled={saving}
              className="w-full bg-[#25D366] hover:bg-[#25D366]/90 disabled:opacity-50 text-black font-bold text-sm py-3 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save AI Settings
            </button>
          </div>

          <div className="bg-[#25D366]/5 border border-[#25D366]/20 rounded-2xl p-4 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#25D366] shrink-0 mt-0.5" />
            <p className="text-xs text-gray-300 leading-relaxed">
              Responses run server-side through the attached Gemini API. When Auto-Reply is ON, incoming webhook messages (including Webhook Simulator tests) trigger automated replies in Shared Inbox.
            </p>
          </div>
        </div>

        {/* Playground */}
        <div className="bg-[#141414] border border-[#242424] rounded-2xl flex flex-col h-[560px] overflow-hidden">
          <div className="p-4 border-b border-[#242424] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span className="text-sm font-bold text-white">Live Agent Playground</span>
            </div>
            <button
              type="button"
              onClick={() => setChatHistory([])}
              className="text-[11px] font-bold text-gray-400 hover:text-white uppercase"
            >
              Clear
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {chatHistory.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-3 opacity-60">
                <div className="w-14 h-14 bg-[#222222] rounded-2xl flex items-center justify-center">
                  <Play className="w-6 h-6 text-gray-400 fill-current" />
                </div>
                <p className="text-sm font-bold text-white">Test your saved prompt</p>
                <p className="text-xs text-gray-400 max-w-xs">
                  Ask about plans, hours, or type a handoff keyword to preview replies.
                </p>
              </div>
            )}
            {chatHistory.map((msg, i) => (
              <div key={i} className={cn('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'max-w-[85%] p-3 rounded-2xl text-sm whitespace-pre-wrap',
                    msg.role === 'user'
                      ? 'bg-[#25D366] text-black rounded-tr-sm'
                      : 'bg-[#222222] text-gray-100 rounded-tl-sm'
                  )}
                >
                  {msg.content}
                </div>
              </div>
            ))}
            {isTyping && (
              <div className="flex justify-start">
                <div className="bg-[#222222] text-gray-300 px-4 py-3 rounded-2xl rounded-tl-sm text-xs flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#25D366]" /> Thinking...
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleTestChat} className="p-3 border-t border-[#242424] bg-[#0e0e0e]">
            <div className="relative">
              <input
                type="text"
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                placeholder="Type a test customer message..."
                className="w-full bg-[#181818] border border-[#2a2a2a] rounded-xl py-2.5 pl-4 pr-12 text-sm text-white focus:outline-none focus:border-[#25D366]/60"
              />
              <button
                type="submit"
                disabled={!testMessage.trim() || isTyping}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#25D366] hover:bg-[#25D366]/10 rounded-lg disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
