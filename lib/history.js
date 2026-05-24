import { promises as fs } from 'fs';
import path from 'path';

const HISTORY_FILE_PATH = path.join(process.cwd(), 'data', 'history.json');

// Helper to ensure the data folder and history file exist
async function ensureHistoryFile() {
  const dir = path.dirname(HISTORY_FILE_PATH);
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch (err) {
    // Already exists or can't create
  }

  try {
    await fs.access(HISTORY_FILE_PATH);
  } catch {
    // If file doesn't exist, initialize with empty object
    await fs.writeFile(HISTORY_FILE_PATH, JSON.stringify({}), 'utf8');
  }
}

/**
 * Retrieves the message history for a specific phone number.
 * @param {string} phone 
 * @returns {Promise<Array<{role: 'user'|'model'|'assistant', content: string}>>}
 */
export async function getHistory(phone) {
  await ensureHistoryFile();
  try {
    const data = await fs.readFile(HISTORY_FILE_PATH, 'utf8');
    const allHistory = JSON.parse(data);
    return allHistory[phone] || [];
  } catch (error) {
    console.error('Error reading conversation history:', error);
    return [];
  }
}

/**
 * Saves/appends conversation history for a specific phone number.
 * @param {string} phone 
 * @param {Array<{role: 'user'|'model'|'assistant', content: string}>} history 
 */
export async function saveHistory(phone, history) {
  await ensureHistoryFile();
  try {
    const data = await fs.readFile(HISTORY_FILE_PATH, 'utf8');
    const allHistory = JSON.parse(data);
    
    // Limit history length to keep token count reasonable (e.g., last 30 messages)
    const truncatedHistory = history.slice(-30);
    
    allHistory[phone] = truncatedHistory;
    await fs.writeFile(HISTORY_FILE_PATH, JSON.stringify(allHistory, null, 2), 'utf8');
  } catch (error) {
    console.error('Error saving conversation history:', error);
  }
}

/**
 * Clears the history for a specific phone number.
 * @param {string} phone 
 */
export async function clearHistory(phone) {
  await ensureHistoryFile();
  try {
    const data = await fs.readFile(HISTORY_FILE_PATH, 'utf8');
    const allHistory = JSON.parse(data);
    delete allHistory[phone];
    await fs.writeFile(HISTORY_FILE_PATH, JSON.stringify(allHistory, null, 2), 'utf8');
  } catch (error) {
    console.error('Error clearing conversation history:', error);
  }
}
