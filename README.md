# Atelier — Real-Time AI Voice & Text Tutor

A calm, ChatGPT Live–style AI tutor built with **Next.js 16**, **React 19**, **TypeScript**, and **Tailwind CSS v4**. Styled in a **Warm Obsidian & Champagne** editorial palette with zero neon clutter.

## Key Features

- **Chat-First Minimal Workspace** — Lands directly on a clean New Chat screen with no top-bar mode, topic, or level dropdowns. The tutor automatically adapts to your topic and level from context.
- **Collapsible History Sidebar** — Chronological session history (`Today`, `Yesterday`, `Earlier`) with auto-generated titles, delete controls, mastery score badges, and automatic `localStorage` persistence.
- **Unified Bottom Composer** — Auto-expanding multi-line input, Champagne send button, **Direct | Socratic** pill toggle, and a Gemini Live–style **4-bar vertical waveform** Live Voice trigger.
- **Live Voice Mode & Real-Time Background Transcript** — Continuous speech recognition streams every spoken question and formatted AI reply (markdown, bullet points, code blocks) into the live scrollable transcript behind the animated Voice Orb, with a **Dim / Show Transcript** toggle.
- **Real-Time Barge-In Interruption** — Speaking while the tutor talks (or tapping the orb / Interrupt button / pressing `Esc`) immediately cancels TTS playback (`window.speechSynthesis.cancel()`), aborts the active LLM stream (`AbortController.abort()`), and listens seamlessly for your new question.
- **Floating Always-On-Top Voice Ball** — Uses the browser's **Document Picture-in-Picture API** (`window.documentPictureInPicture.requestWindow`) to pop the Voice Orb into an always-on-top window with Mute, Interrupt, Pop Back In, and End controls. Gracefully falls back to a draggable in-app floating ball when PiP is unsupported.
- **5-Question Mastery Check** — Generates 4 multiple-choice questions + 1 short *"explain in your own words"* question from the current chat topic (auto-suggested after 4+ messages). Grades immediately with explanations, lists weak concepts for one-click review, and saves the score badge on the chat session in the sidebar.
- **Socratic Mode, Teach It Back & Explain Differently Chips** — Toggle between **Direct** and **Socratic** ("Guide Me") tutoring styles; use **Simpler analogy**, **Real-world example**, **Quick summary**, and **Teach it back** (text or voice) under any explanation.
- **Dual LLM Support** — Runs locally with **Ollama** during development and switches to **Google Gemini** (`gemini-3.8-flash` for text, `models/gemini-4-live` ephemeral tokens for Live API) in production. All API keys stay strictly server-side.

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Styling:** Tailwind CSS v4 (`@tailwindcss/turbopack`), Newsreader + Inter typography
- **Validation & Icons:** Zod, Lucide React, Class Variance Authority
- **AI Providers:** Google Gemini API (cloud/production), Ollama (local dev)
- **Browser APIs:** Web Speech API, SpeechSynthesis, Web Audio API, Document Picture-in-Picture

## Local Development

```bash
npm install
cp .env.example .env.local
```

### Option A: Local Ollama (Free, Offline)
```env
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2:1b
```
Make sure Ollama is running (`ollama serve`) and the model is pulled (`ollama pull llama3.2:1b`).

### Option B: Google Gemini (Recommended for quality & cloud)
```env
AI_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_LIVE_KEY=
GEMINI_TEXT_MODEL=gemini-3.8-flash
GEMINI_LIVE_MODEL=models/gemini-4-live
```

Start the dev server:
```bash
npm run dev
```

## Deployment (Vercel)

1. Import this repository into Vercel.
2. Add `GEMINI_API_KEY` (and optionally `GEMINI_LIVE_KEY`, `GEMINI_TEXT_MODEL`, `GEMINI_LIVE_MODEL`) under **Project Settings → Environment Variables**.
3. Deploy — production builds always use Google Gemini and never reference local Ollama.

## Browser Notes

- **Document Picture-in-Picture** and **Web Speech Recognition** are supported best in Chromium-based browsers (Chrome, Edge). Other browsers automatically fall back to a draggable in-app floating voice ball while keeping full text chat intact.
