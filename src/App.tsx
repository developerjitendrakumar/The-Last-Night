import { useEffect, useRef } from 'react';
import { CutsceneOverlay } from './components/CutsceneOverlay';
import { GameHUD } from './components/GameHUD';
import { InventoryModal } from './components/InventoryModal';
import { MobileControls } from './components/MobileControls';
import { OutcomeModal } from './components/OutcomeModal';
import { PauseModal } from './components/PauseModal';
import { PuzzleModal } from './components/PuzzleModal';
import { SettingsModal } from './components/SettingsModal';
import { TitleScreen } from './components/TitleScreen';
import { GameEngine } from './game/engine/GameEngine';
import { useGameStore } from './stores/gameStore';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const screen = useGameStore((s) => s.screen);
  const difficulty = useGameStore((s) => s.difficulty);
  const inventoryOpen = useGameStore((s) => s.inventoryOpen);
  const inspectedItemId = useGameStore((s) => s.inspectedItemId);
  const webglError = useGameStore((s) => s.webglError);
  const setInventoryOpen = useGameStore((s) => s.setInventoryOpen);
  const setInspectedItemId = useGameStore((s) => s.setInspectedItemId);
  const toggleMute = useGameStore((s) => s.toggleMute);

  // Mount WebGLRenderer & Three.js engine exactly once outside re-rendering React HUD
  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new GameEngine(mountRef.current);
    engineRef.current = engine;

    // Support ?autostart=1 for automated testing and direct entry
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const diffParam = params.get('difficulty');
      const startDiff =
        diffParam === 'easy' || diffParam === 'normal' || diffParam === 'hard' || diffParam === 'nightmare'
          ? diffParam
          : useGameStore.getState().difficulty;
      const storyParam = params.get('story');
      engine.startNewGame(startDiff, false, storyParam === 'intro');
      const inspectKeeper = params.get('keeper');
      const inspectRoom = params.get('room');
      const showcaseMode = params.get('showcase');
      const jumpscareParam = params.get('jumpscare');
      const fxParam = params.get('fx');
      if (storyParam && storyParam !== 'intro') {
        engine.positionStoryShowcase(storyParam);
      } else if (jumpscareParam) {
        engine.positionHallwayJumpscareShowcase(jumpscareParam);
      } else if (fxParam) {
        engine.positionScreenEffectsShowcase(fxParam);
      } else if (showcaseMode) {
        engine.positionGameplayShowcase(showcaseMode);
      } else if (inspectKeeper) {
        engine.positionKeeperShowcase(inspectKeeper);
      } else if (inspectRoom) {
        const yawParam = params.get('yaw');
        const parsedYaw = yawParam !== null ? Number(yawParam) : undefined;
        engine.positionForInspection(inspectRoom, parsedYaw);
      }
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleApplySettings = () => {
    engineRef.current?.applyQualitySettings(useGameStore.getState().settings);
  };

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#07090d]">
      {/* Isolated sibling WebGL container — never re-renders with React HUD state */}
      <div
        ref={mountRef}
        className="fixed inset-0 w-full h-full"
        aria-label="The Last Night 3D Game Viewport"
      />

      {/* WebGL Error / Compatibility Fallback */}
      {webglError && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#07090d]"
          role="alert"
        >
          <div className="max-w-md bg-[#11141b] border border-[#9e2a2b] p-6 text-center">
            <h1 className="font-display text-xl text-[#ede5d8]">Graphics Context Unavailable</h1>
            <p className="mt-2 text-sm text-[#b8b0a3]">{webglError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-5 py-2 bg-[#9e2a2b] text-[#f5efe6] text-xs uppercase tracking-wider cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      )}

      {/* Title Screen */}
      {screen === 'title' && (
        <TitleScreen
          onNewGame={(d) => engineRef.current?.startNewGame(d)}
          onContinue={() => engineRef.current?.continueSavedGame()}
        />
      )}

      {/* Animated Intro & Ending Story Cutscene Overlay */}
      {screen === 'cutscene' && (
        <CutsceneOverlay onSkip={() => engineRef.current?.skipCutscene()} />
      )}

      {/* Active Gameplay HUD & Mobile Controls */}
      {screen === 'playing' && (
        <>
          <GameHUD
            onPause={() => engineRef.current?.pauseGame()}
            onToggleInventory={() => {
              const next = !useGameStore.getState().inventoryOpen;
              if (next) engineRef.current?.exitPointerLock();
              setInventoryOpen(next);
            }}
            onToggleMute={() => {
              toggleMute();
              handleApplySettings();
            }}
            onDropEquipped={() => engineRef.current?.dropEquippedItem()}
            onInteract={() => engineRef.current?.triggerInteract()}
          />

          <MobileControls
            onMove={(x, y) => engineRef.current?.setMobileMove(x, y)}
            onLook={(dx, dy) => engineRef.current?.addMobileLook(dx, dy)}
            onSprintChange={(active) => engineRef.current?.setMobileSprint(active)}
            onCrouch={() => engineRef.current?.toggleCrouch()}
            onInteract={() => engineRef.current?.triggerInteract()}
            onFlashlight={() => engineRef.current?.toggleFlashlight()}
            onJump={() => engineRef.current?.triggerJump()}
            onInventory={() => {
              engineRef.current?.exitPointerLock();
              setInventoryOpen(true);
            }}
            onDropEquipped={() => engineRef.current?.dropEquippedItem()}
          />

          {inventoryOpen && !inspectedItemId && (
            <InventoryModal
              onClose={() => setInventoryOpen(false)}
              onEquip={(id) => engineRef.current?.equipItem(id)}
              onUse={(id) => engineRef.current?.useInventoryItem(id)}
              onDrop={(id) => engineRef.current?.dropEquippedItem(id)}
              onInspect={(id) => setInspectedItemId(id)}
              onRecoverDropped={(id) => engineRef.current?.recoverDroppedItem(id)}
            />
          )}

          <PuzzleModal
            onSubmitArchiveCode={(code) =>
              engineRef.current ? engineRef.current.submitArchiveCode(code) : false
            }
            onStationAction={(stationId) =>
              engineRef.current?.interactWithStationPanel(stationId)
            }
          />
        </>
      )}

      {/* Pause Modal */}
      {screen === 'paused' && (
        <PauseModal
          onResume={() => engineRef.current?.resumeGame()}
          onRestart={() => engineRef.current?.startNewGame(difficulty, true, false)}
          onMainMenu={() => engineRef.current?.returnToTitle()}
        />
      )}

      {/* Game Over / Victory Cinematic Outcome Modal */}
      {(screen === 'gameover' || screen === 'victory') && (
        <OutcomeModal
          onReplay={() => engineRef.current?.startNewGame(difficulty)}
          onMainMenu={() => engineRef.current?.returnToTitle()}
        />
      )}

      {/* Global Settings Modal (accessible from Title and Pause) */}
      <SettingsModal onApplySettings={handleApplySettings} />
    </div>
  );
}
