import { Message } from '../types'
import { memoryStore } from './memoryStore'
import { DEBUG_SYSTEM_PROMPT } from '../prompts/debug.system'
import { DEBUG_EXPLOIT_RULES } from '../prompts/debug.exploit.rules'
import { MEMORY_RULES } from '../prompts/memory.rules'

/**
 * Technical implementation for the Local Debug response using Ollama.
 * Strich rules implementation as requested.
 */
export async function generateLocalDebugResponse(
  context: Message[]
): Promise<string> {
  const systemPrompt = `
${DEBUG_SYSTEM_PROMPT}
${DEBUG_EXPLOIT_RULES}
${MEMORY_RULES}
`

  // Inject system instruction as the first message for Local LLM
  const messages = [
    { role: 'system', content: systemPrompt },
    ...context.map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content
    }))
  ];

  const res = await fetch('http://localhost:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'deepseek-coder:6.7b',
      messages,
      temperature: 0.1
    })
  })

  if (!res.ok) {
    throw new Error('Local LLM not reachable')
  }

  const data = await res.json()
  return data.message.content
}

/**
 * Service class used by App.tsx. 
 */
export class LocalLLMService {
  private isInstalled: boolean = false;

  async checkStatus(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), 1000);
      const res = await fetch('http://localhost:11434/api/tags', { signal: controller.signal });
      clearTimeout(id);
      return res.ok;
    } catch (e) {
      return false;
    }
  }

  async ensureInstalled(onProgress: (msg: string) => void): Promise<boolean> {
    if (this.isInstalled) return true;
    
    onProgress("Initializing Local Debug Kernel...");
    onProgress("Connecting to Ollama (127.0.0.1:11434)...");
    
    try {
        const check = await this.checkStatus();
        if (check) {
            onProgress("Local LLM Interface: CONNECTED.");
            this.isInstalled = true;
            return true;
        }
        throw new Error("Ollama API responsive but no tags found.");
    } catch (e) {
        onProgress("ERR: Local LLM service unreachable. Ensure Ollama is running locally.");
        return false;
    }
  }

  async generateResponse(_prompt: string): Promise<string> {
    return generateLocalDebugResponse(memoryStore.getContext());
  }
}

export const localLLM = new LocalLLMService();