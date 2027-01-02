import { invoke } from '@tauri-apps/api/core';

/** O envio inteiro, montado em `usage_data.rs`. A tela só dá nome aos campos. */
export type UsageReport = Record<string, string>;

export interface UsageDataStatus {
  enabled: boolean;
  /** Hora de mostrar o pedido, que aparece uma vez só. */
  ask: boolean;
  recording: boolean;
  report: UsageReport;
  lastSent: { on: string; report: UsageReport } | null;
}

export const usageData = {
  status: () => invoke<UsageDataStatus>('usage_data_status'),
  asked: () => invoke<void>('usage_data_asked'),
  choose: (enabled: boolean) => invoke<UsageDataStatus>('usage_data_choose', { enabled }),
};

const BANDS: Record<string, string> = { '0': '0', '1-2': '1 a 2', '3-5': '3 a 5', '6-10': '6 a 10', '10+': 'Mais de 10' };
const NAMES: Record<string, string> = {
  app: 'App',
  versao: 'Versão',
  sistema: 'Sistema',
  sistema_versao: 'Versão do sistema',
  processador: 'Processador',
  memoria: 'Memória',
  idioma: 'Idioma do app',
  dias_usados: 'Dias de uso na semana',
  instalado_ha: 'Tempo de instalação',
  gravadas: 'Reuniões gravadas',
  importadas: 'Reuniões importadas',
  resumos_local: 'Resumos com IA local',
  resumos_nuvem: 'Resumos com IA na nuvem',
  ajuda_ao_vivo: 'Ajuda ao vivo',
  tarefas: 'Tarefas',
  perguntas: 'Perguntas',
  exportacao: 'Exportação',
  falha_microfone: 'Falha: permissão do microfone',
  falha_som_computador: 'Falha: permissão do som do computador',
  falha_download_modelo: 'Falha: download do modelo',
  falha_transcricao: 'Falha: transcrição',
  falha_resumo: 'Falha: resumo',
  falha_fechamento: 'Falha: fechamento inesperado',
};
const VALUES: Record<string, Record<string, string>> = {
  app: { meetily: 'Meetily' },
  sistema: { macos: 'macOS', windows: 'Windows', linux: 'Linux', outro: 'Outro' },
  processador: { apple: 'Apple', intel: 'Intel', outro: 'Outro' },
  memoria: { ate_8: 'Até 8 GB', '9_16': '9 a 16 GB', '17_32': '17 a 32 GB', mais_de_32: 'Mais de 32 GB' },
  idioma: { pt: 'Português' },
  instalado_ha: {
    primeira_semana: 'Primeira semana',
    primeiro_mes: 'Primeiro mês',
    ate_6_meses: 'Até 6 meses',
    mais_de_6_meses: 'Mais de 6 meses',
  },
};

/**
 * As linhas da tela, uma para cada campo do envio. Campo ou valor sem nome aqui aparece
 * como está: a pessoa precisa ver tudo o que sai, mesmo que falte a tradução.
 */
export function usageRows(report: UsageReport): Array<{ field: string; label: string; value: string }> {
  const order = Object.keys(NAMES);
  const rank = (field: string) => (order.includes(field) ? order.indexOf(field) : order.length);
  return Object.entries(report)
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([field, value]) => ({
      field,
      label: NAMES[field] ?? field,
      value: (VALUES[field]?.[value] ?? (field === 'versao' || field === 'sistema_versao' ? value : BANDS[value] ?? value)) || 'Desconhecida',
    }));
}

/** "2027-01-09" vira "9 de janeiro de 2027", sem passar pelo fuso. */
export function usageDate(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
}
