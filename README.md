# FAQ Genius – Smart FAQ Chatbot

A modern, full-stack College Management System FAQ Chatbot built with **React + Tailwind CSS**, real **NLP text preprocessing**, **TF-IDF vectorization**, and **cosine similarity matching** over a structured JSON knowledge base (`data/faqs.json`).

This repository includes **two compatible backends** that share the exact same `data/faqs.json` dataset and REST API contract:

- **Live Integrated Server (`server.ts` + `server/nlp.ts`)** — Express + TypeScript NLP engine that serves the React frontend and `/api/*` routes together on port `3000`.
- **Standalone Python Flask Backend (`backend/app.py` + `backend/nlp_engine.py`)** — Flask + NLTK + scikit-learn implementation for running the API independently in Python.

---

## Key Features

- **Real NLP Pipeline**: Lowercase conversion, punctuation cleanup, tokenization, stop-word removal, domain synonym normalization, stemming, bigram extraction, TF-IDF vectorization, and cosine similarity scoring.
- **Similarity Threshold Protection**: Configurable threshold (default `0.18`). Unmatched queries return the safe fallback message instead of unrelated answers.
- **36 Preloaded College FAQs**: Covering Admissions, Courses & Departments, Fee Structure, Examinations, Academic Calendar, Attendance, Hostel Facilities, Library, Transportation, Scholarships, Placements, and Contact Information.
- **Match Transparency**: Expand any bot response to inspect cleaned text, tokens, stems, similarity score, and top competing candidates.
- **Optional Gemini API Fallback**: Server-side fallback grounded strictly in retrieved FAQ excerpts when `GEMINI_API_KEY` is configured.
- **Voice Input & Text-to-Speech**: Browser speech recognition (where supported) and audio playback for chatbot answers.
- **Browse FAQs & Admin Manager**: Filterable FAQ browser plus full add/edit/delete administration that writes directly to `data/faqs.json` and rebuilds the TF-IDF index immediately.
- **Feedback Tracking**: Helpful / Not Helpful buttons persisted to `data/feedback.json`.

---

## Project Structure

```text
├── data/
│   └── faqs.json             # Structured College FAQ dataset (36 FAQs)
├── backend/
│   ├── app.py                # Standalone Python Flask API
│   ├── nlp_engine.py         # NLTK + scikit-learn TF-IDF cosine similarity engine
│   └── requirements.txt      # Python dependencies
├── server/
│   ├── nlp.ts                # TypeScript NLP + TF-IDF cosine similarity engine
│   ├── store.ts              # Atomic JSON persistence for FAQs & feedback
│   └── gemini.ts             # Optional server-side Gemini fallback
├── server.ts                 # Integrated Express + Vite server (port 3000)
├── src/                      # React frontend components & styles
├── .env.example              # Environment variable template
├── package.json              # Node.js dependencies and scripts
└── README.md
```

---

## 1. How to Install Dependencies

### Frontend & Integrated Node Server
```bash
npm install
```

### Standalone Python Flask Backend (Optional)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate      # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

### Environment Variables (Optional)
Copy `.env.example` to `.env` if you want to enable optional Gemini API fallback or an admin passcode:
```bash
cp .env.example .env
```

---

## 2. How to Start the Flask Backend

From the `backend/` directory (with your virtual environment active):

```bash
python app.py
```

By default, Flask starts on `http://localhost:5000`. Verify it is running by opening:

```text
http://localhost:5000/api/health
```

---

## 3. How to Start the React Frontend

### Option A: All-in-One Live Server (Recommended)
Run the React app and integrated `/api/*` NLP backend together on port `3000`:

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### Option B: Build for Production
```bash
npm run build
npm start
```

### API Endpoints
- `GET /api/health` — Backend status, FAQ count, categories, and threshold
- `GET /api/faqs` — List all FAQs (supports `?category=` and `?search=`)
- `POST /api/faqs` — Add a new FAQ and rebuild the TF-IDF index
- `PUT /api/faqs/:id` — Edit an existing FAQ and rebuild the TF-IDF index
- `DELETE /api/faqs/:id` — Delete an FAQ and rebuild the TF-IDF index
- `POST /api/chat` — Match a user question using TF-IDF + cosine similarity
- `POST /api/feedback` — Save Helpful / Not Helpful feedback
- `GET /api/feedback` — View feedback totals and recent entries

---

## 4. How to Test the Chatbot

Try asking these sample questions:

- **Direct match:** `"How do I apply for college admission?"`
- **Paraphrased match:** `"What is the minimum attendance needed for exams?"`
- **Synonym match:** `"Are dorm rooms available on campus?"` (maps `dorm` → `hostel`)
- **Partial query:** `"library closing hours"` or `"scholarship renewal cgpa"`
- **Out-of-scope query:** `"What is the weather on Mars tomorrow?"` (returns the safe fallback message below the similarity threshold)

Click **View match details** beneath any bot answer to inspect how the query was lowercased, tokenized, stop-word filtered, stemmed, and scored.

---

## 5. How to Add New FAQs

### Method 1: Using the Admin Interface
1. Click **Admin** in the top navigation bar.
2. Click **Add FAQ**.
3. Enter the **Category**, **Question**, **Answer**, and comma-separated **Keywords**.
4. Save—the server updates `data/faqs.json` and rebuilds the TF-IDF matrix immediately.

### Method 2: Editing `data/faqs.json` Directly
Append a JSON object to `data/faqs.json`:

```json
{
  "id": "faq-037",
  "category": "Hostel Facilities",
  "question": "Is laundry service included in the hostel fee?",
  "answer": "Self-service washing machines are available on every floor at no extra cost.",
  "keywords": ["laundry", "washing", "hostel", "clothes"],
  "updatedAt": "2026-12-26"
}
```

Restart the backend server so the new FAQ is indexed into the TF-IDF vectorizer.
