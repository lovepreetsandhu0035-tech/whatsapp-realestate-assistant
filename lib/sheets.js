import { google } from 'googleapis';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
const SHEET_NAME = process.env.GOOGLE_SHEETS_SHEET_NAME || 'Leads';
const SERVICE_ACCOUNT_PATH = path.join(process.cwd(), 'service-account.json');

let sheetsClient = null;

/**
 * Lazy loads and validates the Google Sheets API client.
 * Returns null if credentials or spreadsheet ID are missing.
 */
async function getSheetsClient() {
  if (sheetsClient) return sheetsClient;

  if (!SPREADSHEET_ID || SPREADSHEET_ID.startsWith('your_')) {
    console.log('[Google Sheets Client] Spreadsheet ID is missing or set to placeholder.');
    return null;
  }

  if (!fs.existsSync(SERVICE_ACCOUNT_PATH)) {
    console.log('[Google Sheets Client] service-account.json not found in project root. Running in mock mode.');
    return null;
  }

  try {
    const auth = new google.auth.GoogleAuth({
      keyFile: SERVICE_ACCOUNT_PATH,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });

    sheetsClient = google.sheets({ version: 'v4', auth });
    return sheetsClient;
  } catch (error) {
    console.error('[Google Sheets Auth Error] Failed to initialize Google Sheets client:', error);
    return null;
  }
}

/**
 * Upserts a lead profile to the configured Google Sheet based on their phone number.
 * @param {string} phone - The lead's WhatsApp phone number (Primary Key)
 * @param {object} profile - Extracted lead profile details
 */
export async function syncLeadToGoogleSheets(phone, profile) {
  const client = await getSheetsClient();
  const lastUpdated = new Date().toLocaleString();

  const leadRow = [
    phone,
    profile.name || 'Unknown',
    profile.intent || 'Unknown',
    profile.area || 'Unknown',
    profile.budget || 'Unknown',
    profile.timeline || 'Unknown',
    profile.summary || '',
    lastUpdated
  ];

  // If no client (mock mode), output logs and return
  if (!client) {
    console.log(`\n--- [MOCK GOOGLE SHEETS WRITE] ---`);
    console.log(`Status: Successfully logged lead locally (spreadsheet credentials omitted)`);
    console.log(`Lead Data:`, {
      Phone: phone,
      Name: profile.name,
      Intent: profile.intent,
      Area: profile.area,
      Budget: profile.budget,
      Timeline: profile.timeline,
      Summary: profile.summary,
      LastUpdated: lastUpdated
    });
    console.log(`-----------------------------------\n`);
    return;
  }

  try {
    // 1. Programmatically get the name of your first sheet tab so it works on any tab name (e.g. "Sheet1", "Leads")
    let activeSheetName = SHEET_NAME;
    try {
      const spreadsheetInfo = await client.spreadsheets.get({
        spreadsheetId: SPREADSHEET_ID,
      });
      const firstTabName = spreadsheetInfo.data.sheets?.[0]?.properties?.title;
      if (firstTabName) {
        activeSheetName = firstTabName;
      }
    } catch (metaError) {
      console.warn('[Google Sheets] Failed to fetch tab name, falling back to default:', SHEET_NAME);
    }

    // 2. Fetch current sheet values to check for existing phone number
    let response;
    try {
      response = await client.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: `${activeSheetName}!A1:H`,
      });
    } catch (fetchError) {
      console.error(`[Google Sheets Error] Could not fetch sheet range for "${activeSheetName}". Ensure the tab exists.`);
      throw fetchError;
    }

    let rows = response.data.values || [];

    // 3. If the sheet is completely empty, initialize it with headers first
    if (rows.length === 0) {
      const headers = ['Phone', 'Name', 'Intent', 'Area', 'Budget', 'Timeline', 'Conversation Summary', 'Last Updated'];
      await client.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: `${activeSheetName}!A1`,
        valueInputOption: 'RAW',
        requestBody: { values: [headers] },
      });
      rows = [headers];
      console.log(`[Google Sheets] Initialized tab "${activeSheetName}" with default headers.`);
    }

    // 4. Search for existing lead by phone number (first column A)
    const phoneIndex = rows.findIndex(row => row[0] === phone);

    if (phoneIndex !== -1) {
      // Exist: Update the existing row
      // Rows are 1-indexed. The index in sheet is phoneIndex + 1
      const rowIndex = phoneIndex + 1;
      await client.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `${activeSheetName}!A${rowIndex}:H${rowIndex}`,
        valueInputOption: 'RAW',
        requestBody: { values: [leadRow] },
      });
      console.log(`[Google Sheets] Updated existing lead at row ${rowIndex}: ${profile.name} (${phone})`);
    } else {
      // New: Append to the sheet
      await client.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: `${activeSheetName}!A:H`,
        valueInputOption: 'RAW',
        requestBody: { values: [leadRow] },
      });
      console.log(`[Google Sheets] Added new lead row to tab "${activeSheetName}": ${profile.name} (${phone})`);
    }
  } catch (error) {
    console.error(`[Google Sheets Sync Error] Failed to write lead details for ${phone}:`, error.message);
  }
}
