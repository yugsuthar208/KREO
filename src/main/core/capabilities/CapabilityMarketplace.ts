export interface MarketplaceItem {
  id: string;
  name: string;
  description: string;
  author: string;
  downloads: string;
  rating: number;
  verified: boolean;
  tags: string[];
}

export class CapabilityMarketplaceService {
  private mockStore: MarketplaceItem[] = [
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

  public getAvailableCapabilities(): MarketplaceItem[] {
    return this.mockStore;
  }

  public async installCapability(id: string): Promise<boolean> {
    console.log(`[CapabilityMarketplace] Installing capability ${id}...`);
    // Simulated installation pipeline: Download -> Validate -> Install -> Register
    return new Promise((resolve) => {
      setTimeout(() => {
        console.log(`[CapabilityMarketplace] Successfully installed and registered ${id}.`);
        resolve(true);
      }, 1500);
    });
  }
}

export const CapabilityMarketplace = new CapabilityMarketplaceService();
