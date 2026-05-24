import express from 'express';
import dotenv from 'dotenv';
import { getHistory, saveHistory } from './lib/history.js';
import { generateAIResponse } from './lib/ai.js';
import { sendWhatsAppMessage } from './lib/whatsapp.js';
import { syncLeadToGoogleSheets } from './lib/sheets.js';

dotenv.config();

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || 'my_secure_realestate_verify_token';

// Health Check
app.get('/', (req, res) => {
  res.status(200).send('WhatsApp Real Estate Assistant Webhook Server is active! 🚀');
});

/**
 * Webhook Verification (GET /webhook)
 * Used by Meta / Facebook to verify the server is active and correct.
 */
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  console.log(`[Webhook Verification] Incoming request: token=${token}, mode=${mode}`);

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('[Webhook Verification] Successfully verified!');
    res.status(200).send(challenge);
  } else {
    console.warn('[Webhook Verification] Token mismatch or invalid mode.');
    res.sendStatus(403);
  }
});

/**
 * Webhook Event Receiver (POST /webhook)
 * Processes incoming messages sent to the WhatsApp Business Account.
 */
app.post('/webhook', (req, res) => {
  const body = req.body;

  // Verify this is a WhatsApp API webhook payload
  if (body.object !== 'whatsapp_business_account') {
    return res.sendStatus(404);
  }

  // Meta expects a 200 OK immediately.
  // We send a 200 OK response first and then process the message asynchronously
  // to avoid webhook timeouts (since LLM calls and Sheets APIs can exceed 3 seconds).
  res.status(200).send('EVENT_RECEIVED');

  try {
    const entry = body.entry?.[0];
    const change = entry?.changes?.[0];
    const value = change?.value;
    const messages = value?.messages;

    // If there are no messages, it could be a status update (sent, delivered, read)
    if (!messages || messages.length === 0) {
      // Ignored - return early
      return;
    }

    const message = messages[0];
    const leadPhone = message.from;
    const messageId = message.id;

    // Check message type (we support 'text' messages for the assistant)
    if (message.type !== 'text') {
      console.log(`[Webhook] Received non-text message of type: "${message.type}" from ${leadPhone}. Ignoring.`);
      return;
    }

    const messageText = message.text.body;
    const whatsappContact = value.contacts?.[0];
    const leadName = whatsappContact?.profile?.name || 'Unknown';

    console.log(`\n========================================`);
    console.log(`[Webhook] Incoming Message received:`);
    console.log(`From: ${leadName} (${leadPhone})`);
    console.log(`Content: "${messageText}"`);
    console.log(`Message ID: ${messageId}`);
    console.log(`========================================`);

    // Process lead async
    handleIncomingMessage(leadPhone, leadName, messageText).catch(err => {
      console.error(`[Webhook Async Error] Failed to process message from ${leadPhone}:`, err);
    });

  } catch (error) {
    console.error('[Webhook Error] Error parsing incoming WhatsApp webhook payload:', error);
  }
});

/**
 * Async processing pipeline for WhatsApp messages.
 */
async function handleIncomingMessage(phone, name, text) {
  // 1. Fetch existing conversation history
  const history = await getHistory(phone);

  // 2. Append new user message to history
  history.push({ role: 'user', content: text });

  console.log(`[AI Engine] Analyzing conversation history for ${phone} and generating reply...`);

  // 3. Generate natural assistant response + extract lead profile details
  const aiResult = await generateAIResponse(history);
  const { reply, lead_profile } = aiResult;

  // Enrich extracted profile with Whatsapp display name if name is still 'Unknown'
  if ((!lead_profile.name || lead_profile.name === 'Unknown') && name && name !== 'Unknown') {
    lead_profile.name = name;
  }

  console.log(`[AI Engine] Reply Generated: "${reply.replace(/\n/g, ' ')}"`);
  console.log(`[AI Engine] Extracted Profile:`, JSON.stringify(lead_profile, null, 2));

  // 4. Send reply back to lead via WhatsApp Cloud API
  await sendWhatsAppMessage(phone, reply);

  // 5. Update or insert lead profile to Google Sheets
  await syncLeadToGoogleSheets(phone, lead_profile);

  // 6. Append assistant's reply to history & save
  history.push({ role: 'assistant', content: reply });
  await saveHistory(phone, history);

  console.log(`[Pipeline] Conversation flow successfully finished for ${phone}.\n`);
}

// Start Server
app.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`🚀 Real Estate AI Lead Assistant Server is running!`);
  console.log(`Local Server: http://localhost:${PORT}`);
  console.log(`Webhook URL:  http://localhost:${PORT}/webhook`);
  console.log(`Verify Token: ${VERIFY_TOKEN}`);
  console.log(`======================================================\n`);
});
