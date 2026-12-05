'use client';

import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { listToText, tasksToText, type AutopilotDigest } from '@/lib/autopilot';

export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error('Não foi possível copiar');
  }
}

export function Group({ title, onCopy, children }: { title: string; onCopy?: () => void; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
        {onCopy && (
          <Button variant="ghost" size="sm" className="h-6 gap-1 px-1.5 text-xs text-muted-foreground" onClick={onCopy}>
            <Copy className="h-3 w-3" aria-hidden />
            Copiar
          </Button>
        )}
      </div>
      {children}
    </div>
  );
}

function TasksGroup({ tasks }: Pick<AutopilotDigest, 'tasks'>) {
  if (tasks.length === 0) return null;
  return (
    <Group title="Tarefas" onCopy={() => copyText(tasksToText(tasks), 'Tarefas copiadas')}>
      <ul className="space-y-1">
        {tasks.map((task, index) => (
          <li key={`${index}-${task.text}`} className="flex flex-wrap items-baseline gap-x-2">
            <span>{task.text}</span>
            {task.owner && <span className="text-xs text-muted-foreground">· {task.owner}</span>}
            {task.due && <span className="text-xs text-muted-foreground">· até {task.due}</span>}
          </li>
        ))}
      </ul>
    </Group>
  );
}

function ItemsGroup({ title, items, copied }: { title: string; items: string[]; copied: string }) {
  if (items.length === 0) return null;
  return (
    <Group title={title} onCopy={() => copyText(listToText(title, items), copied)}>
      <ul className="list-disc space-y-1 pl-5">
        {items.map((item, index) => (
          <li key={`${index}-${item}`}>{item}</li>
        ))}
      </ul>
    </Group>
  );
}

/** Tasks, decisions and open points of an autopilot run, each with "Copiar". */
export function AutopilotLists({ digest, order = 'tasks-first' }: { digest: AutopilotDigest; order?: 'tasks-first' | 'tasks-last' }) {
  const tasks = <TasksGroup tasks={digest.tasks} />;
  return (
    <>
      {order === 'tasks-first' && tasks}
      <ItemsGroup title="Decisões" items={digest.decisions} copied="Decisões copiadas" />
      <ItemsGroup title="Pendências" items={digest.pending} copied="Pendências copiadas" />
      {order === 'tasks-last' && tasks}
    </>
  );
}
