'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getAutopilotResult, listenAutopilotEvents, type AutopilotResult } from '@/lib/autopilot';

/**
 * The autopilot result of one meeting, kept current by its progress and finish events.
 * Never throws: outside the desktop app the result simply stays null.
 */
export function useAutopilotResult(meetingId: string, onFinished?: () => void) {
  const [result, setResult] = useState<AutopilotResult | null>(null);
  // Grows each time a run of this meeting finishes, so cards can drop their own "busy" state.
  const [finishedSeq, setFinishedSeq] = useState(0);
  // Progress events trigger overlapping loads; only the newest one may update the result.
  const loadSeq = useRef(0);
  // Callers pass a new callback on every render; a ref keeps the listeners stable.
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  const reload = useCallback(async () => {
    const id = ++loadSeq.current;
    const value = await getAutopilotResult(meetingId);
    if (id === loadSeq.current) setResult(value);
  }, [meetingId]);

  useEffect(() => {
    setResult(null);
    void reload();
  }, [reload]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    listenAutopilotEvents({
      onProgress: (event) => {
        if (event.meetingId === meetingId) void reload();
      },
      onFinished: (event) => {
        if (event.meetingId !== meetingId) return;
        void reload();
        setFinishedSeq((value) => value + 1);
        onFinishedRef.current?.();
      },
    }).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [meetingId, reload]);

  return { result, reload, finishedSeq };
}
