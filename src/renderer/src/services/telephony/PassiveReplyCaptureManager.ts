export class PassiveReplyCaptureManager {
  private isCapturing: boolean = false;
  private captureTimeout: any = null;

  /**
   * Puts KREO into passive listening mode.
   * This is conceptually managed by sending a specific SYSTEM prompt to the Gemini Live Socket,
   * but this manager tracks the state locally so we can disable UI interruptions.
   */
  public startPassiveListen(durationMs: number, onComplete: () => void) {
    this.isCapturing = true;
    
    // In a full implementation, we might pause standard VAD processing here
    // or route audio exclusively to a dedicated STT engine.
    
    if (this.captureTimeout) clearTimeout(this.captureTimeout);
    
    this.captureTimeout = setTimeout(() => {
      this.isCapturing = false;
      onComplete();
    }, durationMs);
  }

  public stopPassiveListen() {
    this.isCapturing = false;
    if (this.captureTimeout) {
      clearTimeout(this.captureTimeout);
      this.captureTimeout = null;
    }
  }

  public getIsCapturing(): boolean {
    return this.isCapturing;
  }
}

export const passiveReplyCaptureManager = new PassiveReplyCaptureManager();
