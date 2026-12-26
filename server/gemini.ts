import { GoogleGenAI } from '@google/genai';
import type { FaqItem } from '../src/types';

let cachedClient: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getGeminiClient(): GoogleGenAI {
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export const STRICT_FALLBACK_MESSAGE =
  "Sorry, I couldn't find a relevant answer. Please try asking another question or contact the college administration.";

/**
 * Optional Gemini fallback when TF-IDF cosine similarity falls below threshold.
 * Strictly grounded in the college FAQ knowledge base so no college-specific facts are invented.
 */
export async function generateGroundedFallback(
  question: string,
  topFaqs: FaqItem[]
): Promise<{ text: string; usedGemini: boolean }> {
  if (!isGeminiConfigured()) {
    return { text: STRICT_FALLBACK_MESSAGE, usedGemini: false };
  }

  const contextBlock =
    topFaqs.length > 0
      ? topFaqs
          .map(
            (faq, idx) =>
              `[${idx + 1}] (${faq.category}) Q: ${faq.question}\nA: ${faq.answer}`
          )
          .join('\n\n')
      : 'No closely matching FAQ entries were retrieved.';

  const systemInstruction = [
    'You are FAQ Genius, the official College Management System FAQ assistant.',
    'Answer strictly using ONLY the provided FAQ excerpts below.',
    'NEVER invent, assume, or fabricate college-specific dates, fees, phone numbers, email addresses, policies, deadlines, or names that do not appear verbatim in the excerpts.',
    `If the provided excerpts do not clearly answer the user's question, reply with this exact sentence: "${STRICT_FALLBACK_MESSAGE}"`,
    'Keep answers concise (2–4 sentences), clear, polite, and free of markdown fluff.',
  ].join(' ');

  const interaction = await getGeminiClient().interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: `User Question: ${question}\n\nRetrieved College FAQ Excerpts:\n${contextBlock}`,
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    return { text: STRICT_FALLBACK_MESSAGE, usedGemini: false };
  }

  return { text, usedGemini: true };
}
