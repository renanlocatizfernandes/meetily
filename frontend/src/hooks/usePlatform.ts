import { useState, useEffect } from 'react';

export type Platform = 'macos' | 'windows' | 'linux' | 'unknown';

// Extend Window type to include Tauri internals
declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

/**
 * Detect platform from user agent (fallback method)
 */
function detectPlatformFromUserAgent(): Platform {
  if (typeof navigator === 'undefined') return 'unknown';

  const userAgent = `${navigator.platform || ''} ${navigator.userAgent}`.toLowerCase();
  if (userAgent.includes('mac')) {
    return 'macos';
  } else if (userAgent.includes('win')) {
    return 'windows';
  } else if (userAgent.includes('linux')) {
    return 'linux';
  }
  return 'unknown';
}

/**
 * Hook to detect the current platform.
 *
 * The WebView's own platform string is enough (WKWebView reports "MacIntel",
 * WebView2 "Win32", WebKitGTK "Linux …"), is synchronous and needs no native
 * plugin. The previous `@tauri-apps/plugin-os` call always failed, because the
 * plugin is not registered in the Rust app, and only then fell back to this.
 * @returns The current platform
 */
export function usePlatform(): Platform {
  const [currentPlatform, setCurrentPlatform] = useState<Platform>(() => detectPlatformFromUserAgent());

  useEffect(() => {
    // Recomputed after mount so a server-rendered "unknown" is corrected.
    setCurrentPlatform(detectPlatformFromUserAgent());
  }, []);

  return currentPlatform;
}

/**
 * Simple helper to check if the current platform is Linux
 * @returns true if running on Linux
 */
export function useIsLinux(): boolean {
  const currentPlatform = usePlatform();
  return currentPlatform === 'linux';
}
