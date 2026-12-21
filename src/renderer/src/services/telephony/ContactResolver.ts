import { ContactNormalization } from './ContactNormalization';

export interface PhoneContact {
  id: string;
  name: string;
  number: string;
}

export class ContactResolver {
  private contactsCache: PhoneContact[] = [];
  private lastFetchTime: number = 0;
  private readonly CACHE_TTL_MS = 1000 * 60 * 60; // 1 hour

  /**
   * Fetches the latest contacts via ADB and caches them.
   */
  public async fetchContacts(force: boolean = false): Promise<PhoneContact[]> {
    if (!force && this.contactsCache.length > 0 && (Date.now() - this.lastFetchTime < this.CACHE_TTL_MS)) {
      return this.contactsCache;
    }

    try {
      const res = await window.electron.ipcRenderer.invoke('adb-get-contacts');
      if (res.success && res.data) {
        this.contactsCache = this.parseAdbContacts(res.data);
        this.lastFetchTime = Date.now();
      }
    } catch (e) {
      console.error('Failed to fetch contacts via ADB', e);
    }
    
    return this.contactsCache;
  }

  /**
   * Parses the raw output of `adb shell content query --uri content://contacts/phones/`
   */
  private parseAdbContacts(rawOutput: string): PhoneContact[] {
    const contacts: PhoneContact[] = [];
    const lines = rawOutput.split('\n');
    
    for (const line of lines) {
      // Row: 0 display_name=Jay data1=+91 99999 99999
      const nameMatch = line.match(/display_name=([^,]+)/);
      const numberMatch = line.match(/data1=([+\d\s-]+)/);
      
      if (nameMatch && numberMatch) {
        contacts.push({
          id: crypto.randomUUID(),
          name: nameMatch[1].trim(),
          number: numberMatch[1].replace(/[\s-]/g, '')
        });
      }
    }
    
    // Deduplicate by number
    const unique = new Map<string, PhoneContact>();
    for (const c of contacts) {
      unique.set(c.number, c);
    }
    return Array.from(unique.values());
  }

  /**
   * Resolves a contact name to a single phone number using fuzzy matching.
   * Throws an error if no match or multiple ambiguous matches are found.
   */
  public async resolveContact(query: string): Promise<PhoneContact> {
    await this.fetchContacts();
    
    if (this.contactsCache.length === 0) {
      throw new Error('Contact list is empty or could not be retrieved from the phone.');
    }

    const matches = this.contactsCache.map(contact => ({
      contact,
      score: ContactNormalization.getMatchScore(query, contact.name)
    })).filter(m => m.score > 0.4).sort((a, b) => b.score - a.score);

    if (matches.length === 0) {
      throw new Error(`Could not find any contact matching "${query}".`);
    }

    // If we have an exact or strong match
    if (matches[0].score >= 0.8) {
      return matches[0].contact;
    }

    // If ambiguous
    if (matches.length > 1 && (matches[0].score - matches[1].score < 0.1)) {
      throw new Error(`Found multiple contacts for "${query}": ${matches[0].contact.name} and ${matches[1].contact.name}. Please specify clearly.`);
    }

    return matches[0].contact;
  }
}

export const contactResolver = new ContactResolver();
