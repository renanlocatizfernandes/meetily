/** Estados do resumo, como a página os informa à barra da aba Resumo. */
export type SummaryStatus = 'idle' | 'processing' | 'summarizing' | 'regenerating' | 'completed' | 'error';

export type GenerateButtonMode = 'stop' | 'regenerate' | 'hidden';

/**
 * O botão de gerar da barra. Sem resumo ele some: o vazio da aba já tem
 * "Gerar resumo" no meio da tela, e dois botões iguais confundiam.
 */
export function generateButtonMode(hasSummary: boolean, status: SummaryStatus): GenerateButtonMode {
  if (status === 'processing' || status === 'summarizing' || status === 'regenerating') return 'stop';
  return hasSummary ? 'regenerate' : 'hidden';
}
