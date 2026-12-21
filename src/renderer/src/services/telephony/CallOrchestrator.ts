import { CallTimingConfig } from './CallTimingConfig';
import { callAudioPipeline } from './CallAudioPipeline';
import { passiveReplyCaptureManager } from './PassiveReplyCaptureManager';
import { callMemoryStore } from './CallMemoryStore';
import { replySummarizer } from './ReplySummarizer';
import { contactResolver, PhoneContact } from './ContactResolver';

export type CallState = 
  | 'idle'
  | 'intent_parsing'
  | 'awaiting_confirmation'
  | 'correction_mode'
  | 'generating_message'
  | 'generating_tts'
  | 'prebuffering_audio'
  | 'dialing'
  | 'waiting_answer'
  | 'countdown_delay'
  | 'intro_playback'
  | 'message_playback'
  | 'passive_listening'
  | 'reply_processing'
  | 'awaiting_user_takeover'
  | 'completed'
  | 'failed';

export class CallOrchestrator {
  public currentState: CallState = 'idle';
  public activeContact: PhoneContact | null = null;
  public activeMessage: string = '';
  public originalCommand: string = '';

  private setState(state: CallState) {
    this.currentState = state;
    // Dispatch event to update the Diagnostics UI
    window.dispatchEvent(new CustomEvent('kreo-call-state-change', { detail: { state } }));
  }

  public async executeCallFlow(contactName: string, hindiMessage: string, originalCommand: string) {
    try {
      this.activeMessage = hindiMessage;
      this.originalCommand = originalCommand;

      this.setState('generating_tts');
      
      // Prebuffer TTS
      this.setState('prebuffering_audio');
      const audioReady = await callAudioPipeline.preloadHindiMessage(hindiMessage);
      if (!audioReady) {
        throw new Error('Failed to prebuffer TTS audio.');
      }

      // Resolve contact
      this.activeContact = await contactResolver.resolveContact(contactName);

      // Dialing
      this.setState('dialing');
      const dialRes = await window.electron.ipcRenderer.invoke('adb-make-call', { phoneNumber: this.activeContact.number });
      if (!dialRes.success) throw new Error(dialRes.error);

      // Wait for answer loop (Best effort using adb-call-state polling)
      this.setState('waiting_answer');
      const answered = await this.waitForOffhook(CallTimingConfig.CALL_TIMEOUT_MS);
      if (!answered) {
        throw new Error('Call was not answered or timeout occurred.');
      }

      // Exact 3 second delay
      this.setState('countdown_delay');
      await new Promise(r => setTimeout(r, CallTimingConfig.POST_CONNECTION_DELAY_MS));

      // Instant Playback
      this.setState('message_playback');
      await callAudioPipeline.playPreloadedAudio();

      // Passive Listening
      this.setState('passive_listening');
      return new Promise<void>((resolve) => {
        passiveReplyCaptureManager.startPassiveListen(CallTimingConfig.PASSIVE_LISTENING_WINDOW_MS, () => {
          this.setState('awaiting_user_takeover');
          // In a full implementation, we process the STT here.
          // Since Gemini Live handles the mic, we rely on Gemini to trigger save_call_memory.
          resolve();
        });
      });

    } catch (e: any) {
      console.error('Call flow failed', e);
      this.setState('failed');
      setTimeout(() => this.setState('idle'), 5000);
      throw e;
    }
  }

  private async waitForOffhook(timeoutMs: number): Promise<boolean> {
    const startTime = Date.now();
    while (Date.now() - startTime < timeoutMs) {
      const stateRes = await window.electron.ipcRenderer.invoke('adb-call-state');
      if (stateRes.success && stateRes.state === 2) { // 2 = OFFHOOK
        return true;
      }
      await new Promise(r => setTimeout(r, 1000));
    }
    return false;
  }

  public endCall() {
    window.electron.ipcRenderer.invoke('adb-end-call');
    this.setState('idle');
  }

  public finalizeMemory(replyTranscript: string) {
    this.setState('reply_processing');
    const summary = replySummarizer.summarizeReply(this.activeContact?.name || 'Contact', replyTranscript);
    
    callMemoryStore.addRecord({
      contactName: this.activeContact?.name || 'Unknown',
      contactNumber: this.activeContact?.number || 'Unknown',
      originalCommand: this.originalCommand,
      hindiMessageSent: this.activeMessage,
      replyTranscript,
      replySummary: summary,
      emotionalTone: 'neutral',
      callDurationMs: CallTimingConfig.PASSIVE_LISTENING_WINDOW_MS,
      success: true
    });

    this.setState('completed');
    setTimeout(() => this.setState('idle'), 3000);
    return summary;
  }
}

export const callOrchestrator = new CallOrchestrator();
