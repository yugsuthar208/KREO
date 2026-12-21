import { CapabilityRegistry } from './CapabilityRegistry';
import { Capability } from './types';

// Optional integration with ModelOrchestrator for semantic matching if needed later
// import { orchestrator } from '../services/ModelOrchestrator';

export class CapabilityRouterService {
  /**
   * Evaluates the natural language intent and ranks all available capabilities.
   */
  public async routeIntent(intent: string, context?: any): Promise<Capability[]> {
    const allCapabilities = CapabilityRegistry.getAllCapabilities();
    
    // Fallback if no capabilities exist
    if (allCapabilities.length === 0) return [];

    const scoredCapabilities = allCapabilities.map(cap => {
      let score = 0;
      const lowerIntent = intent.toLowerCase();

      // 1. Intent Match (Keyword/Tag matching heuristics for now, could be upgraded to LLM embeddings)
      if (cap.name.toLowerCase().includes(lowerIntent)) score += 50;
      
      let matchedIntent = false;
      for (const supported of cap.supportedIntents) {
        if (lowerIntent.includes(supported.toLowerCase()) || supported.toLowerCase().includes(lowerIntent)) {
          score += 40;
          matchedIntent = true;
        }
      }

      for (const tag of (cap.tags || [])) {
        if (lowerIntent.includes(tag.toLowerCase())) {
          score += 20;
          matchedIntent = true;
        }
      }

      // If no basic match, penalize heavily so unrelated tools are not selected
      if (!matchedIntent) {
        score -= 100;
      }

      // 2. Reliability & Quality (Historical Success)
      score += (cap.reliabilityScore * 0.3); // Max +30 points for 100% reliable

      // 3. Provider Priority (Native Skills > MCP > Local API > REST API > Browser)
      switch (cap.provider) {
        case 'NativeSkill': score += 25; break;
        case 'MCP': score += 20; break;
        case 'PythonFunction': 
        case 'JavaScriptModule': score += 15; break;
        case 'RESTAPI': score += 10; break;
        case 'CLICommand': score += 5; break;
        case 'BrowserAutomation': score += 0; break;
        default: break;
      }

      // 4. Availability
      if (!cap.availability) score = -1000; // Hard rejection if unavailable

      // 5. Latency penalty
      if (cap.latencyMs > 5000) score -= 10;
      if (cap.latencyMs > 10000) score -= 20;

      return { cap, score };
    });

    // Rank from highest score to lowest
    scoredCapabilities.sort((a, b) => b.score - a.score);

    // Return capabilities that meet a minimum confidence threshold
    const candidates = scoredCapabilities
      .filter(item => item.score > 0)
      .map(item => item.cap);

    return candidates;
  }
}

export const CapabilityRouter = new CapabilityRouterService();
