import { create } from 'zustand';
import {
  DEFAULT_SETTINGS,
  DIFFICULTY_CONFIGS,
  createInitialPuzzleState,
} from '../game/core/constants';
import {
  detectTouchEnvironment,
  getViewportOrientation,
  type ViewportOrientation,
} from '../game/core/browserCompat';
import type {
  ActNumber,
  CampaignMeta,
  Difficulty,
  FloorId,
  GameScreen,
  GameSettings,
  InteractionPrompt,
  KeeperState,
  PuzzleState,
  RunOutcome,
} from '../game/core/types';
import {
  clearSave,
  loadCampaignMeta,
  loadGame,
  loadSettings,
  saveSettings,
} from '../game/save/saveSystem';

export interface ActiveToast {
  id: number;
  text: string;
  tone: 'info' | 'warn' | 'danger' | 'success';
}

export interface GameUIStore {
  screen: GameScreen;
  difficulty: Difficulty;
  settings: GameSettings;
  hasSave: boolean;
  campaignMeta: CampaignMeta;

  // Live HUD state (updated discretely, never 60Hz raw floats)
  act: ActNumber;
  floor: FloorId;
  roomName: string;
  objective: string;
  attemptsRemaining: number;
  maxAttempts: number;
  stamina: number;
  flashlightOn: boolean;
  hasFlashlight: boolean;
  flashlightBattery: number;
  isCrouching: boolean;
  isHiding: boolean;
  hidingSpotName: string | null;
  hidingSpotType: import('../game/core/types').HidingSpotDef['type'] | null;
  keeperState: KeeperState;
  keeperAlertness: number; // 0..1 proximity/danger level
  elapsedSeconds: number;
  pointerLocked: boolean;
  isMobileTouch: boolean;
  orientation: ViewportOrientation;

  // Inventory & Puzzles
  inventoryIds: string[];
  equippedItemId: string | null;
  readDocumentIds: string[];
  puzzles: PuzzleState;
  prompt: InteractionPrompt | null;
  checkpointId: string;
  checkpointName: string;
  droppedItems: import('../game/core/types').DroppedItemInfo[];

  // Overlays & Modals
  inventoryOpen: boolean;
  settingsOpen: boolean;
  howToPlayOpen: boolean;
  creditsOpen: boolean;
  archiveKeypadOpen: boolean;
  activeDocumentId: string | null;
  inspectedItemId: string | null;
  activeStationPanel: 'electrical_power' | 'generator' | 'security_system' | null;
  nightTransitionText: string | null;
  damageFlash: number;
  jumpscareIntensity: number;
  toast: ActiveToast | null;
  outcome: RunOutcome | null;
  webglError: string | null;

  // Story Cutscene overlay state
  cutsceneKind: 'intro' | 'ending' | null;
  cutsceneSubtitle: string;
  cutsceneCaption: string;
  cutsceneFadeAlpha: number;
  cutsceneAllowSkip: boolean;

  // Actions
  setScreen: (screen: GameScreen) => void;
  setDifficulty: (difficulty: Difficulty) => void;
  updateSettings: (partial: Partial<GameSettings>) => void;
  resetSettings: () => void;
  toggleMute: () => void;
  refreshSavePresence: () => void;
  wipeSaveData: () => void;
  setCampaignMeta: (meta: CampaignMeta) => void;

  syncHud: (partial: Partial<GameUIStore>) => void;
  setInventoryOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setHowToPlayOpen: (open: boolean) => void;
  setCreditsOpen: (open: boolean) => void;
  setArchiveKeypadOpen: (open: boolean) => void;
  setActiveDocumentId: (id: string | null) => void;
  setInspectedItemId: (id: string | null) => void;
  setActiveStationPanel: (panel: 'electrical_power' | 'generator' | 'security_system' | null) => void;
  showToast: (text: string, tone?: ActiveToast['tone']) => void;
  setOutcome: (outcome: RunOutcome | null) => void;
  setWebglError: (err: string | null) => void;
  syncCutscene: (partial: {
    cutsceneKind?: 'intro' | 'ending' | null;
    cutsceneSubtitle?: string;
    cutsceneCaption?: string;
    cutsceneFadeAlpha?: number;
    cutsceneAllowSkip?: boolean;
  }) => void;
}

