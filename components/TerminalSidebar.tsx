import React, { useState, useEffect, useRef } from 'react';
import { WorkspaceFile } from '../types';

interface Props {
  isOpen: boolean;
  width: number;
  onResizeStart: () => void;
  onClose: () => void;
  isBridgeConnected: boolean;
  onBridgeStatusChange: (status: boolean) => void;
}

const BRIDGE_SCRIPT = `
/**
 * BUGGS_BRIDGE_AGENT (v1.2.0)
 * Native Kernel Extension for Buggs Terminal
 */
const http = require('http');
const { exec } = require('child_process');
const os = require('os');

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url.startsWith('/exec')) {
    const urlParams = new URL(req.url, 'http://localhost:9001');
    const cmd = urlParams.searchParams.get('cmd');
    if (!cmd) {
      res.writeHead(400);
      res.end(JSON.stringify({ error: 'Empty command' }));
      return;
    }
    const shell = os.platform() === 'win32' ? 'cmd.exe' : '/bin/zsh';
    exec(cmd, { shell, cwd: process.cwd() }, (err, stdout, stderr) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ out: stdout || '', err: stderr || '', exitCode: err ? err.code : 0 }));
    });
  } else {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('BUGGS_BRIDGE_ACTIVE');
  }
});

server.listen(9001, '127.0.0.1', () => {
  console.log('Bridge listening on http://localhost:9001');
});
`;

