/**
 * Optional Cross-Platform Browser Game Portal Adapter.
 * Automatically detects and bridges:
 *  - CrazyGames SDK v3 (window.CrazyGames.SDK)
 *  - Poki SDK v2 (window.PokiSDK)
 *  - GameDistribution SDK (window.gdsdk / GD_OPTIONS)
 *  - itch.io HTML5 iframe hosting (itch.zone / itch.io / hwcdn.net)
 *  - Direct standalone web hosting (default, zero external SDK required)
 */

import {
  exitDocumentFullscreen,
  isDocumentFullscreen,
  requestElementFullscreen,
} from './browserCompat';

export type PortalId =
  | 'crazygames'
  | 'poki'
  | 'gamedistribution'
  | 'itchio'
  | 'web-standalone';

export interface PlatformAdapter {
  readonly platformName: PortalId;
  initialize(): Promise<void>;
  loadingStart(): void;
  loadingStop(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  happytime(): void;
  requestFullscreen(el?: HTMLElement): Promise<boolean>;
  exitFullscreen(): Promise<void>;
  isFullscreen(): boolean;
  showAd(type: 'midgame' | 'rewarded'): Promise<boolean>;
  onExternalPauseChange(cb: (paused: boolean) => void): () => void;
  onExternalMuteChange(cb: (muted: boolean) => void): () => void;
}

export interface CrazyGamesSDKLike {
  init?: () => Promise<void>;
  game?: {
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    loadingStart?: () => void;
    loadingStop?: () => void;
    happytime?: () => void;
    settings?: { muteAudio?: boolean };
    addSettingsChangeListener?: (cb: (settings: { muteAudio?: boolean }) => void) => void;
  };
  ad?: {
    requestAd?: (
      type: 'midgame' | 'rewarded',
      callbacks?: {
        adStarted?: () => void;
        adFinished?: () => void;
        adError?: (err?: unknown) => void;
      }
    ) => void;
  };
}

export interface PokiSDKLike {
  init?: () => Promise<void>;
  setDebug?: (debug: boolean) => void;
  gameLoadingStart?: () => void;
  gameLoadingFinished?: () => void;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  commercialBreak?: (onStart?: () => void) => Promise<void>;
  rewardedBreak?: (onStart?: () => void) => Promise<boolean>;
}

export interface GameDistributionSDKLike {
  showAd?: (type?: 'interstitial' | 'rewarded') => Promise<void> | void;
  preloadAd?: (type?: 'interstitial' | 'rewarded') => Promise<void> | void;
}

export interface PlatformHostWindow {
  location?: { hostname?: string; href?: string };
  document?: { referrer?: string };
  CrazyGames?: { SDK?: CrazyGamesSDKLike };
  PokiSDK?: PokiSDKLike;
  gdsdk?: GameDistributionSDKLike;
  GD_OPTIONS?: {
    onEvent?: (event: { name?: string }) => void;
  };
}

declare global {
  interface Window {
    CrazyGames?: { SDK?: CrazyGamesSDKLike };
    PokiSDK?: PokiSDKLike;
    gdsdk?: GameDistributionSDKLike;
    GD_OPTIONS?: {
      onEvent?: (event: { name?: string }) => void;
    };
  }
}

function isItchHost(win: PlatformHostWindow): boolean {
  const host = (win.location?.hostname ?? '').toLowerCase();
  const ref = (win.document?.referrer ?? '').toLowerCase();
  return (
    host.includes('itch.zone') ||
    host.includes('itch.io') ||
    host.includes('hwcdn.net') ||
    ref.includes('itch.io')
  );
}

export class BrowserPlatformAdapter implements PlatformAdapter {
  private readonly host: PlatformHostWindow | null;
  private initialized = false;
  private gameplayActive = false;
  private pauseListeners = new Set<(paused: boolean) => void>();
  private muteListeners = new Set<(muted: boolean) => void>();
  public platformName: PortalId = 'web-standalone';

  constructor(host?: PlatformHostWindow | null) {
    this.host =
      host !== undefined
        ? host
        : typeof window !== 'undefined'
        ? (window as unknown as PlatformHostWindow)
        : null;
    this.platformName = this.detectPortal();
  }

  private detectPortal(): PortalId {
    const h = this.host;
    if (!h) return 'web-standalone';
    if (h.CrazyGames?.SDK) return 'crazygames';
    if (h.PokiSDK) return 'poki';
    if (h.gdsdk || h.GD_OPTIONS) return 'gamedistribution';
    if (isItchHost(h)) return 'itchio';
    return 'web-standalone';
  }

