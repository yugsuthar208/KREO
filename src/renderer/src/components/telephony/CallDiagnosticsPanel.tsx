import React, { useState, useEffect } from 'react';
import { callOrchestrator, CallState } from '../../services/telephony/CallOrchestrator';

export const CallDiagnosticsPanel: React.FC = () => {
  const [callState, setCallState] = useState<CallState>('idle');
  const [contactName, setContactName] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  
  useEffect(() => {
    const handleStateChange = (e: any) => {
      setCallState(e.detail.state);
      if (callOrchestrator.activeContact) {
        setContactName(callOrchestrator.activeContact.name);
      }
      if (callOrchestrator.activeMessage) {
        setMessage(callOrchestrator.activeMessage);
      }
    };

    window.addEventListener('kreo-call-state-change', handleStateChange);
    return () => {
      window.removeEventListener('kreo-call-state-change', handleStateChange);
    };
  }, []);

  if (callState === 'idle') return null;

  const getStatusColor = () => {
    switch(callState) {
      case 'failed': return 'text-red-500 border-red-500/50';
      case 'completed': return 'text-emerald-500 border-emerald-500/50';
      case 'passive_listening': return 'text-purple-400 border-purple-500/50 animate-pulse';
      case 'dialing':
      case 'waiting_answer': return 'text-amber-400 border-amber-500/50';
      default: return 'text-cyan-400 border-cyan-500/50';
    }
  };

  return (
    <div className={`absolute top-24 right-8 w-80 bg-black/80 backdrop-blur-md border ${getStatusColor()} p-4 rounded-xl shadow-2xl z-50 font-mono text-xs transition-all duration-300`}>
      <div className="flex justify-between items-center mb-2 border-b border-white/10 pb-2">
        <h3 className="uppercase tracking-widest text-white/70 font-bold">Telephony Uplink</h3>
        <span className={`uppercase font-bold ${getStatusColor()}`}>
          {callState.replace('_', ' ')}
        </span>
      </div>
      
      <div className="space-y-2 mt-3 text-white/80">
        <div className="flex justify-between">
          <span className="text-white/40">Target:</span>
          <span className="font-semibold">{contactName || 'Resolving...'}</span>
        </div>
        
        <div className="flex justify-between">
          <span className="text-white/40">Protocol:</span>
          <span>V1 AI Proxy Call</span>
        </div>

        <div className="flex flex-col mt-2 pt-2 border-t border-white/10">
          <span className="text-white/40 mb-1">Payload (Hindi):</span>
          <span className="text-emerald-400 leading-relaxed text-left truncate">{message || 'Generating...'}</span>
        </div>

        {callState === 'passive_listening' && (
          <div className="mt-3 p-2 bg-purple-500/10 rounded border border-purple-500/30 text-purple-300 flex items-center justify-center">
            <span className="animate-ping w-2 h-2 rounded-full bg-purple-400 mr-2"></span>
            Passive Reply Capture Active
          </div>
        )}

        {callState === 'awaiting_user_takeover' && (
          <div className="mt-3 flex gap-2">
            <button 
              onClick={() => callOrchestrator.endCall()}
              className="flex-1 py-1.5 bg-red-500/20 hover:bg-red-500/40 border border-red-500/50 text-red-400 rounded transition-colors uppercase tracking-wider text-[10px]"
            >
              Terminate
            </button>
            <button 
              onClick={() => callOrchestrator.finalizeMemory("User took over manually")}
              className="flex-1 py-1.5 bg-cyan-500/20 hover:bg-cyan-500/40 border border-cyan-500/50 text-cyan-400 rounded transition-colors uppercase tracking-wider text-[10px]"
            >
              Manual Takeover
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
