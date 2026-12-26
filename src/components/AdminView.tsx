import { Lock, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { FaqItem, FeedbackSummary } from '../types';
import {
  createFaq,
  deleteFaq,
  loginAdmin,
  updateFaq,
} from '../lib/api';

interface AdminViewProps {
  faqs: FaqItem[];
  categories: string[];
  feedbackSummary: FeedbackSummary;
  threshold: number;
  onThresholdChange: (next: number) => void;
  adminProtected: boolean;
  adminToken: string | null;
  onAdminToken: (token: string | null) => void;
  showFormSignal: number;
  onRefreshData: () => Promise<void>;
}

interface FormState {
  id: string | null;
  category: string;
  question: string;
  answer: string;
  keywords: string;
}

const EMPTY_FORM: FormState = {
  id: null,
  category: 'Admissions',
  question: '',
  answer: '',
  keywords: '',
};

export function AdminView({
  faqs,
  categories,
  feedbackSummary,
  threshold,
  onThresholdChange,
  adminProtected,
  adminToken,
  onAdminToken,
  showFormSignal,
  onRefreshData,
}: AdminViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [formOpen, setFormOpen] = useState(false);
  const [lastSignal, setLastSignal] = useState(showFormSignal);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  // Sync top-bar "Add FAQ" button click
  if (showFormSignal !== lastSignal) {
    setLastSignal(showFormSignal);
    setForm({
      ...EMPTY_FORM,
      category: categories[0] ?? 'Admissions',
    });
    setFormError(null);
    setFormOpen(true);
  }

  const locked = adminProtected && !adminToken;

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faqs.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [faqs, categoryFilter, search]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setUnlocking(true);
    try {
      const res = await loginAdmin(passcodeInput);
      onAdminToken(res.token);
      setPasscodeInput('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unlock failed.');
    } finally {
      setUnlocking(false);
    }
  };

  const openCreate = () => {
    setForm({
      ...EMPTY_FORM,
      category: categories[0] ?? 'Admissions',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (item: FaqItem) => {
    setForm({
      id: item.id,
      category: item.category,
      question: item.question,
      answer: item.answer,
      keywords: item.keywords.join(', '),
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setStatusMessage(null);

    const payload = {
      category: form.category.trim(),
      question: form.question.trim(),
      answer: form.answer.trim(),
      keywords: form.keywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
    };

    if (!payload.category || !payload.question || !payload.answer) {
      setFormError('Category, question, and answer are all required.');
      return;
    }

    setSaving(true);
    try {
      if (form.id) {
        await updateFaq(form.id, payload, adminToken);
        setStatusMessage(`Updated ${form.id} and rebuilt TF-IDF index.`);
      } else {
        const res = await createFaq(payload, adminToken);
        setStatusMessage(`Added ${res.faq.id} and rebuilt TF-IDF index.`);
      }
      await onRefreshData();
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save FAQ.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setStatusMessage(null);
    try {
      await deleteFaq(id, adminToken);
      setConfirmDeleteId(null);
      setStatusMessage(`Deleted ${id} and rebuilt TF-IDF index.`);
      await onRefreshData();
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Could not delete FAQ.'
      );
    }
  };

  if (locked) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 w-full">
        <form
          onSubmit={handleUnlock}
          className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_8px_30px_rgba(15,23,42,0.04)] space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#edf2f8] text-[#1e3a5f] flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Admin access
              </h1>
              <p className="text-xs text-slate-500">
                Enter the configured admin passcode to edit FAQs.
              </p>
            </div>
          </div>

          <input
            type="password"
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder="Admin passcode"
            className="w-full px-3.5 py-2.5 text-sm bg-[#f4f7fb] border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563eb]"
            required
          />

          {authError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={unlocking}
            className="w-full py-2.5 text-sm font-medium rounded-xl bg-[#1e3a5f] text-white hover:bg-[#162d4a] disabled:opacity-50 cursor-pointer"
          >
            {unlocking ? 'Verifying...' : 'Unlock admin panel'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 w-full space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Manage knowledge base
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Add, edit, or delete entries in{' '}
            <span className="font-mono text-xs text-slate-800">
              data/faqs.json
            </span>
            . The TF-IDF index updates immediately on save.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-xl bg-[#1e3a5f] text-white hover:bg-[#162d4a] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]"
        >
          <Plus className="w-4 h-4" />
          <span>New FAQ entry</span>
        </button>
      </div>

      {/* Summary & Threshold Tuning Row */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_280px] gap-4">
        <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3.5">
          <div className="text-xs text-slate-500">Total FAQs</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
            {faqs.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3.5">
          <div className="text-xs text-slate-500">Categories</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
            {categories.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3.5">
          <div className="text-xs text-slate-500">Helpful ratings</div>
          <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-0.5">
            {feedbackSummary.helpful}
          </div>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3.5">
          <div className="text-xs text-slate-500">Not helpful</div>
          <div className="text-2xl font-bold text-slate-700 tabular-nums mt-0.5">
            {feedbackSummary.notHelpful}
          </div>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3.5 sm:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="threshold-slider" className="text-slate-600 font-medium">
              Similarity threshold
            </label>
            <span className="font-mono tabular-nums text-[#1e3a5f] font-medium">
              {threshold.toFixed(2)}
            </span>
          </div>
          <input
            id="threshold-slider"
            type="range"
            min={0.1}
            max={0.5}
            step={0.02}
            value={threshold}
            onChange={(e) => onThresholdChange(Number(e.target.value))}
            className="w-full mt-2 accent-[#1e3a5f]"
          />
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>Broader (0.10)</span>
            <span>Stricter (0.50)</span>
          </div>
        </div>
      </div>

      {statusMessage && (
        <div className="flex items-center justify-between gap-4 px-4 py-2.5 bg-emerald-50 border border-emerald-200/80 text-emerald-900 rounded-xl text-sm">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-emerald-700 hover:text-emerald-950 p-1 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by ID, question, or answer..."
            className="w-full pl-9 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563eb]"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter FAQs by category"
          className="px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:border-[#2563eb]"
        >
          <option value="All">All categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_8px_30px_rgba(15,23,42,0.03)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 w-24">ID</th>
                <th className="py-3 px-4 w-44">Category</th>
                <th className="py-3 px-4">Question</th>
                <th className="py-3 px-4 w-28 hidden md:table-cell">Updated</th>
                <th className="py-3 px-4 w-36 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredFaqs.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-500 tabular-nums align-top">
                    {item.id}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 align-top">
                    {item.category}
                  </td>
                  <td className="py-3.5 px-4 align-top">
                    <div className="font-medium text-slate-900 leading-snug">
                      {item.question}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 line-clamp-2">
                      {item.answer}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-500 tabular-nums hidden md:table-cell align-top">
                    {item.updatedAt}
                  </td>
                  <td className="py-3.5 px-4 text-right align-top">
                    {confirmDeleteId === item.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 px-2.5 py-1 rounded-lg cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 rounded-lg cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          aria-label={`Edit ${item.id}`}
                          className="p-2 text-slate-500 hover:text-[#1e3a5f] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          aria-label={`Delete ${item.id}`}
                          className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {filteredFaqs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                    No matching FAQ entries found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit FAQ Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="faq-modal-title"
        >
          <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2
                id="faq-modal-title"
                className="text-lg font-bold text-slate-900"
              >
                {form.id ? `Edit ${form.id}` : 'Add new FAQ'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close dialog"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {formError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="faq-category"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Category
                </label>
                <input
                  id="faq-category"
                  list="faq-category-options"
                  value={form.category}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, category: e.target.value }))
                  }
                  placeholder="e.g. Admissions"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#f4f7fb] border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563eb]"
                  required
                />
                <datalist id="faq-category-options">
                  {categories.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="faq-question"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Question
                </label>
                <input
                  id="faq-question"
                  type="text"
                  value={form.question}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, question: e.target.value }))
                  }
                  placeholder="What question might a student ask?"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#f4f7fb] border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563eb]"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="faq-answer"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Answer
                </label>
                <textarea
                  id="faq-answer"
                  rows={4}
                  value={form.answer}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, answer: e.target.value }))
                  }
                  placeholder="Provide the clear, verified college answer."
                  className="w-full px-3.5 py-2.5 text-sm bg-[#f4f7fb] border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563eb] resize-y"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="faq-keywords"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Keywords (comma-separated)
                </label>
                <input
                  id="faq-keywords"
                  type="text"
                  value={form.keywords}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, keywords: e.target.value }))
                  }
                  placeholder="admission, apply, portal, documents"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#f4f7fb] border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563eb]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium bg-[#1e3a5f] text-white rounded-xl hover:bg-[#162d4a] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : form.id ? 'Save changes' : 'Create FAQ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