  private notifyPause(paused: boolean): void {
    for (const cb of this.pauseListeners) {
      try {
        cb(paused);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  private notifyMute(muted: boolean): void {
    for (const cb of this.muteListeners) {
      try {
        cb(muted);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    const h = this.host;
    if (!h) return;

    this.platformName = this.detectPortal();

    try {
      if (this.platformName === 'crazygames' && h.CrazyGames?.SDK) {
        await h.CrazyGames.SDK.init?.();
        if (h.CrazyGames.SDK.game?.settings?.muteAudio) {
          this.notifyMute(true);
        }
        h.CrazyGames.SDK.game?.addSettingsChangeListener?.((s) => {
          if (typeof s?.muteAudio === 'boolean') {
            this.notifyMute(s.muteAudio);
          }
        });
      } else if (this.platformName === 'poki' && h.PokiSDK) {
        await h.PokiSDK.init?.();
        h.PokiSDK.setDebug?.(false);
      } else if (this.platformName === 'gamedistribution' && h.GD_OPTIONS) {
        const prevOnEvent = h.GD_OPTIONS.onEvent;
        h.GD_OPTIONS.onEvent = (event) => {
          prevOnEvent?.(event);
          if (event?.name === 'SDK_GAME_PAUSE') {
            this.notifyPause(true);
            this.notifyMute(true);
          } else if (event?.name === 'SDK_GAME_START') {
            this.notifyMute(false);
            this.notifyPause(false);
          }
        };
      }
    } catch {
      this.platformName = 'web-standalone';
    }
  }

  loadingStart(): void {
    const h = this.host;
    if (!h) return;
    try {
      h.CrazyGames?.SDK?.game?.loadingStart?.();
      h.PokiSDK?.gameLoadingStart?.();
    } catch {
      // Safe no-op when portal SDK is absent
    }
  }

  loadingStop(): void {
    const h = this.host;
    if (!h) return;
    try {
      h.CrazyGames?.SDK?.game?.loadingStop?.();
      h.PokiSDK?.gameLoadingFinished?.();
    } catch {
      // Safe no-op
    }
  }

  gameplayStart(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    const h = this.host;
    if (!h) return;
    try {
      h.CrazyGames?.SDK?.game?.gameplayStart?.();
      h.PokiSDK?.gameplayStart?.();
    } catch {
      // Safe no-op
    }
  }

  gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    const h = this.host;
    if (!h) return;
    try {
      h.CrazyGames?.SDK?.game?.gameplayStop?.();
      h.PokiSDK?.gameplayStop?.();
    } catch {
      // Safe no-op
    }
  }

  happytime(): void {
    const h = this.host;
    if (!h) return;
    try {
      h.CrazyGames?.SDK?.game?.happytime?.();
    } catch {
      // Safe no-op
    }
  }

  async requestFullscreen(el?: HTMLElement): Promise<boolean> {
    return requestElementFullscreen(el);
  }

  async exitFullscreen(): Promise<void> {
    return exitDocumentFullscreen();
  }

  isFullscreen(): boolean {
    return isDocumentFullscreen();
  }

  async showAd(type: 'midgame' | 'rewarded'): Promise<boolean> {
    const h = this.host;
    if (!h) return false;

    try {
      if (this.platformName === 'crazygames' && h.CrazyGames?.SDK?.ad?.requestAd) {
        return await new Promise<boolean>((resolve) => {
          h.CrazyGames!.SDK!.ad!.requestAd!(type, {
            adStarted: () => {
              this.notifyPause(true);
              this.notifyMute(true);
            },
            adFinished: () => {
              this.notifyMute(false);
              this.notifyPause(false);
              resolve(true);
            },
            adError: () => {
              this.notifyMute(false);
              this.notifyPause(false);
              resolve(false);
            },
          });
        });
      }

      if (this.platformName === 'poki' && h.PokiSDK) {
        if (type === 'rewarded' && h.PokiSDK.rewardedBreak) {
          const rewarded = await h.PokiSDK.rewardedBreak(() => {
            this.notifyPause(true);
            this.notifyMute(true);
          });
          this.notifyMute(false);
          this.notifyPause(false);
          return Boolean(rewarded);
        }
        if (type === 'midgame' && h.PokiSDK.commercialBreak) {
          await h.PokiSDK.commercialBreak(() => {
            this.notifyPause(true);
            this.notifyMute(true);
          });
          this.notifyMute(false);
          this.notifyPause(false);
          return true;
        }
      }

      if (this.platformName === 'gamedistribution' && h.gdsdk?.showAd) {
        this.notifyPause(true);
        this.notifyMute(true);
        await h.gdsdk.showAd(type === 'rewarded' ? 'rewarded' : 'interstitial');
        this.notifyMute(false);
        this.notifyPause(false);
        return true;
      }
    } catch {
      this.notifyMute(false);
      this.notifyPause(false);
    }

    // Never fake successful ads when no actual portal ad SDK is configured
    return false;
  }

  onExternalPauseChange(cb: (paused: boolean) => void): () => void {
    this.pauseListeners.add(cb);
    return () => {
      this.pauseListeners.delete(cb);
    };
  }

  onExternalMuteChange(cb: (muted: boolean) => void): () => void {
    this.muteListeners.add(cb);
    return () => {
      this.muteListeners.delete(cb);
    };
  }
}

export function createPlatformAdapter(host?: PlatformHostWindow | null): PlatformAdapter {
  return new BrowserPlatformAdapter(host);
}

export const platformAdapter: PlatformAdapter = new BrowserPlatformAdapter();
