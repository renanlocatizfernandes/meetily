'use client';

import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sparkles, CheckCircle2, ExternalLink, RefreshCw, KeyRound } from 'lucide-react';
import { toast } from 'sonner';

export const MEETILY_PLUS_API_BASE = 'https://techfernandes.com.br/api/meetily/v1';
export const MEETILY_PLUS_MODEL = 'meetily-plus-fast';
export const MEETILY_PLUS_PRICING_URL = 'https://techfernandes.com.br/meetily-live-plus/#planos';

const STORAGE_DEVICE_HASH = 'meetily_plus_device_hash';
const STORAGE_API_KEY = 'meetily_plus_api_key';

interface UsageData {
  product?: string;
  plan?: string;
  tokens_used: number;
  token_quota: number | null;
  tokens_remaining: number | null;
  meetings_used: number;
  meetings_quota: number | null;
  meetings_remaining: number | null;
  expires_at?: string | null;
}

interface MeetilyPlusCardProps {
  currentEndpoint?: string | null;
  currentModel?: string | null;
  currentProvider?: string;
  onActivateCloud: (apiKey: string) => Promise<void> | void;
}

async function getOrCreateDeviceHash(): Promise<string> {
  if (typeof window === 'undefined') return '0'.repeat(64);
  const existing = window.localStorage.getItem(STORAGE_DEVICE_HASH);
  if (existing && existing.length === 64) return existing;
  const seed = `${crypto.randomUUID()}-${Date.now()}`;
  const bytes = new TextEncoder().encode(`meetily-plus-v1:${seed}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  window.localStorage.setItem(STORAGE_DEVICE_HASH, hex);
  return hex;
}

function isEnglishLocale(): boolean {
  if (typeof navigator === 'undefined') return false;
  return !navigator.language.toLowerCase().startsWith('pt');
}

function formatNumber(value: number): string {
  return value.toLocaleString(isEnglishLocale() ? 'en-US' : 'pt-BR');
}

export function MeetilyPlusCard({
  currentEndpoint,
  currentModel,
  currentProvider,
  onActivateCloud,
}: MeetilyPlusCardProps) {
  const en = isEnglishLocale();
  const [keyInput, setKeyInput] = useState('');
  const [savedKey, setSavedKey] = useState('');
  const [usage, setUsage] = useState<UsageData | null>(null);
  const [loadingTrial, setLoadingTrial] = useState(false);
  const [loadingKey, setLoadingKey] = useState(false);
  const [loadingUsage, setLoadingUsage] = useState(false);

  const isActive =
    currentProvider === 'custom-openai' &&
    currentEndpoint?.startsWith(MEETILY_PLUS_API_BASE) &&
    currentModel === MEETILY_PLUS_MODEL;

  const fetchUsage = useCallback(async (apiKey: string, silent = false) => {
    const trimmed = apiKey.trim();
    if (!trimmed) return null;
    setLoadingUsage(true);
    try {
      const resp = await fetch(`${MEETILY_PLUS_API_BASE}/usage`, {
        headers: { Authorization: `Bearer ${trimmed}` },
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok) {
        if (!silent) {
          toast.error(
            en
              ? 'Invalid or expired Meetily Plus key.'
              : 'Chave Meetily Plus inválida ou expirada.'
          );
        }
        return null;
      }
      setUsage(data);
      return data as UsageData;
    } catch {
      if (!silent) {
        toast.error(
          en
            ? 'Could not reach Tech Fernandes servers.'
            : 'Não foi possível conectar aos servidores da Tech Fernandes.'
        );
      }
      return null;
    } finally {
      setLoadingUsage(false);
    }
  }, [en]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const stored = window.localStorage.getItem(STORAGE_API_KEY) || '';
    if (stored) {
      setSavedKey(stored);
      void fetchUsage(stored, true);
    }
  }, [fetchUsage]);

  const handleStartTrial = async () => {
    setLoadingTrial(true);
    try {
      const deviceHash = await getOrCreateDeviceHash();
      const resp = await fetch(`${MEETILY_PLUS_API_BASE}/trial`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_hash: deviceHash }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok || !data?.api_key) {
        toast.error(
          en
            ? 'Could not start free trial right now.'
            : 'Não foi possível iniciar o teste gratuito agora.'
        );
        return;
      }
      const apiKey = String(data.api_key);
      window.localStorage.setItem(STORAGE_API_KEY, apiKey);
      setSavedKey(apiKey);
      setUsage(data.usage || null);
      await onActivateCloud(apiKey);
      toast.success(
        en
          ? 'Meetily Plus free trial activated (5 meetings).'
          : 'Teste grátis do Meetily Plus ativado (5 reuniões).'
      );
    } catch {
      toast.error(
        en
          ? 'Network error while activating trial.'
          : 'Erro de rede ao ativar o teste gratuito.'
      );
    } finally {
      setLoadingTrial(false);
    }
  };

  const handleActivateKey = async () => {
    const cleaned = keyInput.trim().toUpperCase();
    if (!cleaned) return;
    setLoadingKey(true);
    try {
      const info = await fetchUsage(cleaned, false);
      if (!info) return;
      window.localStorage.setItem(STORAGE_API_KEY, cleaned);
      setSavedKey(cleaned);
      setKeyInput('');
      await onActivateCloud(cleaned);
      toast.success(
        en
          ? 'Meetily Plus key activated!'
          : 'Chave Meetily Plus ativada!'
      );
    } finally {
      setLoadingKey(false);
    }
  };

  const handleOpenPricing = async () => {
    try {
      await invoke('open_external_url', { url: MEETILY_PLUS_PRICING_URL });
    } catch {
      window.open(MEETILY_PLUS_PRICING_URL, '_blank', 'noopener,noreferrer');
    }
  };

  const tokenPct =
    usage?.token_quota && usage.token_quota > 0
      ? Math.min(100, Math.round((usage.tokens_used / usage.token_quota) * 100))
      : 0;

  return (
    <div className="mb-4 rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-primary" />
            <span>
              {en
                ? 'Meetily Plus — 1-Click Cloud AI (No Ollama setup needed)'
                : 'Meetily Plus — IA Pronta em 1 Clique (Sem instalar Ollama)'}
            </span>
            {isActive && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3 w-3" />
                {en ? 'Active' : 'Ativo'}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {en
              ? '100% of local MIT features (Whisper, Parakeet, Ollama, BYOK) stay free forever. Cloud AI is optional.'
              : '100% dos recursos locais MIT (Whisper, Parakeet, Ollama e chave própria) continuam gratuitos para sempre. A nuvem é opcional.'}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleOpenPricing}
          className="h-8 gap-1 text-xs"
        >
          <span>{en ? 'Subscribe (R$ 39/mo · R$ 349/yr)' : 'Assinar Meetily Plus (R$ 39/mês · R$ 349/ano)'}</span>
          <ExternalLink className="h-3 w-3" />
        </Button>
      </div>

      {usage && savedKey && (
        <div className="rounded-lg border border-border bg-background/70 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">
              {usage.plan === 'trial'
                ? en
                  ? 'Free trial'
                  : 'Avaliação gratuita'
                : en
                  ? `Plan: ${usage.plan}`
                  : `Plano: ${usage.plan}`}
              {usage.meetings_quota !== null && usage.meetings_remaining !== null
                ? en
                  ? ` · ${usage.meetings_remaining}/${usage.meetings_quota} meetings left`
                  : ` · ${usage.meetings_remaining}/${usage.meetings_quota} reuniões restantes`
                : ''}
            </span>
            <button
              type="button"
              onClick={() => void fetchUsage(savedKey, false)}
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
              disabled={loadingUsage}
            >
              <RefreshCw className={loadingUsage ? 'h-3 w-3 animate-spin' : 'h-3 w-3'} />
              {en ? 'Refresh' : 'Atualizar'}
            </button>
          </div>
          {usage.token_quota !== null && (
            <>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${tokenPct}%` }}
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                {formatNumber(usage.tokens_remaining ?? 0)} / {formatNumber(usage.token_quota)}{' '}
                {en ? 'tokens remaining' : 'tokens disponíveis'}
              </p>
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          onClick={handleStartTrial}
          disabled={loadingTrial}
          className="h-8 text-xs"
        >
          {loadingTrial
            ? en
              ? 'Activating...'
              : 'Ativando...'
            : en
              ? 'Try 5 Meetings Free (No Card)'
              : 'Testar 5 Reuniões Grátis (Sem Cartão)'}
        </Button>

        <div className="flex flex-1 min-w-[240px] items-center gap-1.5">
          <Input
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="TF-XXXX-XXXX-XXXX-XXXX"
            className="h-8 text-xs font-mono"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={handleActivateKey}
            disabled={loadingKey || !keyInput.trim()}
            className="h-8 gap-1 text-xs"
          >
            <KeyRound className="h-3 w-3" />
            {en ? 'Activate Key' : 'Ativar Chave'}
          </Button>
        </div>
      </div>
    </div>
  );
}