const TerminalSidebar: React.FC<Props> = ({ isOpen, width, onResizeStart, onClose, isBridgeConnected, onBridgeStatusChange }) => {
  const [files, setFiles] = useState<WorkspaceFile[]>([
    { name: 'index.js', content: 'console.log("Runtime initialized...");', language: 'javascript' },
    { name: 'Audit.sol', content: '// Solidity Workspace\\ncontract Secure { }', language: 'solidity' }
  ]);
  const [activeFileIndex, setActiveFileIndex] = useState(0);
  const [activeTool, setActiveTool] = useState<'terminal' | 'workspace' | 'browser' | 'installer'>('terminal');
  const [browserTab, setBrowserTab] = useState<'view' | 'version'>('view');
  const [logs, setLogs] = useState<string[]>([]);
  const [terminalInput, setTerminalInput] = useState('');
  const [browserUrl, setBrowserUrl] = useState('https://duckduckgo.com');
  const [urlInput, setUrlInput] = useState('https://duckduckgo.com');
  const [isProcessing, setIsProcessing] = useState(false);
  
  const bridgeCheckInterval = useRef<number | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);
  const sideTerminalInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    checkBridge();
    bridgeCheckInterval.current = window.setInterval(checkBridge, 3000);
    return () => {
      if (bridgeCheckInterval.current) clearInterval(bridgeCheckInterval.current);
    };
  }, []);

  useEffect(() => {
    if (logEndRef.current) logEndRef.current.scrollIntoView({ behavior: 'smooth' });
  }, [logs, isProcessing]);

  const checkBridge = async () => {
    try {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), 800);
      const res = await fetch('http://localhost:9001/', { mode: 'cors', signal: controller.signal });
      clearTimeout(id);
      const text = await res.text();
      onBridgeStatusChange(text === 'BUGGS_BRIDGE_ACTIVE');
    } catch (e) {
      onBridgeStatusChange(false);
    }
  };

  const addLog = (msg: string, type: 'info' | 'error' | 'success' = 'info') => {
    const color = type === 'error' ? 'text-red-600' : type === 'success' ? 'text-green-600' : 'text-gray-400';
    setLogs(prev => [...prev, `<span class="${color}">${msg}</span>`].slice(-200));
  };

  const executeNative = async (cmd: string) => {
    if (!isBridgeConnected) {
      addLog("LOCAL_BRIDGE_OFFLINE", 'error');
      return;
    }
    setIsProcessing(true);
    addLog(`<span class="text-blue-500 font-bold">$ ${cmd}</span>`);
    try {
      const res = await fetch(`http://localhost:9001/exec?cmd=${encodeURIComponent(cmd)}`);
      const data = await res.json();
      if (data.err) addLog(data.err, 'error');
      if (data.out) addLog(data.out);
      if (data.exitCode === 0 && !data.out && !data.err) addLog("OK", 'success');
    } catch (e: any) {
      addLog(`ERR: ${e.message}`, 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleBrowserNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    let url = urlInput.trim();
    if (!url) return;
    
    const isUrl = url.includes('.') && !url.includes(' ');
    
    if (isUrl) {
      if (!url.startsWith('http')) url = 'https://' + url;
    } else {
      url = `https://duckduckgo.com/?q=${encodeURIComponent(url)}&ia=web`;
    }
    
    setBrowserUrl(url);
    setUrlInput(url);
    setBrowserTab('view');
  };

  const downloadBridge = () => {
    const blob = new Blob([BRIDGE_SCRIPT], { type: 'text/javascript' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bridge.js';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return (
    <div 
      style={{ width: `${width}px` }}
      className="h-full bg-[#050505] border-l border-[#1a1a1a] z-50 flex flex-col font-mono text-[11px] relative"
    >
      <div onMouseDown={onResizeStart} className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-green-500/20 z-50 transition-colors" />

      <div className="flex items-center justify-between px-3 h-8 border-b border-[#151515] bg-[#080808] shrink-0">
        <span className="text-gray-600 font-bold tracking-widest text-[9px] uppercase">MOD_PANEL</span>
        <button onClick={onClose} className="text-gray-700 hover:text-red-500 transition-colors">[X]</button>
      </div>

      <div className="flex border-b border-[#151515] bg-[#050505] shrink-0">
        {(['terminal', 'workspace', 'browser', 'installer'] as const).map(t => (
          <button
            key={t}
            onClick={() => setActiveTool(t)}
            className={`flex-1 py-2 text-[9px] uppercase font-bold transition-all border-b ${activeTool === t ? 'text-green-500 border-green-900 bg-[#080808]' : 'text-gray-600 border-transparent hover:text-gray-400'}`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-hidden flex flex-col bg-black">
        {activeTool === 'terminal' && (
          <div className="flex flex-col h-full overflow-hidden" onClick={() => sideTerminalInputRef.current?.focus()}>
            <div className="flex-1 p-3 overflow-y-auto font-mono text-[10px] whitespace-pre-wrap leading-relaxed no-scrollbar">
              {logs.map((l, i) => (
                <div key={i} className="mb-0.5 border-b border-white/5 pb-0.5" dangerouslySetInnerHTML={{ __html: l }} />
              ))}
              <div className="flex items-center gap-2 mt-1">
                <span className="text-green-500 font-bold select-none">$</span>
                <form 
                  className="flex-1"
                  onSubmit={(e) => { 
                    e.preventDefault(); 
                    if (terminalInput) executeNative(terminalInput); 
                    setTerminalInput(''); 
                  }}
                >
                  <input 
                    ref={sideTerminalInputRef}
                    autoFocus 
                    type="text" 
                    value={terminalInput} 
                    onChange={(e) => setTerminalInput(e.target.value)} 
                    className="bg-transparent border-none outline-none w-full text-gray-200 p-0 m-0" 
                    placeholder={isProcessing ? "..." : ""}
                    disabled={isProcessing}
                  />
                </form>
              </div>
              <div ref={logEndRef} />
            </div>
          </div>
        )}

        {activeTool === 'browser' && (
          <div className="flex flex-col h-full bg-[#050505]">
            <div className="flex border-b border-[#1a1a1a] bg-[#0a0a0a] shrink-0">
              <button onClick={() => setBrowserTab('view')} className={`px-4 py-1.5 text-[8px] uppercase font-bold ${browserTab === 'view' ? 'text-green-500 bg-black' : 'text-gray-600 hover:text-white'}`}>NET_LINK</button>
              <button onClick={() => setBrowserTab('version')} className={`px-4 py-1.5 text-[8px] uppercase font-bold ${browserTab === 'version' ? 'text-green-500 bg-black' : 'text-gray-600 hover:text-white'}`}>CORE</button>
            </div>

            {browserTab === 'view' ? (
              <>
                <form onSubmit={handleBrowserNavigate} className="p-2 border-b border-[#1a1a1a] flex gap-2 bg-[#0a0a0a]">
                  <input 
                    type="text" 
                    value={urlInput} 
                    onChange={(e) => setUrlInput(e.target.value)}
                    className="bg-black border border-[#222] px-2 py-1 text-[9px] flex-1 text-green-500 outline-none focus:border-green-800 transition-colors"
                    placeholder="Search query or https://..."
                  />
                  <button type="submit" className="px-3 bg-green-900/10 text-green-700 text-[8px] font-bold border border-green-900/40 hover:text-green-500">GO</button>
                </form>
                <div className="flex-1 relative bg-black">
                  <iframe 
                    key={browserUrl}
                    src={browserUrl} 
                    className="w-full h-full border-none invert-[0.88] hue-rotate-[180deg] brightness-[0.7]"
                    sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
                    title="Net Viewer"
                  />
                </div>
              </>
            ) : (
              <div className="p-6 text-gray-500 space-y-4">
                <div className="border border-green-900/20 p-4 bg-black">
                  <h3 className="text-green-700 font-bold mb-2 uppercase text-[9px]">NET_KERNEL_v1.0</h3>
                  <p className="text-[8px] leading-relaxed opacity-50 uppercase tracking-tighter">
                    Isolated sandbox environment for technical documentation retrieval.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTool === 'workspace' && (
          <div className="flex flex-col gap-2 h-full p-3 bg-black">
             <div className="flex flex-col gap-1 overflow-y-auto max-h-40 mb-2 no-scrollbar">
              {files.map((f, i) => (
                <button key={i} onClick={() => setActiveFileIndex(i)} className={`text-left px-2 py-1.5 rounded-sm transition-colors text-[9px] ${activeFileIndex === i ? 'bg-green-900/10 text-green-500 border border-green-900/20' : 'text-gray-600 border border-transparent'}`}>{f.name}</button>
              ))}
            </div>
            <textarea value={files[activeFileIndex].content} onChange={(e) => { const n = [...files]; n[activeFileIndex].content = e.target.value; setFiles(n); }} className="flex-1 bg-black border border-[#1a1a1a] p-3 text-gray-500 outline-none resize-none font-mono text-[10px] focus:border-green-900/20" />
          </div>
        )}

        {activeTool === 'installer' && (
          <div className="flex flex-col gap-4 p-5 bg-black">
            <div className="p-5 border border-blue-900/20 bg-blue-950/5 rounded-sm">
              <div className="text-blue-700 font-bold mb-3 uppercase text-[9px]">BRIDGE_INSTALL</div>
              <p className="text-gray-600 mb-5 leading-relaxed text-[8px] uppercase tracking-tighter">Download the native bridge script to enable full OS shell integration.</p>
              <button 
                onClick={downloadBridge} 
                className="w-full bg-blue-950 text-blue-500 border border-blue-900 hover:bg-blue-900 hover:text-white py-2 rounded-sm font-bold uppercase transition-all text-[9px]"
              >
                GET_SCRIPT
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="h-6 bg-[#080808] border-t border-[#151515] flex items-center px-3 shrink-0">
         <span className="text-[7px] text-gray-800 tracking-[0.6em] uppercase">LINK_STANDBY</span>
      </div>
    </div>
  );
};

export default TerminalSidebar;