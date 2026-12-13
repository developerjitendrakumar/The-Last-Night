/**
 * Cross-browser capability, WebGL, Pointer Lock, Fullscreen, Touch, and Audio
 * compatibility helpers targeting Chrome, Edge, Firefox, Safari, and Android Chrome.
 */

export interface WebGLCapabilities {
  supported: boolean;
  version: 'webgl2' | 'webgl1' | 'none';
  isSoftware: boolean;
  rendererLabel: string;
  maxTextureSize: number;
}

export type ViewportOrientation = 'landscape' | 'portrait';

export interface TouchDetectionEnv {
  innerWidth: number;
  innerHeight: number;
  maxTouchPoints: number;
  hasOntouchstart: boolean;
  coarsePointer: boolean;
  finePointer: boolean;
  search?: string;
}

export function detectWebGLCapabilities(): WebGLCapabilities {
  if (typeof document === 'undefined') {
    return {
      supported: false,
      version: 'none',
      isSoftware: true,
      rendererLabel: 'headless',
      maxTextureSize: 512,
    };
  }
  try {
    const canvas = document.createElement('canvas');
    let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
    let version: 'webgl2' | 'webgl1' | 'none' = 'none';

    gl = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
    if (gl) {
      version = 'webgl2';
    } else {
      gl =
        (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
        (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
      if (gl) version = 'webgl1';
    }

    if (!gl) {
      return {
        supported: false,
        version: 'none',
        isSoftware: true,
        rendererLabel: 'unavailable',
        maxTextureSize: 0,
      };
    }

    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererLabel = String(
      gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''
    );
    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
    const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererLabel);

    // Immediately release probe context so we never hit browser WebGL context limits (8-16 max)
    gl.getExtension('WEBGL_lose_context')?.loseContext();

    return {
      supported: true,
      version,
      isSoftware,
      rendererLabel,
      maxTextureSize,
    };
  } catch {
    return {
      supported: false,
      version: 'none',
      isSoftware: true,
      rendererLabel: 'error',
      maxTextureSize: 0,
    };
  }
}

export function detectTouchEnvironment(env?: TouchDetectionEnv): boolean {
  const e: TouchDetectionEnv =
    env ??
    (typeof window !== 'undefined'
      ? {
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          maxTouchPoints: navigator?.maxTouchPoints ?? 0,
          hasOntouchstart: 'ontouchstart' in window,
          coarsePointer: Boolean(window.matchMedia?.('(pointer: coarse)')?.matches),
          finePointer: Boolean(window.matchMedia?.('(pointer: fine)')?.matches),
          search: window.location?.search ?? '',
        }
      : {
          innerWidth: 1440,
          innerHeight: 900,
          maxTouchPoints: 0,
          hasOntouchstart: false,
          coarsePointer: false,
          finePointer: true,
          search: '',
        });

  if (e.search) {
    const params = new URLSearchParams(e.search);
    if (params.get('touch') === '1') return true;
    if (params.get('touch') === '0') return false;
  }

  if (e.coarsePointer) return true;
  if (e.maxTouchPoints > 0 && !e.finePointer) return true;
  if (e.hasOntouchstart && Math.min(e.innerWidth, e.innerHeight) <= 950) return true;
  return false;
}

export function getViewportOrientation(width: number, height: number): ViewportOrientation {
  return width >= height ? 'landscape' : 'portrait';
}

export function shouldShowLandscapeHint(
  width: number,
  height: number,
  isTouch: boolean
): boolean {
  return isTouch && height > width * 1.12 && width < 640;
}

export function isAudioStateResumable(state: string): boolean {
  return state === 'suspended' || state === 'interrupted';
}

const PORTAL_SCROLL_KEYS = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

export function isPortalScrollKey(code: string): boolean {
  return PORTAL_SCROLL_KEYS.has(code);
}

// =============================================================================
// Cross-Browser Fullscreen (Chrome, Edge, Firefox, Safari / iPadOS)
// =============================================================================

interface PrefixedDocument extends Document {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
  webkitPointerLockElement?: Element | null;
  mozPointerLockElement?: Element | null;
  webkitExitPointerLock?: () => void;
  mozExitPointerLock?: () => void;
}

interface PrefixedElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
  webkitRequestPointerLock?: () => void;
  mozRequestPointerLock?: () => void;
}

export function isDocumentFullscreen(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): boolean {
  if (!doc) return false;
  const p = doc as PrefixedDocument;
  return Boolean(
    doc.fullscreenElement ||
      p.webkitFullscreenElement ||
      p.mozFullScreenElement ||
      p.msFullscreenElement
  );
}

export async function requestElementFullscreen(el?: HTMLElement): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const target = (el ?? document.documentElement) as PrefixedElement;
  try {
    if (typeof target.requestFullscreen === 'function') {
      await target.requestFullscreen();
      return true;
    }
    if (typeof target.webkitRequestFullscreen === 'function') {
      await target.webkitRequestFullscreen();
      return true;
    }
    if (typeof target.mozRequestFullScreen === 'function') {
      await target.mozRequestFullScreen();
      return true;
    }
    if (typeof target.msRequestFullscreen === 'function') {
      await target.msRequestFullscreen();
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function exitDocumentFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  const p = document as PrefixedDocument;
  try {
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      await document.exitFullscreen();
    } else if (p.webkitFullscreenElement && typeof p.webkitExitFullscreen === 'function') {
      await p.webkitExitFullscreen();
    } else if (p.mozFullScreenElement && typeof p.mozCancelFullScreen === 'function') {
      await p.mozCancelFullScreen();
    } else if (p.msFullscreenElement && typeof p.msExitFullscreen === 'function') {
      await p.msExitFullscreen();
    }
  } catch {
    // Ignore rejection when document is not active or fullscreen was exited by ESC
  }
}

// =============================================================================
// Cross-Browser Pointer Lock (Chrome, Edge, Firefox, Safari)
// =============================================================================

export function getPointerLockElement(
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): Element | null {
  if (!doc) return null;
  const p = doc as PrefixedDocument;
  return doc.pointerLockElement || p.webkitPointerLockElement || p.mozPointerLockElement || null;
}

export function requestElementPointerLock(el: HTMLElement | null | undefined): void {
  if (!el) return;
  const target = el as PrefixedElement;
  try {
    if (typeof target.requestPointerLock === 'function') {
      const result = target.requestPointerLock() as unknown;
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => {
          // Expected when pointer lock is requested immediately after Escape or in sandboxed iframe
        });
      }
      return;
    }
    if (typeof target.webkitRequestPointerLock === 'function') {
      target.webkitRequestPointerLock();
      return;
    }
    if (typeof target.mozRequestPointerLock === 'function') {
      target.mozRequestPointerLock();
    }
  } catch {
    // Graceful fallback: drag-to-look stays functional when pointer lock is unsupported
  }
}

export function exitDocumentPointerLock(): void {
  if (typeof document === 'undefined') return;
  const p = document as PrefixedDocument;
  try {
    if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      document.exitPointerLock();
    } else if (p.webkitPointerLockElement && typeof p.webkitExitPointerLock === 'function') {
      p.webkitExitPointerLock();
    } else if (p.mozPointerLockElement && typeof p.mozExitPointerLock === 'function') {
      p.mozExitPointerLock();
    }
  } catch {
    // Ignore pointer lock exit errors
  }
}
