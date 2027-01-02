'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { PrivacyPolicyLink } from '@/components/PrivacyPolicyLink';
import { UsageReportTable } from '@/components/Privacy/UsageReportTable';
import { SettingsCard, SettingSwitch } from '@/components/settings/SettingsCard';
import { errorText } from '@/lib/errorText';
import { usageData, usageDate, type UsageDataStatus } from '@/lib/usageData';

/** Configurações, Privacidade: liga, desliga e mostra o último resumo enviado. */
export function UsageDataCard() {
  const [status, setStatus] = useState<UsageDataStatus | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    usageData.status().then((value) => { if (active) setStatus(value); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const change = async (enabled: boolean) => {
    setSaving(true);
    try {
      setStatus(await usageData.choose(enabled));
    } catch (error) {
      toast.error('Não foi possível salvar a sua escolha', { description: errorText(error) });
    } finally {
      setSaving(false);
    }
  };

  const shown = status?.lastSent?.report ?? status?.report;
  return (
    <SettingsCard title="Privacidade" action={<span className="text-[13px] text-muted-foreground"><PrivacyPolicyLink /></span>}>
      <SettingSwitch
        id="usage-data"
        label="Enviar dados de uso"
        hint="Um resumo por semana, sem nome, e-mail nem código do computador."
        checked={status?.enabled ?? false}
        disabled={!status || saving}
        onCheckedChange={(enabled) => void change(enabled)}
      />
      {status && !status.enabled && (
        <p className="mt-3 text-[13px] text-muted-foreground">Nada é enviado. O que já saiu é apagado em até 90 dias.</p>
      )}
      {status && shown && (status.enabled || status.lastSent) && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[13px] font-medium">
            {status.lastSent ? `Último resumo enviado, em ${usageDate(status.lastSent.on)}` : 'Nada foi enviado ainda. Ver o que seria enviado hoje'}
          </summary>
          <div className="mt-2"><UsageReportTable report={shown} /></div>
        </details>
      )}
    </SettingsCard>
  );
}
