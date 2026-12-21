export interface CallMemoryRecord {
  id: string;
  contactName: string;
  contactNumber: string;
  timestamp: number;
  originalCommand: string;
  hindiMessageSent: string;
  replyTranscript: string;
  replySummary: string;
  emotionalTone: string;
  callDurationMs: number;
  success: boolean;
}

export class CallMemoryStore {
  private records: CallMemoryRecord[] = [];

  constructor() {
    this.loadMemory();
  }

  private loadMemory() {
    try {
      const data = localStorage.getItem('kreo_call_memory');
      if (data) {
        this.records = JSON.parse(data);
      }
    } catch (e) {
      this.records = [];
    }
  }

  private saveMemory() {
    localStorage.setItem('kreo_call_memory', JSON.stringify(this.records));
  }

  public addRecord(record: Omit<CallMemoryRecord, 'id' | 'timestamp'>) {
    const newRecord: CallMemoryRecord = {
      ...record,
      id: crypto.randomUUID(),
      timestamp: Date.now()
    };
    this.records.unshift(newRecord);
    // Keep last 50 calls
    if (this.records.length > 50) this.records.pop();
    this.saveMemory();
  }

  public getRecentRecords(limit: number = 5): CallMemoryRecord[] {
    return this.records.slice(0, limit);
  }

  public getRecordsByContact(contactName: string): CallMemoryRecord[] {
    const lowerName = contactName.toLowerCase();
    return this.records.filter(r => r.contactName.toLowerCase().includes(lowerName));
  }
}

export const callMemoryStore = new CallMemoryStore();
