import type { FaqItem, NlpDebugInfo } from '../src/types';

export const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'while', 'with', 'about', 'against',
  'between', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
  'to', 'from', 'up', 'down', 'in', 'out', 'on', 'off', 'over', 'under', 'again',
  'further', 'then', 'once', 'here', 'there', 'all', 'any', 'both', 'each', 'few',
  'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'only', 'own', 'same', 'so',
  'than', 'too', 'very', 's', 't', 'can', 'will', 'just', 'don', 'should', 'now',
  'i', 'me', 'my', 'myself', 'we', 'our', 'ours', 'ourselves', 'you', 'your',
  'yours', 'yourself', 'yourselves', 'he', 'him', 'his', 'himself', 'she', 'her',
  'hers', 'herself', 'it', 'its', 'itself', 'they', 'them', 'their', 'theirs',
  'themselves', 'what', 'which', 'who', 'whom', 'this', 'that', 'these', 'those',
  'am', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
  'having', 'do', 'does', 'did', 'doing', 'of', 'at', 'by', 'for', 'as', 'until',
  'could', 'would', 'may', 'might', 'must', 'shall', 'please', 'tell', 'know',
  'want', 'need', 'get', 'give', 'let', 'us', 'also', 'really', 'hi', 'hello',
]);

// Domain-friendly normalization mapping for common college synonyms & abbreviations
const SYNONYM_MAP: Record<string, string> = {
  uni: 'college',
  university: 'college',
  institute: 'college',
  campus: 'campus',
  dorm: 'hostel',
  dorms: 'hostel',
  dormitory: 'hostel',
  residence: 'hostel',
  housing: 'hostel',
  accomodation: 'accommodation',
  tuition: 'fee',
  fees: 'fee',
  cost: 'fee',
  price: 'fee',
  prices: 'fee',
  payment: 'pay',
  payments: 'pay',
  exams: 'exam',
  examination: 'exam',
  examinations: 'exam',
  midterm: 'exam',
  midterms: 'exam',
  finals: 'exam',
  test: 'exam',
  tests: 'exam',
  buses: 'bus',
  shuttle: 'bus',
  shuttles: 'bus',
  transport: 'transportation',
  scholarships: 'scholarship',
  stipend: 'scholarship',
  waiver: 'scholarship',
  aid: 'scholarship',
  placements: 'placement',
  recruiter: 'recruiters',
  companies: 'recruiters',
  hiring: 'placement',
  job: 'placement',
  jobs: 'placement',
  courses: 'course',
  programs: 'course',
  degrees: 'course',
  majors: 'course',
  branch: 'department',
  branches: 'department',
  departments: 'department',
  admissions: 'admission',
  admit: 'admission',
  enrollment: 'admission',
  enroll: 'admission',
  marksheet: 'marks',
  scorecard: 'marks',
  transcripts: 'transcript',
  grades: 'results',
  result: 'results',
  recheck: 'revaluation',
  holidays: 'holiday',
  vacation: 'holiday',
  vacations: 'holiday',
  breaks: 'break',
  timings: 'hours',
  timing: 'hours',
  open: 'hours',
  opens: 'hours',
  closing: 'hours',
  closes: 'hours',
  wifi: 'wifi',
  ebooks: 'ebook',
  journals: 'journal',
  books: 'book',
  criteria: 'eligibility',
  eligible: 'eligibility',
  requirements: 'requirement',
  required: 'requirement',
  docs: 'documents',
  document: 'documents',
  certificate: 'certificates',
  phone: 'contact',
  number: 'contact',
  call: 'contact',
  email: 'contact',
  reach: 'contact',
  located: 'location',
  address: 'location',
  directions: 'location',
  ug: 'undergraduate',
  pg: 'postgraduate',
  btech: 'engineering',
  be: 'engineering',
  mtech: 'engineering',
  tc: 'transfer',
};

/**
 * Lightweight Porter-inspired suffix stemmer for English text normalization.
 * Keeps stems consistent across user queries and indexed FAQ documents.
 */
