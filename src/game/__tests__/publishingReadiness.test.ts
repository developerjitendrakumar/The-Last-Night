import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectTouchEnvironment,
  getViewportOrientation,
  isAudioStateResumable,
  isPortalScrollKey,
  shouldShowLandscapeHint,
} from '../core/browserCompat';
import { createPlatformAdapter, type PlatformHostWindow } from '../core/platform';
import {
  KeeperUpdateScheduler,
  NoiseEventPool,
  SconceLightSelector,
  computeFloorVisibilityFlags,
  resolveRenderBudget,
} from '../engine/perfOptimizer';
import { loadGame, loadSettings, saveGame, saveSettings, type StorageLike } from '../save/saveSystem';
import { createInitialPuzzleState } from '../core/constants';

test('CrazyGames SDK v3 adapter lifecycle, happytime, mute sync, and midgame ad pause/mute', async () => {
  const calls: string[] = [];
  const listenerHolder: { cb?: (s: { muteAudio?: boolean }) => void } = {};

  const host: PlatformHostWindow = {
    CrazyGames: {
      SDK: {
        init: async () => {
          calls.push('cg:init');
        },
        game: {
          loadingStart: () => calls.push('cg:loadingStart'),
          loadingStop: () => calls.push('cg:loadingStop'),
          gameplayStart: () => calls.push('cg:gameplayStart'),
          gameplayStop: () => calls.push('cg:gameplayStop'),
          happytime: () => calls.push('cg:happytime'),
          settings: { muteAudio: false },
          addSettingsChangeListener: (cb) => {
            listenerHolder.cb = cb;
          },
        },
        ad: {
          requestAd: (type, cbs) => {
            calls.push(`cg:ad:${type}`);
            cbs?.adStarted?.();
            cbs?.adFinished?.();
          },
        },
      },
    },
  };

  const adapter = createPlatformAdapter(host);
  assert.equal(adapter.platformName, 'crazygames');

  const pauseLog: boolean[] = [];
  const muteLog: boolean[] = [];
  const unsubP = adapter.onExternalPauseChange((p) => pauseLog.push(p));
  const unsubM = adapter.onExternalMuteChange((m) => muteLog.push(m));

  adapter.loadingStart();
  await adapter.initialize();
  adapter.loadingStop();
  adapter.gameplayStart();
  adapter.gameplayStart(); // duplicate start must be idempotent
  adapter.happytime();
  adapter.gameplayStop();

  listenerHolder.cb?.({ muteAudio: true });
  const adOk = await adapter.showAd('midgame');
  assert.equal(adOk, true);

  assert.deepEqual(calls, [
    'cg:loadingStart',
    'cg:init',
    'cg:loadingStop',
    'cg:gameplayStart',
    'cg:happytime',
    'cg:gameplayStop',
    'cg:ad:midgame',
  ]);
  assert.deepEqual(pauseLog, [true, false]);
  assert.deepEqual(muteLog, [true, true, false]);

  unsubP();
  unsubM();
});

test('Poki SDK v2 adapter lifecycle, commercialBreak, and rewardedBreak', async () => {
  const calls: string[] = [];
  const host: PlatformHostWindow = {
    PokiSDK: {
      init: async () => {
        calls.push('poki:init');
      },
      setDebug: (d) => calls.push(`poki:debug:${d}`),
      gameLoadingStart: () => calls.push('poki:loadStart'),
      gameLoadingFinished: () => calls.push('poki:loadFinish'),
      gameplayStart: () => calls.push('poki:start'),
      gameplayStop: () => calls.push('poki:stop'),
      commercialBreak: async (onStart) => {
        calls.push('poki:commercial');
        onStart?.();
      },
      rewardedBreak: async (onStart) => {
        calls.push('poki:rewarded');
        onStart?.();
        return true;
      },
    },
  };

  const adapter = createPlatformAdapter(host);
  assert.equal(adapter.platformName, 'poki');
  adapter.loadingStart();
  await adapter.initialize();
  adapter.loadingStop();
  adapter.gameplayStart();
  adapter.gameplayStop();

  const pauseLog: boolean[] = [];
  adapter.onExternalPauseChange((p) => pauseLog.push(p));

  assert.equal(await adapter.showAd('midgame'), true);
  assert.equal(await adapter.showAd('rewarded'), true);
  assert.deepEqual(pauseLog, [true, false, true, false]);
  assert.deepEqual(calls, [
    'poki:loadStart',
    'poki:init',
    'poki:debug:false',
    'poki:loadFinish',
    'poki:start',
    'poki:stop',
    'poki:commercial',
    'poki:rewarded',
  ]);
});

