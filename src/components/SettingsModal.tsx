'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  BUILT_IN_PROMPTS,
  loadCustomPrompts,
  normalizeSlashCommand,
  saveCustomPrompts,
  type PromptTemplate,
} from '@/lib/promptLibrary';
import {
  exportWorkspaceBackup,
  importWorkspaceBackup,
} from '@/lib/workspaceBackup';

interface SettingsModalProps {
  isOpen: boolean;
  semanticCacheEnabled: boolean;
  cacheCount: number;
  smartRoutingEnabled: boolean;
  onClose: () => void;
  onToggleSemanticCache: (enabled: boolean) => void;
  onClearCache: () => void;
  onToggleSmartRouting: (enabled: boolean) => void;
}

type SettingsTab = 'general' | 'prompts' | 'data';

function Toggle({
  label,
  enabled,
  onChange,
}: {
  label: string;
  enabled: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={label}
      onClick={onChange}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        enabled ? 'bg-blue-600' : 'bg-zinc-300 dark:bg-zinc-700'
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
          enabled ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function SettingsModal({
  isOpen,
  semanticCacheEnabled,
  cacheCount,
  smartRoutingEnabled,
  onClose,
  onToggleSemanticCache,
  onClearCache,
  onToggleSmartRouting,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');

  // Prompt Library state
  const [customPrompts, setCustomPrompts] = useState<PromptTemplate[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [cmdInput, setCmdInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [promptInput, setPromptInput] = useState('');
  const [promptError, setPromptError] = useState<string | null>(null);

  // Data Management state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupMessage, setBackupMessage] = useState<{
    type: 'success' | 'error';
    text: string;
    needsReload?: boolean;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCustomPrompts(loadCustomPrompts());
      setBackupMessage(null);
      setPromptError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  function resetPromptForm() {
    setEditingId(null);
    setCmdInput('');
    setTitleInput('');
    setPromptInput('');
    setPromptError(null);
  }

  function handleSavePrompt() {
    const normalized = normalizeSlashCommand(cmdInput);
    if (!normalized || normalized.length < 2) {
      setPromptError('Command harus diawali "/" dan minimal 1 karakter (mis. /ringkas).');
      return;
    }
    if (!promptInput.trim()) {
      setPromptError('Isi template prompt tidak boleh kosong.');
      return;
    }

    const nextItem: PromptTemplate = {
      id: editingId ?? `custom-${Date.now()}`,
      command: normalized,
      title: titleInput.trim() || normalized,
      prompt: promptInput,
      isBuiltIn: false,
    };

    const nextList = editingId
      ? customPrompts.map((item) => (item.id === editingId ? nextItem : item))
      : [nextItem, ...customPrompts];

    if (!saveCustomPrompts(nextList)) {
      setPromptError('Gagal menyimpan ke localStorage.');
      return;
    }
    setCustomPrompts(nextList);
    resetPromptForm();
  }

  function handleEditPrompt(item: PromptTemplate) {
    setEditingId(item.id);
    setCmdInput(item.command);
    setTitleInput(item.title);
    setPromptInput(item.prompt);
    setPromptError(null);
  }

  function handleDeletePrompt(id: string) {
    const nextList = customPrompts.filter((item) => item.id !== id);
    saveCustomPrompts(nextList);
    setCustomPrompts(nextList);
    if (editingId === id) {
      resetPromptForm();
    }
  }

  function handleExportWorkspace() {
    const count = exportWorkspaceBackup();
    setBackupMessage({
      type: 'success',
      text: `Workspace berhasil diekspor (${count} kunci pengaturan & sesi) ke nyx-workspace-backup.json.`,
    });
  }

  async function handleImportFile(file: File) {
    try {
      const text = await file.text();
      const result = importWorkspaceBackup(text);
      if (!result.ok) {
        setBackupMessage({
          type: 'error',
          text: result.error ?? 'Gagal mengimpor file backup.',
        });
        return;
      }
      setBackupMessage({
        type: 'success',
        text: `Berhasil mengimpor ${result.keyCount} kunci data. Muat ulang halaman untuk menerapkan perubahan.`,
        needsReload: true,
      });
    } catch {
      setBackupMessage({
        type: 'error',
        text: 'Tidak dapat membaca file yang dipilih.',
      });
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <Settings2 className="h-5 w-5 text-blue-500" />
            <h2 id="settings-modal-title" className="text-base font-semibold">
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-zinc-200 bg-zinc-50/70 px-5 py-2 dark:border-zinc-800 dark:bg-zinc-950/40">
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'general'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            General
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('prompts')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'prompts'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Prompt Library
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('data')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'data'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            Data Management
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'general' && (
            <div className="space-y-4">
              <section className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
                <div className="flex items-start gap-3">
                  <Zap className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-4">
                      <p className="text-sm font-medium">Semantic Cache</p>
                      <Toggle
                        label="Enable Semantic Cache"
                        enabled={semanticCacheEnabled}
                        onChange={() =>
                          onToggleSemanticCache(!semanticCacheEnabled)
                        }
                      />
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Reuse semantically similar answers from this browser for
                      24 hours, without another model request.
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">
                        {cacheCount} / 100 cached responses
                      </span>
                      <button
                        type="button"
                        onClick={onClearCache}
                        disabled={cacheCount === 0}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-red-500/40 dark:hover:bg-red-500/10 dark:hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Clear Cache
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
                <div className="flex items-start gap-3">
                  <Settings2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-4">
                      <p className="text-sm font-medium">Smart Model Routing</p>
                      <Toggle
                        label="Enable Smart Model Routing"
                        enabled={smartRoutingEnabled}
                        onChange={() =>
                          onToggleSmartRouting(!smartRoutingEnabled)
                        }
                      />
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Choose a fast model for simple prompts and a stronger
                      model for complex tasks. Selecting a model manually pins
                      it and turns routing off.
                    </p>
                  </div>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'prompts' && (
            <div className="space-y-5">
              {/* Add / Edit Form */}
              <section className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  {editingId ? 'Edit Slash Command' : 'Tambah Slash Command'}
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={cmdInput}
                    onChange={(e) => setCmdInput(e.target.value)}
                    placeholder="/command (mis. /review)"
                    className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 placeholder-zinc-400 focus:border-blue-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <input
                    type="text"
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    placeholder="Judul singkat (opsional)"
                    className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 placeholder-zinc-400 focus:border-blue-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <textarea
                  rows={3}
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder="Isi template prompt yang akan disisipkan..."
                  className="mt-2.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 placeholder-zinc-400 focus:border-blue-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
                {promptError && (
                  <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
                    {promptError}
                  </p>
                )}
                <div className="mt-3 flex items-center justify-end gap-2">
                  {editingId && (
                    <button
                      type="button"
                      onClick={resetPromptForm}
                      className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                    >
                      Batal
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSavePrompt}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 cursor-pointer"
                  >
                    {editingId ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Simpan Perubahan
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        Tambah Command
                      </>
                    )}
                  </button>
                </div>
              </section>

              {/* Custom Commands List */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Custom Commands ({customPrompts.length})
                </h3>
                {customPrompts.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-zinc-300 px-4 py-4 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                    Belum ada slash command kustom. Tambahkan di atas lalu ketik{' '}
                    <code className="font-mono">/</code> di kolom chat.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {customPrompts.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950/40"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                              {item.command}
                            </span>
                            <span className="truncate text-xs font-medium">
                              {item.title}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                            {item.prompt}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditPrompt(item)}
                            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                            aria-label={`Edit ${item.command}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePrompt(item.id)}
                            className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-50 hover:text-rose-600 dark:text-zinc-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                            aria-label={`Delete ${item.command}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Built-in Commands Reference */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Built-in Commands ({BUILT_IN_PROMPTS.length})
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {BUILT_IN_PROMPTS.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 dark:border-zinc-800/80 dark:bg-zinc-950/30"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                          {item.command}
                        </span>
                        <span className="truncate text-xs text-zinc-600 dark:text-zinc-300">
                          {item.title}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'data' && (
            <div className="space-y-4">
              <section className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
                <div className="flex items-start gap-3">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      Workspace Backup & Restore
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Ekspor seluruh sesi chat, ringkasan konteks, semantic
                      cache, custom prompt, memori, dan pengaturan Nyx ke satu
                      file JSON, atau pulihkan dari file backup sebelumnya.
                    </p>

                    <div className="mt-4 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleExportWorkspace}
                        className="inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition-colors hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-blue-500/50 dark:hover:bg-blue-500/10 dark:hover:text-blue-300 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Export Workspace
                      </button>

                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void handleImportFile(file);
                          }
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Import Workspace
                      </button>
                    </div>

                    {backupMessage && (
                      <div
                        role="status"
                        className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                          backupMessage.type === 'success'
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                            : 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                        }`}
                      >
                        <span>{backupMessage.text}</span>
                        {backupMessage.needsReload && (
                          <button
                            type="button"
                            onClick={() => window.location.reload()}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Reload Now
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
