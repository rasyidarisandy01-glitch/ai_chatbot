export type ProviderMode = 'gemini' | 'ollama';

export type ModelId = string;

export interface ModelOption {
  id: string;
  displayName: string;
  description: string;
  size?: number;
  parameterSize?: string;
  quantizationLevel?: string;
  family?: string;
  families?: string[];
}

export type AttachmentKind = 'image' | 'pdf' | 'text';

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  /** Base64 data URL (stripped before localStorage persistence) */
  data?: string;
  /** Preview URL for images in active memory (stripped before localStorage persistence) */
  previewUrl?: string;
  /** Decoded text content for text/code files */
  textContent?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  attachments?: ChatAttachment[];
  sources?: GroundingSource[];
  createdAt: number;
  isError?: boolean;
  isCached?: boolean;
  similarityScore?: number;
  modelId?: string;
  modelComplexity?: 'light' | 'heavy';
  actions?: string[];
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface WebSearchResult extends GroundingSource {
  snippet: string;
}

/** Generation settings shared by Cloud (Gemini) and Local (Ollama). */
export interface ModelParameters {
  /** Sampling temperature. `0.0`–`2.0`. */
  temperature: number;
  /** Nucleus sampling cutoff. `0.0`–`1.0`. */
  topP: number;
  /** Maximum tokens the model may generate. */
  maxTokens: number;
  /**
   * How many recent messages are sent as conversation history.
   * `"all"` sends the full transcript.
   */
  contextWindow: number | 'all';
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  /** Structured summary of messages before summarizedCount. */
  contextSummary?: string;
  /** Number of leading transcript messages represented by contextSummary. */
  summarizedCount?: number;
  provider: ProviderMode;
  model: ModelId;
  customInstruction: string;
  isCustomInstructionLocked: boolean;
  modelParameters: ModelParameters;
  reasoningEnabled: boolean;
  webSearchEnabled: boolean;
  updatedAt: number;
}

export interface SystemInstructionPreset {
  id: string;
  label: string;
  instruction: string;
}