test('GameDistribution, itch.io, and standalone adapters degrade cleanly without mandatory SDKs', async () => {
  // GameDistribution event bridge
  const gdCalls: string[] = [];
  const gdHost: PlatformHostWindow = {
    gdsdk: {
      showAd: async (t) => {
        gdCalls.push(`gd:showAd:${t}`);
      },
    },
    GD_OPTIONS: {},
  };
  const gdAdapter = createPlatformAdapter(gdHost);
  assert.equal(gdAdapter.platformName, 'gamedistribution');
  const gdPauses: boolean[] = [];
  gdAdapter.onExternalPauseChange((p) => gdPauses.push(p));
  await gdAdapter.initialize();
  gdHost.GD_OPTIONS?.onEvent?.({ name: 'SDK_GAME_PAUSE' });
  gdHost.GD_OPTIONS?.onEvent?.({ name: 'SDK_GAME_START' });
  assert.deepEqual(gdPauses, [true, false]);
  assert.equal(await gdAdapter.showAd('midgame'), true);
  assert.deepEqual(gdCalls, ['gd:showAd:interstitial']);

  // itch.io host detection
  const itchAdapter = createPlatformAdapter({
    location: { hostname: 'v6p9d9t4.ssl.hwcdn.net' },
    document: { referrer: 'https://itch.io/embed/12345' },
  });
  assert.equal(itchAdapter.platformName, 'itchio');
  assert.equal(await itchAdapter.showAd('midgame'), false);

  // Standalone direct hosting (no SDK present)
  const standalone = createPlatformAdapter({ location: { hostname: 'thelastnight.example' } });
  assert.equal(standalone.platformName, 'web-standalone');
  await standalone.initialize();
  standalone.loadingStart();
  standalone.loadingStop();
  standalone.gameplayStart();
  standalone.happytime();
  standalone.gameplayStop();
  assert.equal(await standalone.showAd('rewarded'), false);
});

test('PerfOptimizer resolves budgets, selects top-N sconces, pools noise events, and schedules distant Keeper updates', () => {
  const mobileMed = resolveRenderBudget('medium', true, false, 8, 4096);
  assert.equal(mobileMed.textureSize, 256);
  assert.equal(mobileMed.moonShadowMapSize, 512);
  assert.equal(mobileMed.flashlightShadowsEnabled, false);
  assert.equal(mobileMed.postProcessingEnabled, false);

  const desktopHigh = resolveRenderBudget('high', false, false, 16, 4096);
  assert.equal(desktopHigh.textureSize, 512);
  assert.equal(desktopHigh.anisotropy, 4);
  assert.equal(desktopHigh.flashlightShadowsEnabled, true);
  assert.equal(desktopHigh.moonShadowMapSize, 2048);
  assert.equal(desktopHigh.flashlightShadowMapSize, 1024);
  assert.equal(desktopHigh.postProcessingEnabled, true);
  assert.equal(desktopHigh.bloomEnabled, true);

  const desktopUltra = resolveRenderBudget('ultra', false, false, 16, 4096);
  assert.equal(desktopUltra.textureSize, 1024);
  assert.equal(desktopUltra.moonShadowMapSize, 2048);
  assert.equal(desktopUltra.flashlightShadowMapSize, 1024);
  assert.equal(desktopUltra.postProcessingEnabled, true);
  assert.equal(desktopUltra.bloomEnabled, true);

  const swBudget = resolveRenderBudget('ultra', false, true, 16, 4096);
  assert.equal(swBudget.moonShadowsEnabled, false);
  assert.equal(swBudget.maxPixelRatio, 1);
  assert.equal(swBudget.postProcessingEnabled, false);
  assert.equal(swBudget.bloomEnabled, false);

  // Zero-GC sconce selector selects closest 4 sorted ascending
  const selector = new SconceLightSelector<{ id: string; pos: { x: number; y: number; z: number } }>(4);
  const sconces = [
    { id: 'far', pos: { x: 20, y: 0, z: 20 } },
    { id: 'near1', pos: { x: 1, y: 0, z: 1 } },
    { id: 'upstairs', pos: { x: 0, y: 4, z: 0 } },
    { id: 'near2', pos: { x: -2, y: 0, z: 0 } },
    { id: 'near3', pos: { x: 0, y: 0, z: 3 } },
    { id: 'mid', pos: { x: 5, y: 0, z: 5 } },
  ];
  const top = selector.selectClosest(sconces, { x: 0, y: 0, z: 0 });
  assert.equal(top.length, 4);
  assert.deepEqual(
    top.map((t) => t.item.id),
    ['near1', 'near2', 'near3', 'mid']
  );

  // NoiseEventPool reuses exact pre-allocated instances around the ring
  const pool = new NoiseEventPool(4);
  const n0 = pool.acquire(1, 2, 3, 12, 'walk', 1.0);
  pool.acquire(0, 0, 0, 5, 'walk', 2.0);
  pool.acquire(0, 0, 0, 5, 'walk', 3.0);
  pool.acquire(0, 0, 0, 5, 'walk', 4.0);
  const n4 = pool.acquire(9, 8, 7, 25, 'drop', 5.0);
  assert.strictEqual(n0, n4);
  assert.equal(n4.source, 'drop');
  assert.equal(n4.intensity, 25);

  // KeeperUpdateScheduler steps urgently on same floor / Chase, and accumulates exact dt off-floor when far
  const sched = new KeeperUpdateScheduler();
  const urgent = sched.evaluate(0.016, 25, false, 'CHASE');
  assert.equal(urgent.shouldStepAI, true);
  assert.equal(urgent.shouldAnimateRig, true);

  const far1 = sched.evaluate(0.016, 26, false, 'PATROL');
  assert.equal(far1.shouldStepAI, false);
  assert.equal(far1.highDetailModel, false);
  sched.evaluate(0.016, 26, false, 'PATROL');
  sched.evaluate(0.016, 26, false, 'PATROL');
  sched.evaluate(0.016, 26, false, 'PATROL');
  const far5 = sched.evaluate(0.016, 26, false, 'PATROL');
  assert.equal(far5.shouldStepAI, true);
  assert.ok(Math.abs(far5.stepDt - 0.08) < 1e-6);

  // Floor visibility culling
  assert.deepEqual(computeFloorVisibilityFlags('basement', 'playing'), {
    showOutdoorWeather: false,
    showBasementDrips: true,
  });
  assert.deepEqual(computeFloorVisibilityFlags('ground', 'playing'), {
    showOutdoorWeather: true,
    showBasementDrips: false,
  });
});

