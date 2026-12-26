import { ChevronDown, ChevronUp, MessageSquare, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { FaqItem } from '../types';

interface BrowseViewProps {
  faqs: FaqItem[];
  categories: string[];
  initialCategory: string;
  onCategoryChange: (cat: string) => void;
  onAskQuestion: (question: string) => void;
}

export function BrowseView({
  faqs,
  categories,
  initialCategory,
  onCategoryChange,
  onAskQuestion,
}: BrowseViewProps) {
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(
    faqs[0]?.id ?? null
  );

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faqs.filter((item) => {
      const matchesCat =
        initialCategory === 'All' || item.category === initialCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [faqs, initialCategory, search]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 w-full">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Knowledge base
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Browse all{' '}
            <span className="tabular-nums font-medium text-slate-900">
              {faqs.length}
            </span>{' '}
            college FAQs across{' '}
            <span className="tabular-nums font-medium text-slate-900">
              {categories.length}
            </span>{' '}
            departments and services.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search questions or keywords..."
            aria-label="Search FAQs"
            className="w-full pl-9 pr-9 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Buttons */}
      <div
        role="tablist"
        aria-label="FAQ categories"
        className="flex flex-wrap items-center gap-1.5 mb-6"
      >
        {['All', ...categories].map((cat) => {
          const active = initialCategory === cat;
          const count =
            cat === 'All'
              ? faqs.length
              : faqs.filter((f) => f.category === cat).length;
          return (
            <button
              key={cat}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => onCategoryChange(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] ${
                active
                  ? 'bg-[#1e3a5f] text-white'
                  : 'bg-white text-slate-600 border border-slate-200/80 hover:text-slate-900 hover:border-slate-300'
              }`}
            >
              {cat} <span className="tabular-nums opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Expandable FAQ List */}
      <div className="bg-white border border-slate-200/90 rounded-2xl divide-y divide-slate-100 shadow-[0_8px_30px_rgba(15,23,42,0.03)] overflow-hidden">
        {filteredFaqs.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">
              No FAQs matched your filter.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Try a different keyword or reset the category filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                onCategoryChange('All');
              }}
              className="mt-4 px-4 py-2 text-xs font-medium rounded-lg bg-[#1e3a5f] text-white hover:bg-[#162d4a] transition-colors cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          filteredFaqs.map((faq) => {
            const open = expandedId === faq.id;
            return (
              <div key={faq.id} className="transition-colors hover:bg-slate-50/60">
                <button
                  type="button"
                  onClick={() => setExpandedId(open ? null : faq.id)}
                  aria-expanded={open}
                  className="w-full px-5 py-4 flex items-start justify-between gap-4 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563eb]"
                >
                  <div className="min-w-0">
                    <div className="text-[12px] text-slate-500 mb-1">
                      <span>{faq.category}</span>
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      <span className="tabular-nums font-mono text-[11px]">
                        {faq.id}
                      </span>
                    </div>
                    <h2 className="text-[15px] font-semibold text-slate-900 leading-snug">
                      {faq.question}
                    </h2>
                  </div>

                  <span className="text-slate-400 shrink-0 mt-1">
                    {open ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {open && (
                  <div className="px-5 pb-5 pt-0 space-y-3">
                    <p className="text-[14px] leading-relaxed text-slate-700 max-w-3xl">
                      {faq.answer}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="text-xs text-slate-400">
                        Keywords:{' '}
                        <span className="text-slate-600">
                          {faq.keywords.length > 0
                            ? faq.keywords.join(', ')
                            : 'None'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onAskQuestion(faq.question)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1e3a5f] hover:text-[#2563eb] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] rounded px-2 py-1"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Ask in chat</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
