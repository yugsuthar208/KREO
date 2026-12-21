import { RiFlowChart } from 'react-icons/ri';

export default function CapabilityGraph() {
  return (
    <div className="p-8 h-full flex flex-col">
      <div className="mb-8">
        <h1 className="text-2xl font-black tracking-widest text-white uppercase flex items-center gap-2">
          <RiFlowChart className="text-emerald-500" /> Execution Graph
        </h1>
        <p className="text-xs text-zinc-400 mt-1 font-mono">VISUALIZE INTENT ROUTING</p>
      </div>

      <div className="flex-1 flex items-center justify-center bg-zinc-950/50 border border-white/5 rounded-xl p-8 relative overflow-hidden">
        {/* Simple CSS-based flowchart mockup */}
        <div className="flex items-center gap-4">
          <div className="px-6 py-3 bg-zinc-900 border border-white/10 rounded-xl shadow-lg">
            <span className="font-bold text-sm text-white">User Intent</span>
            <p className="text-[10px] text-zinc-500 font-mono mt-1">"Clone my repo"</p>
          </div>

          <div className="w-12 h-0.5 bg-emerald-500/50 relative">
            <div className="absolute right-0 -top-1 w-2 h-2 border-t-2 border-r-2 border-emerald-500/50 transform rotate-45" />
          </div>

          <div className="px-6 py-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl shadow-lg">
            <span className="font-bold text-sm text-emerald-400">Planning Engine</span>
            <p className="text-[10px] text-emerald-600 font-mono mt-1">Routing via Semantic Match</p>
          </div>

          <div className="w-12 h-0.5 bg-emerald-500/50 relative">
            <div className="absolute right-0 -top-1 w-2 h-2 border-t-2 border-r-2 border-emerald-500/50 transform rotate-45" />
          </div>

          <div className="flex flex-col gap-4">
            <div className="px-6 py-3 bg-zinc-900 border border-emerald-500/50 rounded-xl shadow-[0_0_15px_rgba(16,185,129,0.2)]">
              <span className="font-bold text-sm text-white">GitHub MCP</span>
              <p className="text-[10px] text-zinc-500 font-mono mt-1">Selected Capability</p>
            </div>
            <div className="px-6 py-3 bg-zinc-950 border border-white/5 rounded-xl opacity-50">
              <span className="font-bold text-sm text-white">Filesystem Skill</span>
              <p className="text-[10px] text-zinc-500 font-mono mt-1">Fallback</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