test('Browser compatibility helpers & restricted storage fallback behave safely', () => {
  assert.equal(
    detectTouchEnvironment({
      innerWidth: 1440,
      innerHeight: 900,
      maxTouchPoints: 0,
      hasOntouchstart: false,
      coarsePointer: false,
      finePointer: true,
      search: '',
    }),
    false
  );
  assert.equal(
    detectTouchEnvironment({
      innerWidth: 1440,
      innerHeight: 900,
      maxTouchPoints: 0,
      hasOntouchstart: false,
      coarsePointer: false,
      finePointer: true,
      search: '?touch=1',
    }),
    true
  );
  assert.equal(
    detectTouchEnvironment({
      innerWidth: 844,
      innerHeight: 390,
      maxTouchPoints: 5,
      hasOntouchstart: true,
      coarsePointer: true,
      finePointer: false,
      search: '',
    }),
    true
  );

  assert.equal(getViewportOrientation(844, 390), 'landscape');
  assert.equal(getViewportOrientation(390, 844), 'portrait');
  assert.equal(shouldShowLandscapeHint(390, 844, true), true);
  assert.equal(shouldShowLandscapeHint(844, 390, true), false);
  assert.equal(shouldShowLandscapeHint(390, 844, false), false);

  // Safari iOS 'interrupted' + standard 'suspended' audio states
  assert.equal(isAudioStateResumable('suspended'), true);
  assert.equal(isAudioStateResumable('interrupted'), true);
  assert.equal(isAudioStateResumable('running'), false);

  // Portal iframe scroll keys
  assert.equal(isPortalScrollKey('Space'), true);
  assert.equal(isPortalScrollKey('ArrowDown'), true);
  assert.equal(isPortalScrollKey('KeyW'), false);

  // Throwing storage (Safari Private / restricted portal sandbox iframe) must never crash save/load
  const brokenStorage: StorageLike = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {
      throw new Error('SecurityError');
    },
  };
  assert.equal(
    saveGame(
      {
        version: 1,
        savedAt: Date.now(),
        difficulty: 'normal',
        act: 1,
        attemptsRemaining: 4,
        maxAttempts: 4,
        elapsedSeconds: 10,
        checkpointId: 'guest_bedroom_spawn',
        playerPosition: { x: -12, y: 0, z: 11 },
        playerYaw: 0,
        flashlightBattery: 100,
        hasFlashlight: true,
        inventoryIds: [],
        equippedItemId: null,
        consumedItemIds: [],
        droppedItems: {},
        unlockedDoorIds: [],
        puzzles: createInitialPuzzleState(),
        readDocumentIds: [],
        discoveredRooms: ['guest_bedroom'],
      },
      brokenStorage
    ),
    false
  );
  assert.equal(loadGame(brokenStorage), null);
  assert.doesNotThrow(() => saveSettings(loadSettings(brokenStorage), brokenStorage));
});
