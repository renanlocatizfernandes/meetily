'use client';

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FeedbackLink } from '@/components/Privacy/FeedbackLink';

interface CrashNoticeProps {
  title: string;
  onRetry: () => void;
  retryLabel?: string;
}

/** Aviso no lugar da parte da tela que falhou. A gravação roda no Rust e não depende dela. */
export function CrashNotice({ title, onRetry, retryLabel = 'Tentar de novo' }: CrashNoticeProps) {
  return (
    <div role="alert" className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 p-6 text-center">
      <AlertTriangle className="h-6 w-6 text-warning" aria-hidden />
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        As reuniões salvas não foram afetadas. Se houver uma gravação em andamento, ela continua.
      </p>
      <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={onRetry}>
        <RotateCcw className="h-3.5 w-3.5" aria-hidden />
        {retryLabel}
      </Button>
      <FeedbackLink />
    </div>
  );
}

interface BoundaryProps {
  title: string;
  children: React.ReactNode;
}

/** Segura o erro de um pedaço da tela para o resto continuar funcionando. */
export class CrashBoundary extends React.Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Screen section failed:', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <CrashNotice title={this.props.title} onRetry={() => this.setState({ failed: false })} />;
  }
}
