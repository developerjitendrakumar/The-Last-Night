import React from 'react';
import { DIFFICULTY_CONFIGS } from '../game/core/constants';
import type { Difficulty } from '../game/core/types';
import { useGameStore } from '../stores/gameStore';

interface TitleScreenProps {
  onNewGame: (difficulty: Difficulty) => void;
  onContinue: () => void;
}

const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard', 'nightmare'];

export const TitleScreen: React.FC<TitleScreenProps> = ({ onNewGame, onContinue }) => {
  const difficulty = useGameStore((s) => s.difficulty);
  const setDifficulty = useGameStore((s) => s.setDifficulty);
  const storyMode = useGameStore((s) => s.settings.storyMode);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const hasSave = useGameStore((s) => s.hasSave);
  const campaignMeta = useGameStore((s) => s.campaignMeta);
  const isMobileTouch = useGameStore((s) => s.isMobileTouch);
  const howToPlayOpen = useGameStore((s) => s.howToPlayOpen);
  const creditsOpen = useGameStore((s) => s.creditsOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const setHowToPlayOpen = useGameStore((s) => s.setHowToPlayOpen);
  const setCreditsOpen = useGameStore((s) => s.setCreditsOpen);

  const activeCfg = DIFFICULTY_CONFIGS[difficulty];

  const formatBest = (secs: number | null) => {
    if (secs === null) return '—';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none overflow-y-auto horror-scroll">
      {/* Asymmetric left scrim ensuring >= 4.5:1 contrast while keeping the right 3D mansion vista clear */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(92deg, rgba(7,9,13,0.92) 0%, rgba(7,9,13,0.72) 34%, rgba(7,9,13,0.12) 56%, rgba(7,9,13,0.0) 100%)',
        }}
      />

      <main className="relative z-10 flex-1 flex items-center px-6 sm:px-12 lg:px-16 [@media(max-height:500px)]:py-3">
        <div className="w-full max-w-md pointer-events-auto">
          {/* Bespoke inline SVG Title Lockup */}
          <div className="mb-5 [@media(max-height:500px)]:mb-2">
            <svg
              viewBox="0 0 420 124"
              className="w-full max-w-[380px] [@media(max-height:500px)]:max-w-[210px] h-auto"
              role="img"
              aria-label="The Last Night"
            >
              {/* Wrought-iron top hairline with skeleton keyhole crest */}
              <line x1="0" y1="16" x2="174" y2="16" stroke="#c98a3c" strokeWidth="1" strokeOpacity="0.65" />
              <circle cx="195" cy="16" r="6" fill="none" stroke="#c98a3c" strokeWidth="1.4" />
              <path d="M193 21 L191 31 L199 31 L197 21 Z" fill="#c98a3c" fillOpacity="0.85" />
              <line x1="216" y1="16" x2="390" y2="16" stroke="#c98a3c" strokeWidth="1" strokeOpacity="0.65" />

              <text
                x="0"
                y="68"
                fill="#ede5d8"
                fontFamily="Cinzel, Georgia, serif"
                fontSize="39"
                fontWeight="700"
                letterSpacing="5"
              >
                THE LAST
              </text>
              <text
                x="0"
                y="112"
                fill="#c98a3c"
                fontFamily="Cinzel, Georgia, serif"
                fontSize="44"
                fontWeight="700"
                letterSpacing="9"
              >
                NIGHT
              </text>
            </svg>
            <p className="mt-2 [@media(max-height:500px)]:mt-1 text-sm [@media(max-height:500px)]:text-xs sm:text-[15px] tracking-wide text-[#c4bcb0] leading-relaxed">
              Some houses don&apos;t let their guests leave.
            </p>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-col gap-3 [@media(max-height:500px)]:gap-2 mt-7 [@media(max-height:500px)]:mt-2">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onNewGame(difficulty);
                }}
                className="px-7 py-3 [@media(max-height:500px)]:px-5 [@media(max-height:500px)]:py-2 bg-[#9e2a2b] hover:bg-[#b53334] active:bg-[#822122] text-[#f5efe6] font-semibold text-sm tracking-wider uppercase transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c98a3c] whitespace-nowrap shrink-0"
              >
                New Game
              </button>

              {hasSave && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onContinue();
                  }}
                  className="px-6 py-3 [@media(max-height:500px)]:px-4 [@media(max-height:500px)]:py-2 bg-[#191d26] hover:bg-[#242a37] border border-[#c98a3c]/50 text-[#ede5d8] font-medium text-sm tracking-wider uppercase transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c98a3c] whitespace-nowrap shrink-0"
                >
                  Continue
                </button>
              )}
            </div>

            {/* Difficulty Segmented Selector */}
            <div className="mt-3 [@media(max-height:500px)]:mt-1">
              <div className="text-xs text-[#9a9387] mb-2 [@media(max-height:500px)]:mb-1">Difficulty</div>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[#11141b] border border-white/10">
                {DIFFICULTIES.map((d) => {
                  const selected = difficulty === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDifficulty(d)}
                      className={`py-2 [@media(max-height:500px)]:py-1 px-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        selected
                          ? 'bg-[#2a231c] text-[#f0dec2] border border-[#c98a3c]/60'
                          : 'text-[#9a9387] hover:text-[#e6dfd3] border border-transparent'
                      }`}
                    >
                      {DIFFICULTY_CONFIGS[d].label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 [@media(max-height:500px)]:mt-1 text-xs text-[#9a9387] leading-relaxed">{activeCfg.subtitle}</p>
            </div>

            {/* Story Mode Selector (Enabled by default across all difficulties) */}
            <div className="flex items-center justify-between gap-3 px-3 py-2 [@media(max-height:500px)]:py-1 bg-[#11141b]/90 border border-white/10">
              <div>
                <div className="text-xs font-medium text-[#ede5d8]">Story Mode</div>
                <div className="text-[11px] text-[#8f887d]">
                  Animated arrival prologue &amp; escape finale ({activeCfg.label})
                </div>
              </div>
              <button
                type="button"
                data-testid="story-mode-toggle"
                aria-pressed={storyMode}
                onClick={() => updateSettings({ storyMode: !storyMode })}
                className={`px-3 py-1 text-xs font-medium uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  storyMode
                    ? 'bg-[#2a231c] text-[#f0dec2] border border-[#c98a3c]/70'
                    : 'bg-[#161922] text-[#9a9387] border border-white/15 hover:text-[#ede5d8]'
                }`}
              >
                {storyMode ? 'On' : 'Off'}
              </button>
            </div>

            {/* Secondary Menu Links */}
            <div className="flex items-center gap-6 pt-3 [@media(max-height:500px)]:pt-1.5 border-t border-white/10 text-sm [@media(max-height:500px)]:text-xs text-[#c4bcb0]">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="hover:text-[#f0dec2] transition-colors cursor-pointer py-1 whitespace-nowrap"
              >
                Settings
              </button>
              <button
                type="button"
                onClick={() => setHowToPlayOpen(true)}
                className="hover:text-[#f0dec2] transition-colors cursor-pointer py-1 whitespace-nowrap"
              >
                How to Play
              </button>
              <button
                type="button"
                onClick={() => setCreditsOpen(true)}
                className="hover:text-[#f0dec2] transition-colors cursor-pointer py-1 whitespace-nowrap"
              >
                Credits
              </button>
            </div>

            {/* Clean unboxed campaign stats */}
            <div className="flex items-center gap-3 pt-1 [@media(max-height:500px)]:pt-0 text-xs text-[#8f887d] font-mono-num">
              <span>Endings {campaignMeta.completedEndings.length}/3</span>
              <span aria-hidden="true">·</span>
              <span>Best Escape {formatBest(campaignMeta.bestTimeSeconds)}</span>
            </div>
          </div>
        </div>
      </main>

      {/* Single flat control-hint line in bottom safe margin */}
      <footer className="relative z-10 px-6 sm:px-12 lg:px-16 pb-5 [@media(max-height:500px)]:pb-2.5 text-xs text-[#9a9387] pointer-events-auto">
        {isMobileTouch
          ? 'Left Pad Move · Right Pad Look · Tap Interact / Hide / Flashlight · Landscape Recommended'
          : 'WASD Move · Mouse Look · Shift Sprint · C Crouch · E Interact · F Flashlight · I Inventory · Esc Pause'}
      </footer>

      {/* How to Play Modal */}
      {howToPlayOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 pointer-events-auto"
          style={{ backgroundColor: 'rgba(5, 7, 10, 0.85)' }}
          role="dialog"
          aria-modal="true"
          aria-label="How to Play"
        >
          <div className="w-full max-w-lg bg-[#11141b] border border-white/15 p-6 max-h-[85vh] overflow-y-auto horror-scroll">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h2 className="font-display text-xl text-[#ede5d8] tracking-wide">How to Survive</h2>
              <button
                type="button"
                onClick={() => setHowToPlayOpen(false)}
                className="text-sm text-[#9a9387] hover:text-[#ede5d8] px-2 py-1 cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="space-y-4 mt-4 text-sm text-[#c8c0b4] leading-relaxed">
              <div>
                <h3 className="text-[#e3b859] font-semibold mb-1">1. Stay Quiet &amp; Evade The Keeper</h3>
                <p>
                  The Keeper patrols the mansion and investigates footsteps, sprinting, slamming doors, and dropped items.
                  Crouch to soften your steps and hide inside wardrobes, closets, or beneath beds when you hear heavy footsteps approaching.
                </p>
              </div>
              <div>
                <h3 className="text-[#e3b859] font-semibold mb-1">2. Explore All Four Floors</h3>
                <p>
                  Search the Ground Floor, Upper Floor, Basement, Attic, and Outdoor Courtyard for keys, electrical parts,
                  tools, batteries, and handwritten notes. Every puzzle solution is discoverable from clues inside the house.
                </p>
              </div>
              <div>
                <h3 className="text-[#e3b859] font-semibold mb-1">3. Three Escape Routes</h3>
                <p>
                  Escape through the Main Iron Gate (Generator + Security Terminal + Main Gate Key), repair the Garage Sedan
                  (Generator + Attic Car Battery + Lab Ignition Key), or unseal the Underground Tunnel (Drain Water Pump + Bolt Cutters + Hidden Attic Valve Wheel).
                </p>
              </div>
              {!isMobileTouch ? (
                <div className="pt-2 border-t border-white/10 text-xs text-[#9a9387] font-mono-num">
                  W/A/S/D Move · Mouse Look (Click canvas or drag) · Shift Sprint · C Crouch · Space Jump · E Interact · F Flashlight · G Drop · I Inventory · Esc Pause
                </div>
              ) : (
                <div className="pt-2 border-t border-white/10 text-xs text-[#9a9387]">
                  Use the left virtual thumbstick to move, drag the right side to look around, and tap the right-hand buttons to interact, crouch, sprint, or toggle your flashlight.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Credits Modal */}
      {creditsOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 pointer-events-auto"
          style={{ backgroundColor: 'rgba(5, 7, 10, 0.85)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Credits"
        >
          <div className="w-full max-w-md bg-[#11141b] border border-white/15 p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h2 className="font-display text-xl text-[#ede5d8] tracking-wide">Credits</h2>
              <button
                type="button"
                onClick={() => setCreditsOpen(false)}
                className="text-sm text-[#9a9387] hover:text-[#ede5d8] px-2 py-1 cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="space-y-3 mt-4 text-sm text-[#c8c0b4]">
              <p className="font-display text-[#c98a3c] tracking-wider">THE LAST NIGHT — Browser Edition</p>
              <div className="py-2.5 px-3 bg-[#0c0e14] border border-white/10">
                <div className="text-[11px] uppercase tracking-[0.18em] text-[#8f887d]">Created By</div>
                <div className="font-display text-base text-[#ede5d8] tracking-wide mt-0.5">Priyanshu Shaurya</div>
              </div>
              <p>Original 3D survival horror architecture, multi-floor mansion level design, Keeper AI state machine, and procedural Web Audio soundscape.</p>
              <p className="text-xs text-[#8f887d]">Built with Three.js, React, TypeScript, and WebGL 2.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
