import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  generateGroundedFallback,
  isGeminiConfigured,
  STRICT_FALLBACK_MESSAGE,
} from './server/gemini';
import { TfIdfFaqEngine } from './server/nlp';
import {
  appendFeedback,
  createFaqId,
  loadFaqs,
  loadFeedback,
  saveFaqs,
  summarizeFeedback,
} from './server/store';
import type { FaqItem } from './src/types';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const INITIAL_THRESHOLD = Number(process.env.SIMILARITY_THRESHOLD) || 0.18;
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE?.trim() || '';

let faqs: FaqItem[] = loadFaqs();
const nlpEngine = new TfIdfFaqEngine(faqs, INITIAL_THRESHOLD);

// Optional in-memory Bearer token sessions when ADMIN_PASSCODE is configured
const adminTokens = new Set<string>();

function getUniqueCategories(items: FaqItem[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const item of items) {
    if (!seen.has(item.category)) {
      seen.add(item.category);
      ordered.push(item.category);
    }
  }
  return ordered;
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function parseKeywords(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((k) => sanitizeString(k, 40).toLowerCase())
      .filter(Boolean)
      .slice(0, 20);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((k) => k.trim().toLowerCase().slice(0, 40))
      .filter(Boolean)
      .slice(0, 20);
  }
  return [];
}

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function requireAdminIfConfigured(req: Request, res: Response, next: NextFunction): void {
  if (!ADMIN_PASSCODE) {
    next();
    return;
  }
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token || !adminTokens.has(token)) {
    res.status(401).json({ error: 'Admin passcode verification required.' });
    return;
  }
  next();
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  // Secure CORS handling for same-origin and configured APP_URL
  const allowedOrigins = new Set<string>([
    `http://localhost:${PORT}`,
    `http://127.0.0.1:${PORT}`,
  ]);
  if (process.env.APP_URL) {
    try {
      allowedOrigins.add(new URL(process.env.APP_URL).origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // 1. Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      faqCount: faqs.length,
      categories: getUniqueCategories(faqs),
      geminiConfigured: isGeminiConfigured(),
      engine: 'tf-idf-cosine',
      threshold: nlpEngine.getThreshold(),
      adminProtected: Boolean(ADMIN_PASSCODE),
    });
  });

  // Optional Admin passcode login when ADMIN_PASSCODE env var is set
  app.post('/api/admin/login', (req, res) => {
    if (!ADMIN_PASSCODE) {
      res.json({ ok: true, token: null, protected: false });
      return;
    }
    const passcode = sanitizeString(req.body?.passcode, 128);
    if (!passcode || !safeCompare(passcode, ADMIN_PASSCODE)) {
      res.status(401).json({ error: 'Invalid admin passcode.' });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    adminTokens.add(token);
    res.json({ ok: true, token, protected: true });
  });

  // 2. Retrieve all FAQs (supports category & search filters)
  app.get('/api/faqs', (req, res) => {
    const category = sanitizeString(req.query.category, 80);
    const search = sanitizeString(req.query.search, 160).toLowerCase();

    let result = faqs;
    if (category && category.toLowerCase() !== 'all') {
      result = result.filter(
        (item) => item.category.toLowerCase() === category.toLowerCase()
      );
    }
    if (search) {
      result = result.filter(
        (item) =>
          item.question.toLowerCase().includes(search) ||
          item.answer.toLowerCase().includes(search) ||
          item.category.toLowerCase().includes(search) ||
          item.keywords.some((k) => k.toLowerCase().includes(search))
      );
    }

    res.json({
      faqs: result,
      categories: getUniqueCategories(faqs),
      total: faqs.length,
    });
  });

  // 3. Create FAQ (Admin)
  app.post('/api/faqs', requireAdminIfConfigured, (req, res) => {
    const category = sanitizeString(req.body?.category, 80);
    const question = sanitizeString(req.body?.question, 300);
    const answer = sanitizeString(req.body?.answer, 2000);
    const keywords = parseKeywords(req.body?.keywords);

    if (!category || !question || !answer) {
      res.status(400).json({
        error: 'Category, question, and answer are required.',
      });
      return;
    }

    const newFaq: FaqItem = {
      id: createFaqId(faqs),
      category,
      question,
      answer,
      keywords,
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    faqs = [...faqs, newFaq];
    saveFaqs(faqs);
    nlpEngine.rebuild(faqs);

    res.status(201).json({ faq: newFaq, total: faqs.length });
  });

  // 4. Update FAQ (Admin)
  app.put('/api/faqs/:id', requireAdminIfConfigured, (req, res) => {
    const targetId = sanitizeString(req.params.id, 60);
    const index = faqs.findIndex((item) => item.id === targetId);
    if (index === -1) {
      res.status(404).json({ error: 'FAQ item not found.' });
      return;
    }

    const category = sanitizeString(req.body?.category, 80);
    const question = sanitizeString(req.body?.question, 300);
    const answer = sanitizeString(req.body?.answer, 2000);
    const keywords = parseKeywords(req.body?.keywords);

    if (!category || !question || !answer) {
      res.status(400).json({
        error: 'Category, question, and answer are required.',
      });
      return;
    }

    const updated: FaqItem = {
      ...faqs[index],
      category,
      question,
      answer,
      keywords,
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    faqs = faqs.map((item, idx) => (idx === index ? updated : item));
    saveFaqs(faqs);
    nlpEngine.rebuild(faqs);

    res.json({ faq: updated });
  });

  // 5. Delete FAQ (Admin)
  app.delete('/api/faqs/:id', requireAdminIfConfigured, (req, res) => {
    const targetId = sanitizeString(req.params.id, 60);
    const exists = faqs.some((item) => item.id === targetId);
    if (!exists) {
      res.status(404).json({ error: 'FAQ item not found.' });
      return;
    }

    faqs = faqs.filter((item) => item.id !== targetId);
    saveFaqs(faqs);
    nlpEngine.rebuild(faqs);

    res.json({ deleted: targetId, total: faqs.length });
  });

  // 6. Chat endpoint — NLP preprocessing + TF-IDF cosine similarity + optional Gemini fallback
  app.post('/api/chat', async (req, res) => {
    const question = sanitizeString(req.body?.question, 500);
    const useGeminiFallback = Boolean(req.body?.useGeminiFallback);
    const rawThreshold = req.body?.threshold;
    const thresholdOverride =
      typeof rawThreshold === 'number' && Number.isFinite(rawThreshold)
        ? rawThreshold
        : undefined;

    if (!question) {
      res.status(400).json({
        error: 'Please enter a question before sending.',
      });
      return;
    }

    const messageId = `msg-${crypto.randomBytes(6).toString('hex')}`;
    const matchResult = nlpEngine.match(question, thresholdOverride);

    if (matchResult.matched && matchResult.bestMatch) {
      const suggestions = matchResult.topCandidates
        .slice(1)
        .filter((c) => c.score >= 0.08)
        .map((c) => ({
          id: c.faq.id,
          question: c.faq.question,
          category: c.faq.category,
          score: c.score,
        }));

      res.json({
        messageId,
        answer: matchResult.bestMatch.answer,
        source: 'faq',
        confidence: matchResult.similarityScore,
        matchedFaq: matchResult.bestMatch,
        suggestions,
        nlpDebug: matchResult.nlpDebug,
      });
      return;
    }

    const suggestions = matchResult.topCandidates
      .filter((c) => c.score >= 0.06)
      .map((c) => ({
        id: c.faq.id,
        question: c.faq.question,
        category: c.faq.category,
        score: c.score,
      }));

    if (useGeminiFallback && isGeminiConfigured()) {
      try {
        const excerptFaqs = matchResult.topCandidates
          .filter((c) => c.score > 0.04)
          .map((c) => c.faq);

        const aiResult = await generateGroundedFallback(question, excerptFaqs);
        const answeredByGemini =
          aiResult.usedGemini && aiResult.text !== STRICT_FALLBACK_MESSAGE;

        res.json({
          messageId,
          answer: aiResult.text,
          source: answeredByGemini ? 'gemini' : 'fallback',
          confidence: matchResult.similarityScore,
          matchedFaq: null,
          suggestions,
          nlpDebug: matchResult.nlpDebug,
        });
        return;
      } catch (err) {
        const detail =
          err instanceof Error ? err.message : 'Unable to reach AI fallback service.';
        console.error('[Gemini fallback error]', detail);
        res.json({
          messageId,
          answer: STRICT_FALLBACK_MESSAGE,
          source: 'fallback',
          confidence: matchResult.similarityScore,
          matchedFaq: null,
          suggestions,
          nlpDebug: matchResult.nlpDebug,
          warning: 'Optional AI fallback was unavailable; returned standard FAQ fallback.',
        });
        return;
      }
    }

    res.json({
      messageId,
      answer: STRICT_FALLBACK_MESSAGE,
      source: 'fallback',
      confidence: matchResult.similarityScore,
      matchedFaq: null,
      suggestions,
      nlpDebug: matchResult.nlpDebug,
    });
  });

  // 7. Save user feedback
  app.post('/api/feedback', (req, res) => {
    const messageId = sanitizeString(req.body?.messageId, 80);
    const question = sanitizeString(req.body?.question, 500);
    const faqId = req.body?.faqId ? sanitizeString(req.body.faqId, 60) : null;
    const rating = req.body?.rating;
    const comment = sanitizeString(req.body?.comment, 400);

    if (!messageId || (rating !== 'helpful' && rating !== 'not_helpful')) {
      res.status(400).json({
        error: 'Valid messageId and rating ("helpful" or "not_helpful") are required.',
      });
      return;
    }

    const summary = appendFeedback({
      messageId,
      question,
      faqId,
      rating,
      comment: comment || undefined,
      timestamp: new Date().toISOString(),
    });

    res.status(201).json({ ok: true, summary });
  });

  app.get('/api/feedback', (_req, res) => {
    res.json(summarizeFeedback(loadFeedback()));
  });

  // Error handling middleware for malformed JSON or unexpected API errors
  app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    next(err);
  });

  // Mount Vite middleware in dev, or serve static dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `FAQ Genius server running on http://localhost:${PORT} (${faqs.length} FAQs indexed, Gemini fallback: ${isGeminiConfigured() ? 'configured' : 'inactive'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start FAQ Genius server:', err);
  process.exit(1);
});
