import React, { useState, useRef, useEffect, useCallback } from 'react';
import CryptoJS from 'crypto-js';
import { TerminalLine, TerminalState, Message } from './types';
import TerminalLineComponent from './components/TerminalLineComponent';
import TerminalSidebar from './components/TerminalSidebar';
import { gemini } from './services/geminiService';
import { localLLM, generateLocalDebugResponse } from './services/localLLMService';
import { memoryStore } from './services/memoryStore';

const WELCOME_MESSAGE = `SYSTEM_BOOT_SEQUENCE: SUCCESS
KERNEL_INIT: [OK]
ENCRYPTION_LAYER: SHA-256 ACTIVE
VAULT_STATUS: SECURE`;

const DEBUG_WELCOME = `[DEBUG_KERNEL_INIT]
STATUS: STANDBY
MEMORY: SHARED`;

const REQUIRED_PASSWORD = process.env.APP_PASSWORD || "Kkwasim245612";
const STORAGE_KEY = 'BUGGS_SESSION_VAULT';

const saveEncrypted = (data: TerminalLine[]) => {
  try {
    const ciphertext = CryptoJS.AES.encrypt(JSON.stringify(data), REQUIRED_PASSWORD).toString();
    localStorage.setItem(STORAGE_KEY, ciphertext);
  } catch (e) {
    console.error("Vault encryption failed.");
  }
};

