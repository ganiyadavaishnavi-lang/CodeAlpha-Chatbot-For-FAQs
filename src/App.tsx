import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminView } from './components/AdminView';
import { BrowseView } from './components/BrowseView';
import { ChatView } from './components/ChatView';
import { Header, type AppView } from './components/Header';
import {
  fetchFaqs,
  fetchFeedbackSummary,
  fetchHealth,
  sendChatQuestion,
  submitFeedback,
} from './lib/api';
import type { ChatMessage, FaqItem, FeedbackSummary } from './types';

function createWelcomeMessage(): ChatMessage {
  return {
    id: 'welcome-msg',
    role: 'bot',
    source: 'welcome',
    timestamp: new Date().toISOString(),
    text: "Welcome to FAQ Genius! Ask me anything about college admissions, courses, tuition fees, examinations, attendance, hostels, library hours, transportation, scholarships, placements, or contact details.",
  };
}

const EMPTY_FEEDBACK: FeedbackSummary = {
  total: 0,
  helpful: 0,
  notHelpful: 0,
  recent: [],
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('chat');
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [browseCategory, setBrowseCategory] = useState('All');
  const [feedbackSummary, setFeedbackSummary] =
    useState<FeedbackSummary>(EMPTY_FEEDBACK);

  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [useGeminiFallback, setUseGeminiFallback] = useState(false);
  const [threshold, setThreshold] = useState(0.18);
  const [adminProtected, setAdminProtected] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [showAddFaqSignal, setShowAddFaqSignal] = useState(0);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    createWelcomeMessage(),
  ]);
  const [isSending, setIsSending] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);

  const loadWorkspaceData = useCallback(async () => {
    try {
      setBackendError(null);
      const [healthRes, faqsRes, feedbackRes] = await Promise.all([
        fetchHealth(),
        fetchFaqs(),
        fetchFeedbackSummary(),
      ]);

      setFaqs(faqsRes.faqs);
      setCategories(faqsRes.categories);
      setGeminiConfigured(healthRes.geminiConfigured);
      setThreshold(healthRes.threshold);
      setAdminProtected(Boolean(healthRes.adminProtected));
      setFeedbackSummary(feedbackRes);
    } catch (err) {
      setBackendError(
        err instanceof Error
          ? err.message
          : 'Unable to load FAQ data from the server.'
      );
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleSendMessage = useCallback(
    async (rawQuestion: string) => {
      const question = rawQuestion.trim();
      if (!question || isSending) return;

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        text: question,
        timestamp: new Date().toISOString(),
      };

      setActiveView('chat');
      setMessages((prev) => [...prev, userMsg]);
      setIsSending(true);
      setBackendError(null);

      try {
        const res = await sendChatQuestion({
          question,
          useGeminiFallback,
          threshold,
        });

        const botMsg: ChatMessage = {
          id: res.messageId,
          role: 'bot',
          text: res.answer,
          timestamp: new Date().toISOString(),
          source: res.source,
          confidence: res.confidence,
          matchedFaq: res.matchedFaq,
          suggestions: res.suggestions,
          nlpDebug: res.nlpDebug,
          feedback: null,
        };

        setMessages((prev) => [...prev, botMsg]);
      } catch (err) {
        const errorText =
          err instanceof Error
            ? err.message
            : 'An unexpected error occurred while answering your question.';
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'bot',
            text: errorText,
            source: 'error',
            timestamp: new Date().toISOString(),
          },
        ]);
      } finally {
        setIsSending(false);
      }
    },
    [isSending, useGeminiFallback, threshold]
  );

  const handleFeedback = useCallback(
    async (message: ChatMessage, rating: 'helpful' | 'not_helpful') => {
      const msgIndex = messages.findIndex((m) => m.id === message.id);
      let question = '';
      for (let i = msgIndex - 1; i >= 0; i--) {
        if (messages[i].role === 'user') {
          question = messages[i].text;
          break;
        }
      }

      setMessages((prev) =>
        prev.map((m) => (m.id === message.id ? { ...m, feedback: rating } : m))
      );

      try {
        const res = await submitFeedback({
          messageId: message.id,
          question,
          faqId: message.matchedFaq?.id ?? null,
          rating,
        });
        setFeedbackSummary(res.summary);
      } catch {
        // Revert optimistic rating if feedback save fails
        setMessages((prev) =>
          prev.map((m) => (m.id === message.id ? { ...m, feedback: null } : m))
        );
      }
    },
    [messages]
  );

  const handlePrimaryAction = () => {
    if (activeView === 'chat') {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setMessages([createWelcomeMessage()]);
    } else if (activeView === 'browse') {
      setActiveView('chat');
    } else {
      setShowAddFaqSignal((n) => n + 1);
    }
  };

  const handleBrowseCategory = (cat: string) => {
    setBrowseCategory(cat);
    setActiveView('browse');
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        activeView={activeView}
        onSelectView={setActiveView}
        onPrimaryAction={handlePrimaryAction}
        canClearChat={messages.length > 1}
      />

      {backendError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 w-full">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-sm">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{backendError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadWorkspaceData()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 flex flex-col min-h-0">
        {initialLoading ? (
          <div className="flex-1 flex items-center justify-center py-20">
            <div className="text-center space-y-2">
              <div className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#1e3a5f] typing-dot" />
                <span className="w-2 h-2 rounded-full bg-[#1e3a5f] typing-dot" />
                <span className="w-2 h-2 rounded-full bg-[#1e3a5f] typing-dot" />
              </div>
              <p className="text-sm text-slate-600">
                Loading FAQ knowledge base...
              </p>
            </div>
          </div>
        ) : activeView === 'chat' ? (
          <ChatView
            messages={messages}
            isSending={isSending}
            faqs={faqs}
            categories={categories}
            geminiConfigured={geminiConfigured}
            useGeminiFallback={useGeminiFallback}
            onToggleGeminiFallback={setUseGeminiFallback}
            onSendMessage={(q) => void handleSendMessage(q)}
            onFeedback={(m, r) => void handleFeedback(m, r)}
            onBrowseCategory={handleBrowseCategory}
          />
        ) : activeView === 'browse' ? (
          <BrowseView
            faqs={faqs}
            categories={categories}
            initialCategory={browseCategory}
            onCategoryChange={setBrowseCategory}
            onAskQuestion={(q) => void handleSendMessage(q)}
          />
        ) : (
          <AdminView
            faqs={faqs}
            categories={categories}
            feedbackSummary={feedbackSummary}
            threshold={threshold}
            onThresholdChange={setThreshold}
            adminProtected={adminProtected}
            adminToken={adminToken}
            onAdminToken={setAdminToken}
            showFormSignal={showAddFaqSignal}
            onRefreshData={loadWorkspaceData}
          />
        )}
      </main>
    </div>
  );
}
