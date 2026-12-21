import * as path from 'path';
import * as fs from 'fs';
import { CapabilityRegistry } from './CapabilityRegistry';
import { Capability, CapabilityProvider } from './types';
import { harnessEngine } from '../harness/HarnessEngine';

export class CapabilityDiscoveryService {
  /**
   * Scans a predefined directory for capabilities and auto-registers them.
   * This is the "Automatic Discovery" feature requested.
   */
  public async discover(capabilitiesDir: string = path.join(__dirname, '..', '..', '..', 'capabilities')) {
    // 1. Ensure Universal Access tools from Harness Engine are registered
    harnessEngine.registerUniversalAccessCapabilities();

    console.log(`[CapabilityDiscovery] Scanning ${capabilitiesDir} for capabilities...`);
    
    if (!fs.existsSync(capabilitiesDir)) {
      console.warn(`[CapabilityDiscovery] Directory not found: ${capabilitiesDir}. Skipping directory scan.`);
      return;
    }

    const items = fs.readdirSync(capabilitiesDir);

    for (const item of items) {
      const itemPath = path.join(capabilitiesDir, item);
      if (fs.statSync(itemPath).isDirectory()) {
        const manifestPath = path.join(itemPath, 'manifest.json');
        
        if (fs.existsSync(manifestPath)) {
          try {
            const manifestData = fs.readFileSync(manifestPath, 'utf8');
            const manifest = JSON.parse(manifestData);
            
            const capability: Capability = {
              id: manifest.id || item,
              name: manifest.name || item,
              description: manifest.description || '',
              provider: (manifest.provider as CapabilityProvider) || CapabilityProvider.PLUGIN,
              supportedIntents: manifest.supportedIntents || [],
              inputSchema: manifest.inputSchema || { type: 'object' },
              outputSchema: manifest.outputSchema || { type: 'object' },
              requiredPermissions: manifest.requiredPermissions || [],
              requiresConfirmation: manifest.requiresConfirmation || false,
              
              enabled: manifest.defaultEnabled ?? true,
              author: manifest.author || 'Unknown',
              version: manifest.version || '1.0.0',
              tags: manifest.tags || [],
              dependencies: manifest.dependencies || [],
              category: manifest.category || 'Tool',
              
              reliabilityScore: 100,
              latencyMs: 100,
              availability: true,
              authenticationStatus: manifest.requiresAuth ? 'Unauthenticated' : 'NotRequired',
              healthStatus: 'Healthy',
              logs: []
            };

            CapabilityRegistry.registerCapability(capability);
            console.log(`[CapabilityDiscovery] Successfully auto-registered capability: ${capability.name}`);
          } catch (err) {
            console.error(`[CapabilityDiscovery] Failed to parse manifest for ${item}:`, err);
          }
        }
      }
    }
  }
}

export const CapabilityDiscovery = new CapabilityDiscoveryService();
