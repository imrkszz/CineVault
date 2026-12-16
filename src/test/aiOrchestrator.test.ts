import { describe, expect, it, vi } from 'vitest';
import { AiOrchestrator } from '../services/aiOrchestrator';

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('AiOrchestrator — Gemini primary & Groq real-failure fallback', () => {
  const baseConfig = () => ({
    geminiApiKey: 'test-gemini-key',
    geminiModel: 'gemini-2.5-flash-lite',
    groqApiKey: 'test-groq-key',
    groqModel: 'llama-3.1-8b-instant',
    cooldownMs: 45000,
  });

  it('waits for normal Gemini latency and does NOT prematurely switch to Groq', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('generativelanguage.googleapis.com')) {
        await new Promise((r) => setTimeout(r, 40));
        return makeJsonResponse({
          candidates: [{ content: { parts: [{ text: 'Sinopse em PT-BR.' }] } }],
        });
      }
      throw new Error('Groq should not be called on normal latency');
    });

    const orchestrator = new AiOrchestrator({
      fetchFn: fetchMock as unknown as typeof fetch,
      getConfig: baseConfig,
    });

    const res = await orchestrator.complete('Resuma', 'Sistema');
    expect(res).toEqual({ text: 'Sinopse em PT-BR.', provider: 'gemini' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(orchestrator.getState().fallbackActive).toBe(false);
  });

  it('switches to Groq on real 503 failure, honors 45s cooldown, then recovers to Gemini', async () => {
    let clock = 1_000_000;
    let geminiShouldFail = true;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('generativelanguage.googleapis.com')) {
        if (geminiShouldFail) {
          return new Response('Service Unavailable', { status: 503 });
        }
        return makeJsonResponse({
          candidates: [{ content: { parts: [{ text: 'Gemini recuperado!' }] } }],
        });
      }
      if (url.includes('api.groq.com')) {
        return makeJsonResponse({
          choices: [{ message: { content: 'Resposta via Groq.' } }],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const orchestrator = new AiOrchestrator({
      fetchFn: fetchMock as unknown as typeof fetch,
      nowFn: () => clock,
      getConfig: baseConfig,
    });

    // 1st call: Gemini fails with 503 -> falls back to Groq and starts 45s cooldown
    const first = await orchestrator.complete('Prompt 1', 'Sys');
    expect(first).toEqual({ text: 'Resposta via Groq.', provider: 'groq' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(orchestrator.getState().fallbackActive).toBe(true);
    expect(orchestrator.getState().cooldownUntil).toBe(clock + 45000);

    // 2nd call 20s later (still inside cooldown): goes directly to Groq without calling Gemini
    clock += 20000;
    const second = await orchestrator.complete('Prompt 2', 'Sys');
    expect(second).toEqual({ text: 'Resposta via Groq.', provider: 'groq' });
    expect(fetchMock).toHaveBeenCalledTimes(3); // only 1 new call (Groq)

    // 3rd call after cooldown expires (+30s = 50s total): probes Gemini and recovers
    clock += 30000;
    geminiShouldFail = false;
    const third = await orchestrator.complete('Prompt 3', 'Sys');
    expect(third).toEqual({ text: 'Gemini recuperado!', provider: 'gemini' });
    expect(orchestrator.getState().fallbackActive).toBe(false);
    expect(orchestrator.getState().activeProvider).toBe('gemini');
  });

  it('triggers fallback on network error as well', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('generativelanguage.googleapis.com')) {
        throw new TypeError('Failed to fetch');
      }
      return makeJsonResponse({
        choices: [{ message: { content: 'Groq ok após falha de rede.' } }],
      });
    });

    const orchestrator = new AiOrchestrator({
      fetchFn: fetchMock as unknown as typeof fetch,
      getConfig: baseConfig,
    });

    const res = await orchestrator.complete('Prompt rede', 'Sys');
    expect(res?.provider).toBe('groq');
    expect(orchestrator.getState().fallbackActive).toBe(true);
  });
});
