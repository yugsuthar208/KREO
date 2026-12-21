import { useState } from 'react';
import { RiRobot2Line, RiSendPlane2Fill } from 'react-icons/ri';

export default function AIAssistantTab() {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<{ role: 'user' | 'ai'; content: string }[]>([
    { role: 'ai', content: 'Hello! I am the Capability Assistant. I can help you find, install, or configure integrations for KREO. Try asking "Find a plugin for Docker" or "Install GitHub".' }
  ]);
  const [loading, setLoading] = useState(false);

  const handleSend = () => {
    if (!input.trim()) return;

    setMessages(prev => [...prev, { role: 'user', content: input }]);
    setInput('');
    setLoading(true);

    setTimeout(() => {
      setMessages(prev => [...prev, { 
        role: 'ai', 
        content: `I searched the Capability Registry and found 1 match for your request. Would you like me to install it automatically?` 
      }]);
      setLoading(false);
    }, 1500);
  };

  return (
    <div className="p-8 h-full flex flex-col">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black tracking-widest text-white uppercase flex items-center gap-2">
            <RiRobot2Line className="text-emerald-500" /> AI Assistant
          </h1>
          <p className="text-xs text-zinc-400 mt-1 font-mono">AUTOMATED CAPABILITY MANAGEMENT</p>
        </div>
      </div>

      <div className="flex-1 bg-zinc-950/80 border border-white/5 rounded-xl flex flex-col overflow-hidden relative">
        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
          {messages.map((msg, idx) => (
            <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] p-4 rounded-xl text-sm ${
                msg.role === 'user' 
                  ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-500/30' 
                  : 'bg-zinc-900 text-zinc-300 border border-white/10'
              }`}>
                {msg.content}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-zinc-900 border border-white/10 p-4 rounded-xl text-emerald-500 font-mono text-xs animate-pulse">
                SEARCHING REGISTRY...
              </div>
            </div>
          )}
        </div>

        <div className="p-4 bg-zinc-950 border-t border-white/5">
          <div className="relative flex items-center">
            <input 
              type="text" 
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder="Ask the assistant to install or configure something..."
              className="w-full bg-zinc-900 border border-white/10 rounded-lg py-3 pl-4 pr-12 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500/50"
            />
            <button 
              onClick={handleSend}
              className="absolute right-2 p-2 bg-emerald-500/20 text-emerald-400 rounded-md hover:bg-emerald-500/40 transition-colors"
            >
              <RiSendPlane2Fill size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
