import React, { useEffect, useRef, useState } from 'react';
import { shouldShowLandscapeHint } from '../game/core/browserCompat';
import { ITEM_BY_ID } from '../game/core/constants';
import { useGameStore } from '../stores/gameStore';

interface MobileControlsProps {
  onMove: (x: number, y: number) => void;
  onLook: (dx: number, dy: number) => void;
  onSprintChange: (active: boolean) => void;
  onCrouch: () => void;
  onInteract: () => void;
  onFlashlight: () => void;
  onJump: () => void;
  onInventory: () => void;
  onDropEquipped: () => void;
}

const STICK_DEADZONE = 0.12;

export const MobileControls: React.FC<MobileControlsProps> = ({
  onMove,
  onLook,
  onSprintChange,
  onCrouch,
  onInteract,
  onFlashlight,
  onJump,
  onInventory,
  onDropEquipped,
}) => {
  const isMobileTouch = useGameStore((s) => s.isMobileTouch);
  const orientation = useGameStore((s) => s.orientation);
  const isCrouching = useGameStore((s) => s.isCrouching);
  const flashlightOn = useGameStore((s) => s.flashlightOn);
  const prompt = useGameStore((s) => s.prompt);
  const isHiding = useGameStore((s) => s.isHiding);
  const equippedItemId = useGameStore((s) => s.equippedItemId);
  const scale = useGameStore((s) => s.settings.mobileButtonScale);

  const [stickOffset, setStickOffset] = useState({ x: 0, y: 0 });
  const [sprinting, setSprinting] = useState(false);
  const [dismissedLandscapeHint, setDismissedLandscapeHint] = useState(false);

  const stickTouchId = useRef<number | null>(null);
  const stickOrigin = useRef({ x: 0, y: 0 });
  const lookTouchId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });
  const sprintTouchId = useRef<number | null>(null);
  const lastTouchActionMs = useRef<number>(0);

  // Reset mobile stick/sprint cleanly if controls unmount or pause
  useEffect(() => {
    return () => {
      onMove(0, 0);
      onSprintChange(false);
    };
  }, [onMove, onSprintChange]);

  if (!isMobileTouch) return null;

  const isCompactLandscape =
    orientation === 'landscape' && typeof window !== 'undefined' && window.innerHeight <= 460;
  const showRotateHint =
    !dismissedLandscapeHint &&
    typeof window !== 'undefined' &&
    shouldShowLandscapeHint(window.innerWidth, window.innerHeight, isMobileTouch);

  const maxRadius = isCompactLandscape ? 36 : 42;
  const effectiveScale = isCompactLandscape ? Math.min(scale, 0.94) : scale;
  const equippedItem = equippedItemId ? ITEM_BY_ID[equippedItemId] : null;

  const updateStick = (cx: number, cy: number) => {
    const dx = cx - stickOrigin.current.x;
    const dy = cy - stickOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxRadius, dist);
    const angle = Math.atan2(dy, dx);
    const ox = Math.cos(angle) * clamped;
    const oy = Math.sin(angle) * clamped;
    setStickOffset({ x: ox, y: oy });

    const norm = clamped / maxRadius;
    if (norm < STICK_DEADZONE) {
      onMove(0, 0);
      return;
    }
    const scaled = (norm - STICK_DEADZONE) / (1 - STICK_DEADZONE);
    onMove(Math.cos(angle) * scaled, -Math.sin(angle) * scaled);
  };

  const handleStickStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    if (stickTouchId.current !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    stickTouchId.current = t.identifier;
    const rect = e.currentTarget.getBoundingClientRect();
    stickOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateStick(t.clientX, t.clientY);
  };

  const handleStickMove = (e: React.TouchEvent) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === stickTouchId.current) {
        updateStick(t.clientX, t.clientY);
        break;
      }
    }
  };

  const handleStickEnd = (e: React.TouchEvent) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === stickTouchId.current) {
        stickTouchId.current = null;
        setStickOffset({ x: 0, y: 0 });
        onMove(0, 0);
        break;
      }
    }
  };

  const handleLookStart = (e: React.TouchEvent) => {
    if (lookTouchId.current !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    lookTouchId.current = t.identifier;
    lookLast.current = { x: t.clientX, y: t.clientY };
  };

  const handleLookMove = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId.current) {
        const dx = t.clientX - lookLast.current.x;
        const dy = t.clientY - lookLast.current.y;
        lookLast.current = { x: t.clientX, y: t.clientY };
        onLook(dx, dy);
        break;
      }
    }
  };

  const handleLookEnd = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouchId.current) {
        lookTouchId.current = null;
        break;
      }
    }
  };

  // Multi-touch safe tap handler: fires immediately on touchStart (preventing ghost clicks
  // and camera-surface stealing), while keeping onClick working for mouse/accessibility tests.
  const bindTapAction = (action: () => void) => ({
    onTouchStart: (e: React.TouchEvent) => {
      e.stopPropagation();
      e.preventDefault();
      lastTouchActionMs.current = performance.now();
      action();
    },
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      if (performance.now() - lastTouchActionMs.current < 450) return;
      action();
    },
  });

  const handleSprintTouchStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    e.preventDefault();
    lastTouchActionMs.current = performance.now();
    if (sprintTouchId.current !== null) return;
    const t = e.changedTouches[0];
    if (t) sprintTouchId.current = t.identifier;
    setSprinting(true);
    onSprintChange(true);
  };

  const handleSprintTouchEnd = (e: React.TouchEvent) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (sprintTouchId.current === null || e.changedTouches[i].identifier === sprintTouchId.current) {
        sprintTouchId.current = null;
        setSprinting(false);
        onSprintChange(false);
        break;
      }
    }
  };

  const handleSprintClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (performance.now() - lastTouchActionMs.current < 450) return;
    const next = !sprinting;
    setSprinting(next);
    onSprintChange(next);
  };

  return (
    <div className="fixed inset-0 z-15 pointer-events-none select-none" data-testid="mobile-controls">
      {/* Right-half camera touch drag surface */}
      <div
        className="fixed top-20 right-0 bottom-0 left-[38%] pointer-events-auto"
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
        aria-label="Camera look touch area"
        data-testid="mobile-look-zone"
      />

      {/* Non-blocking portrait orientation hint for narrow phones */}
      {showRotateHint && (
        <div
          className="fixed bottom-[174px] left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-3 py-1.5 bg-[#0d1017]/95 border border-[#c98a3c]/50 text-[11px] text-[#e6dfd3] pointer-events-auto whitespace-nowrap"
          data-testid="landscape-hint-banner"
        >
          <span>Rotate to landscape for a wider view</span>
          <button
            type="button"
            onClick={() => setDismissedLandscapeHint(true)}
            className="text-[#c98a3c] uppercase tracking-wider font-semibold cursor-pointer px-1"
            aria-label="Dismiss rotate hint"
          >
            OK
          </button>
        </div>
      )}

      {/* Left virtual movement joystick (safe-area aware) */}
      <div
        className={`fixed pointer-events-auto rounded-full border border-white/25 bg-[#0c0e14]/75 flex items-center justify-center ${
          isCompactLandscape ? 'w-24 h-24' : 'w-28 h-28'
        }`}
        style={{
          bottom: `calc(${isCompactLandscape ? '14px' : '22px'} + env(safe-area-inset-bottom, 0px))`,
          left: `calc(${isCompactLandscape ? '16px' : '20px'} + env(safe-area-inset-left, 0px))`,
          transform: `scale(${effectiveScale})`,
          transformOrigin: 'bottom left',
        }}
        onTouchStart={handleStickStart}
        onTouchMove={handleStickMove}
        onTouchEnd={handleStickEnd}
        onTouchCancel={handleStickEnd}
        aria-label="Movement joystick"
        data-testid="mobile-joystick"
      >
        <div className="w-16 h-16 rounded-full border border-white/10 pointer-events-none flex items-center justify-center">
          <div
            className={`${
              isCompactLandscape ? 'w-9 h-9' : 'w-11 h-11'
            } rounded-full bg-[#c98a3c]/85 border border-[#f5e6cc]/70 shadow-md`}
            style={{
              transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)`,
            }}
          />
        </div>
      </div>

      {/* Right-side multi-touch action buttons (>= 44px touch targets, safe-area aware) */}
      <div
        className="fixed flex flex-col items-end gap-2 pointer-events-auto"
        style={{
          bottom: `calc(${isCompactLandscape ? '14px' : '22px'} + env(safe-area-inset-bottom, 0px))`,
          right: `calc(${isCompactLandscape ? '16px' : '20px'} + env(safe-area-inset-right, 0px))`,
          transform: `scale(${effectiveScale})`,
          transformOrigin: 'bottom right',
        }}
      >
        {/* Equipped item quick bar on mobile */}
        {equippedItem && !isHiding && (
          <div className="flex items-center gap-2 px-2.5 py-1 bg-[#0d1016]/90 border border-white/15 text-[11px] text-[#e6dfd3]">
            <span className="truncate max-w-[120px]">{equippedItem.name}</span>
            <button
              type="button"
              {...bindTapAction(onDropEquipped)}
              className="text-[#c98a3c] font-semibold uppercase tracking-wider pl-1 border-l border-white/15 cursor-pointer"
            >
              Drop
            </button>
          </div>
        )}

        {(prompt || isHiding) && (
          <button
            type="button"
            {...bindTapAction(onInteract)}
            className="min-h-[44px] px-4 bg-[#9e2a2b] border border-[#e3b859]/65 text-[#f5efe6] text-xs font-semibold uppercase tracking-wider cursor-pointer"
            data-testid="mobile-context-interact"
          >
            {isHiding ? 'Exit Hiding' : prompt?.actionText ?? 'Interact'}
          </button>
        )}

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            {...bindTapAction(onFlashlight)}
            aria-pressed={flashlightOn}
            className={`min-w-[54px] min-h-[44px] px-2 text-[11px] font-medium uppercase border cursor-pointer ${
              flashlightOn
                ? 'bg-[#2a231c] border-[#c98a3c] text-[#f0dec2]'
                : 'bg-[#0e1118]/90 border-white/20 text-[#c8c0b4]'
            }`}
            data-testid="mobile-btn-light"
          >
            Light
          </button>
          <button
            type="button"
            {...bindTapAction(onCrouch)}
            aria-pressed={isCrouching}
            className={`min-w-[54px] min-h-[44px] px-2 text-[11px] font-medium uppercase border cursor-pointer ${
              isCrouching
                ? 'bg-[#2a231c] border-[#c98a3c] text-[#f0dec2]'
                : 'bg-[#0e1118]/90 border-white/20 text-[#c8c0b4]'
            }`}
            data-testid="mobile-btn-crouch"
          >
            Crouch
          </button>
          <button
            type="button"
            onTouchStart={handleSprintTouchStart}
            onTouchEnd={handleSprintTouchEnd}
            onTouchCancel={handleSprintTouchEnd}
            onClick={handleSprintClick}
            aria-pressed={sprinting}
            className={`min-w-[54px] min-h-[44px] px-2 text-[11px] font-medium uppercase border cursor-pointer ${
              sprinting
                ? 'bg-[#9e2a2b] border-[#e3b859]/60 text-[#f5efe6]'
                : 'bg-[#0e1118]/90 border-white/20 text-[#c8c0b4]'
            }`}
            data-testid="mobile-btn-sprint"
          >
            Sprint
          </button>
          <button
            type="button"
            {...bindTapAction(onJump)}
            className="min-w-[54px] min-h-[44px] px-2 text-[11px] font-medium uppercase bg-[#0e1118]/90 border border-white/20 text-[#c8c0b4] cursor-pointer"
            data-testid="mobile-btn-jump"
          >
            Jump
          </button>
          <button
            type="button"
            {...bindTapAction(onInventory)}
            className="min-w-[54px] min-h-[44px] px-2 text-[11px] font-medium uppercase bg-[#0e1118]/90 border border-white/20 text-[#c8c0b4] cursor-pointer"
            data-testid="mobile-btn-bag"
          >
            Bag
          </button>
          <button
            type="button"
            {...bindTapAction(onInteract)}
            className="min-w-[54px] min-h-[44px] px-2 text-[11px] font-semibold uppercase bg-[#1f2430]/95 border border-[#c98a3c]/60 text-[#f0dec2] cursor-pointer"
            data-testid="mobile-btn-use"
          >
            Use
          </button>
        </div>
      </div>
    </div>
  );
};
