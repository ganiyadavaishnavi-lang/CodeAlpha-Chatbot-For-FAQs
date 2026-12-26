export interface FaqItem {
  id: string;
  category: string;
  question: string;
  answer: string;
  keywords: string[];
  updatedAt: string;
}

export interface NlpDebugInfo {
  original: string;
  cleaned: string;
  tokens: string[];
  filteredTokens: string[];
  stems: string[];
  threshold: number;
  matched: boolean;
  similarityScore: number;
  topCandidates: Array<{
    id: string;
    question: string;
    category: string;
    score: number;
  }>;
}

export interface ChatResponse {
  messageId: string;
  answer: string;
  source: 'faq' | 'gemini' | 'fallback';
  confidence: number;
  matchedFaq: FaqItem | null;
  suggestions: Array<{
    id: string;
    question: string;
    category: string;
    score: number;
  }>;
  nlpDebug: NlpDebugInfo;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  timestamp: string;
  source?: 'welcome' | 'faq' | 'gemini' | 'fallback' | 'error';
  confidence?: number;
  matchedFaq?: FaqItem | null;
  suggestions?: Array<{
    id: string;
    question: string;
    category: string;
    score: number;
  }>;
  nlpDebug?: NlpDebugInfo;
  feedback?: 'helpful' | 'not_helpful' | null;
}

export interface HealthInfo {
  status: string;
  faqCount: number;
  categories: string[];
  geminiConfigured: boolean;
  engine: string;
  threshold: number;
}

export interface FeedbackSummary {
  total: number;
  helpful: number;
  notHelpful: number;
  recent: Array<{
    messageId: string;
    question: string;
    faqId: string | null;
    rating: 'helpful' | 'not_helpful';
    timestamp: string;
  }>;
}
