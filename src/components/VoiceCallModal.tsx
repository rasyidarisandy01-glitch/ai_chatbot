'use client';

import { useState } from 'react';
import {
  AudioLines,
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import type { useVoiceCall } from '@/hooks/useVoiceCall';

type VoiceCallController = ReturnType<typeof useVoiceCall>;

interface VoiceCallModalProps {
  call: VoiceCallController;
}

const STATUS_LABELS: Record<VoiceCallController['status'], string> = {
  listening: 'Listening...',
  thinking: 'Thinking...',
  speaking: 'Speaking...',
  muted: 'Muted',
};

export function VoiceCallModal({ call }: VoiceCallModalProps) {
  const [voiceSelectorOpen, setVoiceSelectorOpen] = useState(false);

  if (!call.isOpen) return null;

  const isActive = call.status === 'speaking' || call.status === 'thinking';

  return (
    <div
      className="fixed inset-0 z-[60] flex min-h-0 flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-call-title"
    >
      <header className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800 sm:px-7">
        <div className="flex items-center gap-3">
          <BrandLogo size="sm" />
          <div>
            <h1 id="voice-call-title" className="text-sm font-semibold">
              Nyx Voice Call
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Live conversation
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={call.endCall}
          className="rounded-xl p-2 text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          aria-label="End voice call"
          title="End call (Esc)"
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      <main className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-5 py-8 sm:py-12">
        <div className="flex flex-1 flex-col items-center justify-center">
          <button
            type="button"
            onClick={call.interrupt}
            className={`group relative mb-7 flex h-48 w-48 items-center justify-center rounded-full border border-blue-300/70 bg-blue-100/70 shadow-[0_0_70px_rgba(59,130,246,0.12)] transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/40 dark:border-blue-400/20 dark:bg-blue-950/30 dark:shadow-[0_0_90px_rgba(59,130,246,0.18)] sm:h-56 sm:w-56 ${
              call.status === 'speaking'
                ? 'scale-[1.03] shadow-[0_0_100px_rgba(59,130,246,0.3)] dark:shadow-[0_0_120px_rgba(59,130,246,0.32)]'
                : call.status === 'listening'
                  ? 'animate-pulse'
                  : call.status === 'thinking'
                    ? 'animate-[pulse_1.8s_ease-in-out_infinite]'
                    : ''
            }`}
            aria-label={
              isActive
                ? 'Interrupt Nyx and listen'
                : 'Tap to listen for your next message'
            }
            title="Tap to interrupt or continue listening"
          >
            <span className="absolute inset-3 rounded-full border border-blue-400/20 dark:border-blue-300/10" />
            <span
              className={`absolute inset-6 rounded-full bg-blue-300/30 blur-2xl transition-opacity dark:bg-blue-500/20 ${
                call.status === 'speaking' ? 'opacity-100' : 'opacity-50'
              }`}
            />
            <BrandLogo
              size="lg"
              className="relative z-10 h-24 w-24 rounded-[1.6rem] shadow-xl sm:h-28 sm:w-28"
            />
            {call.status === 'speaking' && (
              <span className="absolute -bottom-2 flex h-8 items-end gap-1" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((bar) => (
                  <span
                    key={bar}
                    className="w-1.5 animate-pulse rounded-full bg-blue-500 dark:bg-blue-300"
                    style={{
                      height: `${10 + ((bar * 7) % 14)}px`,
                      animationDelay: `${bar * 90}ms`,
                    }}
                  />
                ))}
              </span>
            )}
          </button>

          <p
            className="text-lg font-semibold tracking-tight"
            aria-live="polite"
          >
            {STATUS_LABELS[call.status]}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {call.status === 'speaking'
              ? 'Tap the orb or press Space to interrupt'
              : call.status === 'muted'
                ? 'Your microphone is off'
                : 'Speak naturally; Nyx will respond when you pause'}
          </p>
        </div>

        <section
          className="my-7 w-full max-w-2xl space-y-3"
          aria-label="Live transcript"
          aria-live="polite"
        >
          <div className="rounded-2xl border border-zinc-200 bg-white/80 px-4 py-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              You
            </p>
            <p className="min-h-5 whitespace-pre-wrap text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
              {call.userTranscript || (
                <span className="text-zinc-400 dark:text-zinc-500">
                  Your words will appear here...
                </span>
              )}
            </p>
          </div>
          <div className="rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3 shadow-sm dark:border-blue-900/70 dark:bg-blue-950/30">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
              Nyx
            </p>
            <p className="min-h-5 whitespace-pre-wrap text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
              {call.assistantTranscript || (
                <span className="text-zinc-400 dark:text-zinc-500">
                  {call.status === 'thinking'
                    ? 'Preparing a response...'
                    : 'Nyx’s response will appear here...'}
                </span>
              )}
            </p>
          </div>
        </section>

        {call.error && (
          <div
            role="alert"
            className="mb-5 w-full max-w-2xl rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            {call.error}
          </div>
        )}
      </main>

      <footer className="border-t border-zinc-200 bg-white/80 px-4 py-4 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/80 sm:px-7">
        <div className="mx-auto flex max-w-xl items-center justify-center gap-3 sm:gap-5">
          <button
            type="button"
            onClick={call.toggleMute}
            className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50 ${
              call.isMuted
                ? 'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                : 'border-zinc-200 bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800'
            }`}
            aria-label={call.isMuted ? 'Unmute microphone' : 'Mute microphone'}
            title={call.isMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {call.isMuted ? (
              <MicOff className="h-5 w-5" />
            ) : (
              <Mic className="h-5 w-5" />
            )}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setVoiceSelectorOpen((open) => !open)}
              className="flex h-12 items-center gap-2 rounded-full border border-zinc-200 bg-zinc-100 px-4 text-sm text-zinc-700 transition-colors hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              aria-expanded={voiceSelectorOpen}
              aria-label="Voice and speech rate settings"
            >
              <AudioLines className="h-4 w-4" />
              <span className="hidden sm:inline">Voice</span>
            </button>

            {voiceSelectorOpen && (
              <div className="absolute bottom-14 left-1/2 z-10 w-72 -translate-x-1/2 rounded-2xl border border-zinc-200 bg-white p-3 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
                <div className="mb-2 flex items-center gap-2 px-1">
                  <Volume2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <p className="text-sm font-semibold">Speech settings</p>
                </div>
                <label
                  htmlFor="voice-call-voice"
                  className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400"
                >
                  Voice
                </label>
                <select
                  id="voice-call-voice"
                  value={call.selectedVoiceURI}
                  onChange={(event) =>
                    call.setSelectedVoice(event.target.value)
                  }
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-sm text-zinc-900 outline-none focus:border-blue-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="">System default</option>
                  {call.voices.map((voice) => (
                    <option key={voice.voiceURI} value={voice.voiceURI}>
                      {voice.name} ({voice.lang})
                    </option>
                  ))}
                </select>
                <div className="mt-4 flex items-center justify-between">
                  <label
                    htmlFor="voice-call-rate"
                    className="text-xs text-zinc-500 dark:text-zinc-400"
                  >
                    Speech rate
                  </label>
                  <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    {call.speechRate.toFixed(1)}×
                  </span>
                </div>
                <input
                  id="voice-call-rate"
                  type="range"
                  min="0.7"
                  max="1.4"
                  step="0.1"
                  value={call.speechRate}
                  onChange={(event) =>
                    call.setSpeechRate(Number(event.target.value))
                  }
                  className="mt-2 w-full accent-blue-600"
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={call.interrupt}
            disabled={call.status !== 'speaking' && call.status !== 'thinking'}
            className="flex h-12 items-center gap-2 rounded-full border border-zinc-200 bg-zinc-100 px-4 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-45 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            title="Stop Nyx and listen (Space)"
          >
            <span className="h-2 w-2 rounded-sm bg-current" />
            <span className="hidden sm:inline">Interrupt</span>
          </button>

          <button
            type="button"
            onClick={call.endCall}
            className="flex h-12 items-center gap-2 rounded-full bg-red-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
            aria-label="End voice call"
            title="End call (Esc)"
          >
            <PhoneOff className="h-4 w-4" />
            <span className="hidden sm:inline">End call</span>
          </button>
        </div>
        <p className="mt-3 text-center text-[11px] text-zinc-500 dark:text-zinc-500">
          Press Space to interrupt Nyx · Esc to end the call
        </p>
      </footer>
    </div>
  );
}
