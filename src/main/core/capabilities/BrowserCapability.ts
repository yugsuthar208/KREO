import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import { Capability, CapabilityProvider, ExecutionResult } from './types';

puppeteer.use(StealthPlugin());

export const BrowserCapability: Capability = {
  id: 'kreo.core.browser.open',
  name: 'Browser Automation',
  description: 'Opens a browser to a specific URL and verifies successful navigation.',
  provider: CapabilityProvider.BROWSER_AUTOMATION,
  supportedIntents: ['open youtube', 'open website', 'go to', 'browse', 'search google', 'open jiohotstar'],
  
  inputSchema: {
    type: 'object',
    properties: {
      url: { type: 'string' }
    },
    required: ['url']
  },
  outputSchema: {
    type: 'object'
  },
  
  requiredPermissions: ['browser_automation'],
  requiresConfirmation: false,
  
  enabled: true,
  author: 'KREO Kernel',
  version: '1.0.0',
  tags: ['browser', 'web', 'navigation', 'youtube', 'chrome'],
  dependencies: ['puppeteer-extra'],
  category: 'Automation',
  
  reliabilityScore: 100,
  latencyMs: 1000,
  availability: true,
  authenticationStatus: 'NotRequired',
  healthStatus: 'Healthy',
  logs: [],

  execute: async (args: Record<string, any>): Promise<ExecutionResult> => {
    let targetUrl = args.url as string;
    
    // Heuristic fix for missing URLs if intent was routed poorly
    if (!targetUrl && args.intent) {
      const intentLower = args.intent.toLowerCase();
      if (intentLower.includes('youtube')) targetUrl = 'https://www.youtube.com';
      else if (intentLower.includes('jiohotstar')) targetUrl = 'https://www.jiohotstar.com';
    }

    if (!targetUrl) {
      return {
        success: false,
        verified: false,
        errorCode: 'ERR_MISSING_URL',
        errorMessage: 'Cannot open browser: No valid URL provided.'
      };
    }

    if (!targetUrl.startsWith('http')) {
      targetUrl = `https://${targetUrl}`;
    }

    try {
      const browser = await puppeteer.launch({
        headless: false,
        defaultViewport: null
      });

      const pages = await browser.pages();
      const page = pages.length > 0 ? pages[0] : await browser.newPage();
      
      const processId = browser.process()?.pid;

      await page.goto(targetUrl, { waitUntil: 'networkidle2', timeout: 30000 });
      const currentUrl = page.url();

      return {
        success: true,
        verified: true,
        started: true,
        completed: true,
        processId,
        processName: 'chrome.exe',
        target: currentUrl,
        verificationMethod: 'puppeteer_navigation_completion',
        data: { url: currentUrl, title: await page.title() }
      };
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        errorCode: 'ERR_BROWSER_LAUNCH_FAILED',
        errorMessage: `Failed to launch or navigate browser: ${err.message}`
      };
    }
  }
};
