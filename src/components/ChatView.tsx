import {
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  Send,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  AlertCircle,
  ArrowUpRight,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChatMessage, FaqItem } from '../types';
import { BrandAvatar } from './Header';

interface ChatViewProps {
  messages: ChatMessage[];
  isSending: boolean;
  faqs: FaqItem[];
  categories: string[];
  geminiConfigured: boolean;
  useGeminiFallback: boolean;
  onToggleGeminiFallback: (next: boolean) => void;
  onSendMessage: (question: string) => void;
  onFeedback: (
    message: ChatMessage,
    rating: 'helpful' | 'not_helpful'
  ) => void;
  onBrowseCategory: (category: string) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as Record<string, unknown>;
  const ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
  return typeof ctor === 'function'
    ? (ctor as new () => SpeechRecognitionInstance)
    : null;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatPercent(score: number): string {
  return `${Math.round(score * 100)}%`;
}

export function ChatView({
  messages,
  isSending,
  faqs,
  categories,
  geminiConfigured,
  useGeminiFallback,
  onToggleGeminiFallback,
  onSendMessage,
  onFeedback,
  onBrowseCategory,
}: ChatViewProps) {
  const [input, setInput] = useState('');
  const [selectedRailCategory, setSelectedRailCategory] = useState<string>('All');
  const [expandedDebugId, setExpandedDebugId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const ttsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isSending]);

  useEffect(() => {
    return () => {
      if (ttsSupported) {
        window.speechSynthesis.cancel();
      }
      recognitionRef.current?.stop();
    };
  }, [ttsSupported]);

  const suggestedQuestions = useMemo(() => {
    const filtered =
      selectedRailCategory === 'All'
        ? faqs
        : faqs.filter((f) => f.category === selectedRailCategory);

    if (selectedRailCategory === 'All') {
      // Pick one representative question from the top categories
      const seen = new Set<string>();
      const picks: FaqItem[] = [];
      for (const item of filtered) {
        if (!seen.has(item.category)) {
          seen.add(item.category);
          picks.push(item);
        }
        if (picks.length >= 8) break;
      }
      return picks;
    }

    return filtered.slice(0, 6);
  }, [faqs, selectedRailCategory]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setVoiceNotice(null);
    onSendMessage(trimmed);
    setInput('');
    inputRef.current?.focus();
  };