const loadDecrypted = (): TerminalLine[] | null => {
  try {
    const ciphertext = localStorage.getItem(STORAGE_KEY);
    if (!ciphertext) return null;
    const bytes = CryptoJS.AES.decrypt(ciphertext, REQUIRED_PASSWORD);
    const decryptedData = JSON.parse(bytes.toString(CryptoJS.enc.Utf8));
    return decryptedData;
  } catch (e) {
    console.warn("Vault decryption failed. Memory purged.");
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
};

async function sha256(message: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

const App: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [activeView, setActiveView] = useState<'terminal' | 'debug'>('terminal');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(320);
  const [isResizing, setIsResizing] = useState(false);
  const [isBridgeConnected, setIsBridgeConnected] = useState(false);
  const [isLocalLLMConnected, setIsLocalLLMConnected] = useState(false);
  const [nativeMode, setNativeMode] = useState(false);

  const [state, setState] = useState<TerminalState>({
    history: [
      { id: 'initial', type: 'system', content: WELCOME_MESSAGE, timestamp: Date.now() },
    ],
    isProcessing: false,
    currentHash: 'e3b0c44298fc',
  });

  const [debugState, setDebugState] = useState<TerminalState>({
    history: [
      { id: 'debug-initial', type: 'system', content: DEBUG_WELCOME, timestamp: Date.now() },
    ],
    isProcessing: false,
    currentHash: 'd3b0c99218ab',
  });

  const [input, setInput] = useState('');
  const [loadingStep, setLoadingStep] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isViewOpen, setIsViewOpen] = useState(false);
  
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const authInputRef = useRef<HTMLInputElement>(null);

  const startResizing = useCallback(() => setIsResizing(true), []);
  const stopResizing = useCallback(() => setIsResizing(false), []);
  const resize = useCallback((e: MouseEvent) => {
    if (isResizing) {
      const newWidth = window.innerWidth - e.clientX;
      if (newWidth >= 250 && newWidth <= window.innerWidth * 0.6) setSidebarWidth(newWidth);
    }
  }, [isResizing]);

  useEffect(() => {
    window.addEventListener("mousemove", resize);
    window.addEventListener("mouseup", stopResizing);
    return () => {
      window.removeEventListener("mousemove", resize);
      window.removeEventListener("mouseup", stopResizing);
    };
  }, [resize, stopResizing]);

  useEffect(() => {
    const vault = loadDecrypted();
    if (vault && vault.length > 0) setState(prev => ({ ...prev, history: vault }));
  }, []);

  useEffect(() => {
    if (state.history.length > 1) saveEncrypted(state.history);
  }, [state.history]);

  useEffect(() => {
    if (isAuthenticated && textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [input, zoomLevel, isAuthenticated, activeView]);

  useEffect(() => {
    const checkLocal = async () => {
      const ok = await localLLM.checkStatus();
      setIsLocalLLMConnected(ok);
    };
    
    if (activeView === 'debug') {
        localLLM.ensureInstalled((msg) => {
            setDebugState(prev => ({
                ...prev,
                history: [...prev.history, {
                    id: `install-${Date.now()}`,
                    type: 'system',
                    content: `[INSTALLER]: ${msg}`,
                    timestamp: Date.now()
                }]
            }));
            checkLocal();
        });
    } else {
      checkLocal();
    }
  }, [activeView]);

  useEffect(() => {
    let interval: number;
    const isProcessing = activeView === 'terminal' ? state.isProcessing : debugState.isProcessing;
    if (isProcessing) {
      interval = window.setInterval(() => setLoadingStep((prev) => (prev + 1) % 6), 400);
    } else {
      setLoadingStep(0);
    }
    return () => clearInterval(interval);
  }, [state.isProcessing, debugState.isProcessing, activeView]);

  const calculateNextHash = async (history: TerminalLine[]) => {
    const seed = history.map(h => h.content).join('|') || 'root_init';
    const fullHash = await sha256(seed);
    return fullHash.substring(0, 12);
  };

  const scrollToBottom = () => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  };

  useEffect(() => { if (isAuthenticated) scrollToBottom(); }, [state.history, debugState.history, state.isProcessing, debugState.isProcessing, loadingStep, isAuthenticated, activeView]);

  const handleAuth = (e: React.FormEvent) => {
    e.preventDefault();
    if (isAuthenticating) return;
    setIsAuthenticating(true);
    setAuthError(false);
    setTimeout(() => {
      if (passwordInput === REQUIRED_PASSWORD) {
        setIsAuthenticated(true);
        setPasswordInput('');
      } else {
        setAuthError(true);
        setPasswordInput('');
      }
      setIsAuthenticating(false);
    }, 400);
  };

  const handleReset = () => {
    memoryStore.clear();
    localStorage.removeItem(STORAGE_KEY);
    setState({
      history: [{ id: 'initial', type: 'system', content: WELCOME_MESSAGE, timestamp: Date.now() }],
      isProcessing: false,
      currentHash: 'e3b0c44298fc',
    });
  };

  const handleCommand = async (cmd: string) => {
    const trimmedCmd = cmd.trim();
    if (!trimmedCmd) return;

    if (trimmedCmd.toLowerCase() === 'clear') {
      handleReset();
      setInput('');
      return;
    }

    const currentState = activeView === 'terminal' ? state : debugState;
    const setter = activeView === 'terminal' ? setState : setDebugState;

    const userInputLine: TerminalLine = {
      id: `user-${Date.now()}`,
      type: 'input',
      content: trimmedCmd,
      timestamp: Date.now(),
      prefix: currentState.currentHash,
    };

    const historyWithInput = [...currentState.history, userInputLine];
    setter(prev => ({ ...prev, history: historyWithInput, isProcessing: true }));
    setInput('');

    memoryStore.add({ role: 'user', content: trimmedCmd });

    if (nativeMode && isBridgeConnected) {
      try {
        const res = await fetch(`http://localhost:9001/exec?cmd=${encodeURIComponent(trimmedCmd)}`);
        const data = await res.json();
        const responseText = data.err ? `[ERR]: ${data.err}\n${data.out}` : data.out;
        
        memoryStore.add({ role: 'assistant', content: responseText || "[EMPTY]", source: 'terminal' });

        const aiResponseLine: TerminalLine = {
          id: `bridge-${Date.now()}`,
          type: 'output',
          content: responseText || "[EMPTY_OUTPUT]",
          timestamp: Date.now(),
          prefix: await calculateNextHash(historyWithInput),
        };
        setter(prev => ({ ...prev, history: [...prev.history, aiResponseLine], isProcessing: false }));
        return;
      } catch (e) {
        // Fallback
      }
    }

    try {
      let rawResponse: string;
      if (activeView === 'debug') {
        rawResponse = await generateLocalDebugResponse(memoryStore.getContext());
      } else {
        rawResponse = await gemini.generateResponse(trimmedCmd);
      }
      const cleanedResponse = activeView === 'terminal' ? gemini.cleanResponse(rawResponse) : rawResponse;
      memoryStore.add({ role: 'assistant', content: cleanedResponse, source: activeView === 'debug' ? 'local' : 'gemini' });

      const aiResponseLine: TerminalLine = {
        id: `ai-${Date.now()}`,
        type: 'output',
        content: cleanedResponse,
        timestamp: Date.now(),
        prefix: await calculateNextHash(historyWithInput),
      };
      setter(prev => ({ ...prev, history: [...prev.history, aiResponseLine], isProcessing: false, currentHash: aiResponseLine.prefix || currentState.currentHash }));
    } catch (error: any) {
      setter(prev => ({ ...prev, history: [...prev.history, { id: `err-${Date.now()}`, type: 'error', content: `CORE_ERROR: ${error.message}`, timestamp: Date.now() }], isProcessing: false }));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (activeView === 'terminal' ? state.isProcessing : debugState.isProcessing) return;
      handleCommand(input);
    }
  };

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.error(`Error attempting to enable full-screen mode: ${err.message}`);
      });
    } else {
      document.exitFullscreen();
    }
  };

  const isAllReady = isBridgeConnected && isLocalLLMConnected;

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col items-center justify-center h-screen w-full bg-[#050505] font-mono text-green-500 select-none">
        <form onSubmit={handleAuth} className="flex items-center gap-3">
          <span className="text-sm font-bold tracking-widest opacity-70">PASSWORD:</span>
          <input ref={authInputRef} autoFocus type="password" value={passwordInput} onChange={(e) => setPasswordInput(e.target.value)} className="bg-transparent border-none outline-none text-white font-mono caret-green-500" placeholder="••••••••" disabled={isAuthenticating} />
          {authError && <div className="text-red-600 text-[10px] animate-pulse">FAILED</div>}
        </form>
      </div>
    );
  }

  return (
    <div className={`flex flex-col h-screen w-full font-mono selection:text-white relative overflow-hidden text-sm transition-colors duration-500 ${activeView === 'terminal' ? 'bg-[#050505]' : 'bg-[#050508]'} ${isResizing ? 'cursor-col-resize select-none' : ''}`}>
      <header className="h-8 w-full bg-[#080808] border-b border-[#151515] flex items-center px-4 z-40 shrink-0">
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-4">
              <button onClick={() => { setIsSettingsOpen(!isSettingsOpen); setIsViewOpen(false); }} className={`text-[10px] font-bold tracking-widest transition-colors ${isSettingsOpen ? 'text-green-500' : 'text-gray-500 hover:text-green-500'}`}>SYSTEM</button>
              <button onClick={handleReset} className="text-[10px] text-gray-500 hover:text-red-500 font-bold tracking-widest">REWRITE</button>
              <div className="h-4 w-[1px] bg-[#1a1a1a]" />
              <button onClick={() => setActiveView(prev => prev === 'terminal' ? 'debug' : 'terminal')} className={`text-[10px] font-bold border px-2 py-0.5 rounded-sm tracking-widest transition-all ${activeView === 'debug' ? 'text-purple-400 border-purple-900 bg-purple-950/20 shadow-[0_0_10px_rgba(168,85,247,0.2)]' : 'text-gray-500 border-transparent hover:text-purple-400'}`}>DEBUG</button>
              <button onClick={() => { setIsViewOpen(!isViewOpen); setIsSettingsOpen(false); }} className={`text-[10px] font-bold border px-2 py-0.5 rounded-sm tracking-widest transition-all ${isViewOpen ? 'text-blue-400 border-blue-900 bg-blue-950/20 shadow-[0_0_10px_rgba(59,130,246,0.2)]' : 'text-gray-500 border-transparent hover:text-blue-400'}`}>VIEW</button>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {isBridgeConnected && (
               <button 
                onClick={() => setNativeMode(!nativeMode)}
                className={`text-[9px] font-bold px-2 py-0.5 rounded-sm transition-all tracking-widest ${nativeMode ? 'bg-green-900/40 text-green-400 border border-green-700 shadow-[0_0_8px_rgba(34,197,94,0.3)]' : 'text-gray-600 border border-gray-800'}`}
               >
                 NATIVE: {nativeMode ? 'ON' : 'OFF'}
               </button>
            )}
            <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className={`text-sm font-bold transition-all px-2 ${isSidebarOpen ? 'text-green-500' : 'text-gray-600 hover:text-white'}`}>[*]</button>
            <div 
              title={isAllReady ? "All systems active" : "Some systems offline"}
              className={`w-3 h-3 rounded-sm transition-colors duration-500 ${isAllReady ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.8)]' : 'bg-red-600 shadow-[0_0_8px_rgba(220,38,38,0.8)] animate-pulse'}`} 
            />
          </div>
        </div>
      </header>

      <div className="flex-1 flex flex-row overflow-hidden relative">
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-8 py-6 pb-16 no-scrollbar relative">
          
          {/* SYSTEM PANEL */}
          {isSettingsOpen && (
            <div className="absolute top-0 left-0 w-full p-8 z-30 bg-[#050505]/98 border-b border-[#1a1a1a] font-mono text-[10px] text-gray-400 leading-relaxed shadow-2xl backdrop-blur-md">
              <div className="grid grid-cols-2 gap-8 max-w-2xl">
                <div className="space-y-2">
                  <div className="text-green-500 font-bold border-b border-green-900/30 pb-1 mb-2">SYSTEM_DIAGNOSTICS</div>
                  <p>KERNEL: 2.5.0-STABLE</p>
                  <p>BRIDGE: {isBridgeConnected ? 'CONNECTED (127.0.0.1:9001)' : 'OFFLINE'}</p>
                  <p>LOCAL_LLM: {isLocalLLMConnected ? 'READY (127.0.0.1:11434)' : 'OFFLINE'}</p>
                  <p>MEMORY_BUFFER: {memoryStore.getContext().length} / 40</p>
                </div>
                <div className="space-y-2">
                  <div className="text-green-500 font-bold border-b border-green-900/30 pb-1 mb-2">ENVIRONMENT_STATE</div>
                  <p>VIEW_MODE: {activeView.toUpperCase()}</p>
                  <p>NATIVE_ACCESS: {nativeMode ? 'ALLOWED' : 'RESTRICTED'}</p>
                  <p>SECURITY: AES-256-VAULT</p>
                  <p>UPTIME: {Math.floor(performance.now() / 1000)}s</p>
                </div>
              </div>
              <button onClick={() => setIsSettingsOpen(false)} className="mt-6 text-green-800 hover:text-green-500 font-bold uppercase tracking-widest transition-colors">[CLOSE_SYSTEM_PANEL]</button>
            </div>
          )}

          {/* VIEW PANEL */}
          {isViewOpen && (
            <div className="absolute top-0 left-0 w-full p-8 z-30 bg-[#050505]/98 border-b border-[#1a1a1a] font-mono text-[10px] text-gray-400 leading-relaxed shadow-2xl backdrop-blur-md">
              <div className="max-w-md space-y-6">
                <div>
                  <div className="text-blue-500 font-bold border-b border-blue-900/30 pb-1 mb-4 uppercase tracking-widest">Visual_Configuration</div>
                  <div className="flex items-center gap-6">
                    <div className="flex flex-col gap-2">
                      <span className="text-[9px] uppercase opacity-50">Scaling</span>
                      <div className="flex items-center gap-2">
                        <button onClick={() => setZoomLevel(prev => Math.max(0.5, prev - 0.1))} className="w-8 h-8 border border-[#333] hover:bg-blue-900/20 hover:text-blue-400 transition-all flex items-center justify-center font-bold">-</button>
                        <span className="w-16 text-center text-white font-bold">{(zoomLevel * 100).toFixed(0)}%</span>
                        <button onClick={() => setZoomLevel(prev => Math.min(2, prev + 0.1))} className="w-8 h-8 border border-[#333] hover:bg-blue-900/20 hover:text-blue-400 transition-all flex items-center justify-center font-bold">+</button>
                        <button onClick={() => setZoomLevel(1)} className="ml-2 px-3 h-8 border border-[#333] hover:bg-blue-900/20 hover:text-blue-400 transition-all text-[9px] font-bold uppercase">Reset</button>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-blue-500 font-bold border-b border-blue-900/30 pb-1 mb-4 uppercase tracking-widest">Interface_Settings</div>
                  <button 
                    onClick={toggleFullScreen} 
                    className="px-4 py-2 border border-[#333] hover:bg-blue-900/20 hover:text-blue-400 transition-all font-bold uppercase tracking-widest"
                  >
                    Toggle Full Screen
                  </button>
                </div>
              </div>
              <button onClick={() => setIsViewOpen(false)} className="mt-8 text-blue-800 hover:text-blue-500 font-bold uppercase tracking-widest transition-colors">[CLOSE_VIEW_PANEL]</button>
            </div>
          )}
          
          <div className="flex flex-col min-h-full w-full" style={{ transform: `scale(${zoomLevel})`, transformOrigin: 'top left', width: `${100 / zoomLevel}%` }}>
            {(activeView === 'terminal' ? state.history : debugState.history).map(line => <TerminalLineComponent key={line.id} line={line} />)}
            {(activeView === 'terminal' ? state.isProcessing : debugState.isProcessing) && <div className="py-2 opacity-50 italic text-white">{".".repeat(loadingStep + 1)}</div>}
            {!(activeView === 'terminal' ? state.isProcessing : debugState.isProcessing) && (
              <div className="flex flex-row items-start py-2">
                <span className={`font-bold mr-3 whitespace-nowrap select-none ${activeView === 'terminal' ? 'text-green-500' : 'text-purple-500'}`}>
                  {(activeView === 'terminal' ? state.currentHash : debugState.currentHash)}:~$
                </span>
                <textarea ref={textareaRef} autoFocus rows={1} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={handleKeyDown} spellCheck="false" className={`bg-transparent border-none outline-none flex-1 font-mono resize-none overflow-hidden p-0 m-0 leading-relaxed text-white caret-green-500`} placeholder={nativeMode ? "Run native command..." : "Enter command..."} />
              </div>
            )}
          </div>
        </div>
        <TerminalSidebar isOpen={isSidebarOpen} width={sidebarWidth} onResizeStart={startResizing} onClose={() => setIsSidebarOpen(false)} isBridgeConnected={isBridgeConnected} onBridgeStatusChange={setIsBridgeConnected} />
      </div>
    </div>
  );
};

export default App;