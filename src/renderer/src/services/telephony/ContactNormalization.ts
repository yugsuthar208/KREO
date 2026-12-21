export class ContactNormalization {
  /**
   * Normalizes a contact name by converting it to lowercase,
   * removing special characters, and converting common Hindi transliterations.
   */
  public static normalizeName(name: string): string {
    if (!name) return '';
    
    let normalized = name.toLowerCase().trim();
    
    // Remove emojis, numbers and special characters from names
    normalized = normalized.replace(/[\d\W_]+/g, ' ').trim();
    
    // Common Hindi Transliteration normalization mapping
    const mappings: Record<string, string[]> = {
      'jay': ['jai', 'जय'],
      'yug': ['yoog', 'युग'],
      'ram': ['raam', 'राम'],
      'kumar': ['kumar', 'कुमार'],
      'singh': ['singh', 'सिंह'],
      'amit': ['amit', 'अमित'],
      'rahul': ['rahul', 'राहुल']
    };

    // If the name is in Devanagari or transliterated differently, normalize to standard English key
    for (const [std, variants] of Object.entries(mappings)) {
      if (normalized === std || variants.includes(normalized)) {
        return std;
      }
      
      // Also check if the name contains these variants as whole words
      for (const variant of variants) {
        const regex = new RegExp(`\\b${variant}\\b`, 'g');
        normalized = normalized.replace(regex, std);
      }
    }

    return normalized;
  }

  /**
   * Computes a simple fuzzy match score between two normalized names.
   * Returns a score from 0 to 1.
   */
  public static getMatchScore(query: string, target: string): number {
    const normQuery = this.normalizeName(query);
    const normTarget = this.normalizeName(target);

    if (normQuery === normTarget) return 1.0;
    
    // Partial match (e.g. query "jay" targets "jay kumar")
    if (normTarget.includes(normQuery)) {
      return normQuery.length / normTarget.length;
    }
    
    return 0;
  }
}
