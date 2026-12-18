import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { useGameStore } from '../../stores/gameStore';
import { KeeperAI } from '../ai/keeperAI';
import { HorrorSoundEngine } from '../audio/soundEngine';
import {
  DIFFICULTY_CONFIGS,
  ENDING_METADATA,
  FLOOR_Y,
  ITEM_BY_ID,
  NOISE_LEVELS,
  PLAYER_CONFIG,
  createInitialPuzzleState,
} from '../core/constants';
import { platformAdapter } from '../core/platform';
import type {
  ActNumber,
  Difficulty,
  EndingId,
  GameSettings,
  InteractionPrompt,
  KeeperAnimAction,
  KeeperState,
  PuzzleState,
  SaveDataV1,
  Vec3,
} from '../core/types';
import { NavGraph } from '../navigation/navGraph';
import { castObstacleRay, hasLineOfSight, resolveHorizontalCollision, sampleWalkableFloorY } from '../physics/collision';
import {
  computeCampaignAct,
  countSolvedPuzzles,
  getCurrentObjective,
  interactWithPuzzleStation,
} from '../puzzles/puzzleEngine';
import {
  clearSave,
  loadGame,
  recordEndingCompletion,
  saveGame,
} from '../save/saveSystem';
import { KeeperModel } from './keeperModel';
import {
  MansionSceneAssets,
  buildMansionScene,
  placeItemAt,
} from './mansionBuilder';
import {
  FLOOR_LEVELS,
  MansionBlueprint,
  buildMansionBlueprint,
  findRoomAt,
} from './mansionData';
import { ProceduralTextureSet, createProceduralTextureSet } from './textures';
import { PlayerViewmodel } from './viewmodel';
import {
  LightningStormState,
  computeDynamicFov,
  computeFlashlightFlicker,
  computeSpatialAudio,
  createInitialStormState,
  getZoneAtmosphere,
  stepLightningStorm,
} from './atmosphere';
import {
  CHECKPOINT_BY_ID,
  buildDroppedItemsList,
  computeSafeDropPosition,
  getAutoMilestoneCheckpoint,
  pickSafeKeeperRespawn,
  resolveCheckpoint,
  sanitizeDroppedItems,
} from '../mechanics/gameplaySystems';
import {
  WebGLCapabilities,
  detectTouchEnvironment,
  detectWebGLCapabilities,
  exitDocumentPointerLock,
  getPointerLockElement,
  getViewportOrientation,
  isPortalScrollKey,
  requestElementPointerLock,
} from '../core/browserCompat';
import {
  KeeperUpdateScheduler,
  NoiseEventPool,
  SconceLightSelector,
  computeFloorVisibilityFlags,
  resolveRenderBudget,
} from './perfOptimizer';
import {
  ENDING_STORY_DURATION,
  INTRO_STORY_DURATION,
  type StoryCutsceneKeyframe,
  type StoryCutsceneKind,
  evaluateEndingStoryKeyframe,
  evaluateIntroStoryKeyframe,
  getIntroWelcomeSpeech,
} from './storyCutscenes';
import {
  type HallwayJumpscareFrame,
  type HallwayJumpscareState,
  type HallwayJumpscareVariant,
  createActiveHallwayJumpscare,
  createInitialHallwayJumpscareState,
  evaluateHallwayJumpscareFrame,
  stepHallwayJumpscare,
} from '../mechanics/hallwayJumpscare';
import { evaluateScreenEffectsFrame } from './screenEffects';

// Pre-allocated scratch objects for zero-GC render loop
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _rayCenter = new THREE.Vector2(0, 0);

const HorrorPostShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uVignette: { value: 0.72 },
    uDarknessInner: { value: 0.32 },
    uFear: { value: 0 },
    uDamage: { value: 0 },
    uBloodLevel: { value: 0 },
    uCandleSway: { value: new THREE.Vector2(0, 0) },
    uCandlePulse: { value: 0.8 },
    uCandleShadowAlpha: { value: 0.45 },
    uCandleWarmth: { value: 0.35 },
    uGrain: { value: 0.05 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uDarknessInner;
    uniform float uFear;
    uniform float uDamage;
    uniform float uBloodLevel;
    uniform vec2 uCandleSway;
    uniform float uCandlePulse;
    uniform float uCandleShadowAlpha;
    uniform float uCandleWarmth;
    uniform float uGrain;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
        mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // Peripheral optical aberration during fear, trauma, or critical low health
      float caStrength = (uFear * 0.0028 + uBloodLevel * 0.0014) * smoothstep(0.22, 0.72, dist);
      vec2 caOffset = centered * caStrength;

      float r = texture2D(tDiffuse, vUv + caOffset).r;
      vec4 baseSample = texture2D(tDiffuse, vUv);
      float b = texture2D(tDiffuse, vUv - caOffset).b;
      vec3 col = vec3(r, baseSample.g, b);

      // Dread desaturation when stalked or near death
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, vec3(luma), clamp(uFear * 0.16 + uBloodLevel * 0.14, 0.0, 0.34));

      // Heavy radial darkness (deep oppressive framing with crisp center sightline)
      vec2 vigCoord = centered * vec2(1.08, 1.2);
      float vigRaw = smoothstep(0.84, max(0.08, uDarknessInner), length(vigCoord));
      float vigHeavy = pow(max(vigRaw, 0.0), 0.76);
      col *= mix(1.0 - uVignette, 1.0, vigHeavy);

      // Flickering candle shadows swaying across outer walls & corners
      vec2 cp = centered - uCandleSway * 0.085;
      float ang = atan(cp.y, cp.x);
      float wave =
        sin(ang * 3.0 + uTime * 1.45 + uCandleSway.x * 2.2) * 0.48 +
        sin(ang * 5.0 - uTime * 2.35 + uCandleSway.y * 1.6) * 0.34 +
        cos(ang * 8.0 + uTime * 3.7) * 0.18;
      float rimMask = smoothstep(0.2, 0.74, dist);
      float shadowLobe = smoothstep(-0.28, 0.7, wave) * rimMask * uCandleShadowAlpha;
      col *= (1.0 - clamp(shadowLobe * 0.62, 0.0, 0.68));

      // Subtle warm amber bounce from guttering tallow flames along the shadowed inner rim
      float flameBand = smoothstep(0.18, 0.48, dist) * (1.0 - smoothstep(0.56, 0.88, dist));
      float flameLit = 1.0 - smoothstep(-0.18, 0.62, wave);
      col += vec3(0.16, 0.08, 0.022) * flameBand * flameLit * uCandleWarmth * uCandlePulse;

      // Low-health procedural blood splatter stains & gravity drips anchored to edges
      if (uBloodLevel > 0.01) {
        float beat = 0.82 + 0.18 * pow(max(0.0, sin(uTime * 4.4)), 4.0);
        float edgeMask = smoothstep(0.28, 0.72, length(centered * vec2(1.02, 1.14)));
        float dripStretch = vnoise(vec2(vUv.x * 16.0, vUv.y * 3.4));
        float spLarge = vnoise(vUv * 8.5 + vec2(3.1, 1.7));
        float spFine = vnoise(vUv * 26.0 + vec2(7.3, 4.9));
        float topDrip = smoothstep(0.62, 0.98, vUv.y) * smoothstep(0.54, 0.8, dripStretch);
        float splatter = smoothstep(0.56, 0.82, spLarge * 0.68 + spFine * 0.32) * edgeMask;
        float stain = clamp((splatter * 0.9 + topDrip * 0.65) * uBloodLevel * beat, 0.0, 1.0);
        vec3 bloodCol = mix(vec3(0.16, 0.005, 0.007), vec3(0.42, 0.014, 0.018), spFine);
        col = mix(col, bloodCol, stain * 0.76);
        col = mix(col, vec3(0.28, 0.008, 0.01), edgeMask * uBloodLevel * beat * 0.42);
      }

      // Instant peripheral crimson flash during hits, death, or jumpscares
      float hitEdge = smoothstep(0.28, 0.82, dist);
      col = mix(col, vec3(0.26, 0.007, 0.008), hitEdge * uDamage * 0.62);

      // Multiplicative cinema film grain (preserves deep blacks without lifting shadows)
      float g = (hash12(vUv * vec2(1280.0, 720.0) + fract(uTime * 17.3) * 100.0) - 0.5) * uGrain;
      col *= (1.0 + g);

      gl_FragColor = vec4(max(col, vec3(0.0)), baseSample.a);
    }
  `,
};

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly webglCaps: WebGLCapabilities;
  private readonly isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private textures!: ProceduralTextureSet;
  private blueprint!: MansionBlueprint;
  private mansion!: MansionSceneAssets;
  private navGraph!: NavGraph;
  private keeperAI!: KeeperAI;
  private keeperModel!: KeeperModel;
  private apparitionModel!: KeeperModel;
  private viewmodel!: PlayerViewmodel;
  private sound!: HorrorSoundEngine;

  // Dark-hallway random jumpscare state
  private hallwayJumpscareState: HallwayJumpscareState = createInitialHallwayJumpscareState('normal', 'guest_bedroom');
  private jumpscareFlashIntensity = 0;
  private jumpscareFlashlightMult = 1;
  private jumpscareFovBoost = 0;
  private jumpscareRollOffset = 0;
  private lastJumpscareHudValue = 0;

  // Performance pools & schedulers
  private readonly sconceSelector = new SconceLightSelector<MansionBlueprint['sconcePositions'][number]>(4);
  private readonly noisePool = new NoiseEventPool(24);
  private readonly keeperScheduler = new KeeperUpdateScheduler();
  private lastHudSignature = '';
  private portalMuted = false;
  private unsubPortalPause: (() => void) | null = null;
  private unsubPortalMute: (() => void) | null = null;

  // Post-processing pipeline (GPU hardware only; bypassed on Software WebGL or Low quality)
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private horrorPass: ShaderPass | null = null;
  private outputPass: OutputPass | null = null;
  private postProcessingActive = false;
  private postFearCurrent = 0;

  // Lighting rig
  private flashlight!: THREE.SpotLight;
  private flashlightSpill!: THREE.PointLight;
  private flashlightTarget!: THREE.Object3D;
  private hemiLight!: THREE.HemisphereLight;
  private moonLight!: THREE.DirectionalLight;
  private pooledLights: THREE.PointLight[] = [];

  // Atmospheric & storm state
  private stormState: LightningStormState = createInitialStormState();
  private stormFlashIntensity = 0;
  private flashlightFlickerMult = 1;
  private readonly fogTargetColor = new THREE.Color(0x0c131f);

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private contextLost = false;
  private lastTimeMs = 0;
  private elapsedClock = 0;
  private hudSyncAccum = 0;
  private raycastAccum = 0;
  private hitstopTimer = 0;

  // Player simulation state
  private playerPos: Vec3 = { x: -12.0, y: 0, z: 11.4 };
  private playerVel: Vec3 = { x: 0, y: 0, z: 0 };
  private playerYaw = 0.12;
  private playerPitch = -0.05;
  private baseFov = 68;
  private currentFov = 68;
  private cameraRollCurrent = 0;
  private grounded = true;
  private crouching = false;
  private eyeHeightCurrent: number = PLAYER_CONFIG.eyeOffsetStanding;
  private stamina: number = PLAYER_CONFIG.maxStamina;
  private headBobPhase = 0;
  private footstepDistAccum = 0;
  private keeperStepAccum = 0;
  private keeperStepIndex = 0;
  private cameraTrauma = 0;

  // Flashlight & hiding state
  private hasFlashlight = false;
  private flashlightOn = false;
  private flashlightBattery = 100;
  private hidingSpotId: string | null = null;
  private hidingExitPos: Vec3 = { x: -12, y: 0, z: 11 };

  // Campaign, inventory & puzzle state
  private difficulty: Difficulty = 'normal';
  private act: ActNumber = 1;
  private attemptsRemaining = 4;
  private maxAttempts = 4;
  private runElapsedSeconds = 0;
  private inventoryIds: string[] = [];
  private equippedItemId: string | null = null;
  private consumedItemIds = new Set<string>();
  private droppedItems: Record<string, Vec3> = {};
  private unlockedDoorIds = new Set<string>();
  private openDoorIds = new Set<string>();
  private readDocumentIds = new Set<string>();
  private discoveredRooms = new Set<string>(['guest_bedroom']);
  private activeCheckpointId = 'guest_bedroom_spawn';
  private puzzles: PuzzleState = createInitialPuzzleState();
  private currentPrompt: InteractionPrompt | null = null;

  // Cinematics & death transition
  private deathTimer = 0;
  private deathDuration = 1.9;
  private deathStartEyeHeight: number = PLAYER_CONFIG.eyeOffsetStanding;
  private activeEndingCinematic: EndingId | null = null;
  private activeStoryCutscene: {
    kind: StoryCutsceneKind;
    endingId?: EndingId;
    elapsed: number;
    cuesFired: Set<string>;
  } | null = null;
  private cinematicTimer = 0;
  private showcasePose: { state: KeeperState; action: KeeperAnimAction; speed: number; progress: number } | null = null;
  private staticShowcase = false;

  // Unified input state
  private keysHeld = new Set<string>();
  private mobileMove = { x: 0, y: 0 };
  private mobileSprinting = false;
  private draggingLook = false;
  private lastPointer = { x: 0, y: 0 };
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.webglCaps = detectWebGLCapabilities();
    this.isSoftwareGl = this.webglCaps.isSoftware;
    this.init();
  }

  private init(): void {
    const store = useGameStore.getState();
    this.sound = new HorrorSoundEngine(store.settings);
    platformAdapter.loadingStart();

    if (!this.webglCaps.supported) {
      store.setWebglError(
        'WebGL is unavailable or disabled in this browser. Enable hardware acceleration or try Chrome, Edge, Firefox, or Safari.'
      );
      platformAdapter.loadingStop();
      return;
    }

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl && store.settings.quality !== 'low' && !store.isMobileTouch,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: this.isSoftwareGl,
      });
    } catch {
      store.setWebglError('WebGL rendering context could not be initialized on this browser.');
      platformAdapter.loadingStop();
      return;
    }

    const budget = resolveRenderBudget(
      store.settings.quality,
      store.isMobileTouch,
      this.isSoftwareGl,
      this.renderer.capabilities.getMaxAnisotropy(),
      this.webglCaps.maxTextureSize
    );

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h);
    this.container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c131f);
    this.scene.fog = new THREE.FogExp2(0x0c131f, 0.022);

    // Mandatory studio environment reflections (RoomEnvironment + PMREMGenerator, retained for leak-free disposal)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.38;
    pmrem.dispose();

    // Generate resolution-tiered PBR textures (256px on mobile/low, 512px on desktop high/ultra)
    this.textures = createProceduralTextureSet(budget.anisotropy, budget.textureSize);

    const aspect = w / h;
    this.baseFov = aspect < 1 ? 84 : 68;
    this.currentFov = this.baseFov;
    this.camera = new THREE.PerspectiveCamera(this.baseFov, aspect, 0.06, 140);
    this.camera.rotation.order = 'YXZ';
    this.viewmodel = new PlayerViewmodel(this.textures);
    this.camera.add(this.viewmodel.root);
    this.scene.add(this.camera);

    // Warm/cool horror lighting rig (moonlit slate-blue fill + grazing directional moonlight)
    this.hemiLight = new THREE.HemisphereLight(0x637fa8, 0x201a14, 0.85);
    this.scene.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight(0xb6cef0, 1.25);
    this.moonLight.position.set(16, 30, 32);
    this.moonLight.shadow.mapSize.set(budget.moonShadowMapSize, budget.moonShadowMapSize);
    this.moonLight.shadow.camera.near = 2;
    this.moonLight.shadow.camera.far = 90;
    const d = 34;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.00045;
    this.moonLight.shadow.normalBias = 0.022;
    this.moonLight.shadow.radius = 2.4;
    this.moonLight.castShadow = budget.moonShadowsEnabled;
    this.scene.add(this.moonLight);

    // 4 pooled warm/emergency PointLights dynamically assigned to closest sconces
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xffb566, 3.6, 16.0, 1.48);
      pl.position.set(0, -100, 0);
      this.scene.add(pl);
      this.pooledLights.push(pl);
    }

    // Dual-layer Player Flashlight: focused high-contrast beam + soft close bounce spill
    this.flashlight = new THREE.SpotLight(0xfff2d6, 0, 31, Math.PI / 5.1, 0.68, 1.28);
    this.flashlight.shadow.mapSize.set(budget.flashlightShadowMapSize, budget.flashlightShadowMapSize);
    this.flashlight.shadow.camera.near = 0.35;
    this.flashlight.shadow.camera.far = 28;
    this.flashlight.shadow.bias = -0.00035;
    this.flashlight.shadow.normalBias = 0.015;
    this.flashlight.shadow.radius = 2.0;
    this.flashlight.castShadow = budget.flashlightShadowsEnabled;
    this.flashlightTarget = new THREE.Object3D();
    this.flashlightSpill = new THREE.PointLight(0xffe5b8, 0, 6.8, 1.75);
    this.scene.add(this.flashlight, this.flashlightTarget, this.flashlightSpill);
    this.flashlight.target = this.flashlightTarget;

    // GPU-only post-processing composer (RenderPass -> Half-res UnrealBloomPass -> HorrorPostShader -> OutputPass)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      const renderPass = new RenderPass(this.scene, this.camera);
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
        0.36,
        0.52,
        0.88
      );
      this.horrorPass = new ShaderPass(HorrorPostShader);
      this.outputPass = new OutputPass();
      this.composer.addPass(renderPass);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(this.horrorPass);
      this.composer.addPass(this.outputPass);
    }

    this.applyQualitySettings(store.settings);

    // Build blueprint, mansion 3D scene, navGraph, and Keeper
    this.blueprint = buildMansionBlueprint();
    this.mansion = buildMansionScene(this.blueprint, this.textures, this.isSoftwareGl);
    this.scene.add(this.mansion.root);

    this.navGraph = new NavGraph(this.blueprint.navNodes);
    this.keeperAI = new KeeperAI(this.navGraph, this.difficulty, this.blueprint.keeperSpawn);
    this.keeperModel = new KeeperModel(this.textures);
    this.keeperModel.group.position.set(
      this.keeperAI.position.x,
      this.keeperAI.position.y,
      this.keeperAI.position.z
    );
    this.scene.add(this.keeperModel.group);

    this.apparitionModel = new KeeperModel(this.textures);
    this.apparitionModel.group.visible = false;
    this.apparitionModel.lanternLight.intensity = 0;
    this.scene.add(this.apparitionModel.group);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.unsubPortalPause = platformAdapter.onExternalPauseChange((paused) => {
      if (paused && useGameStore.getState().screen === 'playing') {
        this.pauseGame();
      }
    });
    this.unsubPortalMute = platformAdapter.onExternalMuteChange((muted) => {
      this.portalMuted = muted;
      const cur = useGameStore.getState().settings;
      this.sound?.applySettings({ ...cur, muted: cur.muted || this.portalMuted });
    });
    void platformAdapter.initialize();

    this.lastTimeMs = performance.now();
    // Render first frame immediately so canvas is never black or under-lit on initial paint
    this.updateTitleCamera(0.016);
    this.applyZoneAtmosphere('outdoor', 2.0);
    this.updatePostFXUniforms('title', 0.016);
    this.renderFrame();
    platformAdapter.loadingStop();
    this.scheduleNextFrame();
  }

  public applyQualitySettings(settings: GameSettings): void {
    if (!this.renderer) return;
    const store = useGameStore.getState();
    const budget = resolveRenderBudget(
      settings.quality,
      store.isMobileTouch,
      this.isSoftwareGl,
      this.renderer.capabilities.getMaxAnisotropy(),
      this.webglCaps.maxTextureSize
    );

    const dpr = Math.min(window.devicePixelRatio || 1, budget.maxPixelRatio);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = budget.moonShadowsEnabled || budget.flashlightShadowsEnabled;
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.type = budget.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    }

    if (this.moonLight) {
      this.moonLight.castShadow = budget.moonShadowsEnabled;
      if (this.moonLight.shadow.mapSize.x !== budget.moonShadowMapSize) {
        this.moonLight.shadow.mapSize.set(budget.moonShadowMapSize, budget.moonShadowMapSize);
        if (this.moonLight.shadow.map) {
          this.moonLight.shadow.map.dispose();
          this.moonLight.shadow.map = null;
        }
        this.moonLight.shadow.needsUpdate = true;
      }
    }
    if (this.flashlight) {
      this.flashlight.castShadow = budget.flashlightShadowsEnabled;
      if (this.flashlight.shadow.mapSize.x !== budget.flashlightShadowMapSize) {
        this.flashlight.shadow.mapSize.set(budget.flashlightShadowMapSize, budget.flashlightShadowMapSize);
        if (this.flashlight.shadow.map) {
          this.flashlight.shadow.map.dispose();
          this.flashlight.shadow.map = null;
        }
        this.flashlight.shadow.needsUpdate = true;
      }
    }

    this.postProcessingActive = Boolean(this.composer && budget.postProcessingEnabled && !this.isSoftwareGl);
    if (this.bloomPass) {
      this.bloomPass.enabled = budget.bloomEnabled;
    }
    if (this.composer) {
      const w = Math.max(320, this.container.clientWidth || window.innerWidth);
      const h = Math.max(240, this.container.clientHeight || window.innerHeight);
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
      this.bloomPass?.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    }

    this.sound?.applySettings({ ...settings, muted: settings.muted || this.portalMuted });
  }

  private updatePostFXUniforms(screen: string, dt: number): void {
    if (!this.horrorPass) return;
    const u = this.horrorPass.uniforms;
    u.uTime.value = this.elapsedClock;

    if (screen !== 'playing') {
      this.postFearCurrent = 0;
      u.uVignette.value = 0.56;
      u.uDarknessInner.value = 0.34;
      u.uFear.value = 0;
      u.uDamage.value = 0;
      u.uBloodLevel.value = 0;
      u.uCandleSway.value.set(Math.sin(this.elapsedClock * 0.9) * 0.35, 0);
      u.uCandlePulse.value = 0.78 + Math.sin(this.elapsedClock * 5.2) * 0.14;
      u.uCandleShadowAlpha.value = 0.36;
      u.uCandleWarmth.value = 0.3;
      u.uGrain.value = 0.04;
      return;
    }

    let targetFear = 0;
    if (this.keeperAI) {
      const kdx = this.keeperAI.position.x - this.playerPos.x;
      const kdy = this.keeperAI.position.y - this.playerPos.y;
      const kdz = this.keeperAI.position.z - this.playerPos.z;
      const kDist = Math.sqrt(kdx * kdx + kdy * kdy + kdz * kdz);
      const proximity = Math.max(0, 1 - kDist / 14);
      targetFear =
        this.keeperAI.state === 'CHASE' || this.keeperAI.state === 'ATTACK'
          ? Math.max(0.62, proximity)
          : proximity * 0.65;
    }
    this.postFearCurrent += (targetFear - this.postFearCurrent) * (1 - Math.exp(-5 * dt));

    const room = this.blueprint ? findRoomAt(this.playerPos, this.blueprint.rooms) : null;
    const deathProgress =
      this.deathTimer > 0
        ? Math.max(0, Math.min(1, 1 - this.deathTimer / Math.max(0.1, this.deathDuration)))
        : 0;
    const fx = evaluateScreenEffectsFrame({
      elapsedTime: this.elapsedClock,
      floor: room?.floor ?? 'ground',
      powerRestored: this.puzzles.electrical_power,
      hasLitFlashlight: this.hasFlashlight && this.flashlightOn && this.flashlightBattery > 0,
      isHiding: Boolean(this.hidingSpotId),
      fear: this.postFearCurrent,
      attemptsRemaining: this.attemptsRemaining,
      maxAttempts: this.maxAttempts,
      damageFlash: useGameStore.getState().damageFlash,
      deathProgress,
      jumpscareIntensity: this.jumpscareFlashIntensity,
      cameraTrauma: this.cameraTrauma,
    });

    u.uFear.value = fx.fear;
    u.uVignette.value = fx.vignetteStrength;
    u.uDarknessInner.value = fx.darknessInnerRadius;
    u.uDamage.value = fx.damageFlash;
    u.uBloodLevel.value = fx.bloodIntensity;
    u.uCandleSway.value.set(fx.candle.swayX, fx.candle.swayY);
    u.uCandlePulse.value = fx.candle.pulse;
    u.uCandleShadowAlpha.value = fx.candle.shadowAlpha;
    u.uCandleWarmth.value = fx.candle.warmth;
    u.uGrain.value = fx.grain;
  }

  private renderFrame(): void {
    if (this.postProcessingActive && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  // =========================================================================
  // CAMPAIGN LIFECYCLE (New Game, Continue, Pause, Resume, Restart)
  // =========================================================================
  public startNewGame(
    difficulty: Difficulty,
    fromUserGesture = true,
    playStoryOverride?: boolean
  ): void {
    if (fromUserGesture) {
      this.sound.initOnUserGesture();
      this.sound.setPaused(false);
    }
    this.sound.stopKeeperVoice();
    clearSave();

    const cfg = DIFFICULTY_CONFIGS[difficulty];
    this.difficulty = difficulty;
    this.act = 1;
    this.maxAttempts = cfg.maxAttempts;
    this.attemptsRemaining = cfg.maxAttempts;
    this.runElapsedSeconds = 0;
    this.playerPos = { ...this.blueprint.playerSpawn.position };
    this.playerVel = { x: 0, y: 0, z: 0 };
    this.playerYaw = this.blueprint.playerSpawn.yaw;
    this.playerPitch = -0.05;
    this.grounded = true;
    this.crouching = false;
    this.eyeHeightCurrent = PLAYER_CONFIG.eyeOffsetStanding;
    this.stamina = PLAYER_CONFIG.maxStamina;
    this.hasFlashlight = false;
    this.flashlightOn = false;
    this.flashlightBattery = 100;
    this.hidingSpotId = null;
    this.inventoryIds = [];
    this.equippedItemId = null;
    this.consumedItemIds.clear();
    this.droppedItems = {};
    this.unlockedDoorIds.clear();
    this.openDoorIds.clear();
    this.readDocumentIds.clear();
    this.discoveredRooms = new Set(['guest_bedroom']);
    this.activeCheckpointId = 'guest_bedroom_spawn';
    this.puzzles = createInitialPuzzleState();
    this.deathTimer = 0;
    this.activeEndingCinematic = null;
    this.activeStoryCutscene = null;
    this.cinematicTimer = 0;
    this.showcasePose = null;
    this.staticShowcase = false;
    this.currentPrompt = null;

    this.resetWorldEntitiesFromState();
    this.resetHallwayJumpscare(difficulty, 'guest_bedroom');
    this.keeperAI.setDifficulty(difficulty);
    this.keeperAI.resetToPatrol(this.blueprint.keeperSpawn);

    this.keysHeld.clear();
    this.saveProgress();

    const store = useGameStore.getState();
    store.setDifficulty(difficulty);
    store.setOutcome(null);
    store.setInventoryOpen(false);
    store.setArchiveKeypadOpen(false);
    store.setActiveDocumentId(null);
    store.setInspectedItemId(null);
    store.setActiveStationPanel(null);
    store.setSettingsOpen(false);

    const shouldPlayStory = playStoryOverride ?? store.settings.storyMode;
    if (shouldPlayStory) {
      this.activeStoryCutscene = {
        kind: 'intro',
        elapsed: 0,
        cuesFired: new Set(),
      };
      store.syncHud({ damageFlash: 0, nightTransitionText: null });
      store.setScreen('cutscene');
      const kf = evaluateIntroStoryKeyframe(0, this.difficulty, this.baseFov);
      this.applyStoryCutsceneFrame(kf, 0.016);
      this.syncCutsceneOverlay(kf);
      this.renderFrame();
      return;
    }

    this.beginActOnePlaythrough();
  }

  private beginActOnePlaythrough(): void {
    const store = useGameStore.getState();
    this.activeStoryCutscene = null;
    this.mansion.mainGateLeft.rotation.y = 0;
    this.mansion.mainGateRight.rotation.y = 0;
    this.keeperModel.group.visible = true;
    this.keeperModel.group.position.set(
      this.keeperAI.position.x,
      this.keeperAI.position.y,
      this.keeperAI.position.z
    );
    this.keeperModel.group.rotation.y = this.keeperAI.yaw;
    this.playerPos = { ...this.blueprint.playerSpawn.position };
    this.playerYaw = this.blueprint.playerSpawn.yaw;
    this.playerPitch = -0.05;
    this.cameraRollCurrent = 0;
    this.currentFov = this.baseFov;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();

    this.resetHallwayJumpscare(this.difficulty, 'guest_bedroom');
    store.syncHud({ damageFlash: 0, nightTransitionText: null, jumpscareIntensity: 0 });
    store.syncCutscene({
      cutsceneKind: null,
      cutsceneSubtitle: '',
      cutsceneCaption: '',
      cutsceneFadeAlpha: 0,
      cutsceneAllowSkip: false,
    });
    store.setScreen('playing');
    this.applyZoneAtmosphere('ground', 2.0);
    this.updateCameraTransform(0.016);
    this.updatePooledLights(this.playerPos, 0.016);
    this.viewmodel.update(0.016, {
      visible: true,
      hasFlashlight: this.hasFlashlight,
      flashlightOn: this.flashlightOn,
      equippedItemId: this.equippedItemId,
      moveSpeed: 0,
      sprinting: false,
      crouching: false,
      headBobEnabled: store.settings.headBob,
    });
    this.renderFrame();
    this.pushHudState(true);
    store.showToast('Act I — Find the Flashlight and Guest Room Key to leave this room.', 'info');
    platformAdapter.gameplayStart();
  }

  public skipCutscene(): void {
    if (!this.activeStoryCutscene) return;
    if (this.activeStoryCutscene.kind === 'intro') {
      this.sound.stopKeeperVoice();
      this.beginActOnePlaythrough();
    } else if (this.activeStoryCutscene.kind === 'ending') {
      this.sound.stopKeeperVoice();
      this.finishEndingStoryCutscene();
    }
  }

  /**
   * Programmatic verification helper (activated only via query param ?showcase=, zero debug UI).
   */
  public positionGameplayShowcase(mode: string): void {
    const store = useGameStore.getState();
    if (mode === 'pickups') {
      this.staticShowcase = true;
      this.hasFlashlight = true;
      this.flashlightOn = true;
      this.flashlightBattery = 92;
      this.inventoryIds = ['guest_room_key', 'doc_awakening'];
      this.equippedItemId = 'guest_room_key';
      // Keep world flashlight & awakening note visible on the desk, plus place nearby sample items on floor/desk edge for full verification
      this.resetWorldEntitiesFromState();
      const fl = this.mansion.items.get('flashlight');
      if (fl) {
        fl.collected = false;
        fl.group.visible = true;
      }
      const doc = this.mansion.items.get('doc_awakening');
      if (doc) {
        doc.collected = false;
        doc.group.visible = true;
      }
      this.playerPos = { x: -12.0, y: 0, z: 7.4 };
      this.playerYaw = 0.08;
      this.playerPitch = -0.34;
      for (let i = 0; i < 20; i++) {
        this.viewmodel.update(0.04, {
          visible: true,
          hasFlashlight: true,
          flashlightOn: true,
          equippedItemId: 'guest_room_key',
          moveSpeed: 0,
          sprinting: false,
          crouching: false,
          headBobEnabled: true,
        });
      }
      this.updateCameraTransform(0.016);
      this.updatePooledLights(this.playerPos, 0.016);
      this.updateFlashlight(0.016);
      this.renderer.render(this.scene, this.camera);
      this.pushHudState(true);
      return;
    }

    if (mode === 'viewmodel') {
      this.staticShowcase = true;
      this.hasFlashlight = true;
      this.flashlightOn = true;
      this.flashlightBattery = 88;
      this.inventoryIds = [
        'hammer',
        'guest_room_key',
        'fuse_cartridge',
        'copper_wire',
        'screwdriver',
        'battery_pack_1',
        'medkit',
        'doc_awakening',
      ];
      this.equippedItemId = 'hammer';
      this.droppedItems = {
        wrench: { x: -10.8, y: 0.16, z: 9.8 },
      };
      this.resetWorldEntitiesFromState();
      this.playerPos = { x: -11.5, y: 0, z: 10.6 };
      this.playerYaw = -0.58;
      this.playerPitch = -0.06;
      for (let i = 0; i < 20; i++) {
        this.viewmodel.update(0.04, {
          visible: true,
          hasFlashlight: true,
          flashlightOn: true,
          equippedItemId: 'hammer',
          moveSpeed: 0,
          sprinting: false,
          crouching: false,
          headBobEnabled: true,
        });
      }
      this.updateCameraTransform(0.016);
      this.updatePooledLights(this.playerPos, 0.016);
      this.updateFlashlight(0.016);
      this.renderer.render(this.scene, this.camera);
      this.pushHudState(true);
      return;
    }

    if (mode === 'hiding') {
      this.staticShowcase = true;
      this.hasFlashlight = true;
      this.flashlightOn = true;
      this.handleHideInteract('hide_guest_wardrobe');
      this.viewmodel.setVisible(false);
      this.updateCameraTransform(0.016);
      this.updatePooledLights(this.playerPos, 0.016);
      this.updateFlashlight(0.016);
      this.renderer.render(this.scene, this.camera);
      this.pushHudState(true);
      return;
    }

    if (mode === 'live_hide_wardrobe' || mode === 'live_hide_bed') {
      const isBed = mode === 'live_hide_bed';
      const spotId = isBed ? 'hide_main_bed' : 'hide_guest_wardrobe';
      const spot = this.blueprint.hidingSpots.find((s) => s.id === spotId);
      if (spot) {
        this.puzzles.electrical_power = true;
        this.hasFlashlight = true;
        this.flashlightOn = true;
        this.unlockedDoorIds.add('door_guest_bedroom');
        this.openDoorIds.add('door_guest_bedroom');
        this.openDoorIds.add('door_main_bedroom');
        this.resetWorldEntitiesFromState();

        // Place player standing right at the hiding spot facing it, with Keeper clearly watching from ~4.5m away
        this.playerPos = { ...spot.exitPosition };
        this.playerYaw = Math.atan2(
          -(spot.position.x - spot.exitPosition.x),
          -(spot.position.z - spot.exitPosition.z)
        );
        this.playerPitch = isBed ? -0.32 : -0.05;
        this.keeperAI.resetToPatrol(
          isBed
            ? { x: -2.0, y: 0, z: 7.3 }
            : { x: -9.5, y: 0, z: 7.4 }
        );
        this.keeperAI.yaw = -Math.PI / 2; // facing -X directly toward player & hiding spot
        this.keeperModel.group.position.set(
          this.keeperAI.position.x,
          this.keeperAI.position.y,
          this.keeperAI.position.z
        );
        this.keeperModel.group.rotation.y = this.keeperAI.yaw;
        this.updateCameraTransform(0.016);
        this.camera.updateMatrixWorld(true);
        const focused = this.findFocusedInteractable();
        this.currentPrompt = focused ? this.describeInteractable(focused) : null;
        this.updatePooledLights(this.playerPos, 0.016);
        this.updateFlashlight(0.016);
        this.renderer.render(this.scene, this.camera);
        this.pushHudState(true);
      }
      return;
    }

    if (mode === 'breaker') {
      this.staticShowcase = true;
      this.hasFlashlight = true;
      this.flashlightOn = true;
      this.inventoryIds = ['fuse_cartridge', 'copper_wire', 'guest_room_key'];
      this.equippedItemId = 'fuse_cartridge';
      this.puzzles.locked_bedroom = true;
      this.unlockedDoorIds.add('door_guest_bedroom');
      this.playerPos = { x: -2.0, y: 0, z: 4.5 };
      this.playerYaw = Math.PI * 0.5;
      this.playerPitch = -0.04;
      this.resetWorldEntitiesFromState();
      this.updateCameraTransform(0.016);
      this.updatePooledLights(this.playerPos, 0.016);
      this.updateFlashlight(0.016);
      this.renderer.render(this.scene, this.camera);
      store.setActiveStationPanel('electrical_power');
      this.pushHudState(true);
      return;
    }

    if (mode === 'victory_gate' || mode === 'victory_garage' || mode === 'victory_tunnel') {
      this.puzzles.locked_bedroom = true;
      this.puzzles.electrical_power = true;
      this.puzzles.generator = true;
      this.puzzles.security_system = true;
      this.puzzles.water_system = true;
      this.puzzles.main_gate = true;
      const ending: EndingId =
        mode === 'victory_gate'
          ? 'main_gate'
          : mode === 'victory_garage'
          ? 'garage'
          : 'secret_tunnel';
      this.triggerVictory(ending, true);
      this.renderFrame();
    }
  }

  /**
   * Programmatic inspection helper (activated only via query param ?story=, zero debug UI).
   */
  public positionStoryShowcase(mode: string): void {
    const store = useGameStore.getState();
    this.staticShowcase = true;
    const stepCutsceneAt = (kind: StoryCutsceneKind, elapsed: number, endingId?: EndingId) => {
      this.activeStoryCutscene = {
        kind,
        endingId,
        elapsed,
        cuesFired: new Set([
          'storm',
          'ambush_footsteps',
          'ambush_voice',
          'ambush_hit',
          'wake_steps',
          'wake_voice',
          'escape_chase_voice',
          'rage_voice',
          'rage_storm',
        ]),
      };
      store.setScreen('cutscene');
      const kf =
        kind === 'intro'
          ? evaluateIntroStoryKeyframe(elapsed, this.difficulty, this.baseFov)
          : evaluateEndingStoryKeyframe(elapsed, endingId ?? 'main_gate', this.baseFov);
      // Warm animation joints smoothly to exact target pose
      for (let i = 0; i < 20; i++) {
        this.applyStoryCutsceneFrame(kf, 0.04);
      }
      this.syncCutsceneOverlay(kf);
      this.renderFrame();
    };

    if (mode === 'intro_arrival') {
      stepCutsceneAt('intro', 2.4);
    } else if (mode === 'intro_ambush') {
      stepCutsceneAt('intro', 8.1);
    } else if (mode === 'intro_wake') {
      stepCutsceneAt('intro', 13.6);
    } else if (mode === 'ending_gate' || mode === 'ending_leave') {
      this.puzzles.main_gate = true;
      stepCutsceneAt('ending', 3.6, 'main_gate');
    } else if (mode === 'ending_garage') {
      stepCutsceneAt('ending', 2.8, 'garage');
    } else if (mode === 'ending_tunnel') {
      stepCutsceneAt('ending', 3.4, 'secret_tunnel');
    } else if (mode === 'ending_angry' || mode === 'ending_angry_gate') {
      stepCutsceneAt('ending', 7.8, 'main_gate');
    } else if (mode === 'ending_angry_garage') {
      stepCutsceneAt('ending', 7.8, 'garage');
    } else if (mode === 'ending_angry_tunnel') {
      stepCutsceneAt('ending', 7.8, 'secret_tunnel');
    }
  }

  public positionForInspection(roomId: string, yaw?: number): void {
    const node = this.blueprint.navNodes.find((n) => n.roomId === roomId);
    if (!node) return;
    this.staticShowcase = true;
    this.playerPos = { x: node.x, y: node.y, z: node.z };
    if (typeof yaw === 'number' && Number.isFinite(yaw)) {
      this.playerYaw = yaw;
    }
    this.playerPitch = -0.06;
    this.hasFlashlight = true;
    this.flashlightOn = true;
    const room = findRoomAt(this.playerPos, this.blueprint.rooms);
    this.applyZoneAtmosphere(room?.floor ?? 'ground', 2.0);
    this.updateCameraTransform(0.016);
    this.updatePooledLights(this.playerPos, 0.016);
    this.updateFlashlight(0.016);
    this.renderer.render(this.scene, this.camera);
    this.pushHudState(true);
  }

  /**
   * Programmatic inspection helper (activated only via query param, zero debug UI)
   * to verify the 3D Keeper character model, pose animations, and death sequence cleanly.
   */
  public positionKeeperShowcase(mode: string): void {
    // Place player & Keeper face-to-face in the well-lit Main Entrance Hall
    this.puzzles.electrical_power = true;
    this.playerPos = { x: 0, y: 0, z: 10.6 };
    this.playerYaw = 0; // looking toward -Z
    this.playerPitch = -0.08;
    this.hasFlashlight = true;
    this.flashlightOn = true;

    this.keeperAI.position = { x: 0, y: 0, z: 7.45 };
    this.keeperAI.yaw = 0; // facing +Z directly toward player

    if (mode === 'death') {
      this.showcasePose = null;
      this.keeperAI.position = { x: 0, y: 0, z: 9.1 };
      this.keeperAI.state = 'ATTACK';
      this.keeperAI.animAction = 'attack_strike';
      this.keeperAI.animProgress = 0.72;
      this.handlePlayerCaught();
    } else if (mode === 'gameover') {
      this.showcasePose = null;
      this.attemptsRemaining = 1;
      this.keeperAI.position = { x: 0, y: 0, z: 9.1 };
      this.handlePlayerCaught();
      this.hitstopTimer = 0;
      this.deathTimer = 0;
      this.finishDeathBeat();
    } else {
      const poseMap: Record<
        string,
        { state: KeeperState; action: KeeperAnimAction; speed: number; progress: number }
      > = {
        idle: { state: 'IDLE', action: 'idle', speed: 0, progress: 0 },
        walk: { state: 'PATROL', action: 'walk', speed: 2.2, progress: 0 },
        run: { state: 'CHASE', action: 'run', speed: 4.8, progress: 0 },
        search: { state: 'SEARCH', action: 'search', speed: 0, progress: 0.5 },
        inspect: { state: 'INSPECT_HIDING', action: 'inspect_hiding', speed: 0, progress: 0.75 },
        inspect_bed: { state: 'INSPECT_HIDING', action: 'inspect_under_bed', speed: 0, progress: 0.78 },
        attack: { state: 'ATTACK', action: 'attack_strike', speed: 0, progress: 0.55 },
      };
      const pick = poseMap[mode] ?? poseMap.idle;
      this.showcasePose = pick;
      this.keeperAI.state = pick.state;
      this.keeperAI.animAction = pick.action;
      this.keeperAI.animProgress = pick.progress;
      this.keeperAI.currentSpeed = pick.speed;
      // Step animation several cycles so damped joints reach target pose cleanly
      for (let i = 0; i < 24; i++) {
        this.keeperModel.updateAnimation(0.04, pick.state, pick.speed, 1.2 + i * 0.04, pick.action, pick.progress);
      }
    }

    this.keeperModel.group.position.set(
      this.keeperAI.position.x,
      this.keeperAI.position.y,
      this.keeperAI.position.z
    );
    this.keeperModel.group.rotation.y = this.keeperAI.yaw;
    this.updateCameraTransform(0.016);
    this.updatePooledLights(this.playerPos, 0.016);
    this.updateFlashlight(0.016);
    this.renderer.render(this.scene, this.camera);
    this.pushHudState(true);
  }

  /**
   * Direct hallway jumpscare preview hook triggered via ?autostart=1&jumpscare=<variant>.
   * Positions player inside the dark Main Basement corridor and freezes the apparition at peak lunge.
   */
  public positionHallwayJumpscareShowcase(mode: string): void {
    const validMode: HallwayJumpscareVariant =
      mode === 'corridor_rush' || mode === 'shadow_glance' ? mode : 'lunge';
    this.puzzles.electrical_power = false;
    this.hasFlashlight = true;
    this.flashlightOn = true;
    this.flashlightBattery = 88;
    this.hidingSpotId = null;
    this.deathTimer = 0;
    this.activeStoryCutscene = null;
    this.activeEndingCinematic = null;
    this.showcasePose = null;
    this.staticShowcase = true;

    this.playerPos = { x: 0, y: FLOOR_Y.basement, z: 4.6 };
    this.playerYaw = 0; // looking north down the dark concrete basement corridor (-Z)
    this.playerPitch = -0.04;
    this.eyeHeightCurrent = PLAYER_CONFIG.eyeOffsetStanding;

    // Keep real Keeper far away so apparition showcase stays isolated
    this.keeperAI.position = { x: 0, y: FLOOR_Y.upper, z: -12 };
    this.keeperModel.group.position.set(0, FLOOR_Y.upper, -12);

    const scare = createActiveHallwayJumpscare('main_basement', validMode, this.difficulty, 0.72);
    scare.elapsed = validMode === 'corridor_rush' ? 0.56 : validMode === 'shadow_glance' ? 0.24 : 0.26;
    this.hallwayJumpscareState = {
      ...createInitialHallwayJumpscareState(this.difficulty, 'main_basement'),
      active: scare,
      lastVariant: validMode,
      totalTriggered: 1,
    };

    const jf = evaluateHallwayJumpscareFrame(scare);
    jf.visible = true;
    jf.lanternColorHex = 0xff2214;
    jf.lanternIntensity = 6.8;
    this.jumpscareFlashIntensity = Math.max(0.76, jf.flashIntensity);
    this.jumpscareFlashlightMult = 0.24;
    this.jumpscareFovBoost = jf.fovBoost;
    this.jumpscareRollOffset = jf.cameraRoll * 0.5;
    this.applyApparitionPose(jf, 0.04, true);

    useGameStore.getState().syncHud({ jumpscareIntensity: this.jumpscareFlashIntensity });
    this.lastJumpscareHudValue = this.jumpscareFlashIntensity;
    this.applyZoneAtmosphere('basement', 2.0);
    this.updateCameraTransform(0.016);
    this.updatePooledLights(this.playerPos, 0.016);
    this.updateFlashlight(0.016);
    this.updatePostFXUniforms('playing', 0.016);
    this.renderFrame();
    this.pushHudState(true);
  }

  /**
   * Direct atmospheric screen-effects preview hook via ?autostart=1&fx=candle|lowhealth|critical.
   * Zero debug UI — positions player inside a dark corridor with matching remaining Nights.
   */
  public positionScreenEffectsShowcase(mode: string): void {
    this.puzzles.electrical_power = false;
    this.hasFlashlight = true;
    this.flashlightOn = mode !== 'critical';
    this.flashlightBattery = mode === 'critical' ? 18 : 74;
    this.hidingSpotId = null;
    this.deathTimer = 0;
    this.activeStoryCutscene = null;
    this.activeEndingCinematic = null;
    this.showcasePose = null;
    this.staticShowcase = true;

    // Position in dark Main Entrance Hall or Basement depending on requested showcase
    if (mode === 'candle') {
      this.playerPos = { x: 0, y: 0, z: 10.2 };
      this.playerYaw = 0;
      this.playerPitch = -0.04;
      this.attemptsRemaining = this.maxAttempts;
      this.applyZoneAtmosphere('ground', 2.0);
    } else if (mode === 'lowhealth') {
      this.playerPos = { x: 0, y: FLOOR_Y.upper, z: 7.4 };
      this.playerYaw = 0;
      this.playerPitch = -0.03;
      this.attemptsRemaining = Math.min(2, Math.max(1, this.maxAttempts - 2));
      this.applyZoneAtmosphere('upper', 2.0);
    } else {
      // critical: final Night inside pitch-dark basement with maximum blood splatter & heavy darkness
      this.playerPos = { x: 0, y: FLOOR_Y.basement, z: 5.4 };
      this.playerYaw = 0;
      this.playerPitch = -0.04;
      this.attemptsRemaining = 1;
      this.keeperAI.position = { x: 0, y: FLOOR_Y.basement, z: -2.5 };
      this.keeperModel.group.position.set(0, FLOOR_Y.basement, -2.5);
      this.keeperModel.group.rotation.y = 0;
      this.keeperModel.setDetailLevel(true);
      this.keeperModel.updateAnimation(0.04, 'PATROL', 0, 1.4, 'walk', 0.25);
      this.applyZoneAtmosphere('basement', 2.0);
    }

    this.eyeHeightCurrent = PLAYER_CONFIG.eyeOffsetStanding;
    this.updateCameraTransform(0.016);
    this.updatePooledLights(this.playerPos, 0.016);
    this.updateFlashlight(0.016);
    this.updatePostFXUniforms('playing', 0.016);
    this.renderFrame();
    this.pushHudState(true);
  }

  public continueSavedGame(): boolean {
    const saved = loadGame();
    if (!saved) return false;
    this.sound.initOnUserGesture();
    this.sound.setPaused(false);

    this.difficulty = saved.difficulty;
    this.act = saved.act;
    this.maxAttempts = saved.maxAttempts;
    this.attemptsRemaining = Math.max(1, saved.attemptsRemaining);
    this.runElapsedSeconds = saved.elapsedSeconds;
    this.playerPos = { ...saved.playerPosition };
    this.playerVel = { x: 0, y: 0, z: 0 };
    this.playerYaw = saved.playerYaw;
    this.playerPitch = -0.04;
    this.grounded = true;
    this.crouching = false;
    this.eyeHeightCurrent = PLAYER_CONFIG.eyeOffsetStanding;
    this.stamina = PLAYER_CONFIG.maxStamina;
    this.hasFlashlight = saved.hasFlashlight;
    this.flashlightOn = saved.hasFlashlight && saved.flashlightBattery > 0;
    this.flashlightBattery = saved.flashlightBattery;
    this.hidingSpotId = null;
    this.inventoryIds = [...saved.inventoryIds];
    this.equippedItemId = saved.equippedItemId;
    this.consumedItemIds = new Set(saved.consumedItemIds);
    const sanitized = sanitizeDroppedItems(saved.droppedItems, this.blueprint.colliders, this.openDoorIds);
    this.droppedItems = sanitized.validDropped;
    this.unlockedDoorIds = new Set(saved.unlockedDoorIds);
    this.openDoorIds.clear();
    this.readDocumentIds = new Set(saved.readDocumentIds);
    this.discoveredRooms = new Set(saved.discoveredRooms);
    this.activeCheckpointId = resolveCheckpoint(saved.checkpointId).id;
    this.puzzles = { ...saved.puzzles };
    this.deathTimer = 0;
    this.activeEndingCinematic = null;
    this.cinematicTimer = 0;
    this.showcasePose = null;
    this.staticShowcase = false;

    this.resetWorldEntitiesFromState();
    const restoredRoom = findRoomAt(this.playerPos, this.blueprint.rooms);
    this.resetHallwayJumpscare(this.difficulty, restoredRoom?.id ?? null);
    this.keeperAI.setDifficulty(this.difficulty);
    const safeKeeper = pickSafeKeeperRespawn(this.playerPos, this.blueprint.navNodes, this.blueprint.keeperSpawn);
    this.keeperAI.resetToPatrol(safeKeeper);

    this.keysHeld.clear();
    const store = useGameStore.getState();
    store.setDifficulty(this.difficulty);
    store.setOutcome(null);
    store.setInventoryOpen(false);
    store.setArchiveKeypadOpen(false);
    store.setActiveDocumentId(null);
    store.setInspectedItemId(null);
    store.setActiveStationPanel(null);
    store.setScreen('playing');
    this.pushHudState(true);
    store.showToast(
      sanitized.recoveredIds.length > 0
        ? `Saved progress restored (${sanitized.recoveredIds.length} misplaced item recovered to pedestal).`
        : 'Saved progress restored.',
      'info'
    );
    platformAdapter.gameplayStart();
    return true;
  }

  public pauseGame(): void {
    const store = useGameStore.getState();
    if (store.screen !== 'playing') return;
    this.keysHeld.clear();
    this.exitPointerLock();
    this.sound.setPaused(true);
    this.saveProgress();
    store.setScreen('paused');
    platformAdapter.gameplayStop();
  }

  public resumeGame(): void {
    const store = useGameStore.getState();
    if (store.screen !== 'paused') return;
    this.keysHeld.clear();
    this.sound.initOnUserGesture();
    this.sound.setPaused(false);
    store.setSettingsOpen(false);
    store.setScreen('playing');
    platformAdapter.gameplayStart();
  }

  public returnToTitle(): void {
    this.keysHeld.clear();
    this.exitPointerLock();
    this.sound.setPaused(false);
    this.sound.stopKeeperVoice();
    this.activeEndingCinematic = null;
    this.activeStoryCutscene = null;
    this.resetHallwayJumpscare(this.difficulty, null);
    this.keeperModel.group.visible = true;
    const store = useGameStore.getState();
    store.syncCutscene({
      cutsceneKind: null,
      cutsceneSubtitle: '',
      cutsceneCaption: '',
      cutsceneFadeAlpha: 0,
      cutsceneAllowSkip: false,
    });
    store.syncHud({ damageFlash: 0, jumpscareIntensity: 0 });
    store.setInventoryOpen(false);
    store.setArchiveKeypadOpen(false);
    store.setActiveDocumentId(null);
    store.setInspectedItemId(null);
    store.setActiveStationPanel(null);
    store.setSettingsOpen(false);
    store.refreshSavePresence();
    store.setScreen('title');
    platformAdapter.gameplayStop();
  }

  public requestPointerLock(): void {
    if (useGameStore.getState().isMobileTouch) return;
    requestElementPointerLock(this.renderer?.domElement);
  }

  public exitPointerLock(): void {
    exitDocumentPointerLock();
  }

  // =========================================================================
  // MOBILE & UI ACTION HOOKS
  // =========================================================================
  public setMobileMove(x: number, y: number): void {
    this.mobileMove.x = Math.max(-1, Math.min(1, x));
    this.mobileMove.y = Math.max(-1, Math.min(1, y));
  }

  public addMobileLook(dx: number, dy: number): void {
    const sens = useGameStore.getState().settings.touchSensitivity * 0.0055;
    const dYaw = -dx * sens;
    const dPitch = -dy * sens;
    this.playerYaw += dYaw;
    this.playerPitch = Math.max(-1.32, Math.min(1.32, this.playerPitch + dPitch));
    this.viewmodel?.addLookInertia(dYaw, dPitch);
  }

  public setMobileSprint(active: boolean): void {
    this.mobileSprinting = active;
  }

  public toggleCrouch(): void {
    if (this.hidingSpotId) return;
    this.crouching = !this.crouching;
    this.pushHudState(true);
  }

  public triggerJump(): void {
    if (this.hidingSpotId || !this.grounded) return;
    this.playerVel.y = PLAYER_CONFIG.jumpVelocity;
    this.grounded = false;
  }

  public toggleFlashlight(): void {
    this.sound.initOnUserGesture();
    if (!this.hasFlashlight) {
      useGameStore.getState().showToast('You do not have a flashlight yet. Check the table in the Guest Bedroom.', 'warn');
      return;
    }
    if (!this.flashlightOn && this.flashlightBattery <= 0) {
      useGameStore.getState().showToast('Flashlight battery depleted. Use a spare battery from Inventory [I].', 'warn');
      return;
    }
    this.flashlightOn = !this.flashlightOn;
    this.sound.playFlashlightClick();
    this.pushHudState(true);
  }

  public equipItem(itemId: string): void {
    if (!this.inventoryIds.includes(itemId)) return;
    this.equippedItemId = itemId;
    this.pushHudState(true);
  }

  public useInventoryItem(itemId: string): void {
    if (!this.inventoryIds.includes(itemId)) return;
    const item = ITEM_BY_ID[itemId];
    if (!item) return;

    if (item.id === 'battery_pack_1' || item.id === 'battery_pack_2') {
      this.flashlightBattery = Math.min(100, this.flashlightBattery + 55);
      this.consumeItem(item.id);
      this.sound.playPickup('battery');
      useGameStore.getState().showToast('Flashlight recharged (+55%).', 'success');
      this.saveProgress();
      this.pushHudState(true);
      return;
    }

    if (item.id === 'medkit') {
      this.stamina = PLAYER_CONFIG.maxStamina;
      this.consumeItem(item.id);
      this.sound.playPickup('medkit');
      useGameStore.getState().showToast('Stamina restored and pulse steadied.', 'success');
      this.saveProgress();
      this.pushHudState(true);
      return;
    }

    if (item.documentText) {
      this.readDocumentIds.add(item.id);
      useGameStore.getState().setActiveDocumentId(item.id);
      this.pushHudState(true);
      return;
    }

    this.equipItem(itemId);
    useGameStore.getState().showToast(`Equipped ${item.name}. Approach a matching lock or mechanism and press [E].`, 'info');
  }

  public dropEquippedItem(specificItemId?: string): void {
    const id = specificItemId ?? this.equippedItemId;
    if (!id || id === 'flashlight' || !this.inventoryIds.includes(id)) return;
    const runtime = this.mansion.items.get(id);
    if (!runtime) return;

    this.inventoryIds = this.inventoryIds.filter((i) => i !== id);
    if (this.equippedItemId === id) {
      this.equippedItemId = this.inventoryIds[0] ?? null;
    }

    const dropPos = computeSafeDropPosition(
      this.playerPos,
      this.playerYaw,
      this.blueprint.colliders,
      this.openDoorIds,
      this.blueprint.stairs,
      FLOOR_LEVELS
    );
    runtime.collected = false;
    placeItemAt(runtime, dropPos);
    this.droppedItems[id] = dropPos;

    const dropRoom = findRoomAt(dropPos, this.blueprint.rooms);
    this.viewmodel?.triggerUseMotion();
    this.sound.playDrop();
    this.emitNoise(dropPos, NOISE_LEVELS.drop, 'drop');
    useGameStore
      .getState()
      .showToast(
        `Dropped ${runtime.def.name} in ${dropRoom?.name ?? 'Mansion'} — the clatter echoes!`,
        'warn'
      );
    this.saveProgress();
    this.pushHudState(true);
  }

  /**
   * Anti-softlock safeguard: returns a specific dropped item (or all dropped items)
   * back to their original accessible mansion pedestals so no quest item can ever be lost.
   */
  public recoverDroppedItem(itemId?: string): void {
    const targets = itemId ? [itemId] : Object.keys(this.droppedItems);
    let count = 0;
    let lastName = '';

    for (const id of targets) {
      if (!this.droppedItems[id]) continue;
      const runtime = this.mansion.items.get(id);
      if (!runtime || runtime.consumed || this.inventoryIds.includes(id)) {
        delete this.droppedItems[id];
        continue;
      }
      delete this.droppedItems[id];
      runtime.collected = false;
      placeItemAt(runtime, runtime.def.initialPosition);
      lastName = runtime.def.name;
      count++;
    }

    if (count > 0) {
      this.sound.playPickup();
      useGameStore
        .getState()
        .showToast(
          count === 1
            ? `Returned ${lastName} to its original mansion pedestal.`
            : `Returned ${count} misplaced items to their original mansion pedestals.`,
          'info'
        );
      this.saveProgress();
      this.pushHudState(true);
    }
  }

  public interactWithStationPanel(stationId: 'electrical_power' | 'generator' | 'security_system'): void {
    this.executeStationInteraction(stationId);
  }

  public submitArchiveCode(code: string): boolean {
    const { nextPuzzles, result } = interactWithPuzzleStation(
      'archive_code',
      this.puzzles,
      this.inventoryIds,
      code
    );
    this.puzzles = nextPuzzles;
    this.emitNoise(this.playerPos, result.noiseIntensity, 'puzzle');

    if (result.success) {
      this.sound.playPuzzleSolved();
      if (result.unlockedDoorId) {
        this.unlockAndOpenDoor(result.unlockedDoorId);
      }
      this.updateStationVisuals();
      this.updateActProgression();
      this.saveProgress();
      useGameStore.getState().setArchiveKeypadOpen(false);
      useGameStore.getState().showToast(result.message, 'success');
      this.pushHudState(true);
      return true;
    }

    this.sound.playDoor(false, true);
    useGameStore.getState().showToast(result.message, 'danger');
    return false;
  }

  public triggerInteract(): void {
    this.sound.initOnUserGesture();
    const store = useGameStore.getState();
    if (
      store.screen !== 'playing' ||
      store.inventoryOpen ||
      store.archiveKeypadOpen ||
      store.activeDocumentId ||
      store.inspectedItemId ||
      store.activeStationPanel
    ) {
      return;
    }

    // Exit hiding if currently hiding
    if (this.hidingSpotId) {
      const hs = this.mansion.hidingSpots.get(this.hidingSpotId);
      if (hs) {
        hs.targetOpenAmount = 0;
        hs.autoCloseTimer = 0;
      }
      this.hidingSpotId = null;
      this.playerPos = { ...this.hidingExitPos };
      this.sound.playHidingTransition(false, hs?.def.type);
      store.showToast('Stepped out of hiding.', 'info');
      this.pushHudState(true);
      return;
    }

    const target = this.findFocusedInteractable();
    if (!target) return;

    if (target.kind === 'item') {
      this.handlePickupItem(target.id);
    } else if (target.kind === 'door') {
      this.handleDoorInteract(target.id);
    } else if (target.kind === 'hide') {
      this.handleHideInteract(target.id);
    } else if (target.kind === 'checkpoint') {
      this.handleCheckpointInteract(target.id);
    } else if (target.kind === 'puzzle' || target.kind === 'escape') {
      this.handleStationInteract(target.id);
    }
  }

  // =========================================================================
  // INTERACTION HANDLERS
  // =========================================================================
  private handlePickupItem(itemId: string): void {
    const runtime = this.mansion.items.get(itemId);
    if (!runtime || runtime.collected || runtime.consumed) return;

    runtime.collected = true;
    runtime.group.visible = false;
    delete this.droppedItems[itemId];
    const soundCat =
      itemId === 'flashlight'
        ? 'flashlight'
        : runtime.def.documentText
        ? 'document'
        : itemId.startsWith('battery_pack')
        ? 'battery'
        : itemId === 'medkit'
        ? 'medkit'
        : runtime.def.category;
    this.sound.playPickup(soundCat);

    if (itemId === 'flashlight') {
      this.hasFlashlight = true;
      this.flashlightOn = true;
      useGameStore.getState().showToast('Picked up Brass Flashlight! Press [F] to toggle beam.', 'success');
    } else {
      if (!this.inventoryIds.includes(itemId)) {
        this.inventoryIds.push(itemId);
      }
      if (!this.equippedItemId) {
        this.equippedItemId = itemId;
      }
      if (runtime.def.documentText) {
        this.readDocumentIds.add(itemId);
        if (itemId === 'doc_lab_dossier') {
          this.puzzles.secret_laboratory = true;
        }
        useGameStore.getState().setActiveDocumentId(itemId);
        this.exitPointerLock();
      } else {
        useGameStore.getState().showToast(`Collected ${runtime.def.name}.`, 'success');
      }
    }

    this.updateActProgression();
    this.saveProgress();
    this.pushHudState(true);
  }

  private handleDoorInteract(doorId: string): void {
    const rt = this.mansion.doors.get(doorId);
    if (!rt) return;

    const isUnlocked = !rt.def.locked || this.unlockedDoorIds.has(doorId);
    if (!isUnlocked) {
      // Check key or tool requirement
      if (rt.def.requiredKeyId) {
        if (this.inventoryIds.includes(rt.def.requiredKeyId)) {
          const keyDef = ITEM_BY_ID[rt.def.requiredKeyId];
          this.unlockedDoorIds.add(doorId);
          // Reusable tools (Claw Hammer, Insulated Screwdriver) are NOT consumed when clearing barriers
          if (keyDef?.category !== 'tool') {
            this.consumeItem(rt.def.requiredKeyId);
          }
          if (rt.barrierGroup) {
            rt.barrierGroup.visible = false;
          }
          if (doorId === 'door_guest_bedroom') {
            this.puzzles.locked_bedroom = true;
          }
          this.openDoorIds.add(doorId);
          rt.def.isOpen = true;
          rt.targetAngle = this.getDoorOpenAngle(rt.def);
          this.viewmodel?.triggerUseMotion();
          this.sound.playPuzzleSolved();
          this.emitNoise(
            { x: rt.def.x, y: rt.def.y, z: rt.def.z },
            rt.def.barrierType === 'boards' ? NOISE_LEVELS.puzzle : NOISE_LEVELS.door,
            'door'
          );
          this.updateActProgression();
          this.saveProgress();
          const unlockMsg =
            rt.def.barrierType === 'boards'
              ? `Pried off the nailed planks sealing ${rt.def.name} with the Claw Hammer!`
              : rt.def.barrierType === 'bolted_panel'
              ? `Unscrewed the bolted ${rt.def.name} with the Insulated Screwdriver!`
              : `Unlocked ${rt.def.name}!`;
          useGameStore.getState().showToast(unlockMsg, 'success');
          this.pushHudState(true);
          return;
        }
        const keyName = ITEM_BY_ID[rt.def.requiredKeyId]?.name ?? 'Key';
        this.sound.playDoor(false, true);
        const lockedMsg =
          rt.def.barrierType === 'boards'
            ? `${rt.def.name} is nailed shut with timber planks. Requires ${keyName}.`
            : rt.def.barrierType === 'bolted_panel'
            ? `${rt.def.name} is bolted shut behind the wainscoting. Requires ${keyName}.`
            : `${rt.def.name} is locked. Requires ${keyName}.`;
        useGameStore.getState().showToast(lockedMsg, 'warn');
        return;
      }

      // Check puzzle requirement
      if (rt.def.requiredPuzzleId) {
        if (rt.def.requiredPuzzleId === 'archive_code' && !this.puzzles.archive_code) {
          if (this.inventoryIds.includes('archive_key')) {
            this.submitArchiveCode(undefined as unknown as string);
            return;
          }
          this.exitPointerLock();
          useGameStore.getState().setArchiveKeypadOpen(true);
          return;
        }
        if (this.puzzles[rt.def.requiredPuzzleId]) {
          this.unlockAndOpenDoor(doorId);
          return;
        }
        this.sound.playDoor(false, true);
        const hint =
          rt.def.requiredPuzzleId === 'security_system'
            ? 'Sealed by electronic lockdown. Disable the Upper Hallway Security Terminal first.'
            : 'Bulkhead sealed by flood pressure. Drain the Basement Water Pump Room first.';
        useGameStore.getState().showToast(hint, 'warn');
        return;
      }
    }

    // Toggle open/close
    const willOpen = !rt.def.isOpen;
    rt.def.isOpen = willOpen;
    if (willOpen) {
      this.openDoorIds.add(doorId);
      rt.targetAngle = this.getDoorOpenAngle(rt.def);
    } else {
      this.openDoorIds.delete(doorId);
      rt.targetAngle = this.getDoorBaseAngle(rt.def);
    }
    this.viewmodel?.triggerUseMotion();
    this.sound.playDoor(willOpen, false);
    this.emitNoise({ x: rt.def.x, y: rt.def.y, z: rt.def.z }, NOISE_LEVELS.door, 'door');
    if (rt.def.isSecret && willOpen) {
      useGameStore.getState().showToast(`Revealed concealed ${rt.def.name}.`, 'info');
    }
    this.pushHudState(true);
  }

  private handleCheckpointInteract(checkpointId: string): void {
    const cp = resolveCheckpoint(checkpointId);
    this.activeCheckpointId = cp.id;
    this.viewmodel?.triggerUseMotion();
    this.sound.playCheckpointChime();
    this.saveProgress();
    this.pushHudState(true);
    useGameStore
      .getState()
      .showToast(`Checkpoint Saved — ${cp.name}. Future nights will resume here.`, 'success');
  }

  private unlockAndOpenDoor(doorId: string): void {
    const rt = this.mansion.doors.get(doorId);
    if (!rt) return;
    this.unlockedDoorIds.add(doorId);
    this.openDoorIds.add(doorId);
    if (rt.barrierGroup) {
      rt.barrierGroup.visible = false;
    }
    rt.def.isOpen = true;
    rt.targetAngle = this.getDoorOpenAngle(rt.def);
    this.sound.playDoor(true, false);
  }

  private getDoorBaseAngle(def: { orientation: 'ns' | 'ew' }): number {
    return def.orientation === 'ns' ? 0 : -Math.PI / 2;
  }

  private getDoorOpenAngle(def: { orientation: 'ns' | 'ew'; swingDir?: 1 | -1 }): number {
    return this.getDoorBaseAngle(def) + (def.swingDir ?? 1) * Math.PI * 0.48;
  }

  private handleHideInteract(spotId: string): void {
    const spot = this.blueprint.hidingSpots.find((s) => s.id === spotId);
    if (!spot) return;
    const prevPlayerPos = { ...this.playerPos };
    const prevEyePos: Vec3 = {
      x: prevPlayerPos.x,
      y: prevPlayerPos.y + this.eyeHeightCurrent,
      z: prevPlayerPos.z,
    };

    this.hidingSpotId = spot.id;
    this.hidingExitPos = { ...spot.exitPosition };
    this.playerPos = { ...spot.position };
    this.playerYaw = Math.atan2(
      -(spot.exitPosition.x - spot.position.x),
      -(spot.exitPosition.z - spot.position.z)
    );
    this.playerPitch = 0;
    this.crouching = false;
    if (spot.type === 'under_bed') {
      this.eyeHeightCurrent = Math.min(this.eyeHeightCurrent, 0.44);
    }
    this.sound.playHidingTransition(true, spot.type);

    const hs = this.mansion.hidingSpots.get(spot.id);
    if (hs) {
      hs.targetOpenAmount = spot.type === 'under_bed' ? 0 : 0.06;
      hs.autoCloseTimer = 0;
    }

    // If The Keeper physically saw you climb into this hiding spot, he comes straight to inspect it!
    const witnessed = this.keeperAI.notifyPlayerEnteredHiding(spot.id, {
      dt: 0.016,
      playerPos: prevPlayerPos,
      playerEyePos: prevEyePos,
      playerCrouching: false,
      playerHidingSpotId: spot.id,
      playerFlashlightOn: this.hasFlashlight && this.flashlightOn,
      act: this.act,
      colliders: this.blueprint.colliders,
      openDoorIds: this.openDoorIds,
      unlockedDoorIds: this.unlockedDoorIds,
      doors: this.blueprint.doors,
      stairs: this.blueprint.stairs,
      rooms: this.blueprint.rooms,
      floorLevels: FLOOR_LEVELS,
      hidingSpots: this.blueprint.hidingSpots,
    });

    if (witnessed) {
      const keeperSpatial = computeSpatialAudio(
        this.keeperAI.position,
        this.playerPos,
        this.playerYaw
      );
      this.sound.playKeeperVoice('inspect_hiding', keeperSpatial, {
        underBed: spot.type === 'under_bed',
      });
    } else {
      useGameStore.getState().showToast(`Hidden inside ${spot.name}. Stay silent — press [E] to exit.`, 'info');
    }
    this.pushHudState(true);
  }

  private handleStationInteract(stationId: string): void {
    if (stationId === 'archive_code' && !this.puzzles.archive_code) {
      // Allow direct unlock with Archive Master Key or open keypad modal
      if (this.inventoryIds.includes('archive_key')) {
        this.submitArchiveCode(undefined as unknown as string);
        return;
      }
      this.exitPointerLock();
      useGameStore.getState().setArchiveKeypadOpen(true);
      return;
    }

    // Open interactive diegetic industrial panel for Breaker, Generator, and Security Terminal
    if (
      (stationId === 'electrical_power' && !this.puzzles.electrical_power) ||
      (stationId === 'generator' && !this.puzzles.generator) ||
      (stationId === 'security_system' && !this.puzzles.security_system)
    ) {
      this.exitPointerLock();
      useGameStore.getState().setActiveStationPanel(stationId);
      this.pushHudState(true);
      return;
    }

    this.executeStationInteraction(stationId);
  }

  private executeStationInteraction(stationId: string): void {
    const { nextPuzzles, result } = interactWithPuzzleStation(
      stationId,
      this.puzzles,
      this.inventoryIds
    );
    this.puzzles = nextPuzzles;

    if (result.noiseIntensity > 0) {
      this.emitNoise(this.playerPos, result.noiseIntensity, 'mechanism');
    }

    if (result.consumedItemId) {
      this.consumeItem(result.consumedItemId);
    }

    if (result.unlockedDoorId) {
      this.unlockAndOpenDoor(result.unlockedDoorId);
    }

    if (result.success) {
      this.viewmodel?.triggerUseMotion();
      this.sound.playPuzzleSolved();
      useGameStore.getState().showToast(result.message, 'success');
    } else {
      this.sound.playDoor(false, true);
      useGameStore.getState().showToast(result.message, 'warn');
    }

    this.updateStationVisuals();
    this.updateActProgression();
    this.saveProgress();
    this.pushHudState(true);

    if (result.triggeredEnding) {
      this.triggerVictory(result.triggeredEnding);
    }
  }

  private consumeItem(itemId: string): void {
    this.consumedItemIds.add(itemId);
    this.inventoryIds = this.inventoryIds.filter((i) => i !== itemId);
    if (this.equippedItemId === itemId) {
      this.equippedItemId = this.inventoryIds[0] ?? null;
    }
    const rt = this.mansion.items.get(itemId);
    if (rt) {
      rt.consumed = true;
      rt.collected = true;
      rt.group.visible = false;
    }
  }

  private triggerVictory(endingId: EndingId, skipCutscene = false): void {
    this.activeEndingCinematic = endingId;
    this.cinematicTimer = 0;
    this.keysHeld.clear();
    this.exitPointerLock();
    this.sound.stopKeeperVoice();
    this.sound.playEndingMusic(endingId);
    clearSave();

    // Trigger dramatic lightning reveal for Main Gate escape & blazing headlights for Garage escape
    if (endingId === 'main_gate') {
      this.stormState = { ...this.stormState, flashAge: 0, thunderDelay: 0.45 };
    }
    this.mansion.escapeCarHeadlightCones.visible = endingId === 'garage';

    const meta = recordEndingCompletion(endingId, this.runElapsedSeconds);
    const endInfo = ENDING_METADATA[endingId];
    const store = useGameStore.getState();
    store.setCampaignMeta(meta);
    store.refreshSavePresence();
    store.setOutcome({
      victory: true,
      endingId,
      endingTitle: endInfo.title,
      endingSummary: endInfo.summary,
      elapsedSeconds: this.runElapsedSeconds,
      actReached: 5,
      puzzlesSolved: countSolvedPuzzles(this.puzzles),
      totalPuzzles: 8,
      attemptsUsed: this.maxAttempts - this.attemptsRemaining,
      difficulty: this.difficulty,
    });
    platformAdapter.gameplayStop();

    if (!skipCutscene && store.settings.storyMode) {
      this.activeStoryCutscene = {
        kind: 'ending',
        endingId,
        elapsed: 0,
        cuesFired: new Set(),
      };
      store.syncHud({ damageFlash: 0, nightTransitionText: null });
      store.setScreen('cutscene');
      const kf = evaluateEndingStoryKeyframe(0, endingId, this.baseFov);
      this.applyStoryCutsceneFrame(kf, 0.016);
      this.syncCutsceneOverlay(kf);
      this.renderFrame();
      return;
    }

    this.finishEndingStoryCutscene();
  }

  private finishEndingStoryCutscene(): void {
    const endingId = this.activeStoryCutscene?.endingId ?? this.activeEndingCinematic ?? 'main_gate';
    this.activeStoryCutscene = null;
    this.activeEndingCinematic = endingId;
    this.cinematicTimer = 0;

    const store = useGameStore.getState();
    store.syncHud({ damageFlash: 0 });
    store.syncCutscene({
      cutsceneKind: null,
      cutsceneSubtitle: '',
      cutsceneCaption: '',
      cutsceneFadeAlpha: 0,
      cutsceneAllowSkip: false,
    });
    // Seed the final Angry Keeper backdrop behind OutcomeModal
    const finalKf = evaluateEndingStoryKeyframe(ENDING_STORY_DURATION - 1.2, endingId, this.baseFov);
    for (let i = 0; i < 16; i++) {
      this.applyStoryCutsceneFrame(finalKf, 0.04);
    }
    store.setScreen('victory');
    platformAdapter.happytime();
  }

  private handlePlayerCaught(): void {
    if (this.deathTimer > 0) return;
    this.resetHallwayJumpscare(this.difficulty, findRoomAt(this.playerPos, this.blueprint.rooms)?.id ?? null);
    this.deathDuration = 2.25;
    this.deathTimer = this.deathDuration;
    this.deathStartEyeHeight = this.eyeHeightCurrent;
    this.hitstopTimer = 0.085;
    this.cameraTrauma = 1.0;
    if (this.hidingSpotId) {
      const hs = this.mansion.hidingSpots.get(this.hidingSpotId);
      if (hs) {
        hs.targetOpenAmount = 1;
        hs.autoCloseTimer = 2.4;
        // Pull player toward the open threshold (~1m from Keeper) so face & hook strike frame cleanly without clipping
        this.playerPos = {
          x: hs.def.position.x + (hs.def.exitPosition.x - hs.def.position.x) * 0.52,
          y: hs.def.exitPosition.y,
          z: hs.def.position.z + (hs.def.exitPosition.z - hs.def.position.z) * 0.52,
        };
      } else {
        this.playerPos = { ...this.hidingExitPos };
      }
      this.hidingSpotId = null;
    }
    this.sound.playAttackScare();
    this.keysHeld.clear();

    // Whip camera toward Keeper's gaunt face
    const dx = this.keeperAI.position.x - this.playerPos.x;
    const dz = this.keeperAI.position.z - this.playerPos.z;
    this.playerYaw = Math.atan2(-dx, -dz);
    this.playerPitch = 0.14;

    this.attemptsRemaining = Math.max(0, this.attemptsRemaining - 1);
    const store = useGameStore.getState();
    store.syncHud({
      damageFlash: 1,
      attemptsRemaining: this.attemptsRemaining,
      nightTransitionText: null,
    });
  }

  private finishDeathBeat(): void {
    const store = useGameStore.getState();
    store.syncHud({ damageFlash: 0, nightTransitionText: null });

    if (this.attemptsRemaining <= 0) {
      this.exitPointerLock();
      clearSave();
      store.refreshSavePresence();
      store.setOutcome({
        victory: false,
        elapsedSeconds: this.runElapsedSeconds,
        actReached: this.act,
        puzzlesSolved: countSolvedPuzzles(this.puzzles),
        totalPuzzles: 8,
        attemptsUsed: this.maxAttempts,
        difficulty: this.difficulty,
      });
      store.setScreen('gameover');
      platformAdapter.gameplayStop();
      return;
    }

    // Respawn safely at active checkpoint keeping all unlocked doors, inventory & puzzles
    const cp = resolveCheckpoint(this.activeCheckpointId);
    this.playerPos = { ...cp.spawnPos };
    this.playerYaw = cp.spawnYaw;
    this.playerPitch = -0.05;
    this.stamina = PLAYER_CONFIG.maxStamina;

    // Anti-softlock check: recover any invalid/obstructed dropped items back to original pedestals
    const sanitized = sanitizeDroppedItems(this.droppedItems, this.blueprint.colliders, this.openDoorIds);
    this.droppedItems = sanitized.validDropped;
    for (const recId of sanitized.recoveredIds) {
      const rt = this.mansion.items.get(recId);
      if (rt && !rt.consumed && !this.inventoryIds.includes(recId)) {
        rt.collected = false;
        placeItemAt(rt, rt.def.initialPosition);
      }
    }

    const safeKeeper = pickSafeKeeperRespawn(cp.spawnPos, this.blueprint.navNodes, this.blueprint.keeperSpawn);
    this.keeperAI.resetToPatrol(safeKeeper);
    this.saveProgress();
    this.pushHudState(true);
    store.showToast(
      `You wake at ${cp.name}. ${this.attemptsRemaining} night${this.attemptsRemaining === 1 ? '' : 's'} remaining.`,
      'danger'
    );
  }

  // =========================================================================
  // WORLD SYNCHRONIZATION & PERSISTENCE
  // =========================================================================
  private resetWorldEntitiesFromState(): void {
    for (const [id, rt] of this.mansion.items) {
      const consumed = this.consumedItemIds.has(id);
      const collected =
        consumed ||
        this.inventoryIds.includes(id) ||
        (id === 'flashlight' && this.hasFlashlight);
      rt.consumed = consumed;
      rt.collected = collected;
      const pos = this.droppedItems[id] ?? rt.def.initialPosition;
      placeItemAt(rt, pos);
    }

    for (const [id, rt] of this.mansion.doors) {
      rt.def.isOpen = this.openDoorIds.has(id);
      if (rt.barrierGroup) {
        rt.barrierGroup.visible = Boolean(rt.def.locked && !this.unlockedDoorIds.has(id));
      }
      const base = this.getDoorBaseAngle(rt.def);
      rt.targetAngle = rt.def.isOpen ? this.getDoorOpenAngle(rt.def) : base;
      rt.currentAngle = rt.targetAngle;
      rt.pivot.rotation.y = rt.currentAngle;
    }

    for (const hs of this.mansion.hidingSpots.values()) {
      hs.currentOpenAmount = 0;
      hs.targetOpenAmount = 0;
      hs.autoCloseTimer = 0;
      if (hs.leftDoorPivot) hs.leftDoorPivot.rotation.y = 0;
      if (hs.rightDoorPivot) hs.rightDoorPivot.rotation.y = 0;
    }

    this.mansion.mainGateLeft.rotation.y = 0;
    this.mansion.mainGateRight.rotation.y = 0;
    this.mansion.escapeCarGroup.position.set(22.0, 0, -8.5);
    this.mansion.escapeCarHeadlightCones.visible = false;
    this.updateStationVisuals();
  }

  private updateStationVisuals(): void {
    const solvedMap: Record<string, boolean> = {
      electrical_power: this.puzzles.electrical_power,
      generator: this.puzzles.generator,
      security_system: this.puzzles.security_system,
      archive_code: this.puzzles.archive_code,
      water_system: this.puzzles.water_system,
      secret_laboratory: this.puzzles.secret_laboratory,
      escape_main_gate: this.puzzles.main_gate,
      escape_garage_car: this.puzzles.carPartsInstalled.length >= 2,
      escape_tunnel_gate: this.puzzles.tunnelStepsCompleted.length >= 2,
    };

    for (const [id, st] of this.mansion.stations) {
      if (st.indicatorLight) {
        const solved = Boolean(solvedMap[id]);
        st.indicatorLight.color.setHex(solved ? 0x3da368 : 0xaa2e2e);
        st.indicatorLight.emissive.setHex(solved ? 0x2ec46e : 0xcc2b2b);
      }
    }

    // Drain basement water plane when Water Pump Valve is turned
    this.mansion.waterPlane.visible = !this.puzzles.water_system;
  }

  private updateActProgression(): void {
    const nextAct = computeCampaignAct(
      this.puzzles,
      this.discoveredRooms.has('secret_laboratory')
    );
    if (nextAct > this.act) {
      this.act = nextAct;
    }
    // Automatically advance checkpoint on major campaign milestones
    const autoCp = getAutoMilestoneCheckpoint(this.puzzles, this.activeCheckpointId);
    const cpRank: Record<string, number> = {
      guest_bedroom_spawn: 0,
      entrance_hall_hub: 1,
      basement_workshop_hub: 2,
      upper_hall_landing: 3,
    };
    if ((cpRank[autoCp] ?? 0) > (cpRank[this.activeCheckpointId] ?? 0)) {
      this.activeCheckpointId = autoCp;
    }
  }

  private saveProgress(): void {
    // Never save mid-air or inside hiding spots; fall back to exit/safe grounded coords
    const safePos = this.hidingSpotId
      ? { ...this.hidingExitPos }
      : {
          x: this.playerPos.x,
          y: sampleWalkableFloorY(
            this.playerPos.x,
            this.playerPos.y,
            this.playerPos.z,
            this.blueprint.stairs,
            FLOOR_LEVELS
          ),
          z: this.playerPos.z,
        };

    const data: SaveDataV1 = {
      version: 1,
      savedAt: Date.now(),
      difficulty: this.difficulty,
      act: this.act,
      attemptsRemaining: this.attemptsRemaining,
      maxAttempts: this.maxAttempts,
      elapsedSeconds: this.runElapsedSeconds,
      checkpointId: this.activeCheckpointId,
      playerPosition: safePos,
      playerYaw: this.playerYaw,
      flashlightBattery: this.flashlightBattery,
      hasFlashlight: this.hasFlashlight,
      inventoryIds: [...this.inventoryIds],
      equippedItemId: this.equippedItemId,
      consumedItemIds: Array.from(this.consumedItemIds),
      droppedItems: { ...this.droppedItems },
      unlockedDoorIds: Array.from(this.unlockedDoorIds),
      puzzles: { ...this.puzzles },
      readDocumentIds: Array.from(this.readDocumentIds),
      discoveredRooms: Array.from(this.discoveredRooms),
    };
    saveGame(data);
    useGameStore.getState().refreshSavePresence();
  }

  private emitNoise(pos: Vec3, intensity: number, source: 'walk' | 'sprint' | 'drop' | 'door' | 'puzzle' | 'mechanism'): void {
    if (intensity <= 0) return;
    const pooled = this.noisePool.acquire(pos.x, pos.y, pos.z, intensity, source, this.elapsedClock);
    this.keeperAI.hearNoise(pooled, {
      colliders: this.blueprint.colliders,
      openDoorIds: this.openDoorIds,
      unlockedDoorIds: this.unlockedDoorIds,
      doors: this.blueprint.doors,
      rooms: this.blueprint.rooms,
    });
  }

  // =========================================================================
  // MAIN SIMULATION & RENDER LOOP (Software-WebGL Safe with afterDraw)
  // =========================================================================
  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const delayMs = this.showcasePose || this.staticShowcase ? 450 : 420;
      this.afterDraw(() => this.tick(), delayMs);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void, delayMs = 420): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      let checks = 0;
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        checks += 1;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED && checks < 400) {
          this.frameId = window.setTimeout(poll, 10);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, delayMs);
        }
      };
      this.frameId = window.setTimeout(poll, 10);
    } else {
      this.frameId = window.setTimeout(cb, delayMs);
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTimeMs) / 1000);
    this.lastTimeMs = now;
    const maxSimStep = this.isSoftwareGl ? 0.5 : 0.05;
    const simDt = Math.min(rawDt, maxSimStep);
    const dt = Math.min(rawDt, 0.05);
    this.elapsedClock += simDt;

    if (!this.contextLost) {
      const screen = useGameStore.getState().screen;
      if (this.isSoftwareGl && (this.showcasePose || this.staticShowcase)) {
        // Static software-GL inspection pose already rendered; keep main thread free for captures
        this.scheduleNextFrame();
        return;
      }
      if (screen === 'title') {
        this.updateTitleCamera(dt);
        this.updateEnvironmentFX(dt);
        this.sound.updateMenuAtmosphere(dt);
        this.updatePostFXUniforms('title', dt);
        this.renderFrame();
      } else if (screen === 'cutscene' && this.activeStoryCutscene) {
        this.updateStoryCutscene(simDt);
        this.updateEnvironmentFX(simDt);
        this.updatePostFXUniforms('cutscene', simDt);
        this.renderFrame();
      } else if (screen === 'victory' && this.activeEndingCinematic) {
        this.updateEndingCinematic(simDt);
        this.updateEnvironmentFX(simDt);
        this.updatePostFXUniforms('victory', simDt);
        this.renderFrame();
      } else if (screen === 'playing') {
        let remaining = simDt;
        while (remaining > 1e-5) {
          const step = Math.min(0.05, remaining);
          remaining -= step;
          this.updatePlaying(step);
          if (useGameStore.getState().screen !== 'playing') break;
        }
        this.updateEnvironmentFX(simDt);
        this.updatePostFXUniforms('playing', simDt);
        this.renderFrame();
      }
    }

    this.scheduleNextFrame();
  }

  private updateTitleCamera(dt: number): void {
    // Atmospheric live 3D camera tour framing the moonlit mansion facade, porch columns, fountain & moon on the right
    const t = this.elapsedClock * 0.14;
    const camX = -4.5 + Math.sin(t) * 3.0;
    const camZ = 27.5 + Math.cos(t * 0.7) * 1.8;
    const camY = 3.6 + Math.sin(t * 0.5) * 0.5;
    this.camera.position.set(camX, camY, camZ);
    _camTarget.set(2.5, 5.2, 11.0);
    this.camera.lookAt(_camTarget);
    this.flashlight.intensity = 0;
    this.flashlightSpill.intensity = 0;
    this.viewmodel?.setVisible(false);

    this.applyZoneAtmosphere('outdoor', dt);
    this.updatePooledLights({ x: 0, y: 2.8, z: 15.2 }, dt);
  }

  private syncCutsceneOverlay(kf: StoryCutsceneKeyframe): void {
    const store = useGameStore.getState();
    store.syncCutscene({
      cutsceneKind: kf.kind,
      cutsceneSubtitle: kf.subtitle,
      cutsceneCaption: kf.caption,
      cutsceneFadeAlpha: Number(kf.fadeAlpha.toFixed(3)),
      cutsceneAllowSkip: kf.allowSkip,
    });
    if (Math.abs((store.damageFlash ?? 0) - kf.damageFlash) > 0.02) {
      store.syncHud({ damageFlash: kf.damageFlash });
    }
  }

  private applyStoryCutsceneFrame(kf: StoryCutsceneKeyframe, dt: number): void {
    this.camera.position.set(kf.cameraPos.x, kf.cameraPos.y, kf.cameraPos.z);
    _camTarget.set(kf.lookTarget.x, kf.lookTarget.y, kf.lookTarget.z);
    this.camera.lookAt(_camTarget);
    if (kf.cameraRoll !== 0) {
      this.camera.rotation.z += kf.cameraRoll;
    }
    this.currentFov = kf.fov;
    this.camera.fov = kf.fov;
    this.camera.updateProjectionMatrix();

    this.flashlight.intensity = 0;
    this.flashlightSpill.intensity = 0;
    this.viewmodel?.setVisible(false);

    this.mansion.mainGateLeft.rotation.y = -kf.gateOpenAmount;
    this.mansion.mainGateRight.rotation.y = kf.gateOpenAmount;

    if (kf.carPos) {
      this.mansion.escapeCarGroup.position.set(kf.carPos.x, kf.carPos.y, kf.carPos.z);
      this.mansion.escapeCarGroup.rotation.y = kf.carYaw ?? 0;
    }
    this.mansion.escapeCarHeadlightCones.visible = Boolean(kf.carHeadlights);

    this.keeperModel.group.visible = kf.keeperVisible;
    if (kf.keeperVisible) {
      this.keeperModel.group.position.set(kf.keeperPos.x, kf.keeperPos.y, kf.keeperPos.z);
      this.keeperModel.group.rotation.y = kf.keeperYaw;
      this.keeperModel.setDetailLevel(true);
      this.keeperModel.updateAnimation(
        dt,
        kf.keeperState,
        kf.keeperSpeed,
        this.elapsedClock,
        kf.keeperAction,
        kf.keeperActionProgress
      );
    }

    this.applyZoneAtmosphere(kf.floor, dt);
    this.updatePooledLights(kf.cameraPos, dt);
  }

  private triggerStoryCutsceneCues(kf: StoryCutsceneKeyframe, cues: Set<string>): void {
    const fireOnce = (key: string, fn: () => void) => {
      if (cues.has(key)) return;
      cues.add(key);
      fn();
    };

    if (kf.kind === 'intro') {
      // Rhythmic walking footsteps down the rain-drenched driveway
      if (kf.phase === 'arrival' && kf.elapsed > 0.35) {
        const stepBucket = Math.floor(kf.elapsed / 0.56);
        fireOnce(`arr_step_${stepBucket}`, () => {
          this.sound.playFootstep(false, false, 'outdoor');
        });
      }
      if (kf.elapsed >= 0.8) {
        fireOnce('intro_storm', () => {
          this.stormState = { ...this.stormState, flashAge: 0, thunderDelay: 0.2 };
          this.sound.playThunderClap(true, -0.25);
        });
      }
      if (kf.elapsed >= 5.95) {
        fireOnce('ambush_steps', () => {
          this.sound.playKeeperFootstep(5.0, true);
          this.sound.playKeeperUnpredictableCue('lantern_creak', {
            pan: 0.15,
            gain: 0.72,
            distance: 4.5,
            sameFloor: true,
            verticalDelta: 0,
            lowpassHz: 4200,
          });
        });
      }
      if (kf.elapsed >= 6.45) {
        fireOnce('ambush_step2', () => this.sound.playKeeperFootstep(3.2, true));
      }
      if (kf.elapsed >= 7.1) {
        fireOnce('ambush_spotted', () => {
          this.sound.playKeeperSpotted();
          this.sound.playKeeperWindup();
        });
      }
      if (kf.elapsed >= 7.25) {
        fireOnce('ambush_voice', () => {
          this.sound.playKeeperVoice(
            'spotted',
            {
              pan: 0.05,
              gain: 0.88,
              distance: 4.0,
              sameFloor: true,
              verticalDelta: 0,
              lowpassHz: 4200,
            },
            {
              textOverride: 'There you are... little mouse!',
              forceSpeak: true,
            }
          );
        });
      }
      if (kf.elapsed >= 8.35) {
        fireOnce('ambush_hit', () => {
          this.sound.playAttackScare();
        });
      }
      if (kf.elapsed >= 11.4) {
        fireOnce('wake_creak', () => {
          this.sound.playFloorCreak(0.16, 0.35);
          this.sound.playKeeperFootstep(
            {
              pan: 0.45,
              gain: 0.42,
              distance: 6.5,
              sameFloor: true,
              verticalDelta: 0,
              lowpassHz: 1150,
            },
            false
          );
        });
      }
      if (kf.elapsed >= 11.75) {
        fireOnce('wake_voice', () => {
          this.sound.playKeeperVoice(
            'intro_welcome',
            {
              pan: 0.38,
              gain: 0.88,
              distance: 5.5,
              sameFloor: true,
              verticalDelta: 0,
              lowpassHz: 1650,
            },
            {
              textOverride: getIntroWelcomeSpeech(this.difficulty),
              forceSpeak: true,
            }
          );
        });
      }
      if (kf.elapsed >= 13.0) {
        fireOnce('wake_step2', () => {
          this.sound.playKeeperFootstep(
            {
              pan: 0.25,
              gain: 0.35,
              distance: 7.2,
              sameFloor: true,
              verticalDelta: 0,
              lowpassHz: 1100,
            },
            false
          );
        });
      }
    } else if (kf.kind === 'ending') {
      if (kf.phase === 'escape_departure' && this.activeStoryCutscene?.endingId === 'main_gate') {
        const stepBucket = Math.floor(kf.elapsed / 0.44);
        fireOnce(`esc_step_${stepBucket}`, () => {
          this.sound.playFootstep(true, false, 'outdoor');
        });
      }
      if (kf.phase === 'escape_departure' && kf.elapsed >= 2.0) {
        fireOnce('escape_chase_voice', () => {
          this.sound.playKeeperVoice(
            'chase',
            {
              pan: -0.1,
              gain: 0.56,
              distance: 13.5,
              sameFloor: true,
              verticalDelta: 0,
              lowpassHz: 2600,
            },
            {
              textOverride: 'Come back here...! Nobody leaves my house...!',
              forceSpeak: true,
            }
          );
        });
      }
      if (kf.phase === 'keeper_rage') {
        if (kf.elapsed >= 5.35) {
          fireOnce('rage_storm', () => {
            this.stormState = { ...this.stormState, flashAge: 0, thunderDelay: 0.15 };
            this.sound.playThunderClap(true, 0.2);
          });
        }
        if (kf.elapsed >= 5.5 && kf.elapsed < 6.4) {
          const rushStep = Math.floor(kf.elapsed / 0.38);
          fireOnce(`rage_rush_${rushStep}`, () => {
            this.sound.playKeeperFootstep(4.5, true);
          });
        }
        if (kf.elapsed >= 6.4) {
          fireOnce('rage_voice', () => {
            const spatial = {
              pan: 0,
              gain: 0.94,
              distance: 4.5,
              sameFloor: true,
              verticalDelta: 0,
              lowpassHz: 4200,
            };
            this.sound.playKeeperFrustratedSound(spatial, false);
            this.sound.playKeeperVoice('escape_rage', spatial, { forceSpeak: true });
          });
        }
      }
    }
  }

  private updateStoryCutscene(dt: number): void {
    const cs = this.activeStoryCutscene;
    if (!cs) return;
    cs.elapsed += dt;

    if (cs.kind === 'intro') {
      const kf = evaluateIntroStoryKeyframe(cs.elapsed, this.difficulty, this.baseFov);
      this.sound.updateAtmosphere(
        dt,
        kf.phase === 'ambush' ? 5.5 : kf.phase === 'awakening' ? 7.5 : 24,
        kf.phase === 'ambush',
        false,
        false,
        kf.floor === 'outdoor',
        undefined,
        false,
        kf.floor,
        this.puzzles.electrical_power,
        false
      );
      this.applyStoryCutsceneFrame(kf, dt);
      this.triggerStoryCutsceneCues(kf, cs.cuesFired);
      this.syncCutsceneOverlay(kf);
      if (cs.elapsed >= INTRO_STORY_DURATION) {
        this.beginActOnePlaythrough();
      }
    } else {
      const endingId = cs.endingId ?? 'main_gate';
      const kf = evaluateEndingStoryKeyframe(cs.elapsed, endingId, this.baseFov);
      this.sound.updateAtmosphere(
        dt,
        kf.phase === 'keeper_rage' ? 5.5 : 22,
        false,
        false,
        false,
        kf.floor === 'outdoor',
        undefined,
        kf.floor === 'basement',
        kf.floor,
        this.puzzles.electrical_power,
        false
      );
      this.applyStoryCutsceneFrame(kf, dt);
      this.triggerStoryCutsceneCues(kf, cs.cuesFired);
      this.syncCutsceneOverlay(kf);
      if (cs.elapsed >= ENDING_STORY_DURATION) {
        this.finishEndingStoryCutscene();
      }
    }
  }

  private updateEndingCinematic(dt: number): void {
    this.cinematicTimer += dt;
    const endingId = this.activeEndingCinematic ?? 'main_gate';
    // Hold live animated Angry Keeper watching furiously from behind the perimeter gate/fence behind OutcomeModal
    const kf = evaluateEndingStoryKeyframe(
      ENDING_STORY_DURATION - 1.5,
      endingId,
      this.baseFov
    );
    // Gentle slow orbit sway around the furious Keeper
    const sway = Math.sin(this.cinematicTimer * 0.42) * 0.45;
    kf.cameraPos.x += sway;
    this.applyStoryCutsceneFrame(kf, dt);
  }

  private updatePlaying(dt: number): void {
    const store = useGameStore.getState();
    const modalBlocking =
      store.inventoryOpen ||
      store.archiveKeypadOpen ||
      Boolean(store.activeDocumentId) ||
      Boolean(store.inspectedItemId) ||
      Boolean(store.activeStationPanel);

    // Sim-level hitstop (render & shake continue ticking in real dt)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateCameraTransform(dt);
      return;
    }

    if (this.deathTimer > 0) {
      this.deathTimer -= dt;
      const progress = 1 - Math.max(0, this.deathTimer / Math.max(0.1, this.deathDuration));
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 0.58);

      // Multi-beat Death Cinematic:
      // 0..0.34: Close-up lunge & hook slash | 0.34..0.75: Sideways collapse to floorboards | 0.75..1: Night card
      const collapseT = Math.max(0, Math.min(1, (progress - 0.28) / 0.52));
      const smoothFall = collapseT * collapseT * (3 - 2 * collapseT);
      this.eyeHeightCurrent = THREE.MathUtils.lerp(this.deathStartEyeHeight, 0.32, smoothFall);
      this.playerPitch = THREE.MathUtils.lerp(0.14, 0.42, smoothFall);
      this.viewmodel?.setVisible(false);

      // Dramatic FOV lunge then collapse
      const targetFov = computeDynamicFov(this.baseFov, false, true, false, progress);
      this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 12, dt);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();

      // Reveal Night transition card cleanly after the hook slash & collapse beat
      if (progress > 0.68 && !store.nightTransitionText) {
        store.syncHud({
          nightTransitionText:
            this.attemptsRemaining > 0
              ? `Caught by The Keeper — ${this.attemptsRemaining} Night${this.attemptsRemaining === 1 ? '' : 's'} Remaining`
              : 'The Keeper claimed another guest...',
        });
      }

      this.updateHidingSpots(dt);
      this.updateCameraTransform(dt);
      this.camera.rotation.z += smoothFall * 0.58;
      const strikeProgress = Math.min(1, progress * 2.1);
      this.keeperModel.updateAnimation(
        dt,
        'ATTACK',
        0,
        this.elapsedClock,
        strikeProgress < 0.55 ? 'attack_strike' : 'attack_recover',
        strikeProgress < 0.55 ? strikeProgress / 0.55 : (strikeProgress - 0.55) / 0.45
      );
      if (this.deathTimer <= 0) {
        this.finishDeathBeat();
      }
      return;
    }

    if (!modalBlocking) {
      this.runElapsedSeconds += dt;
      this.updatePlayerMovement(dt);
      this.updateHallwayJumpscare(dt, false);
      this.updateFlashlight(dt);
      this.updateDoors(dt);
      this.updateHidingSpots(dt);
      this.updateKeeper(dt);
    } else {
      this.updateHallwayJumpscare(dt, true);
    }

    this.updateCameraTransform(dt);
    const moveSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.viewmodel?.update(dt, {
      visible: !this.hidingSpotId && this.deathTimer <= 0,
      hasFlashlight: this.hasFlashlight,
      flashlightOn: this.flashlightOn && this.flashlightBattery > 0,
      flickerMultiplier: this.flashlightFlickerMult,
      equippedItemId: this.equippedItemId,
      moveSpeed,
      sprinting: moveSpeed > PLAYER_CONFIG.walkSpeed + 0.5,
      crouching: this.crouching,
      headBobEnabled: store.settings.headBob,
    });
    const currentRoom = findRoomAt(this.playerPos, this.blueprint.rooms);
    this.applyZoneAtmosphere(currentRoom?.floor ?? 'ground', dt);
    this.updatePooledLights(this.playerPos, dt);

    // Throttled interaction raycast (~12Hz)
    this.raycastAccum += dt;
    if (this.raycastAccum >= 0.08) {
      this.raycastAccum = 0;
      const focused = this.findFocusedInteractable();
      this.currentPrompt = focused ? this.describeInteractable(focused) : null;
    }

    // Throttled HUD sync (~8Hz so React never re-renders at 60Hz)
    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.12) {
      this.hudSyncAccum = 0;
      this.pushHudState(false);
    }
  }

  private updatePlayerMovement(dt: number): void {
    if (this.hidingSpotId) {
      this.playerVel.x = 0;
      this.playerVel.z = 0;
      this.stamina = Math.min(PLAYER_CONFIG.maxStamina, this.stamina + PLAYER_CONFIG.staminaRegen * dt);
      return;
    }

    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    let inputForward = 0;
    let inputRight = 0;

    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) inputForward += 1;
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) inputForward -= 1;
    if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) inputRight += 1;
    if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) inputRight -= 1;

    // Blend mobile virtual joystick
    if (Math.abs(this.mobileMove.x) > 0.05 || Math.abs(this.mobileMove.y) > 0.05) {
      inputRight += this.mobileMove.x;
      inputForward += this.mobileMove.y;
    }

    const wantMove = Math.hypot(inputForward, inputRight) > 0.05;
    const wantSprint =
      (this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight') || this.mobileSprinting) &&
      !this.crouching &&
      wantMove &&
      this.stamina > 2;

    if (wantSprint) {
      this.stamina = Math.max(0, this.stamina - cfg.staminaDrainRate * dt);
    } else {
      this.stamina = Math.min(PLAYER_CONFIG.maxStamina, this.stamina + PLAYER_CONFIG.staminaRegen * dt);
    }

    const targetSpeed = this.crouching
      ? PLAYER_CONFIG.crouchSpeed
      : wantSprint
      ? PLAYER_CONFIG.sprintSpeed
      : PLAYER_CONFIG.walkSpeed;

    _forward.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    _right.set(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));
    _moveDir.set(0, 0, 0).addScaledVector(_forward, inputForward).addScaledVector(_right, inputRight);
    if (_moveDir.lengthSq() > 1) _moveDir.normalize();

    const accel = 1 - Math.exp(-12 * dt);
    this.playerVel.x += (_moveDir.x * targetSpeed - this.playerVel.x) * accel;
    this.playerVel.z += (_moveDir.z * targetSpeed - this.playerVel.z) * accel;

    const nextX = this.playerPos.x + this.playerVel.x * dt;
    const nextZ = this.playerPos.z + this.playerVel.z * dt;
    const actorHeight = this.crouching ? PLAYER_CONFIG.crouchHeight : PLAYER_CONFIG.standingHeight;

    const resolved = resolveHorizontalCollision(
      nextX,
      this.playerPos.y,
      nextZ,
      PLAYER_CONFIG.radius,
      actorHeight,
      this.blueprint.colliders,
      this.openDoorIds
    );

    const movedDist = Math.hypot(resolved.x - this.playerPos.x, resolved.z - this.playerPos.z);
    this.playerPos.x = resolved.x;
    this.playerPos.z = resolved.z;

    // Gravity & stair elevation
    const floorY = sampleWalkableFloorY(
      this.playerPos.x,
      this.playerPos.y,
      this.playerPos.z,
      this.blueprint.stairs,
      FLOOR_LEVELS
    );

    if (!this.grounded || this.playerPos.y > floorY + 0.06) {
      this.playerVel.y -= PLAYER_CONFIG.gravity * dt;
      this.playerPos.y += this.playerVel.y * dt;
      if (this.playerPos.y <= floorY) {
        this.playerPos.y = floorY;
        this.playerVel.y = 0;
        this.grounded = true;
      }
    } else {
      // Smoothly climb/descend stairs
      const yDamp = 1 - Math.exp(-16 * dt);
      this.playerPos.y += (floorY - this.playerPos.y) * yDamp;
      this.playerVel.y = 0;
      this.grounded = true;
    }

    // Distance-synced head bob & footsteps + noise emission
    if (movedDist > 0.004 && this.grounded) {
      this.headBobPhase += movedDist * (wantSprint ? 3.2 : 2.5);
      this.footstepDistAccum += movedDist;
      const stepLen = wantSprint ? 1.55 : this.crouching ? 1.25 : 1.45;
      if (this.footstepDistAccum >= stepLen) {
        this.footstepDistAccum = 0;
        const room = findRoomAt(this.playerPos, this.blueprint.rooms);
        this.sound.playFootstep(wantSprint, this.crouching, room?.floor ?? 'ground');
        const noise = this.crouching
          ? NOISE_LEVELS.crouchWalk
          : wantSprint
          ? NOISE_LEVELS.sprint
          : NOISE_LEVELS.walk;
        this.emitNoise(this.playerPos, noise, wantSprint ? 'sprint' : 'walk');
      }
    }

    // Track room discovery
    const currentRoom = findRoomAt(this.playerPos, this.blueprint.rooms);
    if (currentRoom && !this.discoveredRooms.has(currentRoom.id)) {
      this.discoveredRooms.add(currentRoom.id);
      if (currentRoom.id === 'secret_laboratory') {
        this.updateActProgression();
      }
    }
  }

  private updateCameraTransform(dt: number): void {
    const hidingSpot = this.hidingSpotId
      ? this.mansion.hidingSpots.get(this.hidingSpotId)?.def
      : undefined;
    const targetEye = this.hidingSpotId
      ? hidingSpot?.type === 'under_bed'
        ? 0.34
        : 1.12
      : this.crouching
      ? PLAYER_CONFIG.eyeOffsetCrouch
      : PLAYER_CONFIG.eyeOffsetStanding;
    this.eyeHeightCurrent += (targetEye - this.eyeHeightCurrent) * (1 - Math.exp(-10 * dt));

    const settings = useGameStore.getState().settings;
    const moveSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const isSprinting = moveSpeed > PLAYER_CONFIG.walkSpeed + 0.5;
    const isChasing = this.keeperAI.state === 'CHASE' || this.keeperAI.state === 'ATTACK';

    // Smooth dynamic FOV surge during Sprint/Chase & sharp kick during hallway jumpscares
    if (this.deathTimer <= 0) {
      const targetFov =
        computeDynamicFov(this.baseFov, isSprinting, isChasing, Boolean(this.hidingSpotId), 0) +
        this.jumpscareFovBoost;
      const fovLambda = this.jumpscareFovBoost > 0.5 ? 20 : 6.5;
      if (Math.abs(this.currentFov - targetFov) > 0.02) {
        this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, fovLambda, dt);
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
    }

    const bobAmp = settings.headBob && !this.hidingSpotId ? (isSprinting ? 0.058 : 0.044) : 0;
    const idleBreathY = !this.hidingSpotId ? Math.sin(this.elapsedClock * 1.55) * 0.0085 : 0;
    const bobY = Math.sin(this.headBobPhase * 2) * bobAmp + idleBreathY;
    const bobX = Math.cos(this.headBobPhase) * bobAmp * 0.55;

    // Subtle lateral strafe roll banking for grounded physical camera weight
    _right.set(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));
    const lateralSpeed = this.playerVel.x * _right.x + this.playerVel.z * _right.z;
    const targetRoll = !this.hidingSpotId ? THREE.MathUtils.clamp(-lateralSpeed * 0.009, -0.032, 0.032) : 0;
    this.cameraRollCurrent = THREE.MathUtils.damp(this.cameraRollCurrent, targetRoll, 9, dt);

    // Trauma-squared + subtle chase adrenaline handheld tremor
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.55);
    const chaseTremor = isChasing && this.deathTimer <= 0 ? 0.14 : 0;
    const shake = Math.min(1, this.cameraTrauma * this.cameraTrauma + chaseTremor * chaseTremor);
    const shakeYaw = Math.sin(this.elapsedClock * 47) * 0.08 * shake;
    const shakePitch = Math.cos(this.elapsedClock * 53) * 0.07 * shake;

    this.camera.position.set(
      this.playerPos.x + bobX,
      this.playerPos.y + this.eyeHeightCurrent + bobY,
      this.playerPos.z
    );
    this.camera.rotation.y = this.playerYaw + shakeYaw;
    this.camera.rotation.x = this.playerPitch + shakePitch;
    this.camera.rotation.z =
      this.cameraRollCurrent + shake * 0.055 * Math.sin(this.elapsedClock * 39) + this.jumpscareRollOffset;
  }

  private resetHallwayJumpscare(difficulty: Difficulty, roomId: string | null): void {
    this.hallwayJumpscareState = createInitialHallwayJumpscareState(difficulty, roomId);
    this.jumpscareFlashIntensity = 0;
    this.jumpscareFlashlightMult = 1;
    this.jumpscareFovBoost = 0;
    this.jumpscareRollOffset = 0;
    if (this.apparitionModel) {
      this.apparitionModel.group.visible = false;
      this.apparitionModel.lanternLight.intensity = 0;
    }
    if (this.lastJumpscareHudValue !== 0) {
      this.lastJumpscareHudValue = 0;
      useGameStore.getState().syncHud({ jumpscareIntensity: 0 });
    }
  }

  private applyApparitionPose(
    jf: HallwayJumpscareFrame,
    dt: number,
    warmPose = false
  ): void {
    if (!this.apparitionModel) return;
    const fx = -Math.sin(this.playerYaw);
    const fz = -Math.cos(this.playerYaw);
    const rx = Math.cos(this.playerYaw);
    const rz = -Math.sin(this.playerYaw);

    const origin = { x: this.playerPos.x, y: this.playerPos.y + 1.15, z: this.playerPos.z };
    const forwardHit = castObstacleRay(
      origin,
      { x: fx, y: 0, z: fz },
      jf.distanceAhead + 0.55,
      this.blueprint.colliders,
      this.openDoorIds
    );
    const safeDist = Math.max(
      0.92,
      forwardHit ? Math.min(jf.distanceAhead, forwardHit.distance - 0.55) : jf.distanceAhead
    );

    const baseX = this.playerPos.x + fx * safeDist;
    const baseZ = this.playerPos.z + fz * safeDist;
    let safeLat = jf.lateralOffset;
    if (Math.abs(safeLat) > 0.02) {
      const sign = safeLat >= 0 ? 1 : -1;
      const latHit = castObstacleRay(
        { x: baseX, y: this.playerPos.y + 1.15, z: baseZ },
        { x: rx * sign, y: 0, z: rz * sign },
        Math.abs(safeLat) + 0.52,
        this.blueprint.colliders,
        this.openDoorIds
      );
      if (latHit) {
        safeLat = sign * Math.max(0, latHit.distance - 0.52);
      }
    }

    const ax = baseX + rx * safeLat;
    const az = baseZ + rz * safeLat;
    this.apparitionModel.group.position.set(ax, this.playerPos.y, az);
    this.apparitionModel.group.rotation.y =
      Math.atan2(this.playerPos.x - ax, this.playerPos.z - az) + jf.yawOffset;
    this.apparitionModel.setDetailLevel(true);

    const animSpeed = jf.keeperAction === 'run' ? 4.8 : 0;
    const steps = warmPose ? 18 : 1;
    for (let i = 0; i < steps; i++) {
      this.apparitionModel.updateAnimation(
        dt,
        jf.keeperState,
        animSpeed,
        this.elapsedClock + i * dt,
        jf.keeperAction,
        jf.keeperActionProgress
      );
    }

    this.apparitionModel.lanternLight.color.setHex(jf.lanternColorHex);
    this.apparitionModel.lanternLight.intensity = jf.visible ? jf.lanternIntensity : 0;
    this.apparitionModel.group.visible = jf.visible;
  }

  private updateHallwayJumpscare(dt: number, modalBlocking: boolean): void {
    const room = findRoomAt(this.playerPos, this.blueprint.rooms);
    const keeperDist = Math.hypot(
      this.keeperAI.position.x - this.playerPos.x,
      this.keeperAI.position.y - this.playerPos.y,
      this.keeperAI.position.z - this.playerPos.z
    );

    const { nextState, triggered, ended } = stepHallwayJumpscare(this.hallwayJumpscareState, dt, {
      room: room ?? undefined,
      powerRestored: this.puzzles.electrical_power,
      hasFlashlight: this.hasFlashlight,
      flashlightOn: this.flashlightOn,
      flashlightBattery: this.flashlightBattery,
      isHiding: Boolean(this.hidingSpotId),
      isCrouching: this.crouching,
      isDead: this.deathTimer > 0,
      modalOpen: modalBlocking,
      keeperState: this.keeperAI.state,
      keeperDistance: keeperDist,
      difficulty: this.difficulty,
      rngValue: Math.random(),
      variantSeed: Math.random(),
    });
    this.hallwayJumpscareState = nextState;

    if (triggered && !modalBlocking) {
      this.sound.playHallwayJumpscare(triggered.variant, triggered.pan);
      this.sound.playKeeperVoice(
        triggered.variant === 'shadow_glance' ? 'taunt_hidden' : 'spotted',
        {
          pan: triggered.pan,
          gain: 0.92,
          distance: 3.5,
          sameFloor: true,
          verticalDelta: 0,
          lowpassHz: 4600,
        },
        { textOverride: triggered.voiceLine, forceSpeak: true }
      );
      this.cameraTrauma = Math.max(this.cameraTrauma, 0.88);
    }

    if (nextState.active && !modalBlocking) {
      const jf = evaluateHallwayJumpscareFrame(nextState.active);
      this.jumpscareFlashIntensity = jf.flashIntensity;
      this.jumpscareFlashlightMult = jf.flashlightFlicker;
      this.jumpscareFovBoost = jf.fovBoost;
      this.jumpscareRollOffset = jf.cameraRoll;
      this.applyApparitionPose(jf, dt, Boolean(triggered));
    } else {
      this.jumpscareFlashIntensity = 0;
      this.jumpscareFlashlightMult = 1;
      this.jumpscareFovBoost = 0;
      this.jumpscareRollOffset = 0;
      if (this.apparitionModel) {
        this.apparitionModel.group.visible = false;
        this.apparitionModel.lanternLight.intensity = 0;
      }
    }

    if (
      ended ||
      Math.abs(this.lastJumpscareHudValue - this.jumpscareFlashIntensity) > 0.04 ||
      (this.jumpscareFlashIntensity === 0 && this.lastJumpscareHudValue !== 0)
    ) {
      this.lastJumpscareHudValue = this.jumpscareFlashIntensity;
      useGameStore.getState().syncHud({ jumpscareIntensity: this.jumpscareFlashIntensity });
    }
  }

  private updateFlashlight(dt: number): void {
    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    if (this.hasFlashlight && this.flashlightOn) {
      this.flashlightBattery = Math.max(0, this.flashlightBattery - cfg.batteryDrainRate * dt);
      if (this.flashlightBattery <= 0) {
        this.flashlightOn = false;
        this.sound.playFlashlightClick();
        useGameStore.getState().showToast('Flashlight battery died! Find a battery cell.', 'danger');
      }
    }

    const kdx = this.keeperAI.position.x - this.playerPos.x;
    const kdy = this.keeperAI.position.y - this.playerPos.y;
    const kdz = this.keeperAI.position.z - this.playerPos.z;
    const keeperDist = Math.sqrt(kdx * kdx + kdy * kdy + kdz * kdz);

    const isOn = this.hasFlashlight && this.flashlightOn && this.flashlightBattery > 0;
    const flick = computeFlashlightFlicker(this.flashlightBattery, keeperDist, this.elapsedClock, isOn);
    const combinedFlicker = flick.intensityMultiplier * this.jumpscareFlashlightMult;
    this.flashlightFlickerMult = combinedFlicker;

    if (isOn) {
      this.flashlight.intensity = 9.2 * combinedFlicker;
      this.flashlight.position.copy(this.camera.position);
      _forward.set(0, 0, -1).applyEuler(this.camera.rotation);
      this.flashlightTarget.position.copy(this.camera.position).addScaledVector(_forward, 11);

      // Subtle close bounce spill light illuminating immediate corridor edges naturally
      this.flashlightSpill.position.copy(this.camera.position).addScaledVector(_forward, 1.45);
      this.flashlightSpill.intensity = 0.95 * combinedFlicker;
    } else {
      this.flashlight.intensity = 0;
      this.flashlightSpill.intensity = 0;
    }
  }

  private updateDoors(dt: number): void {
    const k = 1 - Math.exp(-8 * dt);
    for (const rt of this.mansion.doors.values()) {
      const diff = rt.targetAngle - rt.currentAngle;
      if (Math.abs(diff) > 0.002) {
        rt.currentAngle += diff * k;
        rt.pivot.rotation.y = rt.currentAngle;
      }
    }
  }

  private updateHidingSpots(dt: number): void {
    const k = 1 - Math.exp(-10 * dt);
    for (const rt of this.mansion.hidingSpots.values()) {
      if (rt.autoCloseTimer > 0) {
        rt.autoCloseTimer -= dt;
        if (rt.autoCloseTimer <= 0) {
          rt.autoCloseTimer = 0;
          rt.targetOpenAmount = 0;
        }
      }
      const diff = rt.targetOpenAmount - rt.currentOpenAmount;
      if (Math.abs(diff) > 0.002) {
        rt.currentOpenAmount += diff * k;
        if (rt.leftDoorPivot) rt.leftDoorPivot.rotation.y = -1.55 * rt.currentOpenAmount;
        if (rt.rightDoorPivot) rt.rightDoorPivot.rotation.y = 1.55 * rt.currentOpenAmount;
      }
    }
  }

  private updateKeeper(dt: number): void {
    if (this.showcasePose) {
      this.keeperModel.setDetailLevel(true);
      this.keeperModel.group.position.set(
        this.keeperAI.position.x,
        this.keeperAI.position.y,
        this.keeperAI.position.z
      );
      this.keeperModel.group.rotation.y = this.keeperAI.yaw;
      this.keeperModel.updateAnimation(
        dt,
        this.showcasePose.state,
        this.showcasePose.speed,
        this.elapsedClock,
        this.showcasePose.action,
        this.showcasePose.progress
      );
      return;
    }

    const rawDist = Math.hypot(
      this.keeperAI.position.x - this.playerPos.x,
      this.keeperAI.position.y - this.playerPos.y,
      this.keeperAI.position.z - this.playerPos.z
    );
    const keeperOccluded =
      rawDist < 30 &&
      !hasLineOfSight(
        { x: this.playerPos.x, y: this.playerPos.y + 1.25, z: this.playerPos.z },
        { x: this.keeperAI.position.x, y: this.keeperAI.position.y + 1.25, z: this.keeperAI.position.z },
        this.blueprint.colliders,
        this.openDoorIds
      );
    const keeperSpatial = computeSpatialAudio(
      this.keeperAI.position,
      this.playerPos,
      this.playerYaw,
      34,
      keeperOccluded
    );
    const decision = this.keeperScheduler.evaluate(
      dt,
      keeperSpatial.distance,
      keeperSpatial.sameFloor,
      this.keeperAI.state
    );
    this.keeperModel.setDetailLevel(decision.highDetailModel);

    const room = findRoomAt(this.playerPos, this.blueprint.rooms);
    const playerFloor = room?.floor ?? 'ground';

    if (!decision.shouldStepAI) {
      this.sound.updateAtmosphere(
        dt,
        keeperSpatial.distance,
        this.keeperAI.state === 'CHASE' || this.keeperAI.state === 'ATTACK',
        Boolean(this.hidingSpotId),
        this.puzzles.generator,
        playerFloor === 'outdoor',
        keeperSpatial,
        playerFloor === 'basement',
        playerFloor,
        this.puzzles.electrical_power,
        this.stamina < 22
      );
      return;
    }

    const eyePos: Vec3 = {
      x: this.playerPos.x,
      y: this.playerPos.y + this.eyeHeightCurrent,
      z: this.playerPos.z,
    };

    const events = this.keeperAI.update({
      dt: decision.stepDt,
      playerPos: this.playerPos,
      playerEyePos: eyePos,
      playerCrouching: this.crouching,
      playerHidingSpotId: this.hidingSpotId,
      playerFlashlightOn: this.hasFlashlight && this.flashlightOn,
      act: this.act,
      colliders: this.blueprint.colliders,
      openDoorIds: this.openDoorIds,
      unlockedDoorIds: this.unlockedDoorIds,
      doors: this.blueprint.doors,
      stairs: this.blueprint.stairs,
      rooms: this.blueprint.rooms,
      floorLevels: FLOOR_LEVELS,
      hidingSpots: this.blueprint.hidingSpots,
    });

    // Physical closed-door opening by The Keeper (never walks through closed doors!)
    if (events.openedDoorId) {
      const rt = this.mansion.doors.get(events.openedDoorId);
      if (rt && !rt.def.isOpen) {
        rt.def.isOpen = true;
        this.openDoorIds.add(events.openedDoorId);
        rt.targetAngle = this.getDoorOpenAngle(rt.def);
        this.sound.playKeeperDoorSound(keeperSpatial, false);
      }
    }

    if (events.rattledLockedDoorId) {
      this.sound.playKeeperDoorSound(keeperSpatial, true);
      if (events.distanceToPlayer < 16) {
        this.sound.playKeeperVoice('locked_door', keeperSpatial);
      }
    }

    // Smooth visual placement & articulated animation
    this.keeperModel.group.position.set(
      this.keeperAI.position.x,
      this.keeperAI.position.y,
      this.keeperAI.position.z
    );
    this.keeperModel.group.rotation.y = this.keeperAI.yaw;
    if (decision.shouldAnimateRig) {
      this.keeperModel.updateAnimation(
        decision.stepDt,
        this.keeperAI.state,
        this.keeperAI.currentSpeed,
        this.elapsedClock,
        this.keeperAI.animAction,
        this.keeperAI.animProgress
      );
    }

    // 3D spatialized Keeper footsteps, creaking floorboards & metallic keyring clink synced to stride
    if (this.keeperAI.currentSpeed > 0.25) {
      this.keeperStepAccum += this.keeperAI.currentSpeed * decision.stepDt;
      const isChasingNow = this.keeperAI.state === 'CHASE' || this.keeperAI.state === 'ATTACK';
      const stepDist = isChasingNow ? 1.48 : 1.28;
      if (this.keeperStepAccum >= stepDist) {
        this.keeperStepAccum = 0;
        const keeperRoom = findRoomAt(this.keeperAI.position, this.blueprint.rooms);
        const stepPlan = this.sound.playKeeperFootstep(keeperSpatial, isChasingNow, {
          surface: keeperRoom?.floorMaterial ?? 'wood',
          floor: keeperRoom?.floor ?? 'ground',
          stepIndex: this.keeperStepIndex++,
        });
        if (stepPlan && stepPlan.cameraThumpStrength > 0.01) {
          this.cameraTrauma = Math.max(this.cameraTrauma, stepPlan.cameraThumpStrength);
        }
      }
    }

    this.sound.updateAtmosphere(
      dt,
      events.distanceToPlayer,
      this.keeperAI.state === 'CHASE' || this.keeperAI.state === 'ATTACK',
      Boolean(this.hidingSpotId),
      this.puzzles.generator,
      playerFloor === 'outdoor',
      keeperSpatial,
      playerFloor === 'basement',
      playerFloor,
      this.puzzles.electrical_power,
      this.stamina < 22
    );

    if (events.audioCue) {
      if (events.audioCue === 'frustrated_snarl') {
        this.sound.playKeeperFrustratedSound(keeperSpatial, Boolean(this.hidingSpotId));
        this.sound.playKeeperVoice('frustrated', keeperSpatial);
      } else {
        this.sound.playKeeperUnpredictableCue(events.audioCue, keeperSpatial);
        if (events.audioCue === 'taunt_mutter') {
          this.sound.playKeeperVoice('taunt_hidden', keeperSpatial);
        } else if (events.audioCue === 'raspy_mutter') {
          this.sound.playKeeperVoice('prowl', keeperSpatial);
        }
      }
    }

    if (events.failedSearchGaveUp) {
      if (events.audioCue !== 'frustrated_snarl') {
        this.sound.playKeeperFrustratedSound(keeperSpatial, Boolean(this.hidingSpotId));
      }
      this.sound.playKeeperVoice('frustrated', keeperSpatial);
    }

    if (events.detectedPlayer) {
      this.sound.playKeeperSpotted();
      this.sound.playKeeperVoice('spotted', keeperSpatial);
      this.cameraTrauma = Math.max(this.cameraTrauma, 0.42);
    } else if (events.suspiciousAlert && events.distanceToPlayer < 18) {
      this.sound.playKeeperVoice('suspicious', keeperSpatial);
    } else if (this.keeperAI.state === 'CHASE') {
      this.sound.playKeeperVoice('chase', keeperSpatial);
    }

    if (events.attackWindup) {
      this.sound.playKeeperWindup();
      this.sound.playKeeperVoice('attack', keeperSpatial);
    }

    if (events.openingHidingSpotId) {
      const hs = this.mansion.hidingSpots.get(events.openingHidingSpotId);
      if (hs) {
        hs.targetOpenAmount = 1;
        hs.autoCloseTimer = this.hidingSpotId === events.openingHidingSpotId ? 0 : 1.8;
      }
      this.sound.playHidingInspectSound(keeperSpatial);
      this.sound.playKeeperVoice('inspect_hiding', keeperSpatial, {
        underBed: hs?.def.type === 'under_bed',
      });
    }

    // Keep player camera focused on Keeper as he tears open wardrobe or peers under bed
    if (
      this.hidingSpotId &&
      this.keeperAI.state === 'INSPECT_HIDING' &&
      this.keeperAI.getInspectTargetSpotId() === this.hidingSpotId &&
      (this.keeperAI.animAction === 'inspect_hiding' || this.keeperAI.animAction === 'inspect_under_bed')
    ) {
      const kdx = this.keeperAI.position.x - this.playerPos.x;
      const kdz = this.keeperAI.position.z - this.playerPos.z;
      const desiredYaw = Math.atan2(-kdx, -kdz);
      let diff = desiredYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * (1 - Math.exp(-8 * dt));
      const targetPitch = this.keeperAI.animAction === 'inspect_under_bed' ? -0.02 : 0.06;
      this.playerPitch = THREE.MathUtils.damp(this.playerPitch, targetPitch, 8, dt);
    }

    if (events.attackedPlayer) {
      this.handlePlayerCaught();
    }
  }

  private applyZoneAtmosphere(floor: 'basement' | 'ground' | 'upper' | 'attic' | 'outdoor', dt: number): void {
    const atmo = getZoneAtmosphere(floor, this.puzzles.electrical_power, this.stormFlashIntensity);
    const k = 1 - Math.exp(-3.5 * Math.min(0.05, dt));
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.fogTargetColor.setHex(atmo.fogHex);
      this.scene.fog.color.lerp(this.fogTargetColor, k);
      this.scene.fog.density += (atmo.fogDensity - this.scene.fog.density) * k;
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(this.scene.fog.color);
      }
    }
    this.hemiLight.intensity += (atmo.hemiIntensity - this.hemiLight.intensity) * k;
    this.moonLight.intensity += (atmo.moonIntensity - this.moonLight.intensity) * k;
    this.scene.environmentIntensity += (atmo.envIntensity - this.scene.environmentIntensity) * k;
  }

  private updatePooledLights(refPos: Vec3, _dt: number): void {
    const powerRestored = this.puzzles.electrical_power;
    const sconces = this.blueprint.sconcePositions;
    const closest = this.sconceSelector.selectClosest(sconces, refPos);

    const flicker = 0.88 + Math.sin(this.elapsedClock * 13.7) * 0.08 + Math.sin(this.elapsedClock * 29.1) * 0.04;

    for (let i = 0; i < this.pooledLights.length; i++) {
      const pick = closest[i];
      const pl = this.pooledLights[i];
      if (!pick) {
        pl.intensity = 0;
        continue;
      }
      pl.position.set(pick.item.pos.x, pick.item.pos.y, pick.item.pos.z);
      pl.color.setHex(pick.item.color);
      const alwaysOn = pick.idx === 0 || pick.item.emergency || pick.item.floor === 'outdoor';
      const baseIntensity = alwaysOn ? 4.0 : powerRestored ? 4.6 : 1.65;
      pl.intensity =
        baseIntensity * (pick.item.emergency ? 0.65 + 0.35 * Math.sin(this.elapsedClock * 4.5) : flicker);
    }

    // Sync sconce bulb emissives & volumetric halo glow sprites
    for (let i = 0; i < this.mansion.sconceBulbs.length; i++) {
      const b = this.mansion.sconceBulbs[i];
      const isLit = powerRestored || i === 0 || b.floor === 'outdoor';
      const boost = b.emergency
        ? 0.6 + 0.95 * Math.abs(Math.sin(this.elapsedClock * 2.4))
        : isLit
        ? b.baseEmissive * flicker
        : 0.35;
      b.mat.emissiveIntensity = boost;

      const h = this.mansion.sconceHalos[i];
      if (h) {
        h.mat.opacity = b.emergency
          ? h.baseOpacity * (0.45 + 0.55 * Math.abs(Math.sin(this.elapsedClock * 2.4)))
          : isLit
          ? h.baseOpacity * flicker
          : h.baseOpacity * 0.25;
      }
    }
  }

  private updateEnvironmentFX(dt: number): void {
    const screen = useGameStore.getState().screen;
    const room = findRoomAt(this.playerPos, this.blueprint.rooms);
    const playerFloor = room?.floor ?? 'ground';

    // 0. Update outdoor landmark THREE.LOD levels & coarse floor-level particle visibility
    for (let i = 0; i < this.mansion.lods.length; i++) {
      this.mansion.lods[i].update(this.camera);
    }
    const vis = computeFloorVisibilityFlags(playerFloor, screen);
    this.mansion.rainPoints.visible = vis.showOutdoorWeather;
    this.mansion.dripPoints.visible = vis.showBasementDrips;

    // 1. Storm lightning cycle & delayed thunder claps
    const storm = stepLightningStorm(this.stormState, dt);
    this.stormState = storm.nextState;
    this.stormFlashIntensity = storm.flashIntensity;
    if (storm.triggerThunder) {
      const isOutdoor = playerFloor === 'outdoor' || screen === 'title';
      const pan = Math.sin(this.stormState.cycleIndex * 2.1) * 0.65;
      this.sound.playThunderClap(isOutdoor, pan);
    }

    // Flare volumetric moonlit shafts during lightning flashes + subtle dusty air shimmer
    for (let i = 0; i < this.mansion.volumetricShafts.length; i++) {
      const sh = this.mansion.volumetricShafts[i];
      const shimmer = 0.92 + Math.sin(this.elapsedClock * 0.9 + i * 1.4) * 0.08;
      const flashBoost = sh.isMoon ? 1 + this.stormFlashIntensity * 1.45 : 1;
      sh.mat.opacity = Math.min(0.45, sh.baseOpacity * shimmer * flashBoost);
    }

    // 2. Slow-creaking Grand Staircase Victorian Ceiling Fan & swaying hanging fixtures
    this.mansion.ceilingFan.rotation.y += dt * 0.42;
    for (let i = 0; i < this.mansion.swayingFixtures.length; i++) {
      const f = this.mansion.swayingFixtures[i];
      f.group.rotation.z = Math.sin(this.elapsedClock * 0.95 + f.phase) * f.amp;
      f.group.rotation.x = Math.cos(this.elapsedClock * 0.72 + f.phase) * f.amp * 0.6;
    }

    // 3. Drifting low-lying ground mist cards
    for (let i = 0; i < this.mansion.fogPlanes.length; i++) {
      const fp = this.mansion.fogPlanes[i];
      fp.mesh.position.x = fp.baseX + Math.sin(this.elapsedClock * fp.speed + fp.phase) * 0.9;
      fp.mesh.position.z = fp.baseZ + Math.cos(this.elapsedClock * fp.speed * 0.8 + fp.phase) * 0.6;
    }

    // 4. Wind-slanted outdoor storm rain streaks (skipped while deep in basement)
    if (this.mansion.rainPoints.visible) {
      const rainAttr = this.mansion.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const rArr = rainAttr.array as Float32Array;
      for (let i = 0; i < rArr.length; i += 3) {
        rArr[i] -= 1.8 * dt;
        rArr[i + 1] -= 15.5 * dt;
        if (rArr[i + 1] < 0) {
          rArr[i + 1] = 19;
          rArr[i] = ((rArr[i] + 34) % 68) - 34;
        }
      }
      rainAttr.needsUpdate = true;
    }

    // 5. Gentle swirling indoor dust motes
    const dustAttr = this.mansion.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const dArr = dustAttr.array as Float32Array;
    for (let i = 0; i < dArr.length; i += 3) {
      dArr[i] += Math.cos(this.elapsedClock * 0.45 + i) * 0.03 * dt;
      dArr[i + 1] += Math.sin(this.elapsedClock * 0.7 + i) * 0.045 * dt;
    }
    dustAttr.needsUpdate = true;

    // 6. Dripping basement & tunnel water droplets (only updated on basement floor)
    if (this.mansion.dripPoints.visible) {
      const dripAttr = this.mansion.dripPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const drArr = dripAttr.array as Float32Array;
      for (let i = 0; i < drArr.length; i += 3) {
        drArr[i + 1] -= 4.2 * dt;
        if (drArr[i + 1] < -3.95) {
          drArr[i + 1] = -0.5;
        }
      }
      dripAttr.needsUpdate = true;
    }
  }

  // =========================================================================
  // RAYCASTING INTERACTABLES
  // =========================================================================
  private readonly raycaster = new THREE.Raycaster();

  private findFocusedInteractable(): { kind: InteractionPrompt['kind']; id: string } | null {
    this.raycaster.setFromCamera(_rayCenter, this.camera);
    this.raycaster.far = PLAYER_CONFIG.interactRange;
    const hits = this.raycaster.intersectObjects(this.mansion.interactableMeshes, false);
    const camOrigin: Vec3 = {
      x: this.camera.position.x,
      y: this.camera.position.y,
      z: this.camera.position.z,
    };
    for (let i = 0; i < hits.length; i++) {
      const obj = hits[i].object;
      if (!obj.parent || !obj.parent.visible) continue;
      const { interactKind, id } = obj.userData as { interactKind?: InteractionPrompt['kind']; id?: string };
      if (!interactKind || !id) continue;
      if (interactKind === 'item') {
        const item = this.mansion.items.get(id);
        if (!item || item.collected || item.consumed) continue;
      }
      // Prevent picking up items or using stations through solid walls or closed doors
      if (interactKind !== 'door') {
        const hitPt: Vec3 = { x: hits[i].point.x, y: hits[i].point.y, z: hits[i].point.z };
        if (!hasLineOfSight(camOrigin, hitPt, this.blueprint.colliders, this.openDoorIds)) {
          continue;
        }
      }
      return { kind: interactKind, id };
    }
    return null;
  }

  private describeInteractable(target: { kind: InteractionPrompt['kind']; id: string }): InteractionPrompt | null {
    if (target.kind === 'item') {
      const item = ITEM_BY_ID[target.id];
      if (!item) return null;
      return {
        id: item.id,
        kind: 'item',
        label: item.name,
        sublabel: item.shortRole,
        actionText: item.documentText ? 'Read & Take' : 'Pick up',
      };
    }
    if (target.kind === 'door') {
      const rt = this.mansion.doors.get(target.id);
      if (!rt) return null;
      const locked = rt.def.locked && !this.unlockedDoorIds.has(rt.def.id);
      const sublabel = locked
        ? rt.def.barrierType === 'boards'
          ? 'Boarded Shut · Needs Claw Hammer'
          : rt.def.barrierType === 'bolted_panel'
          ? 'Bolted Partition · Needs Screwdriver'
          : 'Locked'
        : rt.def.isSecret
        ? 'Concealed Passage'
        : rt.def.isOpen
        ? 'Open'
        : 'Closed';
      const actionText = locked
        ? rt.def.barrierType === 'boards'
          ? 'Pry Boards'
          : rt.def.barrierType === 'bolted_panel'
          ? 'Unscrew Panel'
          : 'Unlock'
        : rt.def.isOpen
        ? 'Close'
        : rt.def.isSecret
        ? 'Slide Open'
        : 'Open';
      return {
        id: rt.def.id,
        kind: 'door',
        label: rt.def.name,
        sublabel,
        actionText,
      };
    }
    if (target.kind === 'hide') {
      const spot = this.blueprint.hidingSpots.find((s) => s.id === target.id);
      if (!spot) return null;
      return {
        id: spot.id,
        kind: 'hide',
        label: spot.name,
        sublabel: 'Hiding Spot',
        actionText: 'Hide inside',
      };
    }
    if (target.kind === 'checkpoint') {
      const cp = CHECKPOINT_BY_ID[target.id];
      if (!cp) return null;
      const isActive = this.activeCheckpointId === cp.id;
      return {
        id: cp.id,
        kind: 'checkpoint',
        label: cp.name,
        sublabel: isActive ? 'Active Checkpoint' : 'Mansion Checkpoint Ledger',
        actionText: isActive ? 'Save Progress' : 'Set Checkpoint',
      };
    }
    const station = this.blueprint.puzzleStations.find((s) => s.id === target.id);
    if (!station) return null;
    return {
      id: station.id,
      kind: target.kind,
      label: station.title,
      actionText: station.prompt,
    };
  }

  private pushHudState(force: boolean): void {
    const room = findRoomAt(this.playerPos, this.blueprint.rooms);
    const hidingSpot = this.hidingSpotId
      ? this.blueprint.hidingSpots.find((s) => s.id === this.hidingSpotId)
      : null;

    const dx = this.keeperAI.position.x - this.playerPos.x;
    const dy = this.keeperAI.position.y - this.playerPos.y;
    const dz = this.keeperAI.position.z - this.playerPos.z;
    const keeperDist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const alertness =
      this.keeperAI.state === 'CHASE'
        ? 1
        : Math.max(0, Math.min(1, 1 - keeperDist / 16));

    const objective = getCurrentObjective(this.puzzles, this.inventoryIds, this.hasFlashlight);
    const activeCp = resolveCheckpoint(this.activeCheckpointId);

    const store = useGameStore.getState();
    const nextPatch = {
      act: this.act,
      floor: room?.floor ?? 'ground',
      roomName: room?.name ?? 'Estate Grounds',
      objective,
      attemptsRemaining: this.attemptsRemaining,
      maxAttempts: this.maxAttempts,
      stamina: Math.round(this.stamina),
      flashlightOn: this.flashlightOn,
      hasFlashlight: this.hasFlashlight,
      flashlightBattery: Math.round(this.flashlightBattery),
      isCrouching: this.crouching,
      isHiding: Boolean(this.hidingSpotId),
      hidingSpotName: hidingSpot?.name ?? null,
      hidingSpotType: hidingSpot?.type ?? null,
      keeperState: this.keeperAI.state,
      keeperAlertness: Number(alertness.toFixed(2)),
      elapsedSeconds: Math.floor(this.runElapsedSeconds),
      inventoryIds: [...this.inventoryIds],
      equippedItemId: this.equippedItemId,
      readDocumentIds: Array.from(this.readDocumentIds),
      puzzles: { ...this.puzzles },
      prompt: this.currentPrompt,
      checkpointId: activeCp.id,
      checkpointName: activeCp.name,
      droppedItems: buildDroppedItemsList(this.droppedItems, this.blueprint.rooms),
    };

    const sig = `${nextPatch.act}|${nextPatch.floor}|${nextPatch.roomName}|${nextPatch.objective}|${nextPatch.attemptsRemaining}|${nextPatch.stamina}|${nextPatch.flashlightOn}|${nextPatch.hasFlashlight}|${nextPatch.flashlightBattery}|${nextPatch.isCrouching}|${nextPatch.isHiding}|${nextPatch.hidingSpotType}|${nextPatch.keeperState}|${nextPatch.keeperAlertness}|${nextPatch.elapsedSeconds}|${nextPatch.equippedItemId}|${nextPatch.inventoryIds.length}|${nextPatch.prompt?.id ?? ''}:${nextPatch.prompt?.actionText ?? ''}|${nextPatch.checkpointId}|${nextPatch.droppedItems.length}`;
    if (force || sig !== this.lastHudSignature) {
      this.lastHudSignature = sig;
      store.syncHud(nextPatch);
    }
  }

  // =========================================================================
  // DOM & WINDOW EVENT BINDINGS
  // =========================================================================
  private readonly onKeyDown = (e: KeyboardEvent) => {
    const store = useGameStore.getState();

    // Cutscene skip with Space / Enter / Escape
    if (store.screen === 'cutscene') {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        if (store.cutsceneAllowSkip) {
          this.skipCutscene();
        }
      }
      return;
    }

    // Title screen Start handshake with Enter / Space
    if (store.screen === 'title') {
      if (
        (e.code === 'Enter' || e.code === 'Space') &&
        !store.settingsOpen &&
        !store.howToPlayOpen &&
        !store.creditsOpen
      ) {
        e.preventDefault();
        this.startNewGame(store.difficulty);
      }
      return;
    }

    if (e.code === 'KeyM') {
      store.toggleMute();
      this.sound.applySettings(useGameStore.getState().settings);
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (store.inspectedItemId) {
        store.setInspectedItemId(null);
        return;
      }
      if (store.activeStationPanel) {
        store.setActiveStationPanel(null);
        return;
      }
      if (store.archiveKeypadOpen) {
        store.setArchiveKeypadOpen(false);
        return;
      }
      if (store.activeDocumentId) {
        store.setActiveDocumentId(null);
        return;
      }
      if (store.inventoryOpen) {
        store.setInventoryOpen(false);
        return;
      }
      if (store.screen === 'playing') {
        this.pauseGame();
      } else if (store.screen === 'paused') {
        this.resumeGame();
      }
      return;
    }

    if (store.screen !== 'playing') return;

    if (e.code === 'KeyI' && !store.inspectedItemId && !store.activeStationPanel) {
      e.preventDefault();
      const willOpen = !store.inventoryOpen;
      if (willOpen) this.exitPointerLock();
      store.setInventoryOpen(willOpen);
      return;
    }

    if (
      store.inventoryOpen ||
      store.archiveKeypadOpen ||
      store.activeDocumentId ||
      store.inspectedItemId ||
      store.activeStationPanel
    ) {
      return;
    }

    // Prevent browser / portal iframe page scrolling on arrow keys & space during gameplay
    if (isPortalScrollKey(e.code)) {
      e.preventDefault();
    }

    // Quick-equip hotkeys [1]-[9]
    if (e.code.startsWith('Digit')) {
      const idx = Number(e.code.slice(5)) - 1;
      if (idx >= 0 && idx < this.inventoryIds.length) {
        const picked = this.inventoryIds[idx];
        this.equipItem(picked);
        const def = ITEM_BY_ID[picked];
        if (def) {
          store.showToast(`Equipped ${def.name}.`, 'info');
        }
        return;
      }
    }

    // Edge-triggered one-shot actions
    if (!this.keysHeld.has(e.code)) {
      if (e.code === 'KeyE') this.triggerInteract();
      else if (e.code === 'KeyF') this.toggleFlashlight();
      else if (e.code === 'KeyC') this.toggleCrouch();
      else if (e.code === 'KeyG') this.dropEquippedItem();
      else if (e.code === 'Space') {
        this.triggerJump();
      }
    }

    this.keysHeld.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.code);
  };

  private readonly onMouseMove = (e: MouseEvent) => {
    const store = useGameStore.getState();
    if (
      store.screen !== 'playing' ||
      store.inventoryOpen ||
      store.archiveKeypadOpen ||
      store.activeDocumentId ||
      store.inspectedItemId ||
      store.activeStationPanel
    ) {
      return;
    }
    const sens = store.settings.mouseSensitivity * 0.0024;
    if (getPointerLockElement() === this.renderer.domElement) {
      const dYaw = -e.movementX * sens;
      const dPitch = -e.movementY * sens;
      this.playerYaw += dYaw;
      this.playerPitch = Math.max(-1.32, Math.min(1.32, this.playerPitch + dPitch));
      this.viewmodel?.addLookInertia(dYaw, dPitch);
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer.x = e.clientX;
      this.lastPointer.y = e.clientY;
      const dYaw = -dx * sens * 1.4;
      const dPitch = -dy * sens * 1.4;
      this.playerYaw += dYaw;
      this.playerPitch = Math.max(-1.32, Math.min(1.32, this.playerPitch + dPitch));
      this.viewmodel?.addLookInertia(dYaw, dPitch);
    }
  };

  private readonly onMouseDown = (e: MouseEvent) => {
    const store = useGameStore.getState();
    if (
      store.screen !== 'playing' ||
      store.inventoryOpen ||
      store.archiveKeypadOpen ||
      store.activeDocumentId ||
      store.inspectedItemId ||
      store.activeStationPanel
    ) {
      return;
    }
    if (e.target !== this.renderer.domElement) return;
    this.sound.initOnUserGesture();
    this.draggingLook = true;
    this.lastPointer.x = e.clientX;
    this.lastPointer.y = e.clientY;
    if (!store.isMobileTouch && getPointerLockElement() !== this.renderer.domElement) {
      this.requestPointerLock();
    }
  };

  private readonly onMouseUp = () => {
    this.draggingLook = false;
  };

  private readonly onUserGestureUnlockAudio = () => {
    this.sound?.initOnUserGesture();
  };

  private readonly onPointerLockChange = () => {
    const locked = getPointerLockElement() === this.renderer?.domElement;
    useGameStore.getState().syncHud({ pointerLocked: locked });
  };

  private readonly onPointerLockError = () => {
    useGameStore.getState().syncHud({ pointerLocked: false });
  };

  private readonly onWindowBlur = () => {
    // Clear held inputs on blur so keys never stick (do NOT force-pause on blur to keep headless verification unblocked)
    this.keysHeld.clear();
    this.draggingLook = false;
    this.mobileMove.x = 0;
    this.mobileMove.y = 0;
    this.mobileSprinting = false;
  };

  private readonly onVisibilityChange = () => {
    this.keysHeld.clear();
    this.draggingLook = false;
    if (document.hidden && useGameStore.getState().screen === 'playing') {
      this.pauseGame();
    }
  };

  private readonly onResize = () => {
    if (!this.renderer || !this.camera) return;
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    const aspect = w / h;
    this.baseFov = aspect < 1 ? 84 : 68;
    this.currentFov = this.baseFov;
    this.camera.fov = this.baseFov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
      this.bloomPass?.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    }
    if (this.scene && !this.contextLost) {
      this.renderFrame();
    }
    useGameStore.getState().syncHud({
      isMobileTouch: detectTouchEnvironment(),
      orientation: getViewportOrientation(w, h),
    });
  };

  private readonly onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    useGameStore.getState().setWebglError('WebGL graphics context was interrupted. Attempting recovery...');
  };

  private readonly onContextRestored = () => {
    this.contextLost = false;
    useGameStore.getState().setWebglError(null);
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    window.addEventListener('pointerdown', this.onUserGestureUnlockAudio, { capture: true, passive: true });
    window.addEventListener('touchstart', this.onUserGestureUnlockAudio, { capture: true, passive: true });
    window.addEventListener('keydown', this.onUserGestureUnlockAudio, { capture: true, passive: true });
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('webkitpointerlockchange', this.onPointerLockChange);
    document.addEventListener('mozpointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.onResize());
      this.resizeObserver.observe(this.container);
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    this.unsubPortalPause?.();
    this.unsubPortalMute?.();
    this.unsubPortalPause = null;
    this.unsubPortalMute = null;

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    window.removeEventListener('pointerdown', this.onUserGestureUnlockAudio, { capture: true });
    window.removeEventListener('touchstart', this.onUserGestureUnlockAudio, { capture: true });
    window.removeEventListener('keydown', this.onUserGestureUnlockAudio, { capture: true });
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('webkitpointerlockchange', this.onPointerLockChange);
    document.removeEventListener('mozpointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.resizeObserver?.disconnect();

    if (this.renderer?.domElement) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
      if (this.renderer.domElement.parentElement === this.container) {
        this.container.removeChild(this.renderer.domElement);
      }
    }

    if (this.scene) {
      this.scene.environment = null;
    }
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
    this.bloomPass?.dispose();
    this.bloomPass = null;
    this.horrorPass?.dispose();
    this.horrorPass = null;
    this.outputPass?.dispose();
    this.outputPass = null;
    this.composer?.dispose();
    this.composer = null;
    this.mansion?.dispose();
    this.keeperModel?.dispose();
    this.apparitionModel?.dispose();
    this.viewmodel?.dispose();
    this.textures?.dispose();
    this.sound?.dispose();
    this.renderer?.renderLists?.dispose();
    this.renderer?.dispose();
  }
}