let toastSeq = 0;

export const useGameStore = create<GameUIStore>((set, get) => ({
  screen: 'title',
  difficulty: 'normal',
  settings: loadSettings(),
  hasSave: Boolean(loadGame()),
  campaignMeta: loadCampaignMeta(),

  act: 1,
  floor: 'ground',
  roomName: 'Guest Bedroom',
  objective: 'Pick up the Brass Flashlight on the guest room table.',
  attemptsRemaining: DIFFICULTY_CONFIGS.normal.maxAttempts,
  maxAttempts: DIFFICULTY_CONFIGS.normal.maxAttempts,
  stamina: 100,
  flashlightOn: false,
  hasFlashlight: false,
  flashlightBattery: 100,
  isCrouching: false,
  isHiding: false,
  hidingSpotName: null,
  hidingSpotType: null,
  keeperState: 'PATROL',
  keeperAlertness: 0,
  elapsedSeconds: 0,
  pointerLocked: false,
  isMobileTouch: detectTouchEnvironment(),
  orientation:
    typeof window !== 'undefined'
      ? getViewportOrientation(window.innerWidth, window.innerHeight)
      : 'landscape',

  inventoryIds: [],
  equippedItemId: null,
  readDocumentIds: [],
  puzzles: createInitialPuzzleState(),
  prompt: null,
  checkpointId: 'guest_bedroom_spawn',
  checkpointName: 'Guest Bedroom',
  droppedItems: [],

  inventoryOpen: false,
  settingsOpen: false,
  howToPlayOpen: false,
  creditsOpen: false,
  archiveKeypadOpen: false,
  activeDocumentId: null,
  inspectedItemId: null,
  activeStationPanel: null,
  nightTransitionText: null,
  damageFlash: 0,
  jumpscareIntensity: 0,
  toast: null,
  outcome: null,
  webglError: null,

  cutsceneKind: null,
  cutsceneSubtitle: '',
  cutsceneCaption: '',
  cutsceneFadeAlpha: 0,
  cutsceneAllowSkip: false,

  setScreen: (screen) => {
    if (typeof document !== 'undefined') {
      document.body.dataset.state =
        screen === 'victory' ? 'gameover' : screen;
      document.body.dataset.outcome = screen === 'victory' ? 'victory' : screen === 'gameover' ? 'defeat' : '';
    }
    set({ screen });
  },

  setDifficulty: (difficulty) => set({ difficulty }),

  updateSettings: (partial) => {
    const next = { ...get().settings, ...partial };
    saveSettings(next);
    set({ settings: next });
  },

  resetSettings: () => {
    const next = { ...DEFAULT_SETTINGS };
    saveSettings(next);
    set({ settings: next });
  },

  toggleMute: () => {
    const next = { ...get().settings, muted: !get().settings.muted };
    saveSettings(next);
    set({ settings: next });
  },

  refreshSavePresence: () => set({ hasSave: Boolean(loadGame()), campaignMeta: loadCampaignMeta() }),

  wipeSaveData: () => {
    clearSave();
    set({ hasSave: false });
  },

  setCampaignMeta: (campaignMeta) => set({ campaignMeta }),

  syncHud: (partial) => set(partial),

  setInventoryOpen: (inventoryOpen) => set({ inventoryOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setHowToPlayOpen: (howToPlayOpen) => set({ howToPlayOpen }),
  setCreditsOpen: (creditsOpen) => set({ creditsOpen }),
  setArchiveKeypadOpen: (archiveKeypadOpen) => set({ archiveKeypadOpen }),
  setActiveDocumentId: (activeDocumentId) => set({ activeDocumentId }),
  setInspectedItemId: (inspectedItemId) => set({ inspectedItemId }),
  setActiveStationPanel: (activeStationPanel) => set({ activeStationPanel }),

  showToast: (text, tone = 'info') => {
    const id = ++toastSeq;
    set({ toast: { id, text, tone } });
    setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 3600);
  },

  setOutcome: (outcome) => set({ outcome }),
  setWebglError: (webglError) => set({ webglError }),
  syncCutscene: (partial) => set(partial),
}));

export function resetDefaultSettings(): GameSettings {
  saveSettings(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS };
}
