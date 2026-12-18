import React from 'react';
import { useGameStore } from '../stores/gameStore';

interface CutsceneOverlayProps {
  onSkip: () => void;
}

export const CutsceneOverlay: React.FC<CutsceneOverlayProps> = ({ onSkip }) => {
  const cutsceneKind = useGameStore((s) => s.cutsceneKind);
  const subtitle = useGameStore((s) => s.cutsceneSubtitle);
  const caption = useGameStore((s) => s.cutsceneCaption);
  const fadeAlpha = useGameStore((s) => s.cutsceneFadeAlpha);
  const allowSkip = useGameStore((s) => s.cutsceneAllowSkip);
  const damageFlash = useGameStore((s) => s.damageFlash);
  const isMobileTouch = useGameStore((s) => s.isMobileTouch);

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between select-none"
      data-testid="cutscene-overlay"
      aria-live="polite"
    >
      {/* Smooth Blackout / Eyelid Blink Curtain */}
      {fadeAlpha > 0.005 && (
        <div
          className="fixed inset-0 bg-[#040508]"
          style={{ opacity: Math.max(0, Math.min(1, fadeAlpha)) }}
        />
      )}

      {/* Brief Crimson Impact Vignette */}
      {damageFlash > 0.01 && (
        <div
          className="fixed inset-0"
          style={{
            opacity: damageFlash,
            background:
              'radial-gradient(circle at center, rgba(140, 12, 14, 0.08) 25%, rgba(165, 16, 18, 0.65) 100%)',
          }}
        />
      )}

      {/* Top Cinema Letterbox Bar */}
      <div className="relative z-10 w-full bg-[#050609]/92 border-b border-white/10 px-5 sm:px-10 py-3 sm:py-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-[0.22em] text-[#c98a3c]">
            {cutsceneKind === 'ending' ? 'Escape Finale' : 'Story Prologue'}
          </div>
          {subtitle && (
            <div className="text-xs sm:text-sm font-display text-[#ede5d8] tracking-wide truncate">
              {subtitle}
            </div>
          )}
        </div>

        {allowSkip && (
          <button
            type="button"
            data-testid="skip-cutscene-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onSkip();
            }}
            className="pointer-events-auto px-4 py-1.5 bg-[#161a23]/90 hover:bg-[#232937] border border-[#c98a3c]/45 text-[#ede5d8] text-xs uppercase tracking-widest transition-colors cursor-pointer shrink-0"
          >
            {isMobileTouch ? 'Skip' : 'Skip [Space]'}
          </button>
        )}
      </div>

      {/* Bottom Cinema Letterbox Bar with Narrative Line */}
      <div className="relative z-10 w-full bg-[#050609]/92 border-t border-white/10 px-6 sm:px-12 py-4 sm:py-5 text-center">
        <p className="max-w-2xl mx-auto text-sm sm:text-base text-[#e6dfd3] font-display tracking-wide leading-relaxed">
          {caption}
        </p>
      </div>
    </div>
  );
};
