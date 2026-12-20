import { api } from '../lib/api';

export interface PlaygroundMessage {
  role: 'user' | 'agent';
  content: string;
}

export async function chatWithAgent(params: {
  message: string;
  systemPrompt: string;
  knowledgeBase?: string;
  history?: PlaygroundMessage[];
}): Promise<string> {
  const response = await api.post<{ reply: string }>('/ai/chat', params);
  return response.data.reply;
}
