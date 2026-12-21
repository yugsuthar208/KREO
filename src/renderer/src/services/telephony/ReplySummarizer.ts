export class ReplySummarizer {
  /**
   * Summarizes the raw Hindi/Hinglish transcript into a structured English memory log.
   */
  public summarizeReply(contactName: string, rawTranscript: string): string {
    if (!rawTranscript || rawTranscript.trim().length === 0) {
      return `${contactName} did not say anything or the response was unintelligible.`;
    }

    const lowerTranscript = rawTranscript.toLowerCase();

    // Very basic local keyword heuristic summary. 
    // In V2 this can be passed to a local lightweight LLM or Gemini to summarize.
    if (lowerTranscript.includes('theek hai') || lowerTranscript.includes('ok') || lowerTranscript.includes('okay') || lowerTranscript.includes('samajh gaya') || lowerTranscript.includes('thik hai') || lowerTranscript.includes('ठीक है')) {
      return `${contactName} acknowledged and agreed to the message.`;
    }

    if (lowerTranscript.includes('nahi') || lowerTranscript.includes('no') || lowerTranscript.includes('mat') || lowerTranscript.includes('cannot') || lowerTranscript.includes('नहीं')) {
      return `${contactName} seemed to disagree or reject the message.`;
    }

    if (lowerTranscript.includes('kya') || lowerTranscript.includes('what') || lowerTranscript.includes('kaun') || lowerTranscript.includes('kyu') || lowerTranscript.includes('क्या')) {
      return `${contactName} asked a clarifying question or was confused.`;
    }

    return `${contactName} replied: "${rawTranscript}"`;
  }
}

export const replySummarizer = new ReplySummarizer();