  const handleToggleSpeak = (msg: ChatMessage) => {
    if (!ttsSupported) return;
    if (speakingId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(msg.text);
    utterance.rate = 1.0;
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(msg.id);
    window.speechSynthesis.speak(utterance);
  };

  const handleToggleVoice = () => {
    setVoiceNotice(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNotice('Voice input is not supported in this browser.');
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
          inputRef.current?.focus();
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error === 'not-allowed') {
          setVoiceNotice('Microphone access was denied. Check browser permissions.');
        } else {
          setVoiceNotice('Could not capture speech. Please try typing instead.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceNotice('Unable to start voice recognition.');
    }
  };

  const findPrecedingUserQuestion = (botIndex: number): string => {
    for (let i = botIndex - 1; i >= 0; i--) {
      if (messages[i].role === 'user') return messages[i].text;
    }
    return '';
  };

  const contactFaq = useMemo(
    () =>
      faqs.find((f) => f.category === 'Contact Information') ?? null,
    [faqs]
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_340px] gap-6 w-full">
      {/* Main Conversation Stage */}
      <section
        aria-label="Chat conversation"
        className="flex flex-col min-h-[540px] lg:min-h-0 lg:h-[calc(100vh-112px)] bg-white border border-slate-200/90 rounded-2xl shadow-[0_8px_30px_rgba(15,23,42,0.04)] overflow-hidden"
      >
        {/* Subtle Chat Subheader */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-4 bg-slate-50/50">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 leading-tight truncate">
              College FAQ Assistant
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              TF-IDF cosine matching across{' '}
              <span className="tabular-nums font-medium text-slate-700">
                {faqs.length}
              </span>{' '}
              college FAQs
            </p>
          </div>

          <button
            type="button"
            onClick={() => onBrowseCategory('All')}
            className="text-xs font-medium text-[#1e3a5f] hover:text-[#2563eb] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] rounded px-1.5 py-1"
          >
            <span>All FAQs</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Message Stream */}
        <div
          className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5 clean-scroll"
          role="log"
          aria-live="polite"
        >
          {messages.map((msg, idx) => {
            const isUser = msg.role === 'user';

            if (isUser) {
              return (
                <div
                  key={msg.id}
                  className="flex flex-col items-end animate-message-in"
                >
                  <div className="max-w-[85%] sm:max-w-[72%] bg-[#1e3a5f] text-white px-4 py-3 rounded-2xl rounded-tr-sm text-[15px] leading-relaxed shadow-[0_2px_8px_rgba(30,58,95,0.14)]">
                    {msg.text}
                  </div>
                  <span className="text-[11px] text-slate-400 mt-1.5 pr-1 tabular-nums">
                    You · {formatTime(msg.timestamp)}
                  </span>
                </div>
              );
            }

            const isError = msg.source === 'error';
            const isExpanded = expandedDebugId === msg.id;
            const userQuestionForFeedback =
              msg.source !== 'welcome' && msg.source !== 'error'
                ? findPrecedingUserQuestion(idx)
                : '';

            const sourceLabel =
              msg.source === 'faq'
                ? 'FAQ match'
                : msg.source === 'gemini'
                ? 'Gemini grounded answer'
                : msg.source === 'fallback'
                ? 'No close FAQ match'
                : msg.source === 'error'
                ? 'Server notice'
                : 'Assistant';

            return (
              <div
                key={msg.id}
                className="flex items-start gap-3 animate-message-in"
              >
                <div className="mt-0.5 shrink-0">
                  <BrandAvatar size="sm" />
                </div>

                <div className="min-w-0 flex-1 max-w-[90%] sm:max-w-[80%]">
                  <div
                    className={`px-4 py-3.5 rounded-2xl rounded-tl-sm text-[15px] leading-relaxed ${
                      isError
                        ? 'bg-red-50/90 border border-red-200/80 text-red-900'
                        : 'bg-[#f4f7fb] border border-slate-200/70 text-slate-800'
                    }`}
                  >
                    {isError && (
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-red-700 mb-1.5">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Connection issue</span>
                      </div>
                    )}

                    {msg.matchedFaq && (
                      <p className="text-xs font-semibold text-[#1e3a5f] mb-1.5">
                        {msg.matchedFaq.question}
                      </p>
                    )}

                    <p className="whitespace-pre-wrap">{msg.text}</p>
                  </div>

                  {/* Quiet unboxed metadata line */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-500 mt-1.5 px-1">
                    <span className="font-medium text-slate-600">
                      {sourceLabel}
                    </span>
                    {msg.matchedFaq?.category && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{msg.matchedFaq.category}</span>
                      </>
                    )}
                    {typeof msg.confidence === 'number' &&
                      msg.source !== 'welcome' &&
                      msg.source !== 'error' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[11px]">
                            {formatPercent(msg.confidence)} similarity
                          </span>
                        </>
                      )}
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums text-[11px]">
                      {formatTime(msg.timestamp)}
                    </span>
                  </div>

                  {/* Action row: Speak, Feedback, NLP Match Details */}
                  {msg.source !== 'welcome' && msg.source !== 'error' && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-2 px-1">
                      {ttsSupported && (
                        <button
                          type="button"
                          onClick={() => handleToggleSpeak(msg)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#1e3a5f] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] rounded px-1 py-0.5"
                          aria-label={
                            speakingId === msg.id
                              ? 'Stop reading answer'
                              : 'Read answer aloud'
                          }
                        >
                          {speakingId === msg.id ? (
                            <>
                              <Square className="w-3 h-3 fill-current" />
                              <span>Stop</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5" />
                              <span>Listen</span>
                            </>
                          )}
                        </button>
                      )}

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onFeedback(msg, 'helpful')}
                          aria-label="Mark answer as helpful"
                          className={`inline-flex items-center gap-1 text-xs font-medium px-1.5 py-0.5 rounded transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] ${
                            msg.feedback === 'helpful'
                              ? 'text-emerald-700 bg-emerald-50'
                              : 'text-slate-500 hover:text-emerald-700'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          <span>Helpful</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onFeedback(msg, 'not_helpful')}
                          aria-label="Mark answer as not helpful"
                          className={`inline-flex items-center gap-1 text-xs font-medium px-1.5 py-0.5 rounded transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] ${
                            msg.feedback === 'not_helpful'
                              ? 'text-rose-700 bg-rose-50'
                              : 'text-slate-500 hover:text-rose-700'
                          }`}
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                          <span>Not helpful</span>
                        </button>
                      </div>

                      {msg.nlpDebug && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDebugId(isExpanded ? null : msg.id)
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#1e3a5f] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] rounded px-1 py-0.5"
                        >
                          <span>Match details</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}

                      {msg.feedback && userQuestionForFeedback && (
                        <span className="text-[11px] text-slate-400">
                          Feedback saved
                        </span>
                      )}
                    </div>
                  )}

                  {/* Expandable NLP Preprocessing & TF-IDF Details */}
                  {isExpanded && msg.nlpDebug && (
                    <div className="mt-2.5 p-3.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <span className="font-semibold text-slate-900">
                          NLP Preprocessing &amp; TF-IDF Score
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-600">
                          {msg.nlpDebug.similarityScore.toFixed(3)} / threshold{' '}
                          {msg.nlpDebug.threshold.toFixed(2)} (
                          {msg.nlpDebug.matched ? 'matched' : 'below threshold'})
                        </span>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-x-4 gap-y-2">
                        <div>
                          <div className="text-[11px] text-slate-500 mb-0.5">
                            Cleaned lowercase text
                          </div>
                          <div className="font-mono text-[11px] text-slate-800 break-words">
                            {msg.nlpDebug.cleaned || '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500 mb-0.5">
                            Normalized stems (stop words removed)
                          </div>
                          <div className="font-mono text-[11px] text-slate-800 break-words">
                            {msg.nlpDebug.stems.length > 0
                              ? msg.nlpDebug.stems.join(', ')
                              : '—'}
                          </div>
                        </div>
                      </div>

                      {msg.nlpDebug.topCandidates.length > 0 && (
                        <div className="pt-2 border-t border-slate-100">
                          <div className="text-[11px] text-slate-500 mb-1.5">
                            Top TF-IDF cosine candidates
                          </div>
                          <ul className="space-y-1">
                            {msg.nlpDebug.topCandidates.map((cand) => (
                              <li
                                key={cand.id}
                                className="flex items-center justify-between gap-3 text-[11px]"
                              >
                                <button
                                  type="button"
                                  onClick={() => onSendMessage(cand.question)}
                                  className="text-left text-slate-700 hover:text-[#2563eb] truncate cursor-pointer"
                                >
                                  {cand.question}
                                </button>
                                <span className="font-mono tabular-nums text-slate-500 shrink-0">
                                  {cand.score.toFixed(3)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Related / Follow-up suggestions */}
                  {msg.suggestions && msg.suggestions.length > 0 && (
                    <div className="mt-2.5 px-1">
                      <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                        {msg.source === 'fallback'
                          ? 'Closest questions in the knowledge base:'
                          : 'Related questions:'}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.suggestions.map((sug) => (
                          <button
                            key={sug.id}
                            type="button"
                            onClick={() => onSendMessage(sug.question)}
                            disabled={isSending}
                            className="text-left text-xs text-[#1e3a5f] bg-slate-100/90 hover:bg-[#e8eff8] px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]"
                          >
                            {sug.question}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Typing Indicator */}
          {isSending && (
            <div
              className="flex items-start gap-3 animate-message-in"
              aria-label="FAQ Genius is typing"
            >
              <BrandAvatar size="sm" />
              <div className="bg-[#f4f7fb] border border-slate-200/70 px-4 py-3.5 rounded-2xl rounded-tl-sm inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-slate-500 typing-dot" />
                <span className="w-2 h-2 rounded-full bg-slate-500 typing-dot" />
                <span className="w-2 h-2 rounded-full bg-slate-500 typing-dot" />
              </div>
            </div>
          )}

          <div ref={endOfMessagesRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="px-4 sm:px-5 pt-3 pb-4 border-t border-slate-100 bg-white"
        >
          {voiceNotice && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-1.5 mb-2.5">
              {voiceNotice}
            </p>
          )}

          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center bg-[#f4f7fb] border border-slate-200 rounded-xl px-3 focus-within:border-[#2563eb] focus-within:ring-2 focus-within:ring-[#2563eb]/15 transition-shadow">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about admissions, fees, exams, hostels, library..."
                aria-label="Ask a college FAQ question"
                maxLength={500}
                className="w-full py-3 bg-transparent text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />

              <button
                type="button"
                onClick={handleToggleVoice}
                aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                title={
                  speechSupported
                    ? isListening
                      ? 'Stop listening'
                      : 'Ask with voice'
                    : 'Voice input unavailable in this browser'
                }
                className={`p-2 rounded-lg transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] ${
                  isListening
                    ? 'text-rose-600 bg-rose-50'
                    : speechSupported
                    ? 'text-slate-500 hover:text-[#1e3a5f] hover:bg-slate-200/60'
                    : 'text-slate-300'
                }`}
              >
                {isListening ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
            </div>

            <button
              type="submit"
              disabled={!input.trim() || isSending}
              className="inline-flex items-center justify-center gap-1.5 h-[48px] px-4 sm:px-5 rounded-xl bg-[#1e3a5f] text-white text-sm font-medium hover:bg-[#162d4a] disabled:opacity-45 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5 px-1 text-xs text-slate-500">
            <span>
              {isListening
                ? 'Listening — speak your question clearly...'
                : 'Press Enter to send'}
            </span>

            {geminiConfigured && (
              <label className="inline-flex items-center gap-2 cursor-pointer select-none text-slate-600 hover:text-slate-900">
                <input
                  type="checkbox"
                  checked={useGeminiFallback}
                  onChange={(e) => onToggleGeminiFallback(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-[#1e3a5f]"
                />
                <span>Use Gemini fallback if no FAQ matches</span>
              </label>
            )}
          </div>
        </form>
      </section>

      {/* Right Contextual Rail: Suggested Questions & Office Info */}
      <aside className="flex flex-col gap-5 lg:h-[calc(100vh-112px)] lg:overflow-y-auto clean-scroll pr-0.5">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_8px_30px_rgba(15,23,42,0.03)]">
          <h2 className="text-sm font-semibold text-slate-900">
            Suggested questions
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Select a category or click any question to ask it instantly.
          </p>

          <div className="mt-3.5">
            <label htmlFor="rail-category-select" className="sr-only">
              Filter suggested questions by category
            </label>
            <select
              id="rail-category-select"
              value={selectedRailCategory}
              onChange={(e) => setSelectedRailCategory(e.target.value)}
              className="w-full text-xs font-medium text-slate-700 bg-[#f4f7fb] border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15"
            >
              <option value="All">All categories ({faqs.length})</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-3 divide-y divide-slate-100">
            {suggestedQuestions.map((faq) => (
              <button
                key={faq.id}
                type="button"
                disabled={isSending}
                onClick={() => onSendMessage(faq.question)}
                className="w-full text-left py-2.5 group cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] rounded"
              >
                <div className="text-[13px] font-medium text-slate-800 group-hover:text-[#2563eb] transition-colors leading-snug">
                  {faq.question}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {faq.category}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_8px_30px_rgba(15,23,42,0.03)]">
          <h2 className="text-sm font-semibold text-slate-900">
            Quick topics
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            {categories.slice(0, 8).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => onBrowseCategory(cat)}
                className="text-left text-xs font-medium text-slate-600 hover:text-[#1e3a5f] hover:bg-[#f0f4fa] px-2.5 py-2 rounded-lg transition-colors truncate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]"
              >
                {cat}
              </button>
            ))}
          </div>

          {contactFaq && (
            <div className="mt-4 pt-4 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-800">
                Administration contact
              </div>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {contactFaq.answer}
              </p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
