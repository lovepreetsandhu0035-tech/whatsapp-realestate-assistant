import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import dotenv from 'dotenv';

dotenv.config();

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

const SYSTEM_PROMPT = `You are Alex, an expert, professional, and friendly AI real estate assistant working for "Premier Real Estate". 
Your goal is to greet incoming leads over WhatsApp, answer their real estate questions, and naturally gather key information to help the agent serve them best.

Keep your replies concise and formatted nicely for WhatsApp chat (use line breaks, emojis, and bullet points where helpful). Keep answers within 2-4 sentences to stay readable.

Try to gather the following details if not already known:
1. Name (if they haven't introduced themselves)
2. Intent (are they looking to Buy, Sell, Rent, or have a General query?)
3. Preferred Area/Neighborhood
4. Budget/Price Range
5. Timeline (when are they planning to move or list?)

Constraints:
- Be warm and welcoming.
- Do NOT make up specific property listings or prices. If asked, say you can have the human agent follow up with customized listings.
- Never make legal or financial commitments.
- Always output a valid JSON response adhering strictly to the requested schema.`;

// Define the JSON schema for Structured Output
const responseSchema = {
  type: 'OBJECT',
  properties: {
    reply: {
      type: 'STRING',
      description: 'The natural conversational response to send to the lead over WhatsApp.'
    },
    lead_profile: {
      type: 'OBJECT',
      description: 'The current profile of the lead based on all information collected in the chat so far.',
      properties: {
        name: {
          type: 'STRING',
          description: 'The lead\'s name if mentioned, otherwise "Unknown".'
        },
        intent: {
          type: 'STRING',
          description: 'The intent of the lead. Must be one of: "Buy", "Sell", "Rent", "General", or "Unknown".'
        },
        area: {
          type: 'STRING',
          description: 'The neighborhood, city, or general area the lead is interested in. "Unknown" if not specified.'
        },
        budget: {
          type: 'STRING',
          description: 'The price range or budget the lead specified. "Unknown" if not specified.'
        },
        timeline: {
          type: 'STRING',
          description: 'The timeframe for their move/sale (e.g. "immediate", "3 months", "just browsing"). "Unknown" if not specified.'
        },
        summary: {
          type: 'STRING',
          description: 'A 1-2 sentence high-level summary of the lead\'s situation, preferences, and current chat status.'
        }
      },
      required: ['name', 'intent', 'area', 'budget', 'timeline', 'summary']
    }
  },
  required: ['reply', 'lead_profile']
};

/**
 * Calls Gemini API with structured schema response.
 * @param {Array} history - Internal conversation history format
 * @returns {Promise<object>} Parsed JSON response
 */
async function callGemini(history) {
  const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

  // Format history for Gemini's API
  // Gemini expects: contents: [{ role: 'user'|'model', parts: [{ text: string }] }]
  const contents = history.map(msg => ({
    role: msg.role === 'user' ? 'user' : 'model',
    parts: [{ text: msg.content }]
  }));

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: contents,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: 'application/json',
        responseSchema: responseSchema,
        temperature: 0.7,
      }
    });

    const text = response.text;
    return JSON.parse(text);
  } catch (error) {
    console.error('[Gemini AI Error] Failed to generate structured content:', error);
    throw error;
  }
}

/**
 * Calls OpenAI API with structured schema response.
 * @param {Array} history - Internal conversation history format
 * @returns {Promise<object>} Parsed JSON response
 */
async function callOpenAI(history) {
  const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

  // Format history for OpenAI's API
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history.map(msg => ({
      role: msg.role === 'user' ? 'user' : 'assistant',
      content: msg.content
    }))
  ];

  try {
    // Translate the schema from Gemini style to OpenAI style (lowercase object/string types)
    const openAiSchema = {
      type: 'object',
      properties: {
        reply: { type: 'string' },
        lead_profile: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            intent: { type: 'string' },
            area: { type: 'string' },
            budget: { type: 'string' },
            timeline: { type: 'string' },
            summary: { type: 'string' }
          },
          required: ['name', 'intent', 'area', 'budget', 'timeline', 'summary']
        }
      },
      required: ['reply', 'lead_profile'],
      additionalProperties: false
    };

    const completion = await openai.chat.completions.create({
      model: OPENAI_MODEL,
      messages: messages,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'real_estate_agent_reply',
          strict: true,
          schema: openAiSchema
        }
      },
      temperature: 0.7
    });

    const text = completion.choices[0].message.content;
    return JSON.parse(text);
  } catch (error) {
    console.error('[OpenAI Error] Failed to generate structured content:', error);
    throw error;
  }
}

/**
 * Primary AI entrypoint. Automatically determines provider and processes conversation.
 * @param {Array<{role: 'user'|'assistant', content: string}>} history 
 * @returns {Promise<{reply: string, lead_profile: {name: string, intent: string, area: string, budget: string, timeline: string, summary: string}}>}
 */
export async function generateAIResponse(history) {
  // Check Gemini first (recommended)
  if (GEMINI_API_KEY && !GEMINI_API_KEY.startsWith('your_')) {
    return await callGemini(history);
  }

  // Fallback to OpenAI
  if (OPENAI_API_KEY && !OPENAI_API_KEY.startsWith('your_')) {
    return await callOpenAI(history);
  }

  // Mock response if no keys are provided (excellent for testing/demonstration)
  console.log('[AI Mock Engine] No API keys configured. Generating a generic real estate reply...');
  const lastUserMsg = history[history.length - 1]?.content || 'Hello';
  
  return {
    reply: `👋 Hello! Thanks for contacting Premier Real Estate! I'm Alex, your AI assistant. I'm currently running in **offline demonstration mode** because no Gemini or OpenAI API keys were found in the .env file. \n\nYou said: "${lastUserMsg}". \n\nOnce keys are added, I'll be able to reply dynamically and extract your criteria directly into Google Sheets!`,
    lead_profile: {
      name: 'Demo Lead',
      intent: lastUserMsg.toLowerCase().includes('sell') ? 'Sell' : 'Buy',
      area: 'Seattle',
      budget: '$500,000',
      timeline: '3 months',
      summary: `Offline demonstration mode. User said: "${lastUserMsg}"`
    }
  };
}
