"""
NLP preprocessing and TF-IDF cosine similarity engine for FAQ Genius (Python Flask backend).

Pipeline:
1. Lowercase conversion
2. Punctuation & symbol cleanup
3. Tokenization (NLTK word_tokenize with safe regex fallback)
4. Stop-word removal (NLTK English stopwords with built-in fallback)
5. Stemming / normalization (PorterStemmer)
6. TF-IDF vectorization (scikit-learn TfidfVectorizer with unigrams + bigrams)
7. Cosine similarity scoring against weighted FAQ representations
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

import nltk
from nltk.corpus import stopwords
from nltk.stem import PorterStemmer
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

FALLBACK_STOPWORDS = {
    "a", "an", "the", "and", "or", "but", "if", "while", "with", "about",
    "to", "from", "in", "out", "on", "off", "over", "under", "again", "then",
    "here", "there", "all", "any", "both", "each", "few", "more", "most",
    "other", "some", "such", "no", "nor", "only", "own", "same", "so", "than",
    "too", "very", "can", "will", "just", "should", "now", "i", "me", "my",
    "we", "our", "you", "your", "he", "him", "his", "she", "her", "it", "its",
    "they", "them", "their", "what", "which", "who", "this", "that", "these",
    "those", "am", "is", "are", "was", "were", "be", "been", "being", "have",
    "has", "had", "do", "does", "did", "of", "at", "by", "for", "as", "please",
    "tell", "know", "want", "need", "get", "give", "hi", "hello",
}

SYNONYM_MAP = {
    "uni": "college",
    "university": "college",
    "dorm": "hostel",
    "dorms": "hostel",
    "dormitory": "hostel",
    "tuition": "fee",
    "fees": "fee",
    "cost": "fee",
    "exams": "exam",
    "examination": "exam",
    "examinations": "exam",
    "midterm": "exam",
    "finals": "exam",
    "buses": "bus",
    "shuttle": "bus",
    "transport": "transportation",
    "scholarships": "scholarship",
    "placements": "placement",
    "companies": "recruiters",
    "jobs": "placement",
    "courses": "course",
    "programs": "course",
    "timings": "hours",
    "timing": "hours",
    "phone": "contact",
    "email": "contact",
    "ebooks": "ebook",
    "ug": "undergraduate",
    "pg": "postgraduate",
}


def _load_stopwords() -> set[str]:
    try:
        nltk.data.find("corpora/stopwords")
    except LookupError:
        try:
            nltk.download("stopwords", quiet=True)
        except Exception:
            return FALLBACK_STOPWORDS
    try:
        return set(stopwords.words("english")) | {"please", "tell", "know", "hi", "hello"}
    except Exception:
        return FALLBACK_STOPWORDS


class FaqNlpEngine:
    """Indexes FAQ records with TF-IDF and answers queries using cosine similarity."""

    def __init__(self, faqs: List[Dict[str, Any]], threshold: float = 0.18) -> None:
        self.stemmer = PorterStemmer()
        self.stop_words = _load_stopwords()
        self.threshold = threshold
        self.faqs: List[Dict[str, Any]] = []
        self.vectorizer: Optional[TfidfVectorizer] = None
        self.matrix = None
        self.rebuild(faqs)

    def preprocess(self, text: str) -> Dict[str, Any]:
        original = (text or "").strip()
        cleaned = original.lower()
        cleaned = cleaned.replace("e-book", "ebook").replace("wi-fi", "wifi")
        cleaned = re.sub(r"[^a-z0-9\s]", " ", cleaned)
        cleaned = re.sub(r"\s+", " ", cleaned).strip()

        tokens = cleaned.split() if cleaned else []
        filtered_tokens = [
            tok for tok in tokens if len(tok) > 1 and tok not in self.stop_words
        ]
        stems = [
            self.stemmer.stem(SYNONYM_MAP.get(tok, tok)) for tok in filtered_tokens
        ]
        return {
            "original": original,
            "cleaned": cleaned,
            "tokens": tokens,
            "filteredTokens": filtered_tokens,
            "stems": stems,
            "normalizedText": " ".join(stems),
        }

    def _build_document(self, faq: Dict[str, Any]) -> str:
        question = faq.get("question", "")
        keywords = " ".join(faq.get("keywords", []))
        category = faq.get("category", "")
        answer = faq.get("answer", "")
        # Boost question & keywords relative to body answer text
        weighted_text = f"{question} {question} {question} {keywords} {keywords} {category} {answer}"
        return self.preprocess(weighted_text)["normalizedText"]

    def rebuild(self, faqs: List[Dict[str, Any]]) -> None:
        self.faqs = list(faqs)
        if not self.faqs:
            self.vectorizer = None
            self.matrix = None
            return

        corpus = [self._build_document(faq) for faq in self.faqs]
        self.vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)
        self.matrix = self.vectorizer.fit_transform(corpus)

    def match(self, query: str, threshold_override: Optional[float] = None) -> Dict[str, Any]:
        threshold = (
            max(0.05, min(0.85, float(threshold_override)))
            if threshold_override is not None
            else self.threshold
        )
        prep = self.preprocess(query)

        if not self.faqs or self.vectorizer is None or self.matrix is None or not prep["normalizedText"]:
            return {
                "matched": False,
                "bestMatch": None,
                "similarityScore": 0.0,
                "topCandidates": [],
                "nlpDebug": {
                    **prep,
                    "threshold": threshold,
                    "matched": False,
                    "similarityScore": 0.0,
                    "topCandidates": [],
                },
            }

        query_vec = self.vectorizer.transform([prep["normalizedText"]])
        scores = cosine_similarity(query_vec, self.matrix).flatten()
        ranked_indices = scores.argsort()[::-1][:3]

        top_candidates = [
            {
                "faq": self.faqs[int(idx)],
                "score": round(float(scores[int(idx)]), 4),
            }
            for idx in ranked_indices
        ]

        best = top_candidates[0] if top_candidates else None
        best_score = best["score"] if best else 0.0
        matched = best is not None and best_score >= threshold

        return {
            "matched": matched,
            "bestMatch": best["faq"] if matched else None,
            "similarityScore": best_score,
            "topCandidates": top_candidates,
            "nlpDebug": {
                "original": prep["original"],
                "cleaned": prep["cleaned"],
                "tokens": prep["tokens"],
                "filteredTokens": prep["filteredTokens"],
                "stems": prep["stems"],
                "threshold": threshold,
                "matched": matched,
                "similarityScore": best_score,
                "topCandidates": [
                    {
                        "id": c["faq"]["id"],
                        "question": c["faq"]["question"],
                        "category": c["faq"]["category"],
                        "score": c["score"],
                    }
                    for c in top_candidates
                ],
            },
        }
