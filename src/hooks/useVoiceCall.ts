'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type VoiceCallStatus = 'listening' | 'thinking' | 'speaking' | 'muted';

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}

interface RecognitionErrorEvent {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

export interface VoiceCallStreamCallbacks {
  onController: (controller: AbortController) => void;
  onText: (delta: string) => void;
}

interface UseVoiceCallOptions {
  onSubmit: (
    text: string,
    callbacks: VoiceCallStreamCallbacks
  ) => Promise<void>;
  onInterrupt: () => void;
}

export function useVoiceCall({ onSubmit, onInterrupt }: UseVoiceCallOptions) {
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState<VoiceCallStatus>('listening');
  const [isMuted, setIsMuted] = useState(false);
  const [userTranscript, setUserTranscript] = useState('');
  const [assistantTranscript, setAssistantTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState('');
  const [speechRate, setSpeechRateState] = useState(1);

  const isOpenRef = useRef(false);
  const isMutedRef = useRef(false);
  const statusRef = useRef<VoiceCallStatus>('listening');
  const processingRef = useRef(false);
  const generationIdRef = useRef(0);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const activeControllerRef = useRef<AbortController | null>(null);
  const recognitionWantedRef = useRef(false);
  const recognitionRunningRef = useRef(false);
  const restartRecognitionTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const transcriptTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const pendingTranscriptRef = useRef('');
  const speechBufferRef = useRef('');
  const speechQueueRef = useRef<string[]>([]);
  const isSpeakingRef = useRef(false);
  const selectedVoiceURIRef = useRef('');
  const speechRateRef = useRef(1);
  const playNextSentenceRef = useRef<() => void>(() => {});
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const speechAboveThresholdSinceRef = useRef<number | null>(null);
  const callbacksRef = useRef({ onSubmit, onInterrupt });

  useEffect(() => {
    callbacksRef.current = { onSubmit, onInterrupt };
  }, [onSubmit, onInterrupt]);

  const updateStatus = useCallback((next: VoiceCallStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const idleStatus = useCallback(
    (): VoiceCallStatus => (isMutedRef.current ? 'muted' : 'listening'),
    []
  );

  const updateVoices = useCallback(() => {
    if (!('speechSynthesis' in window)) return;
    const availableVoices = window.speechSynthesis.getVoices();
    setVoices(availableVoices);
    if (
      selectedVoiceURIRef.current &&
      !availableVoices.some(
        (voice) => voice.voiceURI === selectedVoiceURIRef.current
      )
    ) {
      selectedVoiceURIRef.current = '';
      setSelectedVoiceURI('');
    }
  }, []);

  const playNextSentence = useCallback(() => {
    if (
      isSpeakingRef.current ||
      speechQueueRef.current.length === 0 ||
      !('speechSynthesis' in window)
    ) {
      if (!isSpeakingRef.current && speechQueueRef.current.length === 0) {
        updateStatus(idleStatus());
      }
      return;
    }

    const sentence = speechQueueRef.current.shift();
    if (!sentence) return;

    const utterance = new SpeechSynthesisUtterance(sentence);
    utterance.rate = speechRateRef.current;
    utterance.voice =
      window.speechSynthesis
        .getVoices()
        .find((voice) => voice.voiceURI === selectedVoiceURIRef.current) ??
      null;
    utterance.onstart = () => {
      isSpeakingRef.current = true;
      updateStatus('speaking');
    };
    utterance.onend = () => {
      isSpeakingRef.current = false;
      playNextSentenceRef.current();
    };
    utterance.onerror = (event) => {
      isSpeakingRef.current = false;
      if (event.error !== 'canceled' && event.error !== 'interrupted') {
        setError(`Speech playback failed: ${event.error}.`);
      }
      playNextSentenceRef.current();
    };

    isSpeakingRef.current = true;
    updateStatus('speaking');
    window.speechSynthesis.speak(utterance);
  }, [idleStatus, updateStatus]);

  useEffect(() => {
    playNextSentenceRef.current = playNextSentence;
  }, [playNextSentence]);

  const enqueueSentence = useCallback(
    (sentence: string) => {
      const cleanSentence = sentence.trim();
      if (!cleanSentence) return;
      speechQueueRef.current.push(cleanSentence);
      playNextSentence();
    },
    [playNextSentence]
  );

  const receiveAssistantText = useCallback(
    (delta: string) => {
      if (!delta) return;
      setAssistantTranscript((current) => current + delta);
      speechBufferRef.current += delta;

      while (true) {
        const boundary = /[.!?](?=\s)|\n+/.exec(speechBufferRef.current);
        if (!boundary) break;
        const end =
          boundary.index + (boundary[0].startsWith('\n') ? boundary[0].length : 1);
        enqueueSentence(speechBufferRef.current.slice(0, end));
        speechBufferRef.current = speechBufferRef.current.slice(end).trimStart();
      }
    },
    [enqueueSentence]
  );

  const interrupt = useCallback(() => {
    const wasProcessing = processingRef.current;
    generationIdRef.current += 1;
    processingRef.current = false;
    speechBufferRef.current = '';
    speechQueueRef.current = [];
    isSpeakingRef.current = false;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (wasProcessing) {
      activeControllerRef.current?.abort();
      activeControllerRef.current = null;
      callbacksRef.current.onInterrupt();
    }
    updateStatus(idleStatus());
  }, [idleStatus, updateStatus]);

  const submitTranscript = useCallback(
    async (rawText: string) => {
      const text = rawText.replace(/\s+/g, ' ').trim();
      if (!text || !isOpenRef.current || isMutedRef.current) return;

      if (processingRef.current && statusRef.current === 'speaking') {
        interrupt();
      }
      if (processingRef.current) return;

      const generationId = ++generationIdRef.current;
      processingRef.current = true;
      setUserTranscript(text);
      setAssistantTranscript('');
      updateStatus('thinking');

      try {
        await callbacksRef.current.onSubmit(text, {
          onController: (controller) => {
            activeControllerRef.current = controller;
          },
          onText: (delta) => {
            if (generationId === generationIdRef.current) {
              receiveAssistantText(delta);
            }
          },
        });
      } finally {
        if (generationId === generationIdRef.current) {
          activeControllerRef.current = null;
          if (speechBufferRef.current.trim()) {
            enqueueSentence(speechBufferRef.current);
            speechBufferRef.current = '';
          }
          processingRef.current = false;
          if (!isSpeakingRef.current && speechQueueRef.current.length === 0) {
            updateStatus(idleStatus());
          }
        }
      }
    },
    [enqueueSentence, idleStatus, interrupt, receiveAssistantText, updateStatus]
  );

  const startRecognition = useCallback(() => {
    const recognition = recognitionRef.current;
    if (
      !recognition ||
      !recognitionWantedRef.current ||
      isMutedRef.current ||
      !isOpenRef.current ||
      recognitionRunningRef.current
    ) {
      return;
    }

    try {
      recognition.start();
    } catch (startError) {
      setError(
        startError instanceof Error
          ? `Could not start speech recognition: ${startError.message}`
          : 'Could not start speech recognition.'
      );
    }
  }, []);

  const endCall = useCallback(() => {
    isOpenRef.current = false;
    setIsOpen(false);
    if (processingRef.current) {
      activeControllerRef.current?.abort();
      activeControllerRef.current = null;
      callbacksRef.current.onInterrupt();
    }
    processingRef.current = false;
    generationIdRef.current += 1;
    recognitionWantedRef.current = false;

    if (restartRecognitionTimeoutRef.current) {
      clearTimeout(restartRecognitionTimeoutRef.current);
      restartRecognitionTimeoutRef.current = null;
    }
    if (transcriptTimeoutRef.current) {
      clearTimeout(transcriptTimeoutRef.current);
      transcriptTimeoutRef.current = null;
    }
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      try {
        recognitionRef.current.abort();
      } catch {
        setError('Speech recognition could not be stopped cleanly.');
      }
      recognitionRef.current = null;
    }
    recognitionRunningRef.current = false;
    speechBufferRef.current = '';
    speechQueueRef.current = [];
    isSpeakingRef.current = false;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (audioContextRef.current) {
      void audioContextRef.current.close();
      audioContextRef.current = null;
    }

    pendingTranscriptRef.current = '';
    setIsMuted(false);
    isMutedRef.current = false;
    setUserTranscript('');
    setAssistantTranscript('');
    updateStatus('listening');
  }, [updateStatus]);

  const startCall = useCallback(async () => {
    if (isOpenRef.current) return;
    isOpenRef.current = true;
    setIsOpen(true);
    setError(null);
    setUserTranscript('');
    setAssistantTranscript('');

    const Recognition =
      window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Recognition) {
      setError(
        'Speech recognition is not available in this browser. Use Chrome, Edge, or another Chromium-based browser with Web Speech support.'
      );
      return;
    }
    if (!('speechSynthesis' in window)) {
      setError('Speech playback is not available in this browser.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone access is not available in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (!isOpenRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;

      const audioContext = new AudioContext();
      audioContextRef.current = audioContext;
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 512;
      audioContext.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const monitorMicrophone = () => {
        if (!isOpenRef.current) return;
        analyser.getFloatTimeDomainData(samples);
        let sumSquares = 0;
        for (const sample of samples) sumSquares += sample * sample;
        const volume = Math.sqrt(sumSquares / samples.length);
        const now = performance.now();

        if (
          statusRef.current === 'speaking' &&
          !isMutedRef.current &&
          volume > 0.06
        ) {
          speechAboveThresholdSinceRef.current ??= now;
          if (now - speechAboveThresholdSinceRef.current >= 300) {
            speechAboveThresholdSinceRef.current = null;
            interrupt();
          }
        } else {
          speechAboveThresholdSinceRef.current = null;
        }
        animationFrameRef.current = requestAnimationFrame(monitorMicrophone);
      };
      animationFrameRef.current = requestAnimationFrame(monitorMicrophone);

      const recognition = new Recognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = navigator.language || 'en-US';
      recognition.onstart = () => {
        recognitionRunningRef.current = true;
      };
      recognition.onresult = (event) => {
        let interim = '';
        let receivedFinal = false;
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          const transcript = result[0]?.transcript?.trim();
          if (!transcript) continue;
          if (result.isFinal) {
            pendingTranscriptRef.current = [
              pendingTranscriptRef.current,
              transcript,
            ]
              .filter(Boolean)
              .join(' ');
            receivedFinal = true;
          } else {
            interim += `${transcript} `;
          }
        }

        setUserTranscript(
          [pendingTranscriptRef.current, interim.trim()]
            .filter(Boolean)
            .join(' ')
        );
        if (receivedFinal) {
          if (transcriptTimeoutRef.current) {
            clearTimeout(transcriptTimeoutRef.current);
          }
          transcriptTimeoutRef.current = setTimeout(() => {
            transcriptTimeoutRef.current = null;
            const finalTranscript = pendingTranscriptRef.current;
            pendingTranscriptRef.current = '';
            void submitTranscript(finalTranscript);
          }, 650);
        }
      };
      recognition.onerror = (event) => {
        if (event.error !== 'no-speech' && event.error !== 'aborted') {
          if (
            event.error === 'not-allowed' ||
            event.error === 'service-not-allowed' ||
            event.error === 'audio-capture'
          ) {
            recognitionWantedRef.current = false;
            isMutedRef.current = true;
            setIsMuted(true);
            streamRef.current
              ?.getAudioTracks()
              .forEach((track) => (track.enabled = false));
            updateStatus('muted');
          }
          setError(
            event.error === 'not-allowed'
              ? 'Microphone permission was denied. Allow microphone access and try again.'
              : event.error === 'service-not-allowed'
                ? 'Speech recognition is blocked by this browser or device.'
                : event.error === 'audio-capture'
                  ? 'The microphone could not be used by speech recognition.'
              : `Speech recognition failed: ${event.error}.`
          );
        }
      };
      recognition.onend = () => {
        recognitionRunningRef.current = false;
        if (
          recognitionWantedRef.current &&
          isOpenRef.current &&
          !isMutedRef.current
        ) {
          restartRecognitionTimeoutRef.current = setTimeout(() => {
            restartRecognitionTimeoutRef.current = null;
            startRecognition();
          }, 120);
        }
      };
      recognitionRef.current = recognition;
      recognitionWantedRef.current = true;
      startRecognition();
      updateVoices();
      updateStatus('listening');
    } catch (startError) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (audioContextRef.current) {
        void audioContextRef.current.close();
        audioContextRef.current = null;
      }
      setError(
        startError instanceof Error
          ? `Could not start the voice call: ${startError.message}`
          : 'Could not start the voice call.'
      );
    }
  }, [
    interrupt,
    startRecognition,
    submitTranscript,
    updateStatus,
    updateVoices,
  ]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    if (streamRef.current) {
      streamRef.current
        .getAudioTracks()
        .forEach((track) => (track.enabled = !nextMuted));
    }

    if (nextMuted) {
      recognitionWantedRef.current = false;
      if (transcriptTimeoutRef.current) {
        clearTimeout(transcriptTimeoutRef.current);
        transcriptTimeoutRef.current = null;
      }
      pendingTranscriptRef.current = '';
      recognitionRef.current?.stop();
      updateStatus('muted');
    } else {
      recognitionWantedRef.current = true;
      startRecognition();
      updateStatus('listening');
    }
  }, [startRecognition, updateStatus]);

  const setSelectedVoice = useCallback((voiceURI: string) => {
    selectedVoiceURIRef.current = voiceURI;
    setSelectedVoiceURI(voiceURI);
  }, []);

  const setSpeechRate = useCallback((rate: number) => {
    speechRateRef.current = rate;
    setSpeechRateState(rate);
  }, []);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.addEventListener('voiceschanged', updateVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', updateVoices);
    };
  }, [updateVoices]);

  useEffect(
    () => () => {
      if (isOpenRef.current) {
        endCall();
      }
    },
    [endCall]
  );

  return {
    isOpen,
    status,
    isMuted,
    userTranscript,
    assistantTranscript,
    error,
    voices,
    selectedVoiceURI,
    speechRate,
    startCall,
    endCall,
    toggleMute,
    interrupt,
    setSelectedVoice,
    setSpeechRate,
  };
}
