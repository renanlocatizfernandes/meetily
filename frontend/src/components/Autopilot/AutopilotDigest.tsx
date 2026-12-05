'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plane, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getAutopilotSettings, type AutopilotDigest as Digest } from '@/lib/autopilot';
import { AutopilotLists } from './AutopilotLists';

interface Props {
  digest: Digest;
  onGenerate: () => void;
  hasModel: boolean;
  isGenerating: boolean;
  error: string | null;
  /** Rodapé opcional: o cartão do piloto automático, sem repetir as listas. */
  children?: React.ReactNode;
}

/**
 * The Summary tab while there is no summary but the autopilot already pulled
 * decisions, open points and tasks from the conversation.
 */
export function AutopilotDigest({ digest, onGenerate, hasModel, isGenerating, error, children }: Props) {
  const router = useRouter();
  const [summaryStepOff, setSummaryStepOff] = useState(false);

  useEffect(() => {
    let active = true;
    getAutopilotSettings()
      .then((settings) => {
        if (active) setSummaryStepOff(!settings.stepSummary);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
      <div className="reading mx-auto w-full max-w-[820px] space-y-5 p-6 text-sm">
        <p className="flex items-start gap-2 text-muted-foreground">
          <Plane className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Ainda sem resumo completo. Isto é o que o piloto automático tirou da conversa.
        </p>

        <AutopilotLists digest={digest} order="tasks-last" />

        <div className="space-y-2 border-t pt-4">
          {error && (
            <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={onGenerate} disabled={!hasModel || isGenerating} className="gap-2" title={hasModel ? undefined : 'Escolha um modelo nas Configurações primeiro'}>
              <Sparkles className="h-4 w-4" aria-hidden />
              {isGenerating ? 'Gerando...' : error ? 'Tentar de novo' : 'Gerar resumo completo'}
            </Button>
            {summaryStepOff && (
              <Button variant="ghost" className="text-muted-foreground" onClick={() => router.push('/settings?tab=summaryModels')}>
                Ligar o resumo no piloto automático
              </Button>
            )}
          </div>
          {!hasModel && <p className="text-xs text-warning">Escolha um modelo nas Configurações primeiro</p>}
        </div>
        {children}
      </div>
    </div>
  );
}
