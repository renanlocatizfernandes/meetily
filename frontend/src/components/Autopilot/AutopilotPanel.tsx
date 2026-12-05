'use client';

import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Loader2, Plane, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  STATUS_LABELS,
  STEP_LABELS,
  applyAutopilotSuggestion,
  emailToText,
  hasContent,
  providerLabel,
  runAutopilotForMeeting,
  type AutopilotResult,
  type AutopilotStepKey,
} from '@/lib/autopilot';
import { AutopilotLists, Group, copyText } from './AutopilotLists';

interface Props {
  meetingId: string;
  /** Resultado carregado pela página (useAutopilotResult), que o mantém em dia. */
  result: AutopilotResult | null;
  reload: () => void | Promise<void>;
  /** Muda a cada execução que termina; solta o "trabalhando…" iniciado aqui. */
  finishedSeq: number;
  /** Falso quando o bloco do piloto já mostra as listas logo acima. */
  showLists?: boolean;
  defaultOpen?: boolean;
  /** Chamado depois que o piloto muda título ou etiquetas da conversa. */
  onMeetingUpdated?: () => void | Promise<void>;
}

/** Cartão do piloto automático na aba Resumo. Some quando não há nada a mostrar. */
export function AutopilotPanel({
  meetingId,
  result,
  reload: load,
  finishedSeq,
  showLists = true,
  defaultOpen = false,
  onMeetingUpdated,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState<'title' | 'tags' | null>(null);

  useEffect(() => {
    setOpen(defaultOpen);
    setBusy(false);
  }, [meetingId, defaultOpen]);

  useEffect(() => {
    setBusy(false);
  }, [finishedSeq]);

  const rerun = async () => {
    setBusy(true);
    try {
      if (!(await runAutopilotForMeeting(meetingId))) {
        toast.info('O piloto automático já está rodando nesta conversa');
        setBusy(false);
      } else {
        void load();
      }
    } catch {
      setBusy(false);
      toast.error('Não foi possível iniciar o piloto automático');
    }
  };

  const apply = async (kind: 'title' | 'tags') => {
    if (applying) return;
    setApplying(kind);
    try {
      await applyAutopilotSuggestion(meetingId, kind);
      toast.success(kind === 'title' ? 'Título aplicado' : 'Etiquetas adicionadas');
      void load();
      void onMeetingUpdated?.();
    } catch {
      toast.error('Não foi possível aplicar a sugestão');
    } finally {
      setApplying(null);
    }
  };

  if (!result || !hasContent(result)) return null;

  const running = result.status === 'running' || busy;
  const steps = (Object.keys(STEP_LABELS) as AutopilotStepKey[]).filter((key) => result.steps[key] && result.steps[key] !== 'off');
  return (
    <section className="rounded-lg border bg-muted/20 px-4 py-2 text-sm" aria-label="Piloto automático">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />}
          <Plane className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="font-medium">Piloto automático</span>
          <span className="truncate text-xs text-muted-foreground">
            {running ? 'trabalhando…' : STATUS_LABELS[result.status]}
            {result.tasks.length > 0 && ` · ${result.tasks.length} tarefa${result.tasks.length > 1 ? 's' : ''}`}
            {result.decisions.length > 0 && ` · ${result.decisions.length} decisã${result.decisions.length > 1 ? 'ões' : 'o'}`}
            {result.pending.length > 0 && ` · ${result.pending.length} pendência${result.pending.length > 1 ? 's' : ''}`}
          </span>
        </button>
        {running ? (
          <span role="status" className="flex items-center">
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
            <span className="sr-only">Em andamento</span>
          </span>
        ) : (
          <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs text-muted-foreground" onClick={rerun}>
            <RefreshCw className="h-3 w-3" aria-hidden />
            Rodar de novo
          </Button>
        )}
      </div>

      {open && (
        <div className="mt-3 space-y-4 pb-2 pl-6">
          {result.note && <p className="text-xs text-muted-foreground">{result.note}</p>}
          {result.provider && (
            <p className="text-xs text-muted-foreground">
              {providerLabel(result.provider)}
              {result.model ? ` · ${result.model}` : ''}
              {result.leavesMachine ? ' · provedor pago, consumiu créditos' : ' · local, sem custo'}
            </p>
          )}
          {steps.length > 0 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {steps.map((key) => (
                <li key={key} className="flex items-center gap-1">
                  {result.steps[key] === 'done' ? <Check className="h-3 w-3 text-emerald-600" aria-hidden /> : <span aria-hidden>·</span>}
                  {STEP_LABELS[key]}
                  {result.steps[key] === 'failed' && ' (falhou)'}
                </li>
              ))}
            </ul>
          )}

          {showLists && <AutopilotLists digest={result} />}

          {(result.suggestedTitle || result.suggestedTags.length > 0) && (
            <Group title="Título e etiquetas sugeridos">
              {result.suggestedTitle && (
                <div className="flex flex-wrap items-center gap-2">
                  <span>{result.suggestedTitle}</span>
                  {result.titleApplied ? (
                    <span className="text-xs text-muted-foreground">aplicado</span>
                  ) : (
                    <Button variant="outline" size="sm" className="h-6 px-2 text-xs" disabled={applying !== null} onClick={() => apply('title')}>
                      Usar como título
                    </Button>
                  )}
                </div>
              )}
              {result.suggestedTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {result.suggestedTags.map((tag, index) => (
                    <span key={`${index}-${tag}`} className="rounded-full border px-2 py-0.5 text-xs">
                      {tag}
                    </span>
                  ))}
                  {result.tagsApplied ? (
                    <span className="text-xs text-muted-foreground">adicionadas</span>
                  ) : (
                    <Button variant="outline" size="sm" className="h-6 px-2 text-xs" disabled={applying !== null} onClick={() => apply('tags')}>
                      Adicionar etiquetas
                    </Button>
                  )}
                </div>
              )}
            </Group>
          )}

          {result.emailBody && (
            <Group title="Rascunho de e-mail (não enviado)" onCopy={() => copyText(emailToText(result), 'E-mail copiado')}>
              {result.emailSubject && <p className="font-medium">{result.emailSubject}</p>}
              <pre className="whitespace-pre-wrap rounded-lg border bg-background p-3 font-sans text-sm">{result.emailBody}</pre>
            </Group>
          )}
        </div>
      )}
    </section>
  );
}
