import { useRef, useState } from 'react';
import {
  Cloud,
  Download,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  MousePointer2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { exportLibraryToJson, importLibraryFromJson } from '../db/dexie';
import { aiOrchestrator } from '../services/aiOrchestrator';
import {
  resetApiOverrides,
  saveDevicePreferences,
} from '../services/preferences';
import { isSupabaseConfigured } from '../services/supabase';
import {
  signInWithMagicLink,
  signInWithPassword,
  signOutSupabase,
  signUpWithPassword,
  syncNow,
} from '../services/sync';
import type {
  AiProviderState,
  DevicePreferences,
  ScrollMode,
  SyncState,
} from '../types/media';

interface SettingsModalProps {
  open: boolean;
  preferences: DevicePreferences;
  syncState: SyncState;
  aiState: AiProviderState;
  onClose: () => void;
  onPreferencesChange: (next: DevicePreferences) => void;
}

export function SettingsModal({
  open,
  preferences,
  syncState,
  aiState,
  onClose,
  onPreferencesChange,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<DevicePreferences>(preferences);
  const [authMode, setAuthMode] = useState<'password' | 'magic'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackTone, setFeedbackTone] = useState<'ok' | 'error'>('ok');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const showMsg = (msg: string, tone: 'ok' | 'error' = 'ok') => {
    setFeedback(msg);
    setFeedbackTone(tone);
  };

  const handleScrollMode = (scrollMode: ScrollMode) => {
    const next = saveDevicePreferences({ scrollMode });
    setDraft(next);
    onPreferencesChange(next);
  };

  const handleSaveApiKeys = () => {
    const next = saveDevicePreferences({
      tmdbApiKey: draft.tmdbApiKey.trim(),
      geminiApiKey: draft.geminiApiKey.trim(),
      geminiModel: draft.geminiModel.trim() || 'gemini-flash-lite-latest',
      groqApiKey: draft.groqApiKey.trim(),
      groqModel: draft.groqModel.trim() || 'openai/gpt-oss-20b',
      supabaseUrl: draft.supabaseUrl.trim(),
      supabaseAnonKey: draft.supabaseAnonKey.trim(),
    });
    aiOrchestrator.resetState();
    setDraft(next);
    onPreferencesChange(next);
    showMsg('Chaves salvas localmente neste dispositivo.');
  };

  const handleResetKeys = () => {
    const next = resetApiOverrides();
    aiOrchestrator.resetState();
    setDraft(next);
    onPreferencesChange(next);
    showMsg('Sobrescritas removidas. Usando valores do .env.');
  };

  const handleExportJson = async () => {
    try {
      const payload = await exportLibraryToJson();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cinevault-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showMsg(`Backup exportado com ${payload.items.length} título(s).`);
    } catch {
      showMsg('Erro ao exportar backup JSON.', 'error');
    }
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const summary = await importLibraryFromJson(text);
      showMsg(
        `Importação concluída: ${summary.imported} novo(s), ${summary.updated} atualizado(s), ${summary.skipped} mantido(s).`
      );
      void syncNow();
    } catch (err) {
      showMsg(
        err instanceof Error ? err.message : 'Falha ao importar arquivo JSON.',
        'error'
      );
    }
  };

  const handleAuthSubmit = async (action: 'signin' | 'signup' | 'magic') => {
    if (!email.trim()) {
      showMsg('Informe seu e-mail.', 'error');
      return;
    }
    setAuthLoading(true);
    try {
      if (action === 'magic') {
        await signInWithMagicLink(email.trim());
        showMsg('Magic Link enviado! Verifique sua caixa de entrada.');
      } else if (action === 'signup') {
        await signUpWithPassword(email.trim(), password);
        showMsg('Conta criada! Verifique seu e-mail se a confirmação estiver ativa.');
      } else {
        await signInWithPassword(email.trim(), password);
        showMsg('Conectado! Sincronização em segundo plano iniciada.');
      }
    } catch (err) {
      showMsg(
        err instanceof Error ? err.message : 'Erro na autenticação Supabase.',
        'error'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const supabaseReady = isSupabaseConfigured();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Configurações do CineVault"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="vault-scroll relative max-h-[90vh] w-full animate-sheet-up overflow-y-auto rounded-t-3xl border border-zinc-800 bg-obsidian-900 p-5 shadow-2xl sm:max-w-2xl sm:animate-fade-in-up sm:rounded-3xl sm:p-6"
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-800/90 text-zinc-200">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Configurações</h2>
              <p className="text-xs text-zinc-400">
                Preferências locais deste dispositivo, backup e nuvem
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-800 bg-obsidian-850 text-zinc-400 hover:border-zinc-600 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {feedback && (
          <div
            className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs ${
              feedbackTone === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
            }`}
          >
            {feedback}
          </div>
        )}

        {/* Section 1: Clean Mode vs Manual Scroll Bar */}
        <section className="rounded-2xl border border-zinc-800/80 bg-obsidian-850/70 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <MousePointer2 className="h-4 w-4 text-zinc-300" />
            <h3>Navegação horizontal nas categorias (Desktop)</h3>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Salvo separadamente neste aparelho. Em telas touch (Android), a
            rolagem nativa fluida permanece sempre ativa.
          </p>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              data-testid="mode-manual-btn"
              onClick={() => handleScrollMode('manual')}
              className={`rounded-xl border p-3 text-left transition-all ${
                preferences.scrollMode === 'manual'
                  ? 'border-zinc-200 bg-zinc-100/10 text-white'
                  : 'border-zinc-800 bg-obsidian-900/70 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">
                  Modo Padrão (Barra Manual)
                </span>
                {preferences.scrollMode === 'manual' && (
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                )}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                Exibe barra móvel manual arrastável e clicável abaixo de cada
                categoria.
              </p>
            </button>

            <button
              type="button"
              data-testid="mode-clean-btn"
              onClick={() => handleScrollMode('clean')}
              className={`rounded-xl border p-3 text-left transition-all ${
                preferences.scrollMode === 'clean'
                  ? 'border-zinc-200 bg-zinc-100/10 text-white'
                  : 'border-zinc-800 bg-obsidian-900/70 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Modo &quot;Clean&quot;</span>
                {preferences.scrollMode === 'clean' && (
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                )}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                Oculta a barra de rolagem e ativa a rolagem lateral proporcional
                por proximidade às bordas.
              </p>
            </button>
          </div>
        </section>

        {/* Section 2: Backup Export / Import JSON */}
        <section className="mt-4 rounded-2xl border border-zinc-800/80 bg-obsidian-850/70 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Download className="h-4 w-4 text-zinc-300" />
            <h3>Backup e Portabilidade (JSON)</h3>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Exporte toda a sua biblioteca local ou importe um backup mesclando
            sem duplicatas.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-white"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Exportar JSON</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-obsidian-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Importar JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportJson(file);
                e.target.value = '';
              }}
            />
          </div>
        </section>

        {/* Section 3: Optional Supabase Sync */}
        <section className="mt-4 rounded-2xl border border-zinc-800/80 bg-obsidian-850/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Cloud className="h-4 w-4 text-zinc-300" />
              <h3>Sincronização Supabase (Opcional)</h3>
            </div>
            {syncState.userEmail && (
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                Conectado
              </span>
            )}
          </div>

          {!supabaseReady ? (
            <p className="mt-2 text-xs text-zinc-400">
              Preencha <code className="text-zinc-200">Supabase URL</code> e{' '}
              <code className="text-zinc-200">Anon Key</code> abaixo (ou no{' '}
              <code className="text-zinc-200">.env</code>) para sincronizar sua
              biblioteca entre Desktop e Android.
            </p>
          ) : syncState.userEmail ? (
            <div className="mt-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-obsidian-900/80 px-3 py-2.5 text-xs">
                <div>
                  <p className="font-medium text-zinc-100">
                    {syncState.userEmail}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    {syncState.lastSyncedAt
                      ? `Última sync: ${new Date(syncState.lastSyncedAt).toLocaleString('pt-BR')}`
                      : 'Pronto para sincronizar'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void syncNow()}
                    disabled={syncState.status === 'syncing'}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        syncState.status === 'syncing' ? 'animate-spin' : ''
                      }`}
                    />
                    <span>Sincronizar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOutSupabase()}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-rose-400 hover:bg-rose-500/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sair</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAuthMode('password')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                    authMode === 'password'
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'bg-obsidian-900 text-zinc-400'
                  }`}
                >
                  Email e Senha
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('magic')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                    authMode === 'magic'
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'bg-obsidian-900 text-zinc-400'
                  }`}
                >
                  Magic Link
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="rounded-xl border border-zinc-800 bg-obsidian-900 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-zinc-600 focus:outline-none"
                />
                {authMode === 'password' && (
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Senha"
                    className="rounded-xl border border-zinc-800 bg-obsidian-900 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-zinc-600 focus:outline-none"
                  />
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {authMode === 'password' ? (
                  <>
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={() => void handleAuthSubmit('signin')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-white disabled:opacity-50"
                    >
                      {authLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Entrar
                    </button>
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={() => void handleAuthSubmit('signup')}
                      className="rounded-xl border border-zinc-700 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
                    >
                      Criar conta
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => void handleAuthSubmit('magic')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-white disabled:opacity-50"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Enviar Magic Link
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Section 4: Local API Key Overrides & AI Fallback Status */}
        <section className="mt-4 rounded-2xl border border-zinc-800/80 bg-obsidian-850/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <KeyRound className="h-4 w-4 text-zinc-300" />
              <h3>APIs de Mídia e IA (Override local opcional)</h3>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-zinc-800 px-2.5 py-0.5 text-[11px] text-zinc-300">
              <Sparkles className="h-3 w-3 text-vault-gold" />
              {aiState.fallbackActive
                ? 'Fallback Groq ativo'
                : aiState.activeProvider === 'gemini'
                  ? 'Gemini principal'
                  : aiState.activeProvider === 'groq'
                    ? 'Groq configurado'
                    : 'Modo sem IA (local)'}
            </span>
          </div>

          <p className="mt-1 text-xs text-zinc-400">
            Campos em branco herdam automaticamente o <code className="text-zinc-300">.env</code>{' '}
            do build. Salvo apenas neste aparelho.
          </p>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block">
              <span className="text-[11px] text-zinc-400">TMDB API Key / Token</span>
              <input
                type="password"
                value={draft.tmdbApiKey}
                onChange={(e) =>
                  setDraft({ ...draft, tmdbApiKey: e.target.value })
                }
                placeholder="Herdar do .env"
                className="mt-1 w-full rounded-xl border border-zinc-800 bg-obsidian-900 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-zinc-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] text-zinc-400">Gemini API Key (Principal)</span>
              <input
                type="password"
                value={draft.geminiApiKey}
                onChange={(e) =>
                  setDraft({ ...draft, geminiApiKey: e.target.value })
                }
                placeholder="Herdar do .env"
                className="mt-1 w-full rounded-xl border border-zinc-800 bg-obsidian-900 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-zinc-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] text-zinc-400">Groq API Key (Fallback)</span>
              <input
                type="password"
                value={draft.groqApiKey}
                onChange={(e) =>
                  setDraft({ ...draft, groqApiKey: e.target.value })
                }
                placeholder="Herdar do .env"
                className="mt-1 w-full rounded-xl border border-zinc-800 bg-obsidian-900 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-zinc-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] text-zinc-400">Modelo Gemini</span>
              <input
                type="text"
                value={draft.geminiModel}
                onChange={(e) =>
                  setDraft({ ...draft, geminiModel: e.target.value })
                }
                placeholder="gemini-flash-lite-latest"
                className="mt-1 w-full rounded-xl border border-zinc-800 bg-obsidian-900 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-zinc-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] text-zinc-400">Supabase URL</span>
              <input
                type="url"
                value={draft.supabaseUrl}
                onChange={(e) =>
                  setDraft({ ...draft, supabaseUrl: e.target.value })
                }
                placeholder="https://xxx.supabase.co"
                className="mt-1 w-full rounded-xl border border-zinc-800 bg-obsidian-900 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-zinc-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] text-zinc-400">Supabase Anon Key</span>
              <input
                type="password"
                value={draft.supabaseAnonKey}
                onChange={(e) =>
                  setDraft({ ...draft, supabaseAnonKey: e.target.value })
                }
                placeholder="Herdar do .env"
                className="mt-1 w-full rounded-xl border border-zinc-800 bg-obsidian-900 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-zinc-600 focus:outline-none"
              />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveApiKeys}
              className="rounded-xl bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-white"
            >
              Salvar chaves locais
            </button>
            <button
              type="button"
              onClick={handleResetKeys}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restaurar padrão do .env</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