export function stemToken(word: string): string {
  const mapped = SYNONYM_MAP[word] ?? word;
  let w = mapped;
  if (w.length <= 3) return w;

  // Step 1: Plurals & -ing / -ed
  if (w.endsWith('ies') && w.length > 4) {
    w = w.slice(0, -3) + 'y';
  } else if (w.endsWith('sses')) {
    w = w.slice(0, -2);
  } else if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) {
    w = w.slice(0, -1);
  }

  if (w.endsWith('ing') && w.length > 5) {
    w = w.slice(0, -3);
  } else if (w.endsWith('ed') && w.length > 4) {
    w = w.slice(0, -2);
  }

  // Step 2: Common academic & noun suffixes
  const suffixes: Array<[string, string]> = [
    ['ational', 'ate'],
    ['ization', 'ize'],
    ['ication', 'ic'],
    ['ation', 'ate'],
    ['ition', 'it'],
    ['ment', ''],
    ['ness', ''],
    ['able', ''],
    ['ible', ''],
    ['ance', ''],
    ['ence', ''],
    ['ity', ''],
    ['ous', ''],
    ['ive', ''],
    ['ion', ''],
    ['al', ''],
    ['er', ''],
  ];

  for (const [suffix, replacement] of suffixes) {
    if (w.endsWith(suffix) && w.length - suffix.length >= 3) {
      w = w.slice(0, -suffix.length) + replacement;
      break;
    }
  }

  // Double consonant cleanup (e.g., "runn" -> "run")
  if (w.length > 3 && w[w.length - 1] === w[w.length - 2] && !/[lsz]/.test(w[w.length - 1])) {
    w = w.slice(0, -1);
  }

  return SYNONYM_MAP[w] ?? w;
}

export interface PreprocessedText {
  original: string;
  cleaned: string;
  tokens: string[];
  filteredTokens: string[];
  stems: string[];
  bigrams: string[];
}

/**
 * Full NLP preprocessing pipeline:
 * 1. Lowercase conversion
 * 2. Punctuation & symbol cleanup
 * 3. Tokenization
 * 4. Stop-word removal
 * 5. Synonym normalization & stemming
 * 6. Bigram extraction for multi-word phrase matching
 */
export function preprocessText(input: string): PreprocessedText {
  const original = input.trim();
  const cleaned = original
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/e-books?/g, 'ebook')
    .replace(/wi-fi/g, 'wifi')
    .replace(/10\+2/g, 'highschool')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = cleaned ? cleaned.split(' ') : [];
  const filteredTokens = tokens.filter((tok) => tok.length > 1 && !STOP_WORDS.has(tok));
  const stems = filteredTokens.map(stemToken);

  const bigrams: string[] = [];
  for (let i = 0; i < stems.length - 1; i++) {
    bigrams.push(`${stems[i]}_${stems[i + 1]}`);
  }

  return {
    original,
    cleaned,
    tokens,
    filteredTokens,
    stems,
    bigrams,
  };
}

interface IndexedDoc {
  faq: FaqItem;
  vector: Map<string, number>;
  norm: number;
}

export interface MatchCandidate {
  faq: FaqItem;
  score: number;
}

export interface MatchResult {
  matched: boolean;
  bestMatch: FaqItem | null;
  similarityScore: number;
  topCandidates: MatchCandidate[];
  nlpDebug: NlpDebugInfo;
}

/**
 * TF-IDF Vectorizer + Cosine Similarity Matcher.
 * Rebuilds cleanly whenever FAQs are added, edited, or deleted.
 */
export class TfIdfFaqEngine {
  private idf = new Map<string, number>();
  private docs: IndexedDoc[] = [];
  private defaultThreshold: number;

  constructor(faqs: FaqItem[], defaultThreshold = 0.18) {
    this.defaultThreshold = defaultThreshold;
    this.rebuild(faqs);
  }

  public getThreshold(): number {
    return this.defaultThreshold;
  }

  public setThreshold(value: number): void {
    this.defaultThreshold = Math.max(0.05, Math.min(0.85, value));
  }

