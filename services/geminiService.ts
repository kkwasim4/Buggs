import { GoogleGenAI, HarmCategory, HarmBlockThreshold } from "@google/genai";
import { memoryStore } from "./memoryStore";
import { Message } from "../types";
import { TERMINAL_SYSTEM_PROMPT } from "../prompts/terminal.system";
import { MEMORY_RULES } from "../prompts/memory.rules";

/**
 * Summarizes technical data for Gemini.
 * Strictly adheres to privacy: Redacts raw code, hex, and full terminal streams.
 */
function summarizeDebugMessage(content: string, source?: string): string {
  let summary = content;

  // Terminal specific summarization (Git, Forge, Node logs)
  if (source === 'terminal') {
    if (content.toLowerCase().includes('error') || content.toLowerCase().includes('fail')) {
      const firstLine = content.split('\n')[0];
      return `[TERMINAL_ERROR_SUMMARY]: Process failed with an error. Context: ${firstLine.substring(0, 100)}... [RAW_STREAM_HIDDEN]`;
    }
    if (content.toLowerCase().includes('success') || content.toLowerCase().includes('pass')) {
      return `[TERMINAL_SUCCESS_SUMMARY]: Process completed successfully. [RAW_OUTPUT_HIDDEN]`;
    }
    return `[TERMINAL_EVENT]: System executed a command. [OUTPUT_SUMMARIZED_FOR_PRIVACY]`;
  }

  // General Debug Summarization
  // 1. Remove Code Blocks
  summary = summary.replace(/```[\s\S]*?```/g, "[TECHNICAL_CODE_REDACTED_FOR_PRIVACY]");

  // 2. Redact Raw Hex/Calldata
  summary = summary.replace(/0x[a-fA-F0-9]{10,}/g, "[RAW_PAYLOAD_REDACTED]");

  // 3. Extract conceptual markers
  const findingsMatch = summary.match(/(?:Findings|Bug Type|Impact|Recommendation):[\s\S]*?(?=\n\n|$)/gi);
  if (findingsMatch) {
    return `[SUMMARY_FROM_LOCAL_DEBUG_KERNEL]:\n${findingsMatch.join('\n')}`;
  }

  return `[CONCEPTUAL_SUMMARY]: ${summary.split('\n')[0].substring(0, 150)}... [TECHNICAL_DETAILS_FILTERED]`;
}

export async function generateGeminiResponse(
  context: Message[]
): Promise<string> {
  const key = process.env.API_KEY;
  if (!key || key === "undefined" || key === "") {
    throw new Error("MISSING_API_KEY");
  }

  const ai = new GoogleGenAI({ apiKey: key });

  /**
   * PRIVACY FIREWALL: 
   * Gemini ONLY sees summaries of 'local' (debug) and 'terminal' (native) data.
   */
  const sanitizedContext = context.map(m => {
    if (m.source === 'local' || m.source === 'terminal') {
      return { 
        role: m.role, 
        content: summarizeDebugMessage(m.content, m.source) 
      };
    }
    return m;
  }).filter(m => m.role !== 'system');

  const contents = sanitizedContext.map(m => ({
    role: (m.role === 'assistant' ? 'model' : 'user') as 'model' | 'user',
    parts: [{ text: m.content }]
  }));

  const systemPrompt = `
${TERMINAL_SYSTEM_PROMPT}
${MEMORY_RULES}
Your specific role: Reasoning and Guidance.
Restriction: You only receive summaries of local terminal outputs and debug findings. Never ask for raw terminal logs or private code.
`;

  const response = await ai.models.generateContent({
    model: 'gemini-3-pro-preview',
    contents,
    config: {
      systemInstruction: systemPrompt,
      temperature: 0.7,
      safetySettings: [
        { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
        { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
        { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
        { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
      ],
    },
  });

  return response.text || "ERR_EMPTY_RESPONSE";
}

export class GeminiService {
  cleanResponse(text: string): string {
    return text
      .replace(/^#+\s+/gm, '')
      .replace(/(\*\*|__)(.*?)\1/g, '$2')
      .replace(/(\*|_)(.*?)\1/g, '$2')
      .replace(/`/g, '')
      .replace(/^\s*[\*\+]\s+/gm, '- ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async generateResponse(_prompt: string, retryCount = 0): Promise<string> {
    const context = memoryStore.getContext();
    try {
      return await generateGeminiResponse(context);
    } catch (error: any) {
      const errorMsg = error?.message || "";
      if (errorMsg.includes("429")) {
        if (retryCount < 2) {
          await new Promise(r => setTimeout(r, 2000));
          return this.generateResponse(_prompt, retryCount + 1);
        }
      }
      throw new Error(`GEMINI_GATEWAY_ERR: ${errorMsg}`);
    }
  }
}

export const gemini = new GeminiService();