"""
FAQ Genius – Smart FAQ Chatbot (Python Flask Backend)

Endpoints:
- GET    /api/health       -> Backend health and index status
- GET    /api/faqs         -> Retrieve all FAQs (supports ?category= and ?search=)
- POST   /api/faqs         -> Add a new FAQ and rebuild TF-IDF matrix
- PUT    /api/faqs/<id>    -> Edit an existing FAQ and rebuild TF-IDF matrix
- DELETE /api/faqs/<id>    -> Delete an FAQ and rebuild TF-IDF matrix
- POST   /api/chat         -> Match user question via TF-IDF cosine similarity
- POST   /api/feedback     -> Save helpful / not helpful feedback
- GET    /api/feedback     -> Retrieve feedback summary
"""

from __future__ import annotations

import hmac
import json
import os
import secrets
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS

from nlp_engine import FaqNlpEngine

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
FAQS_PATH = DATA_DIR / "faqs.json"
FEEDBACK_PATH = DATA_DIR / "feedback.json"

STRICT_FALLBACK = (
    "Sorry, I couldn't find a relevant answer. "
    "Please try asking another question or contact the college administration."
)

SIMILARITY_THRESHOLD = float(os.getenv("SIMILARITY_THRESHOLD", "0.18"))
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
ADMIN_PASSCODE = os.getenv("ADMIN_PASSCODE", "").strip()
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000"
    ).split(",")
    if origin.strip()
]

app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": ALLOWED_ORIGINS}})

admin_tokens: set[str] = set()


