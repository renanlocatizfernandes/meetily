/**
 * O que a linha da reunião está fazendo, para o giro e para o leitor de tela.
 * Um texto só, mesmo quando o título e o piloto automático trabalham juntos.
 */
export function rowStatusLabel(titleBusy: boolean, autopilotRunning: boolean): string | null {
  if (titleBusy && autopilotRunning) return 'Gerando título e piloto automático trabalhando';
  if (titleBusy) return 'Gerando título';
  if (autopilotRunning) return 'Piloto automático trabalhando';
  return null;
}
