# Nyx

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)
![React](https://img.shields.io/badge/React-19-149eca?logo=react)

**Nyx is a hybrid, keyboard-first AI workspace** for chatting, learning, creating, and running code. Use Google Gemini in Cloud Mode or connect to Ollama in Local Mode, with sessions and personal settings stored in your browser.

## At a glance

- **Two AI providers:** Gemini cloud models and discoverable Ollama models.
- **Smarter requests:** complexity-based model routing and an optional local semantic cache.
- **Work and learn:** interactive quizzes, flashcards, a live artifact canvas, and browser code execution.
- **Create and export:** generate code, documents, spreadsheets, presentations, and graphics, individually or as a ZIP project.
- **Keyboard-first workflow:** slash commands, prompt library, action chips, style modifiers, and extensive shortcuts.

## Architecture

Nyx is built with **Next.js App Router**, **React**, **TypeScript**, and **Tailwind CSS**. Its server API routes connect to `@google/genai` for Gemini and optional Tavily web search. Local Mode calls the Ollama HTTP API directly from the browser. The interface uses browser storage for sessions, preferences, memory, and cache; generation and previews run client-side where possible. Python code execution uses a Web Worker and Pyodide WebAssembly.

## AI modes and smart routing

### Cloud Mode — Gemini

- Discovers available Gemini models dynamically from the configured API key.
- Supports model reasoning/thinking options where the selected model allows them.
- Automatically routes lightweight prompts toward fast Flash-Lite/Flash models and more demanding prompts toward stronger models such as Pro, based on prompt signals, attachments, and reasoning settings.
- Optional web search can use Tavily when `TAVILY_API_KEY` is configured.

### Local Mode — Ollama

- Discovers installed local models and tags from the Ollama server.
- Calls Ollama directly from the browser at `http://localhost:11434` by default; set a different base URL in Ollama Settings when your server runs elsewhere.
- Works from a hosted Vercel deployment too: the browser connects to the user's own local Ollama server, not to Vercel.
- Routes simple requests toward smaller models and heavier requests toward larger models when model size or tags make that information available.

For browser access from Nyx on the web—including an HTTPS Vercel deployment—configure Ollama locally to allow browser origins. Browsers may block a request if Ollama is stopped or CORS is not enabled; Brave Shields or Safari privacy settings can also interfere. Allowing all origins broadens which websites can make browser requests to the local Ollama server.

Run the matching one-line command in a terminal:

- **Linux (systemd):** `sudo mkdir -p /etc/systemd/system/ollama.service.d && echo -e "[Service]\nDynamicUser=no\nProtectHome=false\nUser=$USER\nGroup=$USER\nEnvironment=\"OLLAMA_ORIGINS=*\"\nEnvironment=\"OLLAMA_MODELS=$HOME/.ollama/models\"" | sudo tee /etc/systemd/system/ollama.service.d/override.conf && sudo systemctl daemon-reload && sudo systemctl restart ollama` — Configures systemd to allow browser CORS and read models from your user folder (`~/.ollama/models`), then restarts Ollama.
- **Linux (manual / foreground):** `sudo systemctl stop ollama 2>/dev/null; OLLAMA_ORIGINS="*" ollama serve` — Stops any background service on port 11434 first, then starts Ollama directly in your terminal.
- **macOS:** `launchctl setenv OLLAMA_ORIGINS "*"` — Run in Terminal, then quit and reopen the Ollama menu bar app.
- **Windows (PowerShell — permanent):** `setx OLLAMA_ORIGINS "*"; Stop-Process -Name "ollama*" -Force -ErrorAction SilentlyContinue` — Saves the environment variable and stops the running background app. Reopen Ollama from the Start Menu afterward. For a temporary session, run `Stop-Process -Name "ollama*" -Force -ErrorAction SilentlyContinue; $env:OLLAMA_ORIGINS="*"; ollama serve`.

The Ollama Settings dialog includes compact OS tabs with copyable platform-specific commands.

### Zero-quota semantic cache

Nyx can reuse a recent answer without making another model request. The client-side cache stores entries in `localStorage`, compares normalized prompt word and character features with TF-IDF-style weighting and cosine similarity, and shows a cache-hit badge when a close match is found. Entries expire after 24 hours and the cache is capped at 100 entries. It skips requests with attachments, web search, reasoning, or reruns, and keeps provider and custom-instruction context separate.

## Study tools

The interactive Study Deck turns material into a guided **multiple-choice or True/False quiz** and a flip-card deck. Quizzes can include hints and explanations for answer options, evaluate the score, and offer remedial review. Use the keyboard to answer (`A`–`D`), reveal a hint (`H`), flip a card (`Space`), or continue (`Enter`).

## Canvas and code runner

- **Artifact Canvas:** open a resizable split-screen workspace, edit generated code, and preview sandboxed HTML or SVG live.
- **JavaScript runner:** execute code in a Web Worker without blocking the interface.
- **Python runner:** load the Pyodide WebAssembly runtime on demand and execute in a worker.
- Both runners provide `stdout`/`stderr` output and stop execution after a 10-second limit.

## Generate and export

Create files in the browser and download them directly. Supported output includes code files, **PDF**, **DOCX**, **XLSX**, **PPTX**, **SVG**, and **PNG**. Bundle generated project files into a `.zip` archive with JSZip.

## Productivity and context

- **Slash commands (`/`) and prompt library:** discover and reuse custom prompts from the chat input.
- **Action choice chips:** select a suggested next action with `Alt+1`, `Alt+2`, or `Alt+3`.
- **Style modifiers:** quickly ask for a TL;DR, a deeper explanation, or a table.
- **Context compaction:** long conversations are automatically summarized for subsequent model requests while the full conversation remains visible in chat history.
- **Voice Call Mode:** use browser speech recognition and speech synthesis for live conversation, with barge-in interruption.
- **Attachments:** add images, PDFs (with text extraction via `pdf-parse`), and supported text or code files to a prompt.
- **Persistent memory:** save user facts for use across sessions on the same browser.
- **Per-session custom instructions:** tailor a conversation without changing other sessions.
- **Workspace backup and restore:** export or restore workspace data as JSON.
- **Dark and light themes**, plus configurable model and reasoning settings.

Voice recognition depends on browser support and microphone permission. Browser speech features may use services provided by the browser vendor.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt+N` | Create a chat and focus the input |
| `Alt+B` | Toggle the sidebar |
| `Alt+M` | Switch Cloud (Gemini) / Local (Ollama) |
| `Alt+G` | Toggle reasoning for this conversation |
| `Alt+P` | Open or close Model Parameters |
| `Alt+I` | Open or close Custom Instructions |
| `Alt+Y` | Open Persistent Memory |
| `Alt+V` | Open or close Voice Call Mode |
| `Alt+R` | Rename the active chat |
| `Alt+T` | Toggle dark/light theme |
| `Alt+1`–`Alt+3` | Trigger a suggested AI action |
| `Ctrl+/` (`Cmd+/` on macOS) | Open or close the shortcuts guide |

Other useful controls: `/` focuses the chat input, `Enter` sends, `Shift+Enter` inserts a newline, `Alt+↑`/`Alt+↓` switches sessions, `Space` interrupts Voice Call Mode, and `Esc` stops a response or closes the active interface.

## Getting started

### Requirements

- Node.js 20.9 or later and npm.
- A Gemini API key for Cloud Mode.
- Ollama installed and running for Local Mode.
- A modern browser; Voice Call Mode requires speech API support and microphone permission.

### Run it
https://nyx-hybrid-ai.vercel.app/

### Run locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env.local` in the project root:

   ```dotenv
   GEMINI_API_KEY=your_gemini_api_key
   # Optional: enables Tavily-backed web search. DuckDuckGo is used otherwise.
   TAVILY_API_KEY=your_tavily_api_key
   ```

   `TAVILY_API_KEY` is optional; omit it if you do not need Tavily search. You can also provide a Gemini key in Nyx's API Key settings. Never commit `.env.local` or real API keys.

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open [http://localhost:3000](http://localhost:3000).

To use Local Mode, start Ollama, download a model (for example, `ollama pull llama3.2`), configure `OLLAMA_ORIGINS="*"` for browser access, and select the model in Nyx. The browser—not the Next.js server—connects to the configured Ollama URL.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run lint` | Run ESLint |
| `npm run build` | Create a production build |
| `npm run start` | Serve the production build |

## Data and privacy

Sessions, preferences, memory, and semantic-cache entries are stored in the browser's local storage and are not synchronized across browsers. Cloud Mode sends prompts to Google Gemini; Local Mode sends them to the configured Ollama server. Review your browser's speech-recognition privacy behavior before using Voice Call Mode with sensitive content.

---

<p align="center"><strong>Nyx — think, learn, and build in one workspace.</strong></p>
