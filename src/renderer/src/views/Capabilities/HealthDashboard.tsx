import { useState, useEffect } from 'react';
import { RiHeartPulseLine, RiCloudWindyLine, RiErrorWarningLine } from 'react-icons/ri';

export default function HealthDashboard() {
  const [metrics, setMetrics] = useState({
    online: 12,
    offline: 1,
    avgResponseTime: '45ms',
    successRate: '99.8%',
    cpuUsage: '4%',
    memoryUsage: '128MB',
    errors: 2
  });

  useEffect(() => {
    // Mock live updating
    const interval = setInterval(() => {
      setMetrics(prev => ({
        ...prev,
        cpuUsage: `${Math.floor(Math.random() * 5) + 2}%`,
        avgResponseTime: `${Math.floor(Math.random() * 20) + 30}ms`,
      }));
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="p-8 h-full overflow-y-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-black tracking-widest text-white uppercase flex items-center gap-2">
            <RiHeartPulseLine className="text-emerald-500" /> System Health
          </h1>
          <p className="text-xs text-zinc-400 mt-1 font-mono">LIVE TELEMETRY</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'ONLINE CAPABILITIES', value: metrics.online, color: 'text-emerald-400' },
          { label: 'OFFLINE', value: metrics.offline, color: 'text-zinc-500' },
          { label: 'AVG RESPONSE', value: metrics.avgResponseTime, color: 'text-blue-400' },
          { label: 'SUCCESS RATE', value: metrics.successRate, color: 'text-emerald-400' },
          { label: 'CPU USAGE', value: metrics.cpuUsage, color: 'text-yellow-400' },
          { label: 'MEMORY', value: metrics.memoryUsage, color: 'text-purple-400' },
          { label: 'RECENT ERRORS', value: metrics.errors, color: 'text-red-400' },
          { label: 'VERSION', value: 'v1.4.2', color: 'text-zinc-300' }
        ].map((stat, i) => (
          <div key={i} className="bg-zinc-950 border border-white/5 p-4 rounded-xl flex flex-col items-center justify-center text-center">
            <span className="text-[10px] font-mono text-zinc-500 mb-2">{stat.label}</span>
            <span className={`text-2xl font-bold ${stat.color}`}>{stat.value}</span>
          </div>
        ))}
      </div>

      <div className="bg-zinc-950 border border-white/5 rounded-xl p-6">
        <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
          <RiErrorWarningLine className="text-red-500" /> Recent Warnings
        </h3>
        <ul className="space-y-3 font-mono text-xs">
          <li className="flex justify-between items-center text-zinc-400 border-b border-white/5 pb-2">
            <span>[10:42:01] Playwright Browser timeout waiting for page load.</span>
            <span className="text-red-400">ERROR</span>
          </li>
          <li className="flex justify-between items-center text-zinc-400 border-b border-white/5 pb-2">
            <span>[09:15:22] Notion API rate limit approaching.</span>
            <span className="text-yellow-400">WARN</span>
          </li>
          <li className="flex justify-between items-center text-zinc-400 pb-2">
            <span>[08:00:00] System startup complete. 12 capabilities registered.</span>
            <span className="text-emerald-400">INFO</span>
          </li>
        </ul>
      </div>
    </div>
  );
}
