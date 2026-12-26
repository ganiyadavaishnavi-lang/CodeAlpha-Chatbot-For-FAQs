import { Plus, RotateCcw, MessageSquare } from 'lucide-react';
import { useState } from 'react';

export type AppView = 'chat' | 'browse' | 'admin';

const EMBLEM_SRC = '/src/assets/images/faq_genius_emblem_1798275325922.jpg';

interface HeaderProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  onPrimaryAction: () => void;
  canClearChat: boolean;
}

export function BrandAvatar({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const [imgFailed, setImgFailed] = useState(false);
  const dim = size === 'md' ? 'w-10 h-10 rounded-xl' : 'w-8 h-8 rounded-lg';

  if (imgFailed) {
    return (
      <div
        className={`${dim} bg-[#1e3a5f] text-white flex items-center justify-center shrink-0`}
        aria-hidden="true"
      >
        <MessageSquare className={size === 'md' ? 'w-5 h-5' : 'w-4 h-4'} />
      </div>
    );
  }

  return (
    <img
      src={EMBLEM_SRC}
      alt="FAQ Genius emblem"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${dim} object-cover shrink-0 border border-slate-200/80 bg-[#f4f7fb]`}
    />
  );
}

export function Header({
  activeView,
  onSelectView,
  onPrimaryAction,
  canClearChat,
}: HeaderProps) {
  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'chat', label: 'Chat' },
    { id: 'browse', label: 'Browse FAQs' },
    { id: 'admin', label: 'Admin' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand title (single line) */}
        <button
          type="button"
          onClick={() => onSelectView('chat')}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] rounded-lg pr-1"
        >
          <BrandAvatar size="sm" />
          <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-slate-900">
            FAQ Genius
          </span>
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-1 sm:gap-6"
        >
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative px-2.5 sm:px-1 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] rounded-md ${
                  active
                    ? 'text-[#1e3a5f]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-1 right-1 bottom-0.5 h-0.5 bg-[#2563eb] rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single contextual primary action */}
        <div className="flex items-center shrink-0">
          {activeView === 'chat' && (
            <button
              type="button"
              onClick={onPrimaryAction}
              disabled={!canClearChat}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Clear chat</span>
              <span className="sm:hidden">Clear</span>
            </button>
          )}
          {activeView === 'browse' && (
            <button
              type="button"
              onClick={onPrimaryAction}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg bg-[#1e3a5f] text-white hover:bg-[#162d4a] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Ask chatbot</span>
            </button>
          )}
          {activeView === 'admin' && (
            <button
              type="button"
              onClick={onPrimaryAction}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg bg-[#1e3a5f] text-white hover:bg-[#162d4a] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add FAQ</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
