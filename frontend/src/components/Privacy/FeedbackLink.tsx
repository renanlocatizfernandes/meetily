import { invoke } from '@tauri-apps/api/core';
import { toast } from 'sonner';
import { errorText } from '@/lib/errorText';
import { cn } from '@/lib/utils';

/** Abre o e-mail da pessoa, já com a versão do app e do sistema. Nada sai sem ela enviar. */
export function FeedbackLink({ className }: { className?: string }) {
  const open = () => invoke('open_feedback_email').catch((error) => {
    toast.error('Não foi possível abrir o e-mail', { description: errorText(error) });
  });
  return (
    <button
      type="button"
      className={cn('text-[13px] text-muted-foreground underline underline-offset-2 hover:text-foreground', className)}
      onClick={() => void open()}
    >
      Não funcionou? Conte para a gente
    </button>
  );
}