def load_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def save_json(path: Path, payload: Any) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(".tmp")
    with tmp_path.open("w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2, ensure_ascii=False)
    tmp_path.replace(path)


def gemini_is_configured() -> bool:
    return bool(GEMINI_API_KEY and GEMINI_API_KEY != "MY_GEMINI_API_KEY")


def generate_gemini_fallback(question: str, excerpts: List[Dict[str, Any]]) -> str:
    if not gemini_is_configured():
        return STRICT_FALLBACK
    try:
        from google import genai  # type: ignore

        client = genai.Client(api_key=GEMINI_API_KEY)
        context = "\n\n".join(
            f"[{i + 1}] ({faq['category']}) Q: {faq['question']}\nA: {faq['answer']}"
            for i, faq in enumerate(excerpts)
        ) or "No closely matching FAQ entries were found."

        prompt = (
            "You are FAQ Genius, a College Management System FAQ assistant.\n"
            "Answer strictly using ONLY the FAQ excerpts below. Do NOT invent "
            "dates, fees, contacts, or policies. If the excerpts do not answer "
            f'the question, reply exactly with: "{STRICT_FALLBACK}"\n\n'
            f"User Question: {question}\n\nExcerpts:\n{context}"
        )
        interaction = client.interactions.create(
            model="gemini-helium",
            input=prompt,
            store=False,
        )
        text = getattr(interaction, "output_text", "") or ""
        return text.strip() or STRICT_FALLBACK
    except Exception:
        return STRICT_FALLBACK


def check_admin_auth() -> bool:
    if not ADMIN_PASSCODE:
        return True
    auth_header = request.headers.get("Authorization", "")
    token = auth_header[7:].strip() if auth_header.startswith("Bearer ") else ""
    return bool(token and token in admin_tokens)


def unique_categories(items: List[Dict[str, Any]]) -> List[str]:
    seen: set[str] = set()
    ordered: List[str] = []
    for item in items:
        cat = item.get("category", "")
        if cat and cat not in seen:
            seen.add(cat)
            ordered.append(cat)
    return ordered


def summarize_feedback(entries: List[Dict[str, Any]]) -> Dict[str, Any]:
    helpful = sum(1 for e in entries if e.get("rating") == "helpful")
    not_helpful = sum(1 for e in entries if e.get("rating") == "not_helpful")
    return {
        "total": len(entries),
        "helpful": helpful,
        "notHelpful": not_helpful,
        "recent": list(reversed(entries[-15:])),
    }


faqs_store: List[Dict[str, Any]] = load_json(FAQS_PATH, [])
engine = FaqNlpEngine(faqs_store, threshold=SIMILARITY_THRESHOLD)


@app.get("/api/health")
def health():
    return jsonify(
        {
            "status": "ok",
            "faqCount": len(faqs_store),
            "categories": unique_categories(faqs_store),
            "geminiConfigured": gemini_is_configured(),
            "engine": "flask-nltk-tfidf-cosine",
            "threshold": engine.threshold,
            "adminProtected": bool(ADMIN_PASSCODE),
        }
    )


@app.post("/api/admin/login")
def admin_login():
    if not ADMIN_PASSCODE:
        return jsonify({"ok": True, "token": None, "protected": False})
    data = request.get_json(silent=True) or {}
    passcode = str(data.get("passcode", "")).strip()
    if not passcode or not hmac.compare_digest(passcode, ADMIN_PASSCODE):
        return jsonify({"error": "Invalid admin passcode."}), 401
    token = secrets.token_hex(24)
    admin_tokens.add(token)
    return jsonify({"ok": True, "token": token, "protected": True})


@app.get("/api/faqs")
def get_faqs():
    category = (request.args.get("category") or "").strip()
    search = (request.args.get("search") or "").strip().lower()

    results = faqs_store
    if category and category.lower() != "all":
        results = [f for f in results if f.get("category", "").lower() == category.lower()]
    if search:
        results = [
            f
            for f in results
            if search in f.get("question", "").lower()
            or search in f.get("answer", "").lower()
            or search in f.get("category", "").lower()
            or any(search in k.lower() for k in f.get("keywords", []))
        ]
    return jsonify(
        {
            "faqs": results,
            "categories": unique_categories(faqs_store),
            "total": len(faqs_store),
        }
    )


@app.post("/api/faqs")
def add_faq():
    if not check_admin_auth():
        return jsonify({"error": "Admin passcode verification required."}), 401
    data = request.get_json(silent=True) or {}
    category = str(data.get("category", "")).strip()[:80]
    question = str(data.get("question", "")).strip()[:300]
    answer = str(data.get("answer", "")).strip()[:2000]
    raw_keywords = data.get("keywords", [])
    if isinstance(raw_keywords, str):
        keywords = [k.strip().lower()[:40] for k in raw_keywords.split(",") if k.strip()][:20]
    elif isinstance(raw_keywords, list):
        keywords = [str(k).strip().lower()[:40] for k in raw_keywords if str(k).strip()][:20]
    else:
        keywords = []

    if not category or not question or not answer:
        return jsonify({"error": "Category, question, and answer are required."}), 400

    next_num = 1
    for item in faqs_store:
        parts = str(item.get("id", "")).split("-")
        if len(parts) == 2 and parts[1].isdigit():
            next_num = max(next_num, int(parts[1]) + 1)

    new_faq = {
        "id": f"faq-{next_num:03d}",
        "category": category,
        "question": question,
        "answer": answer,
        "keywords": keywords,
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
    }
    faqs_store.append(new_faq)
    save_json(FAQS_PATH, faqs_store)
    engine.rebuild(faqs_store)
    return jsonify({"faq": new_faq, "total": len(faqs_store)}), 201


@app.put("/api/faqs/<faq_id>")
def update_faq(faq_id: str):
    if not check_admin_auth():
        return jsonify({"error": "Admin passcode verification required."}), 401
    target = next((f for f in faqs_store if f.get("id") == faq_id), None)
    if target is None:
        return jsonify({"error": "FAQ item not found."}), 404

    data = request.get_json(silent=True) or {}
    category = str(data.get("category", "")).strip()[:80]
    question = str(data.get("question", "")).strip()[:300]
    answer = str(data.get("answer", "")).strip()[:2000]
    raw_keywords = data.get("keywords", [])
    if isinstance(raw_keywords, str):
        keywords = [k.strip().lower()[:40] for k in raw_keywords.split(",") if k.strip()][:20]
    elif isinstance(raw_keywords, list):
        keywords = [str(k).strip().lower()[:40] for k in raw_keywords if str(k).strip()][:20]
    else:
        keywords = []

    if not category or not question or not answer:
        return jsonify({"error": "Category, question, and answer are required."}), 400

    target.update(
        {
            "category": category,
            "question": question,
            "answer": answer,
            "keywords": keywords,
            "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        }
    )
    save_json(FAQS_PATH, faqs_store)
    engine.rebuild(faqs_store)
    return jsonify({"faq": target})


@app.delete("/api/faqs/<faq_id>")
def delete_faq(faq_id: str):
    if not check_admin_auth():
        return jsonify({"error": "Admin passcode verification required."}), 401
    global faqs_store
    before = len(faqs_store)
    faqs_store = [f for f in faqs_store if f.get("id") != faq_id]
    if len(faqs_store) == before:
        return jsonify({"error": "FAQ item not found."}), 404
    save_json(FAQS_PATH, faqs_store)
    engine.rebuild(faqs_store)
    return jsonify({"deleted": faq_id, "total": len(faqs_store)})


@app.post("/api/chat")
def chat():
    data = request.get_json(silent=True) or {}
    question = str(data.get("question", "")).strip()[:500]
    use_gemini = bool(data.get("useGeminiFallback", False))
    threshold_override = data.get("threshold")

    if not question:
        return jsonify({"error": "Please enter a question before sending."}), 400

    result = engine.match(
        question,
        threshold_override=float(threshold_override)
        if isinstance(threshold_override, (int, float))
        else None,
    )
    message_id = f"msg-{secrets.token_hex(6)}"

    if result["matched"] and result["bestMatch"] is not None:
        suggestions = [
            {
                "id": c["faq"]["id"],
                "question": c["faq"]["question"],
                "category": c["faq"]["category"],
                "score": c["score"],
            }
            for c in result["topCandidates"][1:]
            if c["score"] >= 0.08
        ]
        return jsonify(
            {
                "messageId": message_id,
                "answer": result["bestMatch"]["answer"],
                "source": "faq",
                "confidence": result["similarityScore"],
                "matchedFaq": result["bestMatch"],
                "suggestions": suggestions,
                "nlpDebug": result["nlpDebug"],
            }
        )

    suggestions = [
        {
            "id": c["faq"]["id"],
            "question": c["faq"]["question"],
            "category": c["faq"]["category"],
            "score": c["score"],
        }
        for c in result["topCandidates"]
        if c["score"] >= 0.06
    ]

    if use_gemini and gemini_is_configured():
        excerpts = [c["faq"] for c in result["topCandidates"] if c["score"] > 0.04]
        ai_text = generate_gemini_fallback(question, excerpts)
        source = "gemini" if ai_text != STRICT_FALLBACK else "fallback"
        return jsonify(
            {
                "messageId": message_id,
                "answer": ai_text,
                "source": source,
                "confidence": result["similarityScore"],
                "matchedFaq": None,
                "suggestions": suggestions,
                "nlpDebug": result["nlpDebug"],
            }
        )

    return jsonify(
        {
            "messageId": message_id,
            "answer": STRICT_FALLBACK,
            "source": "fallback",
            "confidence": result["similarityScore"],
            "matchedFaq": None,
            "suggestions": suggestions,
            "nlpDebug": result["nlpDebug"],
        }
    )


@app.post("/api/feedback")
def save_feedback():
    data = request.get_json(silent=True) or {}
    message_id = str(data.get("messageId", "")).strip()[:80]
    rating = data.get("rating")
    if not message_id or rating not in ("helpful", "not_helpful"):
        return (
            jsonify(
                {"error": 'Valid messageId and rating ("helpful" or "not_helpful") required.'}
            ),
            400,
        )

    entries: List[Dict[str, Any]] = load_json(FEEDBACK_PATH, [])
    entries.append(
        {
            "messageId": message_id,
            "question": str(data.get("question", "")).strip()[:500],
            "faqId": data.get("faqId"),
            "rating": rating,
            "comment": str(data.get("comment", "")).strip()[:400] or None,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )
    entries = entries[-500:]
    save_json(FEEDBACK_PATH, entries)
    return jsonify({"ok": True, "summary": summarize_feedback(entries)}), 201


@app.get("/api/feedback")
def get_feedback():
    entries: List[Dict[str, Any]] = load_json(FEEDBACK_PATH, [])
    return jsonify(summarize_feedback(entries))


if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=os.getenv("FLASK_DEBUG") == "1")