  public rebuild(faqs: FaqItem[]): void {
    this.idf.clear();
    this.docs = [];

    if (faqs.length === 0) return;

    // Build weighted term frequencies per FAQ:
    // question terms weighted 3x, keywords 2.5x, category 1.5x, answer 0.7x
    const rawTermFreqs: Array<Map<string, number>> = faqs.map((faq) => {
      const tf = new Map<string, number>();
      const addWeighted = (text: string, weight: number) => {
        const prep = preprocessText(text);
        for (const stem of prep.stems) {
          tf.set(stem, (tf.get(stem) ?? 0) + weight);
        }
        for (const bg of prep.bigrams) {
          tf.set(bg, (tf.get(bg) ?? 0) + weight * 0.9);
        }
      };

      addWeighted(faq.question, 3.0);
      addWeighted(faq.keywords.join(' '), 2.5);
      addWeighted(faq.category, 1.5);
      addWeighted(faq.answer, 0.7);
      return tf;
    });

    // Document frequency across corpus
    const df = new Map<string, number>();
    for (const tf of rawTermFreqs) {
      for (const term of tf.keys()) {
        df.set(term, (df.get(term) ?? 0) + 1);
      }
    }

    // Smoothed IDF: ln((1 + N) / (1 + df)) + 1 (matches scikit-learn TfidfVectorizer default)
    const totalDocs = faqs.length;
    for (const [term, count] of df.entries()) {
      this.idf.set(term, Math.log((1 + totalDocs) / (1 + count)) + 1);
    }

    // Compute L2-normalized TF-IDF vectors for every FAQ
    for (let i = 0; i < faqs.length; i++) {
      const tf = rawTermFreqs[i];
      const vec = new Map<string, number>();
      let sumSq = 0;

      for (const [term, count] of tf.entries()) {
        const weight = (1 + Math.log(count)) * (this.idf.get(term) ?? 1);
        vec.set(term, weight);
        sumSq += weight * weight;
      }

      this.docs.push({
        faq: faqs[i],
        vector: vec,
        norm: Math.sqrt(sumSq),
      });
    }
  }

  public match(query: string, thresholdOverride?: number): MatchResult {
    const threshold =
      typeof thresholdOverride === 'number' && !Number.isNaN(thresholdOverride)
        ? Math.max(0.05, Math.min(0.85, thresholdOverride))
        : this.defaultThreshold;

    const prep = preprocessText(query);
    const queryTf = new Map<string, number>();

    for (const stem of prep.stems) {
      queryTf.set(stem, (queryTf.get(stem) ?? 0) + 1.0);
    }
    for (const bg of prep.bigrams) {
      queryTf.set(bg, (queryTf.get(bg) ?? 0) + 0.9);
    }

    // Vectorize query with IDF weights
    const queryVec = new Map<string, number>();
    let qSumSq = 0;
    for (const [term, count] of queryTf.entries()) {
      const idfVal = this.idf.get(term);
      if (idfVal === undefined) continue;
      const weight = (1 + Math.log(count)) * idfVal;
      queryVec.set(term, weight);
      qSumSq += weight * weight;
    }
    const qNorm = Math.sqrt(qSumSq);

    const scored: MatchCandidate[] = this.docs.map((doc) => {
      if (qNorm === 0 || doc.norm === 0) {
        return { faq: doc.faq, score: 0 };
      }
      let dot = 0;
      for (const [term, qWeight] of queryVec.entries()) {
        const dWeight = doc.vector.get(term);
        if (dWeight !== undefined) {
          dot += qWeight * dWeight;
        }
      }
      const cosine = dot / (qNorm * doc.norm);
      return {
        faq: doc.faq,
        score: Math.min(1, Math.max(0, Number(cosine.toFixed(4)))),
      };
    });

    scored.sort((a, b) => b.score - a.score);
    const topCandidates = scored.slice(0, 3);
    const best = topCandidates[0] ?? null;
    const bestScore = best ? best.score : 0;
    const matched = best !== null && bestScore >= threshold;

    return {
      matched,
      bestMatch: matched ? best.faq : null,
      similarityScore: bestScore,
      topCandidates,
      nlpDebug: {
        original: prep.original,
        cleaned: prep.cleaned,
        tokens: prep.tokens,
        filteredTokens: prep.filteredTokens,
        stems: prep.stems,
        threshold,
        matched,
        similarityScore: bestScore,
        topCandidates: topCandidates.map((c) => ({
          id: c.faq.id,
          question: c.faq.question,
          category: c.faq.category,
          score: c.score,
        })),
      },
    };
  }
}
