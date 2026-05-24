import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

const ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN;
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;

/**
 * Sends a WhatsApp text message to a given phone number.
 * @param {string} to - Recipient phone number (including country code, e.g., "15550199")
 * @param {string} body - Message text content
 * @returns {Promise<any>} Response from WhatsApp API or mock response
 */
export async function sendWhatsAppMessage(to, body) {
  // Graceful fallback for local development if keys are not set
  if (!ACCESS_TOKEN || !PHONE_NUMBER_ID || ACCESS_TOKEN.startsWith('your_') || PHONE_NUMBER_ID.startsWith('your_')) {
    console.log(`\n--- [MOCK WHATSAPP OUTBOUND] ---`);
    console.log(`To: ${to}`);
    console.log(`Message: ${body}`);
    console.log(`--------------------------------\n`);
    return { mock: true, success: true };
  }

  const url = `https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`;
  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: to,
    type: 'text',
    text: {
      preview_url: false,
      body: body,
    },
  };

  try {
    const response = await axios.post(url, payload, {
      headers: {
        'Authorization': `Bearer ${ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
    });

    console.log(`[WhatsApp API] Message sent successfully to ${to}. Message ID: ${response.data.messages?.[0]?.id}`);
    return response.data;
  } catch (error) {
    console.error(`[WhatsApp API Error] Failed to send message to ${to}:`);
    if (error.response) {
      console.error(JSON.stringify(error.response.data, null, 2));
    } else {
      console.error(error.message);
    }
    throw error;
  }
}
