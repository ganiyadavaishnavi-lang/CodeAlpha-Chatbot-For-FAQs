import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { FaqItem, FeedbackSummary } from '../src/types';

export interface FeedbackEntry {
  messageId: string;
  question: string;
  faqId: string | null;
  rating: 'helpful' | 'not_helpful';
  comment?: string;
  timestamp: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const FAQS_FILE = path.join(DATA_DIR, 'faqs.json');
const FEEDBACK_FILE = path.join(DATA_DIR, 'feedback.json');

function ensureSafePath(filePath: string): string {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return resolved;
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const safePath = ensureSafePath(filePath);
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tempPath = `${safePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tempPath, safePath);
}

export function loadFaqs(): FaqItem[] {
  const safePath = ensureSafePath(FAQS_FILE);
  if (!fs.existsSync(safePath)) {
    return [];
  }
  const raw = fs.readFileSync(safePath, 'utf-8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('faqs.json must contain an array of FAQ objects');
  }
  return parsed.filter(
    (item): item is FaqItem =>
      item &&
      typeof item.id === 'string' &&
      typeof item.category === 'string' &&
      typeof item.question === 'string' &&
      typeof item.answer === 'string'
  );
}

export function saveFaqs(faqs: FaqItem[]): void {
  writeJsonAtomic(FAQS_FILE, faqs);
}

export function loadFeedback(): FeedbackEntry[] {
  const safePath = ensureSafePath(FEEDBACK_FILE);
  if (!fs.existsSync(safePath)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(safePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendFeedback(entry: FeedbackEntry): FeedbackSummary {
  const list = loadFeedback();
  list.push(entry);
  // Keep latest 500 feedback records
  const trimmed = list.slice(-500);
  writeJsonAtomic(FEEDBACK_FILE, trimmed);
  return summarizeFeedback(trimmed);
}

export function summarizeFeedback(entries: FeedbackEntry[]): FeedbackSummary {
  let helpful = 0;
  let notHelpful = 0;
  for (const item of entries) {
    if (item.rating === 'helpful') helpful += 1;
    else if (item.rating === 'not_helpful') notHelpful += 1;
  }
  return {
    total: entries.length,
    helpful,
    notHelpful,
    recent: entries.slice(-15).reverse().map(({ messageId, question, faqId, rating, timestamp }) => ({
      messageId,
      question,
      faqId,
      rating,
      timestamp,
    })),
  };
}

export function createFaqId(existing: FaqItem[]): string {
  const maxNum = existing.reduce((max, item) => {
    const match = /^faq-(\d+)$/.exec(item.id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `faq-${String(maxNum + 1).padStart(3, '0')}`;
}
