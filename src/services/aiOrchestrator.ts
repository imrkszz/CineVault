import type {
  AiProviderState,
  MediaItem,
  SearchPreviewItem,
} from '../types/media';
import { CATEGORY_LABELS } from '../types/media';
import { getEffectiveConfig } from './preferences';

export interface AiRuntimeConfig {
  geminiApiKey: string;
  geminiModel: string;
  groqApiKey: string;
  groqModel: string;
  cooldownMs: number;
}

export interface AiOrchestratorOptions {
  fetchFn?: typeof fetch;
  nowFn?: () => number;
  getConfig?: () => AiRuntimeConfig;
  requestTimeoutMs?: number;
}

class ProviderFailureError extends Error {
  status?: number;
  isRealFailure: boolean;

  constructor(message: string, status?: number, isRealFailure = true) {
    super(message);
    this.name = 'ProviderFailureError';
    this.status = status;
    this.isRealFailure = isRealFailure;
  }
}

type StateListener = (state: AiProviderState) => void;

const REAL_FAILURE_STATUSES = new Set([401, 403, 429, 500, 502, 503, 504]);

function isRealFailureStatus(status: number): boolean {
  return REAL_FAILURE_STATUSES.has(status) || status >= 500;
}

function defaultGetConfig(): AiRuntimeConfig {
  const cfg = getEffectiveConfig();
  return {
    geminiApiKey: cfg.geminiApiKey,
    geminiModel: cfg.geminiModel,
    groqApiKey: cfg.groqApiKey,
    groqModel: cfg.groqModel,
    cooldownMs: cfg.aiFallbackCooldownMs,
  };
}

