import { useState, lazy, Suspense } from 'react';
import { 
  RiLayoutGridLine, 
  RiCompass3Line, 
  RiHeartPulseLine, 
  RiFlowChart, 
  RiRobot2Line 
} from 'react-icons/ri';
import ViewSkeleton from '../components/ViewSkelrton';

const InstalledTab = lazy(() => import('./Capabilities/InstalledTab'));
const DiscoverTab = lazy(() => import('./Capabilities/DiscoverTab'));
const HealthDashboard = lazy(() => import('./Capabilities/HealthDashboard'));
const CapabilityGraph = lazy(() => import('./Capabilities/CapabilityGraph'));
const AIAssistantTab = lazy(() => import('./Capabilities/AIAssistantTab'));

const CapabilitiesCenter = () => {
  const [activeTab, setActiveTab] = useState('INSTALLED');

  const tabs = [
    { id: 'INSTALLED', label: 'Installed', icon: <RiLayoutGridLine /> },
    { id: 'DISCOVER', label: 'Discover', icon: <RiCompass3Line /> },
    { id: 'HEALTH', label: 'Health Status', icon: <RiHeartPulseLine /> },
    { id: 'GRAPH', label: 'Execution Graph', icon: <RiFlowChart /> },
    { id: 'ASSISTANT', label: 'AI Assistant', icon: <RiRobot2Line /> }
  ];

  return (
    <div className="w-full h-full flex bg-black/90 text-zinc-300">
      {/* Sidebar */}
      <div className="w-64 border-r border-white/5 bg-zinc-950/80 backdrop-blur-xl flex flex-col pt-4">
        <div className="px-6 mb-6">
          <h2 className="text-sm font-black tracking-widest text-emerald-400 uppercase">
            Capability Center
          </h2>
          <p className="text-[10px] text-zinc-500 font-mono mt-1">MODULE MANAGEMENT</p>
        </div>

        <div className="flex flex-col gap-1 px-3">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-3 px-4 py-3 rounded-lg text-xs font-bold tracking-wider transition-all duration-300
                ${activeTab === tab.id 
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
                  : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/5 border border-transparent'
                }
              `}
            >
              <span className="text-lg">{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 relative overflow-y-auto scrollbar-small bg-black">
        <Suspense fallback={<ViewSkeleton />}>
          {activeTab === 'INSTALLED' && <InstalledTab />}
          {activeTab === 'DISCOVER' && <DiscoverTab />}
          {activeTab === 'HEALTH' && <HealthDashboard />}
          {activeTab === 'GRAPH' && <CapabilityGraph />}
          {activeTab === 'ASSISTANT' && <AIAssistantTab />}
        </Suspense>
      </div>
    </div>
  );
};

export default CapabilitiesCenter;
