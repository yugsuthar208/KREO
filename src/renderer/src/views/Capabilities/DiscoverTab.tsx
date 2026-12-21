import { useState } from 'react';
import { RiSearchLine, RiDownloadCloud2Line, RiStarFill, RiVerifiedBadgeFill } from 'react-icons/ri';

const MOCK_STORE = [
  {
    id: 'github',
    name: 'GitHub Integration',
    description: 'Official MCP server for GitHub. Manage repos, issues, and PRs.',
    author: 'KREO Foundation',
    downloads: '1.2M',
    rating: 4.9,
    verified: true,
    tags: ['MCP', 'Development']
  },
  {
    id: 'docker',
    name: 'Docker Controller',
    description: 'Manage containers, images, and networks directly from KREO.',
    author: 'Community',
    downloads: '850K',
    rating: 4.7,
    verified: false,
    tags: ['Skill', 'DevOps']
  },
  {
    id: 'spotify',
    name: 'Spotify Player',
    description: 'Control music playback and search playlists using intent routing.',
    author: 'KREO Foundation',
    downloads: '2.1M',
    rating: 4.8,
    verified: true,
    tags: ['API', 'Media']
  },
  {
    id: 'excel',
    name: 'Excel Automator',
    description: 'Python module for advanced spreadsheet manipulation and macros.',
    author: 'DataGenius',
    downloads: '420K',
    rating: 4.5,
    verified: false,
    tags: ['Python', 'Productivity']
  }
];

export default function DiscoverTab() {
  const [search, setSearch] = useState('');
  const [installing, setInstalling] = useState<string | null>(null);

  const handleInstall = (id: string) => {
    setInstalling(id);
    setTimeout(() => {
      setInstalling(null);
      // alert('Installation complete!'); // Replaced by a toast in production
    }, 2000);
  };

  const filtered = MOCK_STORE.filter(item => 
    item.name.toLowerCase().includes(search.toLowerCase()) || 
    item.tags.some(tag => tag.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="p-8 h-full flex flex-col overflow-y-auto scrollbar-small min-h-0">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-black tracking-widest text-white uppercase">Discover</h1>
          <p className="text-xs text-zinc-400 mt-1 font-mono">BROWSE CAPABILITY MARKETPLACE</p>
        </div>
      </div>

      <div className="relative mb-8">
        <RiSearchLine className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500" size={18} />
        <input 
          type="text" 
          placeholder="Search for capabilities, MCP servers, plugins..." 
          className="w-full bg-zinc-900 border border-white/10 rounded-lg py-3 pl-12 pr-4 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50 transition-colors"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map(item => (
            <div key={item.id} className="bg-zinc-950/40 border border-white/5 rounded-xl p-5 hover:border-white/10 transition-colors flex gap-4">
              <div className="w-16 h-16 rounded-xl bg-zinc-900 border border-white/5 flex-shrink-0 flex items-center justify-center font-bold text-xl text-zinc-600">
                {item.name.charAt(0)}
              </div>
              
              <div className="flex-1">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="font-bold text-zinc-100 flex items-center gap-1 text-sm">
                    {item.name}
                    {item.verified && <RiVerifiedBadgeFill className="text-emerald-500" size={14} />}
                  </h3>
                </div>
                
                <p className="text-xs text-zinc-400 mb-3 line-clamp-2">{item.description}</p>
                
                <div className="flex flex-wrap gap-2 mb-4">
                  {item.tags.map(tag => (
                    <span key={tag} className="px-2 py-0.5 rounded bg-white/5 text-[9px] font-mono text-zinc-300">
                      {tag}
                    </span>
                  ))}
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 text-[10px] font-mono text-zinc-500">
                    <span className="flex items-center gap-1"><RiDownloadCloud2Line /> {item.downloads}</span>
                    <span className="flex items-center gap-1 text-yellow-500/80"><RiStarFill /> {item.rating}</span>
                  </div>
                  
                  <button 
                    onClick={() => handleInstall(item.id)}
                    disabled={installing === item.id}
                    className="px-4 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 rounded text-xs font-bold tracking-wider transition-colors disabled:opacity-50"
                  >
                    {installing === item.id ? 'INSTALLING...' : 'INSTALL'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
