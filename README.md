# Nyx

Nyx is a hybrid AI chat app for Google Gemini and locally hosted Ollama models. It includes streaming chat, per-conversation settings, persistent user memory, and browser-based voice calls.

## Features

- **Cloud and local models:** switch between Gemini and Ollama, then choose an available model.
- **Per-conversation configuration:** custom instructions, instruction lock, model parameters, and reasoning mode are stored independently for each chat. Optional defaults seed new chats without changing existing ones.
- **Model parameters:** tune temperature, top-p, output token limit, and conversation context window.
- **Reasoning mode:** toggle model reasoning per conversation. Ollama can stream its thinking output into a collapsible **Thinking Process** panel; Gemini receives a thinking budget when the selected model supports it.
- **Persistent memory:** save, edit, and manage user facts that Nyx can use across chats.
- **Voice Call Mode:** browser speech recognition and speech synthesis, live captions, sentence-by-sentence playback, voice and rate controls, and interruption support.
- **Attachments:** attach up to three images, PDFs, or supported text/code files, up to 5 MB each.
- **Markdown, themes, and shortcuts:** rendered Markdown and code blocks, dark/light themes, and keyboard shortcuts.

## Requirements

- Node.js 20.9 or later and npm.
- A Gemini API key for Cloud mode.
- Ollama installed and running for Local mode.
- A modern browser. Voice calls require microphone permission and Web Speech API support; a Chromium-based browser is recommended.

## Getting started

Install dependencies:

```bash
npm ci
```

Optionally configure a server-side Gemini key:

```bash
cp .env.example .env.local
```

Then replace `your_api_key_here` in `.env.local` with a key from [Google AI Studio](https://aistudio.google.com/apikey). Alternatively, enter a key in Nyx’s **API Key** settings. The UI-supplied key is saved in this browser’s local storage; `.env.local` is read by the server and must never be committed.

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Configure Ollama

Start Ollama and install at least one model, for example:

```bash
ollama pull llama3.2
```

Select **Local (Ollama)** in Nyx and choose an installed model. By default, Nyx connects to `http://localhost:11434`; change the base URL in **Ollama Settings** if your Ollama server is hosted elsewhere. The Next.js server must be able to reach that URL. Reasoning mode requires an Ollama model that supports the `think` option.

### Configure Gemini

Select **Cloud (Gemini)** and choose a model. Gemini requests require a valid API key, supplied through `.env.local` or Nyx’s **API Key** settings.

## Settings and saved data

Nyx stores chat sessions, theme preference, model defaults, and persistent memory in the browser’s local storage for the current site. Chats and per-session settings are not synchronized between browsers.

Messages sent in Cloud mode are sent to Google Gemini. Local mode sends messages to the configured Ollama server. Browser speech recognition is provided by the browser and may use browser-vendor services; review your browser’s privacy behavior before using Voice Call Mode with sensitive content.

The global custom-instruction, model-parameter, and reasoning defaults are templates for **new chats only**. Existing conversations keep their own settings. Persistent memory is stored locally but is included in requests when memory is enabled.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `/` or `Ctrl+K` / `Cmd+K` | Focus the chat input |
| `Enter` | Send a message |
| `Shift+Enter` | Insert a line break |
| `Alt+N` or `Ctrl+Shift+O` / `Cmd+Shift+O` | Create a chat |
| `Alt+↑` / `Alt+↓` | Switch conversations |
| `Alt+M` | Switch Gemini / Ollama |
| `Alt+G` | Toggle reasoning for this conversation |
| `Alt+I` | Open Custom Instruction |
| `Alt+P` | Open Model Parameters |
| `Alt+T` | Toggle dark/light theme |
| `Alt+Y` | Open Persistent Memory |
| `Alt+V` | Open or end Voice Call Mode |
| `Space` | Interrupt Nyx during a voice call |
| `Esc` | Stop a response, end a voice call, close a modal, or blur the input |
| `Shift+?` or `Ctrl+/` / `Cmd+/` | Open the shortcuts guide |

## Development

Available scripts:

```bash
npm run dev      # Start the development server
npm run lint     # Run ESLint
npm run build    # Create a production build
npm run start    # Serve the production build
```

## License

No license is currently specified. Contact the repository owner before redistributing this project.
