import React from 'react';
import { ACT_TITLES, ITEM_BY_ID } from '../game/core/constants';
import { platformAdapter } from '../game/core/platform';
import { useGameStore } from '../stores/gameStore';
import { ItemIcon } from './ItemIcons';
import { ScreenEffectsOverlay } from './ScreenEffectsOverlay';

interface GameHUDProps {
  onPause: () => void;
  onToggleInventory: () => void;
  onToggleMute: () => void;
  onDropEquipped: () => void;
  onInteract: () => void;
}

const FLOOR_LABELS: Record<string, string> = {
  basement: 'Basement',
  ground: 'Ground Floor',
  upper: 'Upper Floor',
  attic: 'Attic',
  outdoor: 'Estate Grounds',
};

export const GameHUD: React.FC<GameHUDProps> = ({
  onPause,
  onToggleInventory,
  onToggleMute,
  onDropEquipped,
  onInteract,
}) => {
  const act = useGameStore((s) => s.act);
  const floor = useGameStore((s) => s.floor);
  const roomName = useGameStore((s) => s.roomName);
  const objective = useGameStore((s) => s.objective);
  const attemptsRemaining = useGameStore((s) => s.attemptsRemaining);
  const maxAttempts = useGameStore((s) => s.maxAttempts);
  const stamina = useGameStore((s) => s.stamina);
  const flashlightOn = useGameStore((s) => s.flashlightOn);
  const hasFlashlight = useGameStore((s) => s.hasFlashlight);
  const flashlightBattery = useGameStore((s) => s.flashlightBattery);
  const isCrouching = useGameStore((s) => s.isCrouching);
  const isHiding = useGameStore((s) => s.isHiding);
  const hidingSpotName = useGameStore((s) => s.hidingSpotName);
  const hidingSpotType = useGameStore((s) => s.hidingSpotType);
  const keeperAlertness = useGameStore((s) => s.keeperAlertness);
  const keeperState = useGameStore((s) => s.keeperState);
  const equippedItemId = useGameStore((s) => s.equippedItemId);
  const inventoryCount = useGameStore((s) => s.inventoryIds.length);
  const prompt = useGameStore((s) => s.prompt);
  const muted = useGameStore((s) => s.settings.muted);
  const isMobileTouch = useGameStore((s) => s.isMobileTouch);
  const orientation = useGameStore((s) => s.orientation);
  const damageFlash = useGameStore((s) => s.damageFlash);
  const jumpscareIntensity = useGameStore((s) => s.jumpscareIntensity);
  const nightTransitionText = useGameStore((s) => s.nightTransitionText);
  const toast = useGameStore((s) => s.toast);
  const powerRestored = useGameStore((s) => s.puzzles.electrical_power);

  const equippedItem = equippedItemId ? ITEM_BY_ID[equippedItemId] : null;
  const actMeta = ACT_TITLES[act];
  const isCompactLandscape =
    isMobileTouch && orientation === 'landscape' && typeof window !== 'undefined' && window.innerHeight <= 460;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Heavy radial darkness, flickering candle shadows, and low-health blood splatter stains */}
      <ScreenEffectsOverlay
        floor={floor}
        powerRestored={powerRestored}
        hasLitFlashlight={hasFlashlight && flashlightOn && flashlightBattery > 0}
        isHiding={isHiding}
        keeperAlertness={keeperAlertness}
        attemptsRemaining={attemptsRemaining}
        maxAttempts={maxAttempts}
        damageFlash={damageFlash}
        jumpscareIntensity={jumpscareIntensity}
      />

      {/* Dynamic proximity & chase crimson adrenaline vignette when Keeper is close or pursuing */}
      {keeperAlertness > 0.25 && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-300"
          style={{
            opacity: Math.min(0.88, (keeperAlertness - 0.2) * 1.1),
            background:
              keeperState === 'CHASE' || keeperState === 'ATTACK'
                ? 'radial-gradient(ellipse 68% 66% at 50% 50%, rgba(0,0,0,0) 38%, rgba(118,14,16,0.42) 82%, rgba(72,6,8,0.78) 100%)'
                : 'radial-gradient(ellipse 72% 70% at 50% 50%, rgba(0,0,0,0) 45%, rgba(92,14,16,0.3) 86%, rgba(54,8,10,0.58) 100%)',
          }}
        />
      )}

      {/* Hiding framing: slatted wardrobe doors that slide open when Keeper inspects, or dark bed-frame overhang for under_bed */}
      {isHiding && (
        <div className="fixed inset-0 pointer-events-none" data-testid="hiding-overlay">
          {hidingSpotType === 'under_bed' ? (
            <>
              <div
                className="fixed top-0 left-0 right-0 h-[14%] border-b-4 border-[#1b120d]"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(8, 6, 5, 0.98) 0%, rgba(18, 12, 9, 0.94) 75%, rgba(12, 8, 6, 0.72) 100%)',
                  boxShadow: '0 18px 36px rgba(0, 0, 0, 0.85)',
                }}
              />
              <div
                className="fixed inset-0"
                style={{
                  background:
                    'radial-gradient(ellipse 68% 58% at 50% 56%, rgba(0,0,0,0) 35%, rgba(3,4,6,0.72) 86%, rgba(2,2,4,0.92) 100%)',
                }}
              />
            </>
          ) : (
            <>
              {/* Left louvered dark oak door leaf — slides wide when Keeper wrenches spot open */}
              <div
                className={`fixed top-0 bottom-0 left-0 w-[34%] border-r-[10px] border-[#17110d] transition-transform duration-500 ${
                  keeperState === 'INSPECT_HIDING' || keeperState === 'ATTACK'
                    ? '-translate-x-[88%]'
                    : 'translate-x-0'
                }`}
                style={{
                  background:
                    'repeating-linear-gradient(180deg, rgba(16, 11, 8, 0.97) 0px, rgba(28, 19, 14, 0.96) 11px, rgba(4, 3, 3, 0.62) 11px, rgba(4, 3, 3, 0.62) 16px)',
                  boxShadow: 'inset -24px 0 36px rgba(0, 0, 0, 0.85)',
                }}
              />
              {/* Right louvered dark oak door leaf — slides wide when Keeper wrenches spot open */}
              <div
                className={`fixed top-0 bottom-0 right-0 w-[34%] border-l-[10px] border-[#17110d] transition-transform duration-500 ${
                  keeperState === 'INSPECT_HIDING' || keeperState === 'ATTACK'
                    ? 'translate-x-[88%]'
                    : 'translate-x-0'
                }`}
                style={{
                  background:
                    'repeating-linear-gradient(180deg, rgba(16, 11, 8, 0.97) 0px, rgba(28, 19, 14, 0.96) 11px, rgba(4, 3, 3, 0.62) 11px, rgba(4, 3, 3, 0.62) 16px)',
                  boxShadow: 'inset 24px 0 36px rgba(0, 0, 0, 0.85)',
                }}
              />
              {/* Top & bottom wooden cabinet frame shadow */}
              <div
                className={`fixed inset-0 transition-opacity duration-500 ${
                  keeperState === 'INSPECT_HIDING' || keeperState === 'ATTACK' ? 'opacity-30' : 'opacity-100'
                }`}
                style={{
                  background:
                    'radial-gradient(ellipse 36% 74% at 50% 50%, rgba(0,0,0,0.06) 25%, rgba(4,5,8,0.88) 82%, rgba(2,3,5,0.98) 100%)',
                }}
              />
            </>
          )}
          <div className="fixed bottom-20 left-1/2 -translate-x-1/2 text-center pointer-events-auto">
            <div className="text-xs uppercase tracking-[0.2em] text-[#c98a3c] text-shadow-horror">
              Hidden · {hidingSpotName}
            </div>
            <button
              type="button"
              onClick={onInteract}
              className="mt-2 px-4 py-1.5 bg-[#12151d]/95 border border-[#c98a3c]/55 text-xs text-[#ede5d8] cursor-pointer hover:bg-[#1d222e]"
            >
              {isMobileTouch ? 'Tap to Exit Hiding' : '[E] Exit Hiding'}
            </button>
          </div>
        </div>
      )}

      {/* Visceral attack damage flash & impact vignette */}
      {damageFlash > 0 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 62% 62% at 50% 50%, rgba(120, 14, 16, 0.22) 15%, rgba(132, 12, 16, 0.66) 72%, rgba(48, 4, 6, 0.92) 100%)',
          }}
        />
      )}
      {jumpscareIntensity > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          data-testid="jumpscare-overlay"
          style={{
            opacity: Math.min(1, jumpscareIntensity),
            background:
              'radial-gradient(ellipse 46% 52% at 50% 45%, rgba(0, 0, 0, 0) 0%, rgba(28, 2, 4, 0.18) 38%, rgba(138, 10, 14, 0.58) 72%, rgba(8, 1, 2, 0.95) 100%)',
          }}
        >
          {/* Subtle dark analog horizontal interference bars */}
          <div
            className="fixed inset-0"
            style={{
              backgroundImage:
                'repeating-linear-gradient(180deg, rgba(0, 0, 0, 0) 0px, rgba(0, 0, 0, 0) 4px, rgba(16, 2, 4, 0.15) 4px, rgba(16, 2, 4, 0.15) 6px)',
              mixBlendMode: 'multiply',
            }}
          />
          {/* High-contrast flash edges framing The Keeper apparition */}
          <div
            className="fixed inset-0"
            style={{
              boxShadow: 'inset 0 0 130px 36px rgba(175, 14, 18, 0.85)',
            }}
          />
        </div>
      )}
      {nightTransitionText && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center pointer-events-none"
          style={{ backgroundColor: 'rgba(6, 7, 10, 0.78)' }}
        >
          <div className="text-center px-6">
            <p className="font-display text-2xl sm:text-3xl text-[#e6dfd3] tracking-widest">
              {nightTransitionText}
            </p>
          </div>
        </div>
      )}

      {/* TOP-LEFT CLUSTER: Location, Act, Objective (+ inline Stamina/Flashlight on mobile so it never collides) */}
      <div
        className={`fixed ${
          isCompactLandscape
            ? 'max-w-[calc(100vw-215px)]'
            : isMobileTouch
            ? 'max-w-[calc(100vw-198px)]'
            : 'max-w-sm'
        }`}
        style={{
          top: `calc(${isCompactLandscape ? '10px' : '14px'} + env(safe-area-inset-top, 0px))`,
          left: `calc(${isCompactLandscape ? '14px' : '16px'} + env(safe-area-inset-left, 0px))`,
        }}
      >
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-[#c98a3c] text-shadow-horror">
          <span>{FLOOR_LABELS[floor] ?? floor}</span>
          <span aria-hidden="true">/</span>
          <span className="text-[#e6dfd3]">{roomName}</span>
        </div>
        {!isCompactLandscape && !isMobileTouch && (
          <div className="mt-0.5 text-[11px] sm:text-xs text-[#9a9387] text-shadow-horror">{actMeta.title}</div>
        )}
        <p
          className={`${
            isCompactLandscape ? 'mt-0.5 text-[11px] line-clamp-1' : 'mt-1 text-[11px] sm:text-[13px] line-clamp-2'
          } text-[#e6dfd3] leading-snug text-shadow-horror`}
          data-testid="hud-objective"
        >
          {objective}
        </p>

        {/* Mobile Stamina & Flashlight tucked neatly in flow directly below objective */}
        {isMobileTouch && (
          <div className="mt-2 w-36 flex flex-col gap-1">
            <div>
              <div className="flex items-center justify-between text-[10px] text-[#9a9387] text-shadow-horror mb-0.5">
                <span className="uppercase tracking-[0.14em]">Stamina</span>
                <span className="font-mono-num text-[#d8d0c4]">{stamina}%</span>
              </div>
              <div className="h-1.5 bg-[#0e1118]/90 border border-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#c98a3c] transition-transform duration-150 origin-left"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, stamina / 100))})` }}
                />
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-shadow-horror">
              <div className="flex items-center gap-1">
                <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke={flashlightOn ? '#f0c975' : '#7a756d'} strokeWidth="2">
                  <path d="M18 6L6 18M15 3l6 6-4 4-6-6 4-4z" />
                </svg>
                <span className={`font-mono-num ${flashlightOn ? 'text-[#f0dec2]' : 'text-[#8f887d]'}`}>
                  {hasFlashlight ? `${flashlightBattery}%` : 'No Lamp'}
                </span>
              </div>
              <span className="text-[#5d5850]" aria-hidden="true">·</span>
              <span className="text-[#b8b0a3]">{isCrouching ? 'Crouched' : 'Standing'}</span>
            </div>
          </div>
        )}
      </div>

      {/* TOP-RIGHT CLUSTER: Remaining Attempts Pips + Utility Icon Buttons */}
      <div
        className="fixed flex flex-col items-end gap-1.5 sm:gap-2"
        style={{
          top: `calc(${isCompactLandscape ? '10px' : '14px'} + env(safe-area-inset-top, 0px))`,
          right: `calc(${isCompactLandscape ? '14px' : '16px'} + env(safe-area-inset-right, 0px))`,
        }}
      >
        {/* Vitality / Remaining Nights sockets */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] uppercase tracking-[0.14em] text-[#9a9387] text-shadow-horror">
            Nights
          </span>
          <div className="flex items-center gap-1.5" aria-label={`${attemptsRemaining} of ${maxAttempts} attempts remaining`}>
            {Array.from({ length: maxAttempts }).map((_, i) => {
              const filled = i < attemptsRemaining;
              return (
                <svg key={i} viewBox="0 0 20 24" className="w-4 h-5" aria-hidden="true">
                  <path
                    d="M10 2 C13 7 16 10 16 15 C16 18.8 13.3 21.5 10 21.5 C6.7 21.5 4 18.8 4 15 C4 10 7 7 10 2 Z"
                    fill={filled ? '#c98a3c' : 'rgba(20, 22, 28, 0.7)'}
                    stroke={filled ? '#f4d9a6' : '#57524b'}
                    strokeWidth="1.5"
                  />
                </svg>
              );
            })}
          </div>
        </div>

        {/* Utility square buttons (pointer-events-auto, tabIndex -1, blur on click) */}
        <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute [M]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center bg-[#0f1218]/90 hover:bg-[#1a1f29] border border-white/15 text-[#d8d0c4] cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M11 5L6 9H3v6h3l5 4V5z" />
              {muted ? (
                <path d="M16 9l5 6M21 9l-5 6" />
              ) : (
                <path d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13" />
              )}
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Inventory"
            title="Inventory [I]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleInventory();
            }}
            className="h-8 sm:h-9 px-2 sm:px-2.5 flex items-center gap-1 sm:gap-1.5 bg-[#0f1218]/90 hover:bg-[#1a1f29] border border-white/15 text-[#d8d0c4] text-xs font-mono-num cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="4" y="7" width="16" height="13" rx="1" />
              <path d="M9 7V5a3 3 0 016 0v2" />
            </svg>
            <span>{inventoryCount}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Toggle Fullscreen"
            title="Fullscreen"
            onClick={(e) => {
              e.currentTarget.blur();
              if (platformAdapter.isFullscreen()) {
                void platformAdapter.exitFullscreen();
              } else {
                void platformAdapter.requestFullscreen();
              }
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center bg-[#0f1218]/90 hover:bg-[#1a1f29] border border-white/15 text-[#d8d0c4] cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M8 3H4v4M16 3h4v4M8 21H4v-4M16 21h4v-4" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Game"
            title="Pause [P / Esc]"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center bg-[#0f1218]/90 hover:bg-[#1a1f29] border border-white/15 text-[#d8d0c4] cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 5v14M15 5v14" />
            </svg>
          </button>
        </div>
      </div>

      {/* EXACT CENTER CROSSHAIR & CONTEXTUAL INTERACTION PROMPT */}
      {!isHiding && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center">
          <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
            {prompt ? (
              <polygon
                points="12,3 21,12 12,21 3,12"
                fill="none"
                stroke="#e3b859"
                strokeWidth="1.6"
              />
            ) : (
              <circle cx="12" cy="12" r="2.2" fill="#e6dfd3" fillOpacity="0.8" stroke="#07090d" strokeWidth="1" />
            )}
          </svg>

          {prompt && (
            <div className="mt-4 px-3.5 py-2 bg-[#0c0e14]/92 border border-[#c98a3c]/45 text-center whitespace-nowrap">
              <div className="text-xs font-semibold text-[#f2e8d8]">
                {isMobileTouch ? prompt.actionText : `[E] ${prompt.actionText}`} · {prompt.label}
              </div>
              {prompt.sublabel && (
                <div className="text-[11px] text-[#a89f93] mt-0.5">{prompt.sublabel}</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* EVENT TOAST */}
      {toast && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 px-3.5 py-1.5 bg-[#0d1017]/95 border text-xs sm:text-sm text-center text-[#ede5d8] shadow-lg ${
            isCompactLandscape ? 'top-14 max-w-xs' : 'top-20 max-w-md'
          }`}
          style={{
            borderColor:
              toast.tone === 'danger'
                ? 'rgba(185, 48, 48, 0.7)'
                : toast.tone === 'success'
                ? 'rgba(72, 166, 108, 0.7)'
                : toast.tone === 'warn'
                ? 'rgba(201, 138, 60, 0.7)'
                : 'rgba(255, 255, 255, 0.16)',
          }}
        >
          {toast.text}
        </div>
      )}

      {/* BOTTOM-LEFT CLUSTER: Stamina, Flashlight & Stance (Desktop only — mobile renders inline above) */}
      {!isMobileTouch && (
        <div className="fixed bottom-5 left-6 w-52 flex flex-col gap-1.5">
          {/* Stamina bar */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-[#9a9387] text-shadow-horror mb-1">
              <span className="uppercase tracking-[0.14em]">Stamina</span>
              <span className="font-mono-num text-[#d8d0c4]">{stamina}%</span>
            </div>
            <div className="h-1.5 bg-[#0e1118]/90 border border-white/10 overflow-hidden">
              <div
                className="h-full bg-[#c98a3c] transition-transform duration-150 origin-left"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, stamina / 100))})` }}
              />
            </div>
          </div>

          {/* Flashlight & Posture row */}
          <div className="flex items-center gap-3 text-xs text-shadow-horror">
            <div className="flex items-center gap-1.5">
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke={flashlightOn ? '#f0c975' : '#7a756d'} strokeWidth="2">
                <path d="M18 6L6 18M15 3l6 6-4 4-6-6 4-4z" />
              </svg>
              <span className={`font-mono-num ${flashlightOn ? 'text-[#f0dec2]' : 'text-[#8f887d]'}`}>
                {hasFlashlight ? `${flashlightBattery}%` : 'No Lamp'}
              </span>
            </div>
            <span className="text-[#5d5850]" aria-hidden="true">·</span>
            <span className="text-[#b8b0a3]">{isCrouching ? 'Crouched' : 'Standing'}</span>
          </div>
        </div>
      )}

      {/* BOTTOM-RIGHT CLUSTER: Equipped Item Slot (Desktop) */}
      {!isMobileTouch && (
        <div className="fixed bottom-5 right-6 flex items-center gap-3">
          {equippedItem ? (
            <div className="px-3 py-2 bg-[#0d1016]/92 border border-white/15 flex items-center gap-3 pointer-events-auto">
              <div className="w-10 h-10 bg-[#151923] border border-[#c98a3c]/35 flex items-center justify-center shrink-0">
                <ItemIcon itemId={equippedItem.id} className="w-8 h-8" />
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-[0.14em] text-[#9a9387]">
                  Equipped · [1–9]
                </div>
                <div className="text-xs font-semibold text-[#ede5d8] mt-0.5">{equippedItem.name}</div>
                <div className="flex items-center justify-end gap-2 mt-0.5 text-[11px] text-[#9a9387]">
                  <span>{equippedItem.shortRole}</span>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onDropEquipped();
                    }}
                    className="text-[#c98a3c] hover:text-[#f0c975] cursor-pointer"
                  >
                    [G] Drop
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#8f887d] text-shadow-horror">
              Hands Empty · [I] Inventory
            </div>
          )}
        </div>
      )}
    </div>
  );
};
