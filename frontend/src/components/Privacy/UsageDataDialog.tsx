'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { UsageReportTable } from '@/components/Privacy/UsageReportTable';
import { errorText } from '@/lib/errorText';
import { listenAll } from '@/lib/tauriSafe';
import { usageData, type UsageReport } from '@/lib/usageData';

const CHECK_EVERY_MS = 60_000;

type Step = 'ask' | 'details' | 'accepted' | 'refused';

/** Outra janela aberta ou o app escondido: o pedido espera. */
const busy = () => document.visibilityState !== 'visible' || !!document.querySelector('[role="dialog"], [role="alertdialog"]');

/**
 * Pede a autorização dos dados de uso, uma vez só, depois do terceiro resumo pronto.
 * Fechar vale como "Agora não". Quem decide a hora é o Rust (`usage_data.rs`).
 */
export function UsageDataDialog() {
  const [report, setReport] = useState<UsageReport | null>(null);
  const [step, setStep] = useState<Step>('ask');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [away, setAway] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const check = async () => {
      if (busy()) return;
      try {
        const status = await usageData.status();
        if (!active || !status?.ask || busy()) return;
        // Marca antes de mostrar: se não der para gravar, não pergunta.
        await usageData.asked();
        if (!active) return;
        clearInterval(timer);
        setReport(status.report);
      } catch {
        // Sem resposta do Rust, nada a perguntar.
      }
    };
    timer = setInterval(() => void check(), CHECK_EVERY_MS);
    void check();
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  // Uma reunião vem antes do pedido: ele sai da frente e só volta depois dela.
  useEffect(() => listenAll({
    'auto-record-prompt': () => setAway(true),
    'recording-starting': () => setAway(true),
    'recording-started': () => setAway(true),
  }), []);
  useEffect(() => {
    if (!away) return;
    const timer = setInterval(() => {
      if (busy()) return;
      void usageData.status().then((status) => { if (!status.recording && !busy()) setAway(false); }).catch(() => undefined);
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [away]);

  if (!report || away) return null;

  const choose = async (enabled: boolean, next: Step | null) => {
    setSaving(true);
    setFailure(null);
    try {
      await usageData.choose(enabled);
      if (next) setStep(next);
      else setReport(null);
    } catch (error) {
      setFailure(errorText(error, 'Não foi possível salvar a sua escolha. Tente de novo.'));
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    if (saving) return;
    if (step === 'accepted' || step === 'refused') setReport(null);
    // O pedido já está marcado como feito: mesmo se falhar ao gravar, vale como recusa.
    else void usageData.choose(false).catch(() => undefined).finally(() => setReport(null));
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto" onPointerDownOutside={(event) => event.preventDefault()}>
        {step === 'ask' && (
          <>
            <DialogHeader>
              <DialogTitle>Quer ajudar a melhorar o Meetily?</DialogTitle>
              <DialogDescription>
                Uma vez por semana, o app pode nos enviar um resumo de quais funções você usou e do que falhou. Ele não leva seu nome, e-mail nem código do computador.
              </DialogDescription>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              Nunca enviamos áudio, transcrições, resumos, nomes ou qualquer texto seu.
            </p>
            <Button type="button" variant="link" className="h-auto justify-self-start p-0" onClick={() => setStep('details')}>
              Ver exatamente o que é enviado
            </Button>
            {failure && <p className="text-sm text-danger" role="alert">{failure}</p>}
            <div className="grid grid-cols-2 gap-3">
              <Button type="button" variant="outline" disabled={saving} onClick={() => void choose(false, 'refused')}>Agora não</Button>
              <Button type="button" variant="outline" disabled={saving} onClick={() => void choose(true, 'accepted')}>Quero ajudar</Button>
            </div>
            <p className="text-[13px] text-muted-foreground">
              Recusar não muda nada no app. Você pode mudar de ideia em Configurações, Privacidade.
            </p>
          </>
        )}
        {step === 'details' && (
          <>
            <DialogHeader>
              <DialogTitle>O que seria enviado hoje</DialogTitle>
              <DialogDescription>
                Este é o resumo completo. As quantidades vão em faixas, e cada envio é apagado em até 90 dias.
              </DialogDescription>
            </DialogHeader>
            <UsageReportTable report={report} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStep('ask')}>Voltar</Button>
            </DialogFooter>
          </>
        )}
        {(step === 'accepted' || step === 'refused') && (
          <>
            <DialogHeader>
              <DialogTitle>{step === 'accepted' ? 'Obrigado pela ajuda' : 'Tudo bem, nada será enviado'}</DialogTitle>
              <DialogDescription>
                {step === 'accepted'
                  ? 'O primeiro resumo sai daqui a uma semana. Para ler ou desligar, abra Configurações, Privacidade.'
                  : 'Não vamos perguntar de novo. Se mudar de ideia, abra Configurações, Privacidade.'}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReport(null)}>Fechar</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
