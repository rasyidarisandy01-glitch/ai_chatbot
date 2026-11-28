export type ProviderMode = 'gemini' | 'ollama';

export type ModelId = string;

export interface ModelOption {
  id: string;
  displayName: string;
  description: string;
  size?: number;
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
  createdAt: number;
  isError?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  provider: ProviderMode;
  model: ModelId;
  systemInstruction: string;
  updatedAt: number;
}

export interface SystemInstructionPreset {
  id: string;
  label: string;
  instruction: string;
}
