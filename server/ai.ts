import { GoogleGenAI } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export interface AITurn {
  role: 'user' | 'agent';
  content: string;
}

export async function generateAgentReply(params: {
  message: string;
  systemPrompt: string;
  knowledgeBase?: string;
  history?: AITurn[];
}): Promise<string> {
  const ai = getClient();

  const combinedSystem = [
    params.systemPrompt.trim(),
    params.knowledgeBase?.trim()
      ? `\nBusiness Knowledge Base:\n${params.knowledgeBase.trim()}`
      : '',
    '\nKeep replies helpful, accurate to the knowledge base, concise, and suitable for WhatsApp messaging.',
  ]
    .filter(Boolean)
    .join('\n');

  const input =
    params.history && params.history.length > 0
      ? [
          ...params.history.slice(-10).map((turn) => ({
            type: turn.role === 'user' ? ('user_input' as const) : ('model_output' as const),
            content: [{ type: 'text' as const, text: turn.content }],
          })),
          {
            type: 'user_input' as const,
            content: [{ type: 'text' as const, text: params.message }],
          },
        ]
      : params.message;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input,
    system_instruction: combinedSystem,
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('AI returned an empty response.');
  }
  return text;
}