function extractJsonBlock(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.search(/[\[{]/);
  const lastBrace = Math.max(trimmed.lastIndexOf('}'), trimmed.lastIndexOf(']'));
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export class AiOrchestrator {
  private fetchFn: typeof fetch;
  private nowFn: () => number;
  private getConfig: () => AiRuntimeConfig;
  private requestTimeoutMs: number;
  private listeners = new Set<StateListener>();

  private state: AiProviderState = {
    activeProvider: 'gemini',
    fallbackActive: false,
    cooldownUntil: null,
    lastErrorReason: null,
    consecutiveFailures: 0,
  };

  constructor(options: AiOrchestratorOptions = {}) {
    this.fetchFn = options.fetchFn ?? ((...args) => fetch(...args));
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.getConfig = options.getConfig ?? defaultGetConfig;
    // Generous timeout so normal latency NEVER causes premature fallback
    this.requestTimeoutMs = options.requestTimeoutMs ?? 25000;
  }

  public getState(): AiProviderState {
    const now = this.nowFn();
    const cfg = this.getConfig();
    if (!cfg.geminiApiKey && !cfg.groqApiKey) {
      return {
        ...this.state,
        activeProvider: 'none',
        fallbackActive: false,
      };
    }

    if (this.state.cooldownUntil !== null && now >= this.state.cooldownUntil) {
      return {
        ...this.state,
        activeProvider: cfg.geminiApiKey ? 'gemini' : 'groq',
        fallbackActive: false,
        cooldownUntil: null,
      };
    }

    return { ...this.state };
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  public resetState(): void {
    this.state = {
      activeProvider: 'gemini',
      fallbackActive: false,
      cooldownUntil: null,
      lastErrorReason: null,
      consecutiveFailures: 0,
    };
    this.notify();
  }

  private notify(): void {
    const snapshot = this.getState();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private enterFallbackCooldown(reason: string, baseCooldownMs: number): void {
    const consecutive = this.state.consecutiveFailures + 1;
    // Significant cooldown: 45s on first failure, 60s on repeated failures
    const effectiveCooldown =
      consecutive > 1 ? Math.max(baseCooldownMs, 60000) : Math.max(baseCooldownMs, 30000);
    this.state = {
      activeProvider: 'groq',
      fallbackActive: true,
      cooldownUntil: this.nowFn() + effectiveCooldown,
      lastErrorReason: reason,
      consecutiveFailures: consecutive,
    };
    this.notify();
  }

  private markGeminiHealthy(): void {
    if (
      this.state.fallbackActive ||
      this.state.consecutiveFailures > 0 ||
      this.state.activeProvider !== 'gemini'
    ) {
      this.state = {
        activeProvider: 'gemini',
        fallbackActive: false,
        cooldownUntil: null,
        lastErrorReason: null,
        consecutiveFailures: 0,
      };
      this.notify();
    }
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit
  ): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = globalThis.setTimeout(
      () => controller.abort(),
      this.requestTimeoutMs
    );

    try {
      return await this.fetchFn(url, {
        ...init,
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ProviderFailureError('Tempo limite excedido na resposta da API', undefined, true);
      }
      throw new ProviderFailureError(
        err instanceof Error ? err.message : 'Erro de rede ao conectar à API',
        undefined,
        true
      );
    } finally {
      globalThis.clearTimeout(timeoutId);
    }
  }

  private async callGemini(
    prompt: string,
    systemInstruction: string,
    cfg: AiRuntimeConfig,
    expectJson: boolean
  ): Promise<string> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      cfg.geminiModel
    )}:generateContent?key=${encodeURIComponent(cfg.geminiApiKey)}`;

    const body = {
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: 700,
        ...(expectJson ? { responseMimeType: 'application/json' } : {}),
      },
    };

    const res = await this.fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const reason = `Gemini HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ''}`;
      throw new ProviderFailureError(
        reason,
        res.status,
        isRealFailureStatus(res.status)
      );
    }

    let data: unknown;
    try {
      data = await res.json();
    } catch {
      throw new ProviderFailureError('Resposta JSON inválida do Gemini', res.status, true);
    }

    const text = (
      data as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      }
    )?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!text) {
      throw new ProviderFailureError('Gemini retornou resposta vazia', res.status, true);
    }

    return text;
  }

  private async callGroq(
    prompt: string,
    systemInstruction: string,
    cfg: AiRuntimeConfig,
    expectJson: boolean
  ): Promise<string> {
    const url = 'https://api.groq.com/openai/v1/chat/completions';
    const isReasoningModel = /gpt-oss|qwen3/i.test(cfg.groqModel);
    const body = {
      model: cfg.groqModel,
      temperature: 0.35,
      max_tokens: 700,
      ...(isReasoningModel ? { reasoning_effort: 'low' } : {}),
      ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: prompt },
      ],
    };

    const res = await this.fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.groqApiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new ProviderFailureError(
        `Groq HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ''}`,
        res.status,
        true
      );
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data?.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new ProviderFailureError('Groq retornou resposta vazia', res.status, true);
    }
    return text;
  }

  /**
   * Executes a prompt with Gemini as primary and Groq strictly as real-failure fallback
   * protected by a significant cooldown window (30-60s).
   */
  public async complete(
    prompt: string,
    systemInstruction: string,
    expectJson = false
  ): Promise<{ text: string; provider: 'gemini' | 'groq' } | null> {
    const cfg = this.getConfig();
    const hasGemini = Boolean(cfg.geminiApiKey);
    const hasGroq = Boolean(cfg.groqApiKey);

    if (!hasGemini && !hasGroq) {
      return null;
    }

    const now = this.nowFn();
    const inCooldown =
      this.state.cooldownUntil !== null && now < this.state.cooldownUntil;

    // 1. If Gemini is available and NOT in cooldown, always wait for Gemini (never race/hedge)
    if (hasGemini && !inCooldown) {
      try {
        const text = await this.callGemini(
          prompt,
          systemInstruction,
          cfg,
          expectJson
        );
        this.markGeminiHealthy();
        return { text, provider: 'gemini' };
      } catch (err) {
        const isReal =
          err instanceof ProviderFailureError ? err.isRealFailure : true;
        const reason =
          err instanceof Error ? err.message : 'Falha desconhecida no Gemini';

        if (!isReal || !hasGroq) {
          return null;
        }

        // Real API/service failure -> activate significant cooldown and route to Groq
        this.enterFallbackCooldown(reason, cfg.cooldownMs);
      }
    }

    // 2. Fallback to Groq (either because Gemini is in cooldown or only Groq is configured)
    if (hasGroq) {
      try {
        const text = await this.callGroq(
          prompt,
          systemInstruction,
          cfg,
          expectJson
        );
        if (!hasGemini) {
          this.state = {
            ...this.state,
            activeProvider: 'groq',
            fallbackActive: false,
          };
          this.notify();
        }
        return { text, provider: 'groq' };
      } catch {
        return null;
      }
    }

    return null;
  }

  /**
   * Summarizes / translates a synopsis into 2-3 engaging, spoiler-free sentences in PT-BR.
   */
  public async summarizeShortSynopsis(
    item: Pick<
      SearchPreviewItem,
      'title' | 'category' | 'year' | 'genres' | 'rawSynopsis'
    >
  ): Promise<string | null> {
    if (!item.rawSynopsis || item.rawSynopsis.trim().length < 24) {
      return null;
    }

    const system =
      'Você é um curador conciso de cinema, séries e animes. Escreva exclusivamente em português do Brasil (PT-BR), sem spoilers, sem markdown e sem aspas extras.';
    const prompt = [
      `Resuma e traduza (se necessário) a sinopse abaixo para PT-BR em no máximo 2 a 3 frases curtas e naturais (máximo 260 caracteres).`,
      `Título: ${item.title} (${item.year ?? 'sem ano'})`,
      `Categoria: ${CATEGORY_LABELS[item.category]}`,
      `Gêneros: ${item.genres.join(', ') || 'Não informados'}`,
      `Sinopse original: ${item.rawSynopsis.slice(0, 1200)}`,
    ].join('\n');

    const res = await this.complete(prompt, system, false);
    if (!res) return null;
    return res.text.replace(/^["'«»]+|["'«»]+$/g, '').trim();
  }

  /**
   * Ranks candidate media items and produces a concise 1-sentence PT-BR reason for each.
   */
  public async curateRecommendations(
    source: Pick<MediaItem, 'title' | 'category' | 'genres' | 'synopsis' | 'tags'>,
    candidates: Array<{
      externalId: string;
      title: string;
      year: number | null;
      genres: string[];
      rawSynopsis: string;
    }>,
    limit = 6
  ): Promise<Array<{ externalId: string; reason: string }> | null> {
    if (candidates.length === 0) return null;

    const system =
      'Você é um especialista em recomendações culturais. Responda APENAS com JSON válido no formato {"recommendations":[{"externalId":"...","reason":"..."}]} em português do Brasil.';
    const candidateLines = candidates.slice(0, 14).map((c) => ({
      externalId: c.externalId,
      title: c.title,
      year: c.year,
      genres: c.genres.slice(0, 4),
      synopsis: c.rawSynopsis.slice(0, 220),
    }));

    const prompt = [
      `O usuário acabou de adicionar este título na biblioteca:`,
      `- Título: ${source.title}`,
      `- Categoria: ${CATEGORY_LABELS[source.category]}`,
      `- Gêneros: ${source.genres.join(', ') || 'Não informados'}`,
      `- Tags do usuário: ${source.tags.join(', ') || 'Nenhuma'}`,
      `- Sinopse: ${source.synopsis.slice(0, 320)}`,
      ``,
      `Escolha os até ${limit} melhores títulos da lista de candidatos abaixo que mais combinam em estilo, atmosfera, tema e ritmo.`,
      `Para cada um, escreva um "reason" curto (1 frase de até 110 caracteres em PT-BR) explicando a conexão com "${source.title}".`,
      `Candidatos: ${JSON.stringify(candidateLines)}`,
    ].join('\n');

    const res = await this.complete(prompt, system, true);
    if (!res) return null;

    try {
      const parsed = JSON.parse(extractJsonBlock(res.text)) as {
        recommendations?: Array<{ externalId?: string; reason?: string }>;
      };
      if (!Array.isArray(parsed.recommendations)) return null;

      const validIds = new Set(candidates.map((c) => c.externalId));
      return parsed.recommendations
        .filter(
          (r): r is { externalId: string; reason: string } =>
            typeof r.externalId === 'string' &&
            validIds.has(r.externalId) &&
            typeof r.reason === 'string' &&
            r.reason.trim().length > 0
        )
        .slice(0, limit);
    } catch {
      return null;
    }
  }
}

export const aiOrchestrator = new AiOrchestrator();
