'use client';

import React, { useEffect, useState } from 'react';
import { BookOpen, FileDown, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import { errorText } from '@/lib/tauriSafe';
import {
  exportMeetingFile,
  exportToObsidian,
  getWorkspaceSettings,
  obsidianNoteFor,
  openObsidianNote,
  type ExportFormat,
} from '@/lib/workspace';

interface ItemProps {
  onSelect?: (event: Event) => void;
  children?: React.ReactNode;
}

/** Salva a reunião em um arquivo (.txt ou .md), com o diálogo de salvar do sistema. */
export async function saveMeetingFile(meetingId: string, format: ExportFormat): Promise<void> {
  try {
    const path = await exportMeetingFile(meetingId, format);
    if (path) toast.success('Arquivo salvo', { description: path });
  } catch (error) {
    toast.error('Não foi possível exportar', { description: errorText(error) });
  }
}

/**
 * Cria ou atualiza a nota da reunião no Obsidian. Sem cofre conectado, chama
 * `connectVault` (abre a integração nas configurações). Devolve `true` se a nota foi gravada.
 */
export async function sendMeetingToObsidian(
  meetingId: string,
  { hasVault, hasNote, connectVault }: { hasVault: boolean; hasNote: boolean; connectVault: () => void },
): Promise<boolean> {
  if (!hasVault) {
    toast.info('Conecte um cofre do Obsidian primeiro');
    connectVault();
    return false;
  }
  try {
    const note = await exportToObsidian(meetingId, false);
    toast.success(hasNote ? 'Nota atualizada no Obsidian' : 'Nota criada no Obsidian', {
      description: note.path,
      action: { label: 'Abrir', onClick: () => void openObsidianNote(meetingId).catch(() => undefined) },
    });
    return true;
  } catch (error) {
    toast.error('Não foi possível enviar ao Obsidian', { description: errorText(error) });
    return false;
  }
}

/** Mesmo comando, para quem não tem o estado do cofre à mão (menu bar do Mac). */
export async function sendMeetingToObsidianNow(meetingId: string, connectVault: () => void): Promise<boolean> {
  const [settings, note] = await Promise.all([getWorkspaceSettings(), obsidianNoteFor(meetingId)]);
  return sendMeetingToObsidian(meetingId, {
    hasVault: settings.obsidianVault !== '',
    hasNote: !!note?.exists,
    connectVault,
  });
}

/** Itens "Exportar" e "Obsidian" do menu da reunião. */
export function ExportMenuItems({ meetingId, Item }: { meetingId: string; Item: React.ComponentType<ItemProps> }) {
  const router = useRouter();
  const [hasVault, setHasVault] = useState(false);
  const [hasNote, setHasNote] = useState(false);

  useEffect(() => {
    getWorkspaceSettings().then((settings) => setHasVault(settings.obsidianVault !== ''));
    obsidianNoteFor(meetingId).then((note) => setHasNote(!!note?.exists));
  }, [meetingId]);

  const saveFile = (format: ExportFormat) => saveMeetingFile(meetingId, format);

  const sendToObsidian = async () => {
    const sent = await sendMeetingToObsidian(meetingId, {
      hasVault,
      hasNote,
      connectVault: () => router.push('/settings?tab=integrations'),
    });
    if (sent) setHasNote(true);
  };

  return (
    <>
      <Item onSelect={() => void saveFile('txt')}>
        <FileText /> Exportar em texto (.txt)
      </Item>
      <Item onSelect={() => void saveFile('md')}>
        <FileDown /> Exportar em Markdown (.md)
      </Item>
      <Item onSelect={() => void sendToObsidian()}>
        <BookOpen /> {hasNote ? 'Atualizar no Obsidian' : 'Enviar ao Obsidian'}
      </Item>
      {hasNote && (
        <Item
          onSelect={() =>
            void openObsidianNote(meetingId).catch((error) =>
              toast.error('Não foi possível abrir o Obsidian', { description: errorText(error) }),
            )
          }
        >
          <BookOpen /> Abrir no Obsidian
        </Item>
      )}
    </>
  );
}
