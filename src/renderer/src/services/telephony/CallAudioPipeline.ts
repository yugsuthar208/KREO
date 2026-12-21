export class CallAudioPipeline {
  private audioContext: AudioContext | null = null;
  private preloadedBuffer: AudioBuffer | null = null;
  private activeSource: AudioBufferSourceNode | null = null;

  constructor() {
    try {
      // Create context immediately but it might be suspended until user interaction
      this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    } catch (e) {
      console.error('Web Audio API not supported', e);
    }
  }

  /**
   * Pre-generates the TTS and decodes it into a raw PCM AudioBuffer in memory.
   * This guarantees 0-latency instant playback when the call connects.
   */
  public async preloadHindiMessage(message: string): Promise<boolean> {
    if (!this.audioContext) return false;
    this.preloadedBuffer = null; // Clear previous

    try {
      // Using a fast, reliable, uncached Hindi TTS API endpoint (Google Translate TTS wrapper hack for V1)
      const encodedMsg = encodeURIComponent(message);
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=hi-IN&q=${encodedMsg}`;
      
      const response = await fetch(url);
      if (!response.ok) throw new Error('TTS fetch failed');
      
      const arrayBuffer = await response.arrayBuffer();
      this.preloadedBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
      return true;
    } catch (e) {
      console.error('Failed to preload TTS audio', e);
      return false;
    }
  }

  /**
   * Instantly plays the pre-buffered audio into the PC speakers (which Bluetooth hands-free routing sends to the call).
   */
  public async playPreloadedAudio(): Promise<void> {
    if (!this.audioContext || !this.preloadedBuffer) {
      throw new Error('No audio preloaded ready to play');
    }

    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }

    return new Promise((resolve) => {
      this.activeSource = this.audioContext!.createBufferSource();
      this.activeSource.buffer = this.preloadedBuffer;
      
      // Basic Volume Normalization / EQ can be done here using BiquadFilterNode or GainNode
      const gainNode = this.audioContext!.createGain();
      gainNode.gain.value = 1.2; // slight boost for phone clarity

      this.activeSource.connect(gainNode);
      gainNode.connect(this.audioContext!.destination);
      
      this.activeSource.onended = () => {
        this.activeSource = null;
        resolve();
      };
      
      this.activeSource.start(0);
    });
  }

  public stopAudio() {
    if (this.activeSource) {
      this.activeSource.stop();
      this.activeSource = null;
    }
  }

  public hasPreloadedAudio(): boolean {
    return this.preloadedBuffer !== null;
  }
}

export const callAudioPipeline = new CallAudioPipeline();
