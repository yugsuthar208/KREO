import { IpcMain } from 'electron'
import { tavily } from '@tavily/core'
import Groq from 'groq-sdk'

export default function registerDeepResearch({ ipcMain }: { ipcMain: IpcMain }) {
  ipcMain.handle('execute-deep-research', async (event, { query, tavilyKey, groqKey }) => {
    try {
      if (!tavilyKey || !groqKey) {
        // Fallback to Phase 10 built-in Sports & Internet providers (zero external API keys required)
        const { sportsIntentParser } = await import('../core/sports/SportsIntentParser')
        const sIntent = sportsIntentParser.parse(query)
        if (sIntent) {
          const { sportsDataProvider } = await import('../core/sports/SportsDataProvider')
          const sRes = await sportsDataProvider.getSportsData(sIntent)
          if (sRes.success) {
            return { success: true, summary: sRes.summary }
          }
        }

        const { internetQueryRouter } = await import('../core/internet/InternetQueryRouter')
        const { internetDataProvider } = await import('../core/internet/InternetDataProvider')
        const { InternetCategory, InternetSubCategory } = await import('../core/internet/InternetTypes')
        const iIntent = internetQueryRouter.route(query) || {
          category: InternetCategory.WEB_SEARCH,
          subCategory: InternetSubCategory.SEARCH,
          rawQuery: query,
          entity: query,
          isTimeSensitive: false,
          confidence: 0.8
        }
        const iRes = await internetDataProvider.fetch(iIntent)
        if (iRes.success && iRes.summary) {
          return { success: true, summary: iRes.summary }
        }

        throw new Error('Real-time search keys are unconfigured. Please configure Tavily or Groq in Settings for extended web research.')
      }

      event.sender.send('oracle-progress', {
        status: 'scanning',
        file: 'KREO and Tavily Neural Search Active...',
        totalFound: 1
      })

      const tvly = tavily({ apiKey: tavilyKey })
      const tavilyData = await tvly.search(query, {
        searchDepth: 'advanced',
        includeAnswer: true,
        maxResults: 5
      })
      const rawContext = tavilyData.results
        .map((r: any) => `Source: ${r.url}\nContent: ${r.content}`)
        .join('\n\n')

      event.sender.send('oracle-progress', {
        status: 'reading',
        file: 'Llama 3.1 Instantly Synthesizing Data...',
        totalFound: 2
      })

      const groq = new Groq({ apiKey: groqKey })
      const prompt = `
        You are an elite research analyst. Answer: "${query}".
        Output ONLY a JSON object with a key "summary" containing a detailed, well-formatted markdown summary of your findings.
        Context: ${rawContext}
        `

      const chatCompletion = await groq.chat.completions.create({
        messages: [{ role: 'user', content: prompt }],
        model: 'llama-3.1-8b-instant',
        response_format: { type: 'json_object' }
      })

      const jsonString =
        chatCompletion.choices[0]?.message?.content || '{"summary": "No data generated."}'
      const parsedData = JSON.parse(jsonString)
      const extractedSummary = parsedData.summary || 'No data generated.'

      event.sender.send('oracle-progress', {
        status: 'embedded',
        file: 'Research synthesis complete...',
        totalFound: 3
      })

      return { success: true, summary: extractedSummary }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  })
}
