import { useState, useEffect } from 'react';
import { 
  RiCheckDoubleLine, 
  RiSettings4Line, 
  RiWifiOffLine, 
  RiToggleLine, 
  RiToggleFill,
  RiTerminalBoxLine
} from 'react-icons/ri';

export default function InstalledTab() {
  const [capabilities, setCapabilities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // In the future this will fetch from the real IPC handler
    // const caps = await window.electron.ipcRenderer.invoke('get-capabilities');
    
    // Mocking for now to show the UI
    setTimeout(() => {
      setCapabilities([
        {
          id: 'github-mcp',
          name: 'GitHub MCP',
          description: 'Official GitHub integration for repositories and actions.',
          provider: 'MCP',
          version: '2.4',
          enabled: true,
          status: 'Connected',
          health: 'Healthy',
          latency: '45ms'
        },
        {
          id: 'filesystem-skill',
          name: 'Filesystem Skill',
          description: 'Read and write local files securely.',
          provider: 'NativeSkill',
          version: '1.0',
          enabled: true,
          status: 'Active',
          health: 'Healthy',
          latency: '2ms'
        },
        {
          id: 'playwright-browser',
          name: 'Playwright Browser',
          description: 'Headless browser automation for research.',
          provider: 'BrowserAutomation',
          version: '1.8',
          enabled: false,
          status: 'Offline',
          health: 'Unknown',
          latency: '-'
        }
      ]);
      setLoading(false);
    }, 500);
  }, []);

  const toggleCapability = (id: string) => {
    setCapabilities(prev => prev.map(cap => 
      cap.id === id ? { ...cap, enabled: !cap.enabled } : cap
    ));
    // window.electron.ipcRenderer.invoke('toggle-capability', id);
  };

  return (
    <div className="p-8 h-full overflow-y-auto custom-scrollbar">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-black tracking-widest text-white uppercase">Installed Capabilities</h1>
          <p className="text-xs text-zinc-400 mt-1 font-mono">MANAGE ACTIVE INTEGRATIONS</p>
        </div>
      </div>

      {loading ? (
        <div className="text-emerald-500 font-mono text-sm animate-pulse">LOADING MODULES...</div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {capabilities.map(cap => (
            <div key={cap.id} className="bg-zinc-950/50 border border-white/5 rounded-xl p-5 hover:border-emerald-500/30 transition-all group flex flex-col relative overflow-hidden">
              
              {/* Background Glow */}
              <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/5 rounded-full blur-3xl opacity-0 group-hover:opacity-100 transition-opacity" />

              <div className="flex justify-between items-start mb-4 z-10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-zinc-900 border border-white/10 flex items-center justify-center text-emerald-400">
                    <RiTerminalBoxLine size={20} />
                  </div>
                  <div>
                    <h3 className="font-bold text-zinc-100 text-sm">{cap.name}</h3>
                    <span className="text-[10px] text-zinc-500 font-mono">{cap.provider} v{cap.version}</span>
                  </div>
                </div>
                <button 
                  onClick={() => toggleCapability(cap.id)}
                  className={`text-2xl transition-colors ${cap.enabled ? 'text-emerald-500' : 'text-zinc-600'}`}
                >
                  {cap.enabled ? <RiToggleFill /> : <RiToggleLine />}
                </button>
              </div>

              <p className="text-xs text-zinc-400 mb-6 flex-1 z-10">{cap.description}</p>

              <div className="flex items-center justify-between pt-4 border-t border-white/5 z-10">
                <div className="flex gap-4 text-[10px] font-mono font-bold">
                  <div className={`flex items-center gap-1 ${cap.health === 'Healthy' ? 'text-emerald-400' : 'text-red-400'}`}>
                    {cap.health === 'Healthy' ? <RiCheckDoubleLine /> : <RiWifiOffLine />}
                    {cap.status}
                  </div>
                  <div className="text-zinc-500">
                    {cap.latency}
                  </div>
                </div>
                
                <button className="text-zinc-400 hover:text-emerald-400 transition-colors flex items-center gap-1 text-xs tracking-wider">
                  <RiSettings4Line /> CONFIG
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
