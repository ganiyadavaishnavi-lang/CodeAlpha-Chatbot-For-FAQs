import type {
  ChatResponse,
  FaqItem,
  FeedbackSummary,
  HealthInfo,
} from '../types';

export interface ExtendedHealthInfo extends HealthInfo {
  adminProtected?: boolean;
}

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(
  url: string,
  options?: RequestInit
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers ?? {}),
      },
    });

    const isJson = response.headers
      .get('content-type')
      ?.includes('application/json');
    const payload = isJson ? await response.json() : null;

    if (!response.ok) {
      const message =
        payload?.error || `Request failed (${response.status}). Please try again.`;
      throw new ApiError(message, response.status);
    }

    return payload as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('The request timed out. Please verify the backend is running.');
    }
    throw new Error(
      'Unable to reach the FAQ Genius server. Please ensure the backend is running.'
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export function fetchHealth(): Promise<ExtendedHealthInfo> {
  return requestJson<ExtendedHealthInfo>('/api/health');
}

export function fetchFaqs(params?: {
  category?: string;
  search?: string;
}): Promise<{ faqs: FaqItem[]; categories: string[]; total: number }> {
  const query = new URLSearchParams();
  if (params?.category && params.category !== 'All') {
    query.set('category', params.category);
  }
  if (params?.search?.trim()) {
    query.set('search', params.search.trim());
  }
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return requestJson(`/api/faqs${suffix}`);
}

export function sendChatQuestion(body: {
  question: string;
  useGeminiFallback: boolean;
  threshold?: number;
}): Promise<ChatResponse & { warning?: string }> {
  return requestJson('/api/chat', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function submitFeedback(body: {
  messageId: string;
  question: string;
  faqId: string | null;
  rating: 'helpful' | 'not_helpful';
}): Promise<{ ok: boolean; summary: FeedbackSummary }> {
  return requestJson('/api/feedback', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function fetchFeedbackSummary(): Promise<FeedbackSummary> {
  return requestJson<FeedbackSummary>('/api/feedback');
}

export function loginAdmin(
  passcode: string
): Promise<{ ok: boolean; token: string | null; protected: boolean }> {
  return requestJson('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify({ passcode }),
  });
}

export function createFaq(
  data: { category: string; question: string; answer: string; keywords: string[] },
  adminToken?: string | null
): Promise<{ faq: FaqItem; total: number }> {
  return requestJson('/api/faqs', {
    method: 'POST',
    headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
    body: JSON.stringify(data),
  });
}

export function updateFaq(
  id: string,
  data: { category: string; question: string; answer: string; keywords: string[] },
  adminToken?: string | null
): Promise<{ faq: FaqItem }> {
  return requestJson(`/api/faqs/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
    body: JSON.stringify(data),
  });
}

export function deleteFaq(
  id: string,
  adminToken?: string | null
): Promise<{ deleted: string; total: number }> {
  return requestJson(`/api/faqs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
  });
}
