export interface GreetingProfile {
  id: string;
  language: string;
  variants: string[];
}

export class GreetingManager {
  private hasGreetedThisSession: boolean = false;
  private isEnabled: boolean = true;
  private currentMode: 'silent' | 'onboarding' | 'normal' = 'normal';

  public profiles: Record<string, GreetingProfile> = {
    'default_hindi': {
      id: 'default_hindi',
      language: 'hi-IN',
      variants: [
        "जय श्री राम युग",
        "नमस्ते युग, सभी सिस्टम ऑनलाइन हैं।",
        "प्रणाम युग, न्यूरल अपलिंक तैयार है।"
      ]
    },
    'default_english': {
      id: 'default_english',
      language: 'en-US',
      variants: [
        "Systems online. Welcome back, Commander.",
        "Neural uplink established. Awaiting your directives.",
        "All systems green. How can I help you today?"
      ]
    }
  };

  constructor() {
    const savedSetting = localStorage.getItem('kreo_greeting_enabled');
    if (savedSetting !== null) {
      this.isEnabled = savedSetting === 'true';
    }
  }

  public setGreetingMode(mode: 'silent' | 'onboarding' | 'normal') {
    this.currentMode = mode;
  }

  public toggleGreeting(enable: boolean) {
    this.isEnabled = enable;
    localStorage.setItem('kreo_greeting_enabled', enable ? 'true' : 'false');
  }

  public resetSession() {
    this.hasGreetedThisSession = false;
  }

  public getGreetingPayload(profileId?: string): any | null {
    if (!this.isEnabled || this.currentMode === 'silent' || this.hasGreetedThisSession) {
      return null;
    }

    const savedLang = localStorage.getItem('kreo_greeting_lang') || localStorage.getItem('kreo_language');
    const targetProfileId = profileId || (savedLang === 'en' || savedLang === 'en-US' ? 'default_english' : 'default_hindi');
    const profile = this.profiles[targetProfileId] || this.profiles['default_hindi'];
    
    // Time-based dynamics
    const hour = new Date().getHours();
    let timePrefix = "";
    
    if (targetProfileId === 'default_hindi') {
      if (hour < 12) timePrefix = "सुप्रभात, ";
      else if (hour < 18) timePrefix = "शुभ दोपहर, ";
      else timePrefix = "शुभ संध्या, ";
    } else {
      if (hour < 12) timePrefix = "Good morning. ";
      else if (hour < 18) timePrefix = "Good afternoon. ";
      else timePrefix = "Good evening. ";
    }

    const randomIndex = Math.floor(Math.random() * profile.variants.length);
    const selectedVariant = profile.variants[randomIndex];

    this.hasGreetedThisSession = true;

    return {
      clientContent: {
        turns: [
          {
            role: 'user',
            parts: [
              {
                text: `Respond with exactly: "${timePrefix}${selectedVariant}"`
              }
            ]
          }
        ],
        turnComplete: true
      }
    };
  }
}

export const greetingManager = new GreetingManager();
