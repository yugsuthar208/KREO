export type ModelState = 
  | 'flash_realtime'
  | 'flash_reasoning'
  | 'pro_reasoning'
  | 'pro_architecture'
  | 'transition_pending'
  | 'transition_active'
  | 'degraded_mode'
  | 'recovery_mode';

export interface RuntimeMetrics {
  latencyHistogram: number[];
  tokenThroughput: number;
  activeInferenceDuration: number;
  escalationCount: number;
  fallbackCount: number;
  reconnectCount: number;
  memoryPressure: number;
  streamingHealth: number;
  audioRTT: number;
  upgradeReason: string;
  routingConfidence: number;
}

export interface ModelCapability {
  id: string;
  name: string;
  latencyScore: number;
  intelligenceScore: number;
  costWeight: number;
}

export class ModelOrchestrator {
  public activeState: ModelState = 'flash_realtime';
  public activeModelId: string = 'models/gemini-2.5-flash-native-audio-latest';
  
  public runtimeMetrics: RuntimeMetrics = {
    latencyHistogram: [],
    tokenThroughput: 0,
    activeInferenceDuration: 0,
    escalationCount: 0,
    fallbackCount: 0,
    reconnectCount: 0,
    memoryPressure: 0,
    streamingHealth: 100,
    audioRTT: 0,
    upgradeReason: 'Initial State',
    routingConfidence: 100
  };

  private routingHistory: any[] = [];
  private escalationCooldown: boolean = false;
  private pendingUpgrade: boolean = false;
  
  public modelCapabilities: Record<string, ModelCapability> = {
    'models/gemini-2.5-flash-native-audio-latest': { id: 'models/gemini-2.5-flash-native-audio-latest', name: 'Flash Realtime Audio', latencyScore: 95, intelligenceScore: 95, costWeight: 1 },
  };

  private activeSession: any = null;

  constructor() {
    this.initializeTelemetry();
  }

  private initializeTelemetry() {
    const savedMetrics = localStorage.getItem('kreo_runtime_metrics');
    if (savedMetrics) {
      try {
        const parsed = JSON.parse(savedMetrics);
        this.runtimeMetrics.escalationCount = parsed.escalationCount || 0;
        this.runtimeMetrics.fallbackCount = parsed.fallbackCount || 0;
        this.runtimeMetrics.reconnectCount = parsed.reconnectCount || 0;
      } catch (e) {}
    }
  }

  public analyzeContextAndRoute(transcript: string, isToolTriggered: boolean = false, userOverride?: string): string {
    if (this.escalationCooldown && !userOverride && !isToolTriggered) {
      return this.activeModelId;
    }

    if (userOverride) {
       this.triggerEscalation(userOverride, 'User Preference Override', 100);
       return userOverride;
    }

    if (isToolTriggered) {
       this.triggerEscalation('models/gemini-2.5-flash-native-audio-latest', 'AI Tool Escalation (upgrade_cognitive_model)', 98);
       return 'models/gemini-2.5-flash-native-audio-latest';
    }

    // Hybrid Heuristic Detection
    let codingScore = 0;
    let architectureScore = 0;
    let tokenComplexity = transcript.length / 4;
    let voiceRealtimePriority = 100;
    let latencySensitivity = 90;

    const lowerText = transcript.toLowerCase();
    
    // Keywords detection
    if (lowerText.includes('code') || lowerText.includes('function') || lowerText.includes('bug')) codingScore += 40;
    if (lowerText.includes('architecture') || lowerText.includes('database') || lowerText.includes('system')) architectureScore += 50;
    if (lowerText.includes('analyze') || lowerText.includes('explain') || lowerText.includes('how does')) architectureScore += 30;
    
    // Multi-step reasoning triggers
    if (lowerText.includes('step by step') || lowerText.includes('plan')) architectureScore += 40;

    if (tokenComplexity > 150) codingScore += 30;

    const targetModelConfidence = (codingScore * 1.5) + (architectureScore * 1.2) + (tokenComplexity * 0.1);

    if (targetModelConfidence > 85 && this.activeModelId !== 'models/gemini-2.5-flash-native-audio-latest') {
      this.triggerEscalation('models/gemini-2.5-flash-native-audio-latest', 'Heuristic Detection: Complex Reasoning/Coding', targetModelConfidence);
      return 'models/gemini-2.5-flash-native-audio-latest';
    }

    return this.activeModelId;
  }

  private triggerEscalation(targetModel: string, reason: string, confidence: number) {
    if (this.activeModelId === targetModel) return;
    this.pendingUpgrade = true;
    this.activeState = 'transition_pending';
    this.runtimeMetrics.escalationCount++;
    this.runtimeMetrics.upgradeReason = reason;
    this.runtimeMetrics.routingConfidence = confidence;
    
    this.routingHistory.push({ from: this.activeModelId, to: targetModel, reason, timestamp: Date.now() });
    localStorage.setItem('kreo_runtime_metrics', JSON.stringify(this.runtimeMetrics));
    
    // Emit event for session handoff in Kreo-voice-ai.ts
    window.dispatchEvent(new CustomEvent('orchestrator-handoff', { detail: { targetModel, reason } }));
    
    this.escalationCooldown = true;
    setTimeout(() => { this.escalationCooldown = false; }, 120000); // 2 minute cooldown
  }

  public registerHandoffComplete(newModel: string) {
    this.activeModelId = newModel;
    this.pendingUpgrade = false;
    this.activeState = newModel.includes('pro') ? 'pro_reasoning' : 'flash_realtime';
    window.dispatchEvent(new CustomEvent('orchestrator-state-change'));
  }

  public registerFallback() {
    this.runtimeMetrics.fallbackCount++;
    this.activeState = 'recovery_mode';
    this.activeModelId = 'models/gemini-2.5-flash-native-audio-latest';
    this.runtimeMetrics.upgradeReason = 'Pro Model Failed - Graceful Downgrade';
    localStorage.setItem('kreo_runtime_metrics', JSON.stringify(this.runtimeMetrics));
    window.dispatchEvent(new CustomEvent('orchestrator-state-change'));
  }

  public recordLatency(rtt: number) {
    this.runtimeMetrics.audioRTT = rtt;
    this.runtimeMetrics.latencyHistogram.push(rtt);
    if (this.runtimeMetrics.latencyHistogram.length > 50) this.runtimeMetrics.latencyHistogram.shift();
    window.dispatchEvent(new CustomEvent('orchestrator-metrics-update'));
  }
}

export const orchestrator = new ModelOrchestrator();
