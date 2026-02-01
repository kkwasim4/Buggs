export type LineType = 'input' | 'output' | 'error' | 'system';

export interface TerminalLine {
  id: string;
  type: LineType;
  content: string;
  timestamp: number;
  prefix?: string;
}

export interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
  source?: 'gemini' | 'local' | 'terminal';
}

export interface TerminalState {
  history: TerminalLine[];
  isProcessing: boolean;
  currentHash: string;
}

export interface WorkspaceFile {
  name: string;
  content: string;
  language: 'javascript' | 'typescript' | 'solidity' | 'json';
}

export interface ToolState {
  activeTool: 'node' | 'typescript' | 'foundry' | 'workspace' | 'installer' | 'terminal' | 'browser';
  logs: string[];
  isBridgeConnected: boolean;
  isNativeMode: boolean;
}