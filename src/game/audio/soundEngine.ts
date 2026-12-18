import type { EndingId, FloorId, GameSettings, HidingSpotDef, KeeperAudioCueKind } from '../core/types';
import { isAudioStateResumable } from '../core/browserCompat';
import type { SpatialAudioParams } from '../engine/atmosphere';
import {
  KeeperVoiceController,
  buildCreepySpeechCadence,
  type KeeperSpeechOptions,
  type KeeperVoiceCategory,
} from './keeperVoice';
import {
  type FloorSurface,
  type KeeperStepPlan,
  getKeeperSurfaceAcoustics,
  planKeeperFootstep,
} from './keeperAcoustics';

export type PickupSoundCategory =
  | 'key'
  | 'tool'
  | 'equipment'
  | 'special'
  | 'document'
  | 'battery'
  | 'medkit'
  | 'flashlight';

export class HorrorSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private mansionDroneGain: GainNode | null = null;
  private chaseGain: GainNode | null = null;
  private chaseStringGain: GainNode | null = null;
  private keeperPresenceGain: GainNode | null = null;
  private powerHumGain: GainNode | null = null;
  private genGain: GainNode | null = null;

  private rainNoiseNode: AudioBufferSourceNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainLfo: OscillatorNode | null = null;
  private windNoiseNode: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private mansionDroneOsc1: OscillatorNode | null = null;
  private mansionDroneOsc2: OscillatorNode | null = null;
  private chaseOsc1: OscillatorNode | null = null;
  private chaseOsc2: OscillatorNode | null = null;
  private chaseStringOsc: OscillatorNode | null = null;
  private keeperPresenceOsc: OscillatorNode | null = null;
  private powerHumOsc: OscillatorNode | null = null;
  private genOsc: OscillatorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private settings: GameSettings;
  private initialized = false;
  private heartbeatTimer = 0;
  private keeperBreathTimer = 1.4;
  private ambientCreakTimer = 6.5;
  private dripAudioTimer = 2.1;
  private clockTickTimer = 1.25;
  private clockTickPhase = false;
  private windDraftTimer = 9.0;
  private exhaustionBreathTimer = 0;
  private keeperVoice = new KeeperVoiceController();
  private activeVocalBus: GainNode | null = null;

  constructor(settings: GameSettings) {
    this.settings = { ...settings };
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public getState(): string {
    return this.ctx?.state ?? 'uninitialized';
  }

  public initOnUserGesture(): void {
    if (this.initialized) {
      if (this.ctx && isAudioStateResumable(this.ctx.state)) {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // Ignore restricted Web Speech access
      }
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      if (isAudioStateResumable(this.ctx.state)) {
        void this.ctx.resume().catch(() => {});
      }
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.ambientGain = this.ctx.createGain();
      this.windGain = this.ctx.createGain();
      this.mansionDroneGain = this.ctx.createGain();
      this.chaseGain = this.ctx.createGain();
      this.chaseStringGain = this.ctx.createGain();
      this.keeperPresenceGain = this.ctx.createGain();
      this.powerHumGain = this.ctx.createGain();
      this.genGain = this.ctx.createGain();

      this.sfxGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.ambientGain.connect(this.musicGain);
      this.windGain.connect(this.musicGain);
      this.mansionDroneGain.connect(this.musicGain);
      this.chaseGain.connect(this.musicGain);
      this.chaseStringGain.connect(this.musicGain);
      this.keeperPresenceGain.connect(this.sfxGain);
      this.powerHumGain.connect(this.sfxGain);
      this.genGain.connect(this.sfxGain);
      this.masterGain.connect(this.ctx.destination);

      this.chaseGain.gain.value = 0;
      this.chaseStringGain.gain.value = 0;
      this.keeperPresenceGain.gain.value = 0;
      this.powerHumGain.gain.value = 0;
      this.genGain.gain.value = 0;
      this.ambientGain.gain.value = 0.09;
      this.windGain.gain.value = 0.06;
      this.mansionDroneGain.gain.value = 0.085;

      // Create reusable 3-second textured pink-ish noise buffer (much warmer & less hissy than flat white noise)
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 3, sr);
      const data = buf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 1.45));
      }
      this.noiseBuffer = buf;

      // Modulated storm rain loop (muffled indoors, crisp outdoors)
      const rain = this.ctx.createBufferSource();
      rain.buffer = buf;
      rain.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 680;
      rainFilter.Q.value = 0.72;
      rain.connect(rainFilter);
      rainFilter.connect(this.ambientGain);

      // Slow organic storm gust LFO modulating rain sheen so it never sounds like static noise
      const rainLfo = this.ctx.createOscillator();
      rainLfo.type = 'sine';
      rainLfo.frequency.value = 0.11;
      const rainLfoGain = this.ctx.createGain();
      rainLfoGain.gain.value = 180;
      rainLfo.connect(rainLfoGain);
      rainLfoGain.connect(rainFilter.frequency);
      rainLfo.start();
      rain.start();
      this.rainNoiseNode = rain;
      this.rainFilter = rainFilter;
      this.rainLfo = rainLfo;

      // Howling night wind resonance (sweeps gently between 210–380 Hz)
      const wind = this.ctx.createBufferSource();
      wind.buffer = buf;
      wind.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 250;
      windFilter.Q.value = 3.6;
      wind.connect(windFilter);
      windFilter.connect(this.windGain);
      wind.start(0, 0.9);
      this.windNoiseNode = wind;
      this.windFilter = windFilter;

      // Haunted mansion ambient bed (dark minor second low drone)
      const md1 = this.ctx.createOscillator();
      md1.type = 'triangle';
      md1.frequency.value = 41.2; // E1
      const md2 = this.ctx.createOscillator();
      md2.type = 'sine';
      md2.frequency.value = 61.74; // B1 dark fifth
      const mdFilter = this.ctx.createBiquadFilter();
      mdFilter.type = 'lowpass';
      mdFilter.frequency.value = 145;
      md1.connect(mdFilter);
      md2.connect(mdFilter);
      mdFilter.connect(this.mansionDroneGain);
      md1.start();
      md2.start();
      this.mansionDroneOsc1 = md1;
      this.mansionDroneOsc2 = md2;

      // Tense low horror chase drone (dissonant tritone)
      const osc1 = this.ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 55;
      const osc2 = this.ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 77.78; // D#2 tritone
      const chaseFilter = this.ctx.createBiquadFilter();
      chaseFilter.type = 'lowpass';
      chaseFilter.frequency.value = 270;
      osc1.connect(chaseFilter);
      osc2.connect(chaseFilter);
      chaseFilter.connect(this.chaseGain);
      osc1.start();
      osc2.start();
      this.chaseOsc1 = osc1;
      this.chaseOsc2 = osc2;

      // High dissonant bowed horror string swell during active pursuit
      const strOsc = this.ctx.createOscillator();
      strOsc.type = 'sawtooth';
      strOsc.frequency.value = 311.13; // D#4 screech cluster
      const strFilter = this.ctx.createBiquadFilter();
      strFilter.type = 'bandpass';
      strFilter.frequency.value = 820;
      strFilter.Q.value = 4.2;
      strOsc.connect(strFilter);
      strFilter.connect(this.chaseStringGain);
      strOsc.start();
      this.chaseStringOsc = strOsc;

      // Eerie metallic Keeper proximity presence hum (audible within ~20m so player knows he's near)
      const kpOsc = this.ctx.createOscillator();
      kpOsc.type = 'sawtooth';
      kpOsc.frequency.value = 69.3; // C#2 ominous rumble
      const kpFilter = this.ctx.createBiquadFilter();
      kpFilter.type = 'bandpass';
      kpFilter.frequency.value = 175;
      kpFilter.Q.value = 3.2;
      kpOsc.connect(kpFilter);
      kpFilter.connect(this.keeperPresenceGain);
      kpOsc.start();
      this.keeperPresenceOsc = kpOsc;

      // Subtle 60Hz mansion electrical sconce hum once breaker power is restored
      const pOsc = this.ctx.createOscillator();
      pOsc.type = 'sine';
      pOsc.frequency.value = 60;
      const pFilter = this.ctx.createBiquadFilter();
      pFilter.type = 'lowpass';
      pFilter.frequency.value = 135;
      pOsc.connect(pFilter);
      pFilter.connect(this.powerHumGain);
      pOsc.start();
      this.powerHumOsc = pOsc;

      // Generator rumble loop
      const gOsc = this.ctx.createOscillator();
      gOsc.type = 'sawtooth';
      gOsc.frequency.value = 42;
      const gFilter = this.ctx.createBiquadFilter();
      gFilter.type = 'lowpass';
      gFilter.frequency.value = 125;
      gOsc.connect(gFilter);
      gFilter.connect(this.genGain);
      gOsc.start();
      this.genOsc = gOsc;

      this.initialized = true;
      this.applySettings(this.settings);
    } catch {
      // Audio unavailable in restricted browser context
    }
  }

  public applySettings(settings: GameSettings): void {
    this.settings = { ...settings };
    if (settings.muted || settings.masterVolume <= 0.01 || settings.sfxVolume <= 0.01) {
      this.keeperVoice.cancel();
    }
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const master = settings.muted ? 0 : settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(settings.sfxVolume, now, 0.04);
    this.musicGain.gain.setTargetAtTime(settings.musicVolume, now, 0.04);
  }

  public setPaused(paused: boolean): void {
    if (paused) {
      this.keeperVoice.cancel();
    }
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = paused || this.settings.muted ? 0 : this.settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(target, now, 0.06);
  }

  private createSpatialOut(pan: number, lowpassHz?: number): AudioNode {
    if (!this.ctx || !this.sfxGain) {
      throw new Error('AudioContext not ready');
    }
    let tail: AudioNode = this.sfxGain;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      panner.connect(tail);
      tail = panner;
    }
    if (lowpassHz && lowpassHz < 4500) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpassHz;
      lp.connect(tail);
      tail = lp;
    }
    return tail;
  }

  /**
   * True 3D HRTF directional output node with floor/wall occlusion lowpass
   * and optional hallway slapback echo. Falls back cleanly to stereo panner
   * when PannerNode is unavailable (e.g. unit test mocks).
   */
  private createSpatial3DOut(
    spatial: SpatialAudioParams,
    echoSend = 0,
    echoDelaySec = 0.14
  ): AudioNode {
    if (!this.ctx || !this.sfxGain) {
      throw new Error('AudioContext not ready');
    }

    let tail: AudioNode = this.sfxGain;
    const hasCoords =
      typeof spatial.localX === 'number' &&
      typeof spatial.localY === 'number' &&
      typeof spatial.localZ === 'number';

    if (hasCoords && typeof this.ctx.createPanner === 'function') {
      try {
        const panner = this.ctx.createPanner();
        panner.panningModel = 'HRTF';
        // Keep distanceModel rolloff flat so spatial.gain owns exact wall/floor attenuation
        panner.distanceModel = 'linear';
        panner.refDistance = 1;
        panner.maxDistance = 1000;
        panner.rolloffFactor = 0;

        const lx = spatial.localX!;
        const ly = spatial.localY!;
        const lz = spatial.localZ!;
        const mag = Math.hypot(lx, ly, lz);
        const nx = mag > 0.05 ? (lx / mag) * 1.5 : 0;
        const ny = mag > 0.05 ? (ly / mag) * 1.5 : 0;
        const nz = mag > 0.05 ? (lz / mag) * 1.5 : -1.5;

        if ('positionX' in panner && panner.positionX && typeof panner.positionX.setValueAtTime === 'function') {
          const now = this.ctx.currentTime;
          panner.positionX.setValueAtTime(nx, now);
          panner.positionY.setValueAtTime(ny, now);
          panner.positionZ.setValueAtTime(nz, now);
        } else if (typeof panner.setPosition === 'function') {
          panner.setPosition(nx, ny, nz);
        }
        panner.connect(tail);
        tail = panner;
      } catch {
        tail = this.createSpatialOut(spatial.pan);
      }
    } else if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, spatial.pan));
      panner.connect(tail);
      tail = panner;
    }

    const dryBus = this.ctx.createGain();
    dryBus.gain.value = 1;
    let entry: AudioNode = dryBus;

    if (spatial.lowpassHz && spatial.lowpassHz < 4500) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = Math.max(220, spatial.lowpassHz);
      lp.Q.value = 0.7;
      lp.connect(tail);
      dryBus.connect(lp);
      tail = lp;
    } else {
      dryBus.connect(tail);
    }

    if (echoSend > 0.02 && typeof this.ctx.createDelay === 'function') {
      try {
        const delay = this.ctx.createDelay(0.5);
        delay.delayTime.value = Math.max(0.06, Math.min(0.32, echoDelaySec));
        const echoLp = this.ctx.createBiquadFilter();
        echoLp.type = 'lowpass';
        echoLp.frequency.value = spatial.sameFloor ? 1050 : 540;
        const echoGain = this.ctx.createGain();
        echoGain.gain.value = Math.min(0.45, echoSend * (spatial.occluded ? 0.65 : 1));
        entry.connect(delay);
        delay.connect(echoLp);
        echoLp.connect(echoGain);
        echoGain.connect(tail);
      } catch {
        // Ignore optional reflection tap failure
      }
    }

    return entry;
  }

  public updateMenuAtmosphere(dt: number): void {
    if (!this.ctx || !this.initialized) return;
    const now = this.ctx.currentTime;
    if (this.ambientGain) this.ambientGain.gain.setTargetAtTime(0.16, now, 0.35);
    if (this.rainFilter) this.rainFilter.frequency.setTargetAtTime(860 + Math.sin(now * 0.27) * 180, now, 0.3);
    if (this.windGain) this.windGain.gain.setTargetAtTime(0.12 + Math.sin(now * 0.19) * 0.04, now, 0.35);
    if (this.windFilter) this.windFilter.frequency.setTargetAtTime(280 + Math.sin(now * 0.33) * 90, now, 0.3);
    if (this.mansionDroneGain) this.mansionDroneGain.gain.setTargetAtTime(0.09, now, 0.4);
    if (this.chaseGain) this.chaseGain.gain.setTargetAtTime(0, now, 0.3);
    if (this.chaseStringGain) this.chaseStringGain.gain.setTargetAtTime(0, now, 0.3);
    if (this.keeperPresenceGain) this.keeperPresenceGain.gain.setTargetAtTime(0, now, 0.3);

    this.windDraftTimer -= dt;
    if (this.windDraftTimer <= 0) {
      this.windDraftTimer = 7 + Math.random() * 7;
      this.playWindDraft(true, (Math.random() - 0.5) * 1.4);
    }
  }

  public updateAtmosphere(
    dt: number,
    keeperDist: number,
    isChasing: boolean,
    isHiding: boolean,
    generatorRunning: boolean,
    isOutdoor: boolean,
    keeperSpatial?: SpatialAudioParams,
    isBasement = false,
    floor: FloorId = isOutdoor ? 'outdoor' : isBasement ? 'basement' : 'ground',
    powerRestored = false,
    lowStamina = false
  ): void {
    if (!this.ctx || !this.initialized) return;
    const now = this.ctx.currentTime;

    // Rain / wind dynamically muffled indoors and crisp outdoors (never static rain everywhere)
    if (this.ambientGain && this.rainFilter) {
      const targetRain = isOutdoor ? 0.18 : floor === 'attic' ? 0.09 : isBasement ? 0.018 : 0.042;
      const targetFreq = isOutdoor ? 960 : floor === 'attic' ? 540 : isBasement ? 240 : 380;
      this.ambientGain.gain.setTargetAtTime(targetRain, now, 0.4);
      this.rainFilter.frequency.setTargetAtTime(targetFreq, now, 0.35);
    }

    if (this.windGain && this.windFilter) {
      const gust = 0.5 + 0.5 * Math.sin(now * 0.24);
      const targetWind = isOutdoor ? 0.12 + gust * 0.06 : floor === 'attic' ? 0.08 + gust * 0.04 : isBasement ? 0.015 : 0.032;
      this.windGain.gain.setTargetAtTime(targetWind, now, 0.45);
      this.windFilter.frequency.setTargetAtTime(210 + gust * 145, now, 0.4);
    }

    if (this.mansionDroneGain && this.mansionDroneOsc1) {
      const targetDrone = isHiding ? 0.11 : isBasement ? 0.1 : 0.075;
      this.mansionDroneGain.gain.setTargetAtTime(targetDrone, now, 0.45);
      this.mansionDroneOsc1.frequency.setTargetAtTime(isBasement ? 36.71 : 41.2, now, 0.5);
    }

    if (this.powerHumGain) {
      this.powerHumGain.gain.setTargetAtTime(powerRestored && !isOutdoor ? 0.022 : 0, now, 0.4);
    }

    // Sub-bass proximity drone + bowed dissonance swell when Keeper stalks near or chases
    const proximityTension = Math.max(0, 1 - keeperDist / 20) * 0.22;
    if (this.chaseGain) {
      const targetChase = isChasing ? 0.36 : proximityTension;
      this.chaseGain.gain.setTargetAtTime(targetChase, now, 0.22);
    }
    if (this.chaseStringGain && this.chaseStringOsc) {
      const targetStr = isChasing ? 0.12 : Math.max(0, 1 - keeperDist / 13) * 0.05;
      this.chaseStringGain.gain.setTargetAtTime(targetStr, now, 0.26);
      this.chaseStringOsc.frequency.setTargetAtTime(
        isChasing ? 311.13 + Math.sin(now * 2.4) * 14 : 293.66,
        now,
        0.18
      );
    }

    // Audible Keeper sinister presence hum as he approaches within 21m
    if (this.keeperPresenceGain && this.keeperPresenceOsc) {
      const presenceNorm = Math.max(0, 1 - keeperDist / 21);
      const floorScale = keeperSpatial?.sameFloor === false ? 0.58 : 1.0;
      const targetPresence = Math.pow(presenceNorm, 1.4) * floorScale * (isChasing ? 0.14 : 0.085);
      this.keeperPresenceGain.gain.setTargetAtTime(targetPresence, now, 0.2);
      this.keeperPresenceOsc.frequency.setTargetAtTime(
        (isChasing ? 77.78 : 69.3) + Math.sin(now * 1.9) * 3.5,
        now,
        0.15
      );
    }

    // Generator hum when repaired (stronger in basement)
    if (this.genGain) {
      this.genGain.gain.setTargetAtTime(generatorRunning ? (isBasement ? 0.17 : 0.065) : 0, now, 0.4);
    }

    // Heartbeat pulse when Keeper is near or while hiding
    const danger = isChasing ? 1 : Math.max(0, 1 - keeperDist / 16.5);
    if (danger > 0.12 || isHiding) {
      const beatInterval = Math.max(0.32, 1.08 - danger * 0.72);
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = beatInterval;
        this.playHeartbeat(0.16 + danger * 0.42);
      }
    }

    // Directional Keeper raspy breathing / wheezing when approaching within 19m (even louder while hiding!)
    if (keeperSpatial && keeperSpatial.gain > 0.02 && keeperDist < 19.5) {
      this.keeperBreathTimer -= dt;
      if (this.keeperBreathTimer <= 0) {
        const pace = isChasing ? 0.85 : keeperDist < 10 ? 1.45 + Math.random() * 0.55 : 2.1 + Math.random() * 0.9;
        this.keeperBreathTimer = pace;
        this.playKeeperRaspyBreath(keeperSpatial, isChasing, isHiding);
      }
    }

    // Player fatigue panting when stamina drops low after sprinting
    if (lowStamina && !isHiding) {
      this.exhaustionBreathTimer -= dt;
      if (this.exhaustionBreathTimer <= 0) {
        this.exhaustionBreathTimer = 1.05;
        this.playPlayerExhale(0.085);
      }
    } else {
      this.exhaustionBreathTimer = 0.2;
    }

    // Floor-specific horror ambiance: Grandfather clock ticks in main house, drips/pipes in basement, drafts everywhere
    if (!isOutdoor && !isBasement && (floor === 'ground' || floor === 'upper') && !isChasing) {
      this.clockTickTimer -= dt;
      if (this.clockTickTimer <= 0) {
        this.clockTickTimer = 1.15;
        this.clockTickPhase = !this.clockTickPhase;
        this.playGrandfatherClockTick(this.clockTickPhase, floor === 'ground' ? 0.048 : 0.026);
      }
    }

    if (isBasement) {
      this.dripAudioTimer -= dt;
      if (this.dripAudioTimer <= 0) {
        this.dripAudioTimer = 1.3 + Math.random() * 2.2;
        this.playWaterDrip((Math.random() - 0.5) * 1.4);
      }
    }

    // Occasional directional wood floor creaks & hollow hallway wind drafts
    this.ambientCreakTimer -= dt;
    if (this.ambientCreakTimer <= 0) {
      this.ambientCreakTimer = 6.5 + Math.random() * 9.5;
      if (!isOutdoor) {
        this.playFloorCreak(0.11 + Math.random() * 0.06, (Math.random() - 0.5) * 1.6);
      }
    }

    this.windDraftTimer -= dt;
    if (this.windDraftTimer <= 0) {
      this.windDraftTimer = 8.5 + Math.random() * 10.5;
      this.playWindDraft(isOutdoor || floor === 'attic', (Math.random() - 0.5) * 1.5);
    }
  }

  public playThunderClap(isOutdoor: boolean, pan = 0): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(pan, isOutdoor ? 1400 : 480);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isOutdoor ? 460 : 220, now);
    filter.frequency.exponentialRampToValueAtTime(48, now + 3.0);

    const g = this.ctx.createGain();
    const peak = isOutdoor ? 0.45 : 0.24;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.07);
    g.gain.exponentialRampToValueAtTime(peak * 0.42, now + 0.72);
    g.gain.exponentialRampToValueAtTime(0.001, now + 3.2);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + 3.3);
  }

  public playWaterDrip(pan = 0): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(pan, 3400);
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const base = 740 + Math.random() * 340;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.52, now + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.068, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  private playGrandfatherClockTick(isTick: boolean, volume: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(0.28, 1200);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const startHz = isTick ? 620 : 510;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.028);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.042);
  }

  private playWindDraft(exposed: boolean, pan = 0): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(pan, exposed ? 1400 : 760);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const peakHz = exposed ? 460 + Math.random() * 140 : 280 + Math.random() * 90;
    bp.frequency.setValueAtTime(peakHz * 0.65, now);
    bp.frequency.linearRampToValueAtTime(peakHz, now + 0.9);
    bp.frequency.linearRampToValueAtTime(peakHz * 0.55, now + 2.2);
    bp.Q.value = 5.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(exposed ? 0.095 : 0.055, now + 0.8);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.3);

    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(now, Math.random() * 1.1, 2.35);
  }

  private playPlayerExhale(volume: number): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now);
    bp.frequency.linearRampToValueAtTime(320, now + 0.32);
    bp.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(volume, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 0.6, 0.36);
  }

  private playKeeperRaspyBreath(
    spatial: SpatialAudioParams,
    isChasing: boolean,
    isPlayerHiding = false
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const mult = isChasing ? 0.34 : isPlayerHiding ? 0.3 : 0.24;
    const vol = Math.min(0.32, spatial.gain * mult);
    if (vol < 0.01) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(spatial.pan, spatial.lowpassHz);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isChasing ? 480 : 340, now);
    filter.frequency.linearRampToValueAtTime(isChasing ? 240 : 185, now + 0.58);
    filter.Q.value = 3.4;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.64);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(now, Math.random() * 0.8, 0.68);

    // Subtle vocal chest rattle under closer raspy breaths so Keeper clearly stands out from wind
    if (spatial.gain > 0.18) {
      const throat = this.ctx.createOscillator();
      throat.type = 'sawtooth';
      throat.frequency.setValueAtTime(isChasing ? 105 : 88, now);
      throat.frequency.linearRampToValueAtTime(72, now + 0.42);
      const tf = this.ctx.createBiquadFilter();
      tf.type = 'bandpass';
      tf.frequency.value = 240;
      tf.Q.value = 4.2;
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(0.001, now);
      tg.gain.linearRampToValueAtTime(vol * 0.42, now + 0.09);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
      throat.connect(tf);
      tf.connect(tg);
      tg.connect(out);
      throat.start(now);
      throat.stop(now + 0.46);
    }
  }

  public playKeeperUnpredictableCue(
    kind: KeeperAudioCueKind,
    spatial: SpatialAudioParams
  ): void {
    if (!this.ctx || !this.sfxGain || !this.initialized) return;
    if (spatial.gain < 0.012) return;

    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(spatial.pan, spatial.lowpassHz);
    const baseVol = Math.min(0.4, spatial.gain * 0.42);

    switch (kind) {
      case 'lantern_creak': {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        const startHz = 560 + Math.random() * 140;
        osc.frequency.setValueAtTime(startHz, now);
        osc.frequency.linearRampToValueAtTime(startHz * 1.32, now + 0.14);
        osc.frequency.linearRampToValueAtTime(startHz * 0.82, now + 0.34);

        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1120;
        bp.Q.value = 6.2;

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(baseVol * 0.58, now + 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

        osc.connect(bp);
        bp.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.38);
        break;
      }

      case 'raspy_mutter': {
        // Broken elderly vocal-cord croak with 29Hz glottal flutter + wispy exhale
        const wobble = this.ctx.createOscillator();
        wobble.type = 'sine';
        wobble.frequency.value = 28.5;
        const wobbleDepth = this.ctx.createGain();
        wobbleDepth.gain.value = 14;
        wobble.connect(wobbleDepth);
        wobble.start(now);
        wobble.stop(now + 0.56);

        for (let i = 0; i < 2; i++) {
          const offset = i * 0.24;
          const vOsc = this.ctx.createOscillator();
          vOsc.type = 'sawtooth';
          const pitch = (i === 0 ? 86 : 74) + Math.random() * 12;
          vOsc.frequency.setValueAtTime(pitch, now + offset);
          vOsc.frequency.linearRampToValueAtTime(pitch * 0.76, now + offset + 0.21);
          wobbleDepth.connect(vOsc.frequency);

          const formant = this.ctx.createBiquadFilter();
          formant.type = 'bandpass';
          formant.frequency.setValueAtTime(i === 0 ? 390 : 300, now + offset);
          formant.frequency.linearRampToValueAtTime(210, now + offset + 0.2);
          formant.Q.value = 4.6;

          const vg = this.ctx.createGain();
          vg.gain.setValueAtTime(0.001, now + offset);
          vg.gain.linearRampToValueAtTime(baseVol * 0.72, now + offset + 0.045);
          vg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.23);

          vOsc.connect(formant);
          formant.connect(vg);
          vg.connect(out);
          vOsc.start(now + offset);
          vOsc.stop(now + offset + 0.25);
        }

        if (this.noiseBuffer) {
          const wh = this.ctx.createBufferSource();
          wh.buffer = this.noiseBuffer;
          const wf = this.ctx.createBiquadFilter();
          wf.type = 'bandpass';
          wf.frequency.value = 1850;
          wf.Q.value = 2.4;
          const wg = this.ctx.createGain();
          wg.gain.setValueAtTime(0.001, now);
          wg.gain.linearRampToValueAtTime(baseVol * 0.34, now + 0.08);
          wg.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
          wh.connect(wf);
          wf.connect(wg);
          wg.connect(out);
          wh.start(now, Math.random() * 0.6, 0.54);
        }
        break;
      }

      case 'taunt_mutter': {
        // Eerie Granny/Grandpa sniffing + trembling 3-syllable whispered cackle/throat rasp
        if (this.noiseBuffer) {
          for (let s = 0; s < 2; s++) {
            const off = s * 0.17;
            const sn = this.ctx.createBufferSource();
            sn.buffer = this.noiseBuffer;
            const sf = this.ctx.createBiquadFilter();
            sf.type = 'bandpass';
            sf.frequency.value = 1080 + s * 240;
            sf.Q.value = 4.2;
            const sg = this.ctx.createGain();
            sg.gain.setValueAtTime(0.001, now + off);
            sg.gain.linearRampToValueAtTime(baseVol * 0.58, now + off + 0.03);
            sg.gain.exponentialRampToValueAtTime(0.001, now + off + 0.14);
            sn.connect(sf);
            sf.connect(sg);
            sg.connect(out);
            sn.start(now + off, Math.random() * 0.5, 0.16);
          }
        }
        const raspLfo = this.ctx.createOscillator();
        raspLfo.type = 'sine';
        raspLfo.frequency.value = 31;
        const raspDepth = this.ctx.createGain();
        raspDepth.gain.value = 18;
        raspLfo.connect(raspDepth);
        raspLfo.start(now + 0.34);
        raspLfo.stop(now + 1.15);

        [0.36, 0.59, 0.84].forEach((offset, idx) => {
          if (!this.ctx) return;
          const vOsc = this.ctx.createOscillator();
          vOsc.type = 'sawtooth';
          const p = idx === 1 ? 102 : idx === 2 ? 78 : 88;
          vOsc.frequency.setValueAtTime(p, now + offset);
          vOsc.frequency.linearRampToValueAtTime(p * 0.72, now + offset + 0.21);
          raspDepth.connect(vOsc.frequency);

          const formant = this.ctx.createBiquadFilter();
          formant.type = 'bandpass';
          formant.frequency.setValueAtTime(420 - idx * 55, now + offset);
          formant.Q.value = 4.8;

          const vg = this.ctx.createGain();
          vg.gain.setValueAtTime(0.001, now + offset);
          vg.gain.linearRampToValueAtTime(baseVol * 0.76, now + offset + 0.035);
          vg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.22);

          vOsc.connect(formant);
          formant.connect(vg);
          vg.connect(out);
          vOsc.start(now + offset);
          vOsc.stop(now + offset + 0.24);
        });
        break;
      }

      case 'frustrated_snarl': {
        this.playKeeperFrustratedSound(spatial, false);
        break;
      }

      case 'keyring_jangle': {
        const hits = 3 + Math.floor(Math.random() * 2);
        for (let i = 0; i < hits; i++) {
          const offset = i * (0.045 + Math.random() * 0.035);
          const osc = this.ctx.createOscillator();
          osc.type = 'triangle';
          const freq = 1950 + Math.random() * 1150;
          osc.frequency.setValueAtTime(freq, now + offset);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.74, now + offset + 0.075);

          const kg = this.ctx.createGain();
          kg.gain.setValueAtTime(baseVol * (0.38 - i * 0.05), now + offset);
          kg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.08);

          osc.connect(kg);
          kg.connect(out);
          osc.start(now + offset);
          osc.stop(now + offset + 0.09);
        }
        break;
      }

      case 'heavy_exhale': {
        if (!this.noiseBuffer) break;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;

        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(420, now);
        bp.frequency.linearRampToValueAtTime(185, now + 0.58);
        bp.Q.value = 2.6;

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(baseVol * 0.88, now + 0.09);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

        src.connect(bp);
        bp.connect(g);
        g.connect(out);
        src.start(now, Math.random() * 0.8, 0.64);
        break;
      }

      case 'knife_scrape': {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(980 + Math.random() * 180, now);
        osc.frequency.exponentialRampToValueAtTime(2280, now + 0.24);

        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1400, now);
        bp.frequency.linearRampToValueAtTime(2600, now + 0.24);
        bp.Q.value = 7.5;

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(baseVol * 0.54, now + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

        osc.connect(bp);
        bp.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.28);
        break;
      }

      case 'distant_thud': {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(92, now);
        osc.frequency.exponentialRampToValueAtTime(28, now + 0.22);

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(baseVol * 0.92, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

        osc.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.26);
        break;
      }
    }
  }

  /**
   * Unmistakable frustrated snarl + angry iron slam + defeated exhale emitted
   * when The Keeper fails to find a hidden player after searching or opening an empty spot.
   */
  public playKeeperFrustratedSound(
    spatial: SpatialAudioParams,
    playerIsHidden = false
  ): void {
    if (!this.ctx || !this.sfxGain || !this.initialized) return;
    if (spatial.gain < 0.015) return;

    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(spatial.pan, spatial.lowpassHz);
    const vol = Math.min(0.46, Math.max(0.09, spatial.gain * (playerIsHidden ? 0.52 : 0.4)));

    // 1. Guttural irritated growl sweeping downward
    const growl = this.ctx.createOscillator();
    growl.type = 'sawtooth';
    growl.frequency.setValueAtTime(124, now);
    growl.frequency.linearRampToValueAtTime(96, now + 0.22);
    growl.frequency.exponentialRampToValueAtTime(58, now + 0.62);

    const gf = this.ctx.createBiquadFilter();
    gf.type = 'bandpass';
    gf.frequency.setValueAtTime(380, now);
    gf.frequency.linearRampToValueAtTime(210, now + 0.6);
    gf.Q.value = 3.5;

    const gg = this.ctx.createGain();
    gg.gain.setValueAtTime(0.001, now);
    gg.gain.linearRampToValueAtTime(vol * 0.85, now + 0.06);
    gg.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

    growl.connect(gf);
    gf.connect(gg);
    gg.connect(out);
    growl.start(now);
    growl.stop(now + 0.67);

    // 2. Angry metallic lantern/blade thud against wardrobe or wall
    const slam = this.ctx.createOscillator();
    slam.type = 'triangle';
    slam.frequency.setValueAtTime(180, now + 0.16);
    slam.frequency.exponentialRampToValueAtTime(42, now + 0.34);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(vol * 0.65, now + 0.16);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    slam.connect(sg);
    sg.connect(out);
    slam.start(now + 0.16);
    slam.stop(now + 0.38);

    // 3. Long baffled exhale sigh as he turns away
    if (this.noiseBuffer) {
      const sigh = this.ctx.createBufferSource();
      sigh.buffer = this.noiseBuffer;
      const sf = this.ctx.createBiquadFilter();
      sf.type = 'bandpass';
      sf.frequency.setValueAtTime(520, now + 0.32);
      sf.frequency.linearRampToValueAtTime(190, now + 0.98);
      sf.Q.value = 2.5;
      const shg = this.ctx.createGain();
      shg.gain.setValueAtTime(0.001, now + 0.32);
      shg.gain.linearRampToValueAtTime(vol * 0.62, now + 0.44);
      shg.gain.exponentialRampToValueAtTime(0.001, now + 1.02);
      sigh.connect(sf);
      sf.connect(shg);
      shg.connect(out);
      sigh.start(now + 0.32, Math.random() * 0.7, 0.72);
    }
  }

  /**
   * Speaks a creepy Granny/Grandpa style Keeper voice line via Web Speech API
   * layered with a 3D spatialized broken-chord glottal formant rasp, breathy whispers,
   * and haunted wooden hallway slapback echo.
   */
  public playKeeperVoice(
    category: KeeperVoiceCategory,
    spatial: SpatialAudioParams,
    options?: KeeperSpeechOptions
  ): boolean {
    const res = this.keeperVoice.speak(category, spatial, this.settings, undefined, options);
    if (!res.spoken || !res.text) return false;

    if (this.ctx && this.sfxGain && this.initialized && spatial.gain >= 0.02) {
      const now = this.ctx.currentTime;
      // Gently silence any previous overlapping vocal synth bed when interrupted
      if (this.activeVocalBus) {
        try {
          this.activeVocalBus.gain.cancelScheduledValues(now);
          this.activeVocalBus.gain.setTargetAtTime(0.0001, now, 0.035);
        } catch {
          // Ignore teardown on completed nodes
        }
        this.activeVocalBus = null;
      }

      const out = this.createSpatialOut(spatial.pan, spatial.lowpassHz);
      const vocalBus = this.ctx.createGain();
      const baseVol = Math.min(0.42, Math.max(0.08, spatial.gain * 0.34));
      vocalBus.gain.value = 1;
      vocalBus.connect(out);
      this.activeVocalBus = vocalBus;

      // Optional haunted hallway slapback echo (feature-checked for MockAudioContext test compatibility)
      if (typeof this.ctx.createDelay === 'function') {
        try {
          const delay = this.ctx.createDelay(0.5);
          delay.delayTime.value = 0.165;
          const echoLp = this.ctx.createBiquadFilter();
          echoLp.type = 'lowpass';
          echoLp.frequency.value = 880;
          const echoGain = this.ctx.createGain();
          echoGain.gain.value = 0.28;
          vocalBus.connect(delay);
          delay.connect(echoLp);
          echoLp.connect(echoGain);
          echoGain.connect(out);
        } catch {
          // Fallback to dry spatial path if delay node is restricted
        }
      }

      const bursts = buildCreepySpeechCadence(category, res.text, res.rate ?? 0.72);
      const lastBurst = bursts[bursts.length - 1];
      const totalDur = lastBurst ? lastBurst.startSec + lastBurst.durationSec + 0.18 : 1.5;

      // Aged vocal-cord glottal crackle LFO (29Hz tremor + 5.2Hz elder warble)
      const croneLfo = this.ctx.createOscillator();
      croneLfo.type = 'sine';
      croneLfo.frequency.value = category === 'taunt_hidden' || category === 'prowl' ? 27.5 : 31.5;
      const croneDepth = this.ctx.createGain();
      croneDepth.gain.value = 15;
      croneLfo.connect(croneDepth);
      croneLfo.start(now);
      croneLfo.stop(now + totalDur + 0.08);

      // Dual formant filters modeling sunken human throat resonance
      const formant1 = this.ctx.createBiquadFilter();
      formant1.type = 'bandpass';
      formant1.frequency.setValueAtTime(bursts[0]?.formant1Hz ?? 360, now);
      formant1.Q.value = 4.4;

      const formant2 = this.ctx.createBiquadFilter();
      formant2.type = 'bandpass';
      formant2.frequency.setValueAtTime(bursts[0]?.formant2Hz ?? 1160, now);
      formant2.Q.value = 5.2;

      const raspGain = this.ctx.createGain();
      raspGain.gain.setValueAtTime(0.0001, now);
      formant1.connect(raspGain);
      formant2.connect(raspGain);
      raspGain.connect(vocalBus);

      // Glottal carrier pair (dark growling fundamental + slightly detuned ghost overtone)
      const voiceMain = this.ctx.createOscillator();
      voiceMain.type = 'sawtooth';
      voiceMain.frequency.setValueAtTime(bursts[0]?.f0Hz ?? 78, now);
      croneDepth.connect(voiceMain.frequency);
      voiceMain.connect(formant1);

      const voiceThin = this.ctx.createOscillator();
      voiceThin.type = 'triangle';
      voiceThin.frequency.setValueAtTime((bursts[0]?.f0Hz ?? 78) * 1.49, now);
      croneDepth.connect(voiceThin.frequency);
      voiceThin.connect(formant2);

      // Breathy elder whisper noise layer pulsing word by word
      const whisperFilter = this.ctx.createBiquadFilter();
      whisperFilter.type = 'bandpass';
      whisperFilter.frequency.setValueAtTime(1950, now);
      whisperFilter.Q.value = 2.6;
      const whisperGain = this.ctx.createGain();
      whisperGain.gain.setValueAtTime(0.0001, now);
      whisperFilter.connect(whisperGain);
      whisperGain.connect(vocalBus);

      if (this.noiseBuffer) {
        const whisperSrc = this.ctx.createBufferSource();
        whisperSrc.buffer = this.noiseBuffer;
        whisperSrc.loop = true;
        whisperSrc.connect(whisperFilter);
        whisperSrc.start(now, Math.random() * 0.8);
        whisperSrc.stop(now + totalDur + 0.08);
      }

      for (const b of bursts) {
        const t0 = now + b.startSec;
        const tMid = t0 + b.durationSec * 0.45;
        const tEnd = t0 + b.durationSec;

        voiceMain.frequency.setTargetAtTime(b.f0Hz, t0, 0.025);
        voiceMain.frequency.setTargetAtTime(Math.max(48, b.f0Hz * 0.82), tMid, 0.06);
        voiceThin.frequency.setTargetAtTime(b.f0Hz * 1.49, t0, 0.025);

        formant1.frequency.setTargetAtTime(b.formant1Hz, t0, 0.03);
        formant2.frequency.setTargetAtTime(b.formant2Hz, t0, 0.03);
        whisperFilter.frequency.setTargetAtTime(1600 + (b.formant2Hz % 700), t0, 0.03);

        raspGain.gain.setValueAtTime(0.0001, t0);
        raspGain.gain.linearRampToValueAtTime(baseVol * b.raspGain * 0.62, t0 + 0.035);
        raspGain.gain.exponentialRampToValueAtTime(0.0008, tEnd);

        whisperGain.gain.setValueAtTime(0.0001, t0);
        whisperGain.gain.linearRampToValueAtTime(baseVol * b.whisperGain * 0.56, t0 + 0.025);
        whisperGain.gain.exponentialRampToValueAtTime(0.0008, tEnd);
      }

      voiceMain.start(now);
      voiceMain.stop(now + totalDur + 0.08);
      voiceThin.start(now);
      voiceThin.stop(now + totalDur + 0.08);
    }

    return true;
  }

  public stopKeeperVoice(): void {
    this.keeperVoice.cancel();
    if (this.ctx && this.activeVocalBus) {
      try {
        const now = this.ctx.currentTime;
        this.activeVocalBus.gain.cancelScheduledValues(now);
        this.activeVocalBus.gain.setTargetAtTime(0.0001, now, 0.025);
      } catch {
        // Ignore teardown
      }
      this.activeVocalBus = null;
    }
  }

  public playFootstep(
    sprinting: boolean,
    crouching: boolean,
    outdoorOrFloor: boolean | FloorId
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const floor: FloorId =
      typeof outdoorOrFloor === 'boolean' ? (outdoorOrFloor ? 'outdoor' : 'ground') : outdoorOrFloor;
    const outdoor = floor === 'outdoor';
    const basement = floor === 'basement';
    const pitchJitter = 0.92 + Math.random() * 0.16;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = outdoor ? 'bandpass' : 'lowpass';
    filter.frequency.value = (outdoor ? 880 : basement ? 410 : 320) * pitchJitter;
    if (outdoor) filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    const vol = crouching ? 0.08 : sprinting ? 0.33 : 0.2;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (basement ? 0.14 : 0.11));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now, Math.random() * 1.2, 0.14);

    // Subtle wooden heel knock indoors or damp slap in basement
    if (!outdoor) {
      const thud = this.ctx.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime((basement ? 115 : 96) * pitchJitter, now);
      thud.frequency.exponentialRampToValueAtTime(34, now + 0.075);
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(vol * 0.45, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      thud.connect(tg);
      tg.connect(this.sfxGain);
      thud.start(now);
      thud.stop(now + 0.085);
    }

    if (!outdoor && !basement && Math.random() < 0.22) {
      this.playFloorCreak(crouching ? 0.05 : 0.12);
    }
  }

  /**
   * Realistic 3D spatialized heavy Keeper footstep with per-surface boot acoustics,
   * left/right limp weight asymmetry, metallic keyring clink, hallway slapback echo,
   * and synchronized creaking floorboards.
   */
  public playKeeperFootstep(
    distanceOrSpatial: number | SpatialAudioParams,
    isChasing = false,
    options?: {
      surface?: FloorSurface;
      floor?: FloorId;
      stepIndex?: number;
      plan?: KeeperStepPlan;
    }
  ): KeeperStepPlan | null {
    if (!this.ctx || !this.sfxGain) return null;
    const spatial: SpatialAudioParams =
      typeof distanceOrSpatial === 'number'
        ? {
            pan: 0,
            gain: Math.pow(Math.max(0, 1 - distanceOrSpatial / 34), 1.32),
            distance: distanceOrSpatial,
            sameFloor: true,
            verticalDelta: 0,
            lowpassHz: 4200,
          }
        : distanceOrSpatial;

    const surface = options?.surface ?? 'wood';
    const floor = options?.floor ?? 'ground';
    const profile = getKeeperSurfaceAcoustics(surface);
    const plan =
      options?.plan ??
      planKeeperFootstep({
        isChasing,
        stepIndex: options?.stepIndex ?? Math.floor(Math.random() * 2),
        surface,
        floor,
        distance: spatial.distance,
        sameFloor: spatial.sameFloor,
        rngValue: Math.random(),
      });

    const vol = Math.min(0.72, spatial.gain * (isChasing ? 0.62 : 0.5) * plan.gainMultiplier);
    if (vol < 0.01) return plan;

    const now = this.ctx.currentTime;
    const out = this.createSpatial3DOut(
      spatial,
      profile.echoSend * (spatial.sameFloor ? 1 : 0.55),
      profile.echoDelaySec
    );

    const isOverhead = !spatial.sameFloor && spatial.verticalDelta > 2.2;
    const isBelow = !spatial.sameFloor && spatial.verticalDelta < -2.2;

    // 1. Heavy iron-shod boot thud (overhead footsteps boom hollowly through timber joists)
    const thudFreq = (isOverhead ? 112 : isBelow ? 66 : profile.thudBaseHz) * plan.pitchMultiplier;
    const thudDur = isOverhead ? 0.29 : profile.thudDecay;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(thudFreq + (Math.random() - 0.5) * 10, now);
    osc.frequency.exponentialRampToValueAtTime(22, now + thudDur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + thudDur + 0.02);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + thudDur + 0.03);

    // Secondary woody sub-body thump for weighty presence on stairs/corridors
    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(thudFreq * 0.65, now);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.14);
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(vol * 0.42, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    subOsc.connect(subGain);
    subGain.connect(out);
    subOsc.start(now);
    subOsc.stop(now + 0.18);

    // 2. Crisp surface heel slap / sole scrape crunch
    if (this.noiseBuffer && spatial.gain > 0.035) {
      const crunch = this.ctx.createBufferSource();
      crunch.buffer = this.noiseBuffer;
      const cf = this.ctx.createBiquadFilter();
      cf.type = 'bandpass';
      cf.frequency.value = isOverhead
        ? 230
        : isBelow
        ? 175
        : profile.heelFilterHz * (0.9 + Math.random() * 0.2);
      cf.Q.value = isOverhead ? 1.6 : profile.heelQ;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(vol * profile.heelMix * (isOverhead ? 0.72 : 1.0), now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + (plan.isHeavyFoot ? 0.14 : 0.1));
      crunch.connect(cf);
      cf.connect(cg);
      cg.connect(out);
      crunch.start(now, Math.random() * 1.1, 0.16);
    }

    // 3. Synchronized antique wooden floorboard creak & nail pop under Keeper's weight
    if (plan.shouldCreak && spatial.gain > 0.03) {
      const creakVol = Math.min(0.46, spatial.gain * profile.creakGain * (isOverhead ? 1.2 : 1.0));
      this.triggerWoodCreakAt(
        out,
        now + plan.creakDelaySec,
        creakVol,
        plan.creakDurationSec,
        plan.creakStartHz,
        plan.creakEndHz,
        spatial.gain > 0.18 && plan.isHeavyFoot
      );
    }

    // 4. Metallic iron keyring & lantern-chain clink synced to Keeper's stride
    if (spatial.sameFloor && spatial.gain > 0.04) {
      const keyOsc = this.ctx.createOscillator();
      keyOsc.type = 'triangle';
      keyOsc.frequency.setValueAtTime(2150 + Math.random() * 560, now + 0.03);
      keyOsc.frequency.exponentialRampToValueAtTime(1580, now + 0.1);
      const kGain = this.ctx.createGain();
      kGain.gain.setValueAtTime(spatial.gain * (isChasing ? 0.12 : 0.085), now + 0.03);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.115);
      keyOsc.connect(kGain);
      kGain.connect(out);
      keyOsc.start(now + 0.03);
      keyOsc.stop(now + 0.125);
    }

    return plan;
  }

  /**
   * Synthesizes a realistic stick-slip antique oak floorboard groan:
   * two detuned resonant grain oscillators + slow pitch-bend wobble + optional nail tick.
   */
  private triggerWoodCreakAt(
    destination: AudioNode,
    startTime: number,
    volume: number,
    durationSec: number,
    startHz: number,
    endHz: number,
    includeNailTick: boolean
  ): void {
    if (!this.ctx) return;
    const dur = Math.max(0.16, durationSec);
    const midTime = startTime + dur * 0.44;
    const endTime = startTime + dur;

    // Two slightly detuned friction oscillators simulate rough timber fibres slipping across nails
    const detunes = [1.0, 1.032];
    for (const ratio of detunes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(startHz * ratio, startTime);
      osc.frequency.linearRampToValueAtTime(((startHz + endHz) * 0.52) * ratio, midTime);
      osc.frequency.exponentialRampToValueAtTime(Math.max(45, endHz * ratio), endTime);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(Math.max(220, startHz * 2.15), startTime);
      bp.frequency.linearRampToValueAtTime(Math.max(220, endHz * 2.45), endTime);
      bp.Q.value = ratio === 1.0 ? 5.6 : 4.2;

      // Subtle stick-slip flutter modulation
      const lfo = this.ctx.createOscillator();
      lfo.type = 'triangle';
      lfo.frequency.value = 14 + Math.random() * 11;
      const lfoDepth = this.ctx.createGain();
      lfoDepth.gain.value = 18;
      lfo.connect(lfoDepth);
      lfoDepth.connect(osc.frequency);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, startTime);
      g.gain.linearRampToValueAtTime(volume * (ratio === 1.0 ? 0.65 : 0.42), startTime + dur * 0.14);
      g.gain.linearRampToValueAtTime(volume * (ratio === 1.0 ? 0.44 : 0.3), midTime);
      g.gain.exponentialRampToValueAtTime(0.0008, endTime);

      osc.connect(bp);
      bp.connect(g);
      g.connect(destination);

      lfo.start(startTime);
      lfo.stop(endTime + 0.02);
      osc.start(startTime);
      osc.stop(endTime + 0.02);
    }

    // Crisp dry wood splinter / iron nail pop right as board settles under heavy load
    if (includeNailTick && this.noiseBuffer) {
      const tick = this.ctx.createBufferSource();
      tick.buffer = this.noiseBuffer;
      const tf = this.ctx.createBiquadFilter();
      tf.type = 'bandpass';
      tf.frequency.value = 1650 + Math.random() * 550;
      tf.Q.value = 4.2;
      const tg = this.ctx.createGain();
      const tickAt = startTime + dur * 0.24;
      tg.gain.setValueAtTime(Math.min(0.24, volume * 0.62), tickAt);
      tg.gain.exponentialRampToValueAtTime(0.001, tickAt + 0.032);
      tick.connect(tf);
      tf.connect(tg);
      tg.connect(destination);
      tick.start(tickAt, Math.random() * 0.8, 0.04);
    }
  }

  public playFloorCreak(volume = 0.18, pan = 0, spatial?: SpatialAudioParams): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const out = spatial
      ? this.createSpatial3DOut(spatial, 0.28, 0.15)
      : this.createSpatialOut(pan, 2600);
    const ascending = Math.random() > 0.45;
    const startHz = ascending ? 108 + Math.random() * 44 : 185 + Math.random() * 68;
    const endHz = ascending ? startHz + 58 + Math.random() * 40 : Math.max(70, startHz - 74 - Math.random() * 34);
    const dur = 0.34 + Math.random() * 0.32;
    this.triggerWoodCreakAt(out, now, volume, dur, startHz, endHz, Math.random() > 0.45);
  }

  public playDoor(opening: boolean, locked = false): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    if (locked) {
      for (let i = 0; i < 2; i++) {
        const osc = this.ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = 220 + i * 55;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.14, now + i * 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.06);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.07);
      }
      return;
    }

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(opening ? 190 : 250, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 320 : 120, now + 0.36);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 460;
    filter.Q.value = 3.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playHidingTransition(entering: boolean, spotType?: HidingSpotDef['type']): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    if (spotType === 'under_bed') {
      // Soft cloth slide + springs groan
      if (this.noiseBuffer) {
        const slide = this.ctx.createBufferSource();
        slide.buffer = this.noiseBuffer;
        const sf = this.ctx.createBiquadFilter();
        sf.type = 'bandpass';
        sf.frequency.setValueAtTime(entering ? 640 : 420, now);
        sf.frequency.linearRampToValueAtTime(entering ? 320 : 580, now + 0.24);
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.14, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        slide.connect(sf);
        sf.connect(sg);
        sg.connect(this.sfxGain);
        slide.start(now, 0.2, 0.28);
      }
      const spring = this.ctx.createOscillator();
      spring.type = 'triangle';
      spring.frequency.setValueAtTime(entering ? 340 : 280, now + 0.05);
      spring.frequency.exponentialRampToValueAtTime(entering ? 240 : 390, now + 0.22);
      const spg = this.ctx.createGain();
      spg.gain.setValueAtTime(0.08, now + 0.05);
      spg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      spring.connect(spg);
      spg.connect(this.sfxGain);
      spring.start(now + 0.05);
      spring.stop(now + 0.25);
      return;
    }

    // Wooden wardrobe / closet / cabinet latch & creak
    this.playDoor(entering, false);
    if (this.noiseBuffer) {
      const cloth = this.ctx.createBufferSource();
      cloth.buffer = this.noiseBuffer;
      const cf = this.ctx.createBiquadFilter();
      cf.type = 'lowpass';
      cf.frequency.value = 950;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.09, now + 0.06);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      cloth.connect(cf);
      cf.connect(cg);
      cg.connect(this.sfxGain);
      cloth.start(now + 0.06, 0.3, 0.24);
    }
  }

  public playPickup(category: PickupSoundCategory = 'equipment'): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    if (category === 'key') {
      // Crisp metallic keyring double-clink
      [2150, 2780].forEach((freq, i) => {
        if (!this.ctx || !this.sfxGain) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.055);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.85, now + i * 0.055 + 0.12);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.16, now + i * 0.055);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.14);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(now + i * 0.055);
        osc.stop(now + i * 0.055 + 0.15);
      });
      return;
    }

    if (category === 'document') {
      // Dry parchment page rustle
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1650, now);
        bp.frequency.linearRampToValueAtTime(2450, now + 0.14);
        bp.Q.value = 1.8;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.18, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.sfxGain);
        src.start(now, 0.15, 0.21);
      }
      return;
    }

    if (category === 'tool') {
      // Heavy forged steel tool clink
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(860, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.17);
      return;
    }

    if (category === 'battery' || category === 'flashlight') {
      // Brass contact snap + warm power-up hum
      const click = this.ctx.createOscillator();
      click.type = 'square';
      click.frequency.setValueAtTime(980, now);
      click.frequency.exponentialRampToValueAtTime(1420, now + 0.06);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      click.connect(g);
      g.connect(this.sfxGain);
      click.start(now);
      click.stop(now + 0.1);
      return;
    }

    if (category === 'medkit') {
      [392, 493.88].forEach((freq, i) => {
        if (!this.ctx || !this.sfxGain) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.15, now + i * 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.25);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.26);
      });
      return;
    }

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.12);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playCheckpointChime(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    // Warm brass lantern strike & sanctuary bell
    [523.25, 659.25].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now + idx * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.55);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.58);
    });
  }

  public playDrop(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playFlashlightClick(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1150, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playPuzzleSolved(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [293.66, 369.99, 440, 587.33].forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, now + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.45);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.46);
    });
  }

  public playAttackScare(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [92, 130.8, 138.6, 277.2].forEach((freq) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 0.82, now + 0.72);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.8);
    });

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.42);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.45, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    sub.connect(sg);
    sg.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.48);

    const ring = this.ctx.createOscillator();
    ring.type = 'sine';
    ring.frequency.value = 3420;
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(0.001, now + 0.14);
    rg.gain.linearRampToValueAtTime(0.032, now + 0.25);
    rg.gain.exponentialRampToValueAtTime(0.0005, now + 1.85);
    ring.connect(rg);
    rg.connect(this.sfxGain);
    ring.start(now + 0.14);
    ring.stop(now + 1.9);
  }

  /**
   * Sudden dark-hallway jumpscare audio burst: dissonant bowed metal screech,
   * chest-punch sub-bass drop, filtered static crack, and eerie tinnitus tail.
   */
  public playHallwayJumpscare(
    variant: 'lunge' | 'corridor_rush' | 'shadow_glance' = 'lunge',
    pan = 0
  ): void {
    if (!this.ctx || !this.sfxGain || !this.initialized) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(Math.max(-0.85, Math.min(0.85, pan)), 4800);

    // 1. Dissonant shrieking violin/brass cluster (tight minor-2nd & tritone clash)
    const freqs =
      variant === 'corridor_rush'
        ? [196, 208, 415, 784, 830]
        : variant === 'shadow_glance'
        ? [155, 165, 311, 622, 1174]
        : [174, 185, 349, 698, 1318];

    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx < 2 ? 'sawtooth' : 'triangle';
      const delay = variant === 'corridor_rush' ? 0.08 : 0;
      osc.frequency.setValueAtTime(f * (idx >= 3 ? 0.88 : 1.0), now + delay);
      osc.frequency.exponentialRampToValueAtTime(f * (idx >= 3 ? 1.18 : 0.72), now + delay + 0.65);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(Math.min(2800, f * 1.45), now + delay);
      bp.Q.value = idx >= 3 ? 3.2 : 1.8;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + delay);
      g.gain.linearRampToValueAtTime(idx < 2 ? 0.2 : 0.16, now + delay + 0.022);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.86);

      osc.connect(bp);
      bp.connect(g);
      g.connect(out);
      osc.start(now + delay);
      osc.stop(now + delay + 0.9);
    });

    // 2. Sudden chest-thump sub-bass impact drop
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(128, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.44);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.5, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(sg);
    sg.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.5);

    // 3. Sharp static/airburst crack (makes the scare feel raw and immediate)
    if (this.noiseBuffer) {
      const burst = this.ctx.createBufferSource();
      burst.buffer = this.noiseBuffer;
      const nf = this.ctx.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.setValueAtTime(1450, now);
      nf.frequency.exponentialRampToValueAtTime(520, now + 0.36);
      nf.Q.value = 1.1;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.32, now + 0.015);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      burst.connect(nf);
      nf.connect(ng);
      ng.connect(out);
      burst.start(now, Math.random() * 0.4, 0.42);
    }

    // 4. Brief post-scare ear ring fading cleanly
    const ring = this.ctx.createOscillator();
    ring.type = 'sine';
    ring.frequency.value = 3150;
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(0.0005, now + 0.08);
    rg.gain.linearRampToValueAtTime(0.024, now + 0.16);
    rg.gain.exponentialRampToValueAtTime(0.0004, now + 1.35);
    ring.connect(rg);
    rg.connect(this.sfxGain);
    ring.start(now + 0.08);
    ring.stop(now + 1.4);
  }

  public playKeeperSpotted(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    // Piercing horror chord + monstrous predator snarl when Keeper locks onto player
    [110, 155.56, 233.08, 311.13].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.14, now + 0.34);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 780;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.035);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.65);
    });
  }

  public playKeeperWindup(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(840, now + 0.22);
    filter.Q.value = 2.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.3, now + 0.16);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0.1, 0.32);
  }

  public playKeeperDoorSound(distanceOrSpatial: number | SpatialAudioParams, locked: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const spatial: SpatialAudioParams =
      typeof distanceOrSpatial === 'number'
        ? {
            pan: 0,
            gain: Math.pow(Math.max(0, 1 - distanceOrSpatial / 34), 1.35),
            distance: distanceOrSpatial,
            sameFloor: true,
            verticalDelta: 0,
            lowpassHz: 4200,
          }
        : distanceOrSpatial;
    const vol = Math.min(0.45, spatial.gain * 0.38);
    if (vol < 0.01) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(spatial.pan, spatial.lowpassHz);

    if (locked) {
      for (let i = 0; i < 3; i++) {
        const osc = this.ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = 185 + i * 42;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(vol, now + i * 0.085);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.085 + 0.06);
        osc.connect(g);
        g.connect(out);
        osc.start(now + i * 0.085);
        osc.stop(now + i * 0.085 + 0.07);
      }
      return;
    }

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.42);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 390;
    filter.Q.value = 3.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(filter);
    filter.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  public playHidingInspectSound(distanceOrSpatial: number | SpatialAudioParams): void {
    if (!this.ctx || !this.sfxGain) return;
    const spatial: SpatialAudioParams =
      typeof distanceOrSpatial === 'number'
        ? {
            pan: 0,
            gain: Math.pow(Math.max(0, 1 - distanceOrSpatial / 24), 1.35),
            distance: distanceOrSpatial,
            sameFloor: true,
            verticalDelta: 0,
            lowpassHz: 4200,
          }
        : distanceOrSpatial;
    const vol = Math.min(0.42, spatial.gain * 0.38);
    if (vol < 0.015) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(spatial.pan, spatial.lowpassHz);

    for (let i = 0; i < 2; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(135 + i * 28, now + i * 0.14);
      osc.frequency.exponentialRampToValueAtTime(64, now + i * 0.14 + 0.11);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, now + i * 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.12);
      osc.connect(g);
      g.connect(out);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.13);
    }
  }

  public playEndingMusic(endingId?: EndingId): void {
    if (!this.ctx || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    if (endingId === 'garage') {
      const eng = this.ctx.createOscillator();
      eng.type = 'sawtooth';
      eng.frequency.setValueAtTime(38, now);
      eng.frequency.exponentialRampToValueAtTime(118, now + 0.65);
      eng.frequency.exponentialRampToValueAtTime(84, now + 1.4);
      eng.frequency.exponentialRampToValueAtTime(145, now + 3.0);
      const ef = this.ctx.createBiquadFilter();
      ef.type = 'lowpass';
      ef.frequency.value = 280;
      const eg = this.ctx.createGain();
      eg.gain.setValueAtTime(0.01, now);
      eg.gain.linearRampToValueAtTime(0.24, now + 0.3);
      eg.gain.exponentialRampToValueAtTime(0.001, now + 3.8);
      eng.connect(ef);
      ef.connect(eg);
      eg.connect(this.sfxGain);
      eng.start(now);
      eng.stop(now + 3.9);
    } else if (endingId === 'main_gate') {
      const gate = this.ctx.createOscillator();
      gate.type = 'sawtooth';
      gate.frequency.setValueAtTime(92, now);
      gate.frequency.linearRampToValueAtTime(138, now + 1.6);
      const gf = this.ctx.createBiquadFilter();
      gf.type = 'bandpass';
      gf.frequency.value = 240;
      gf.Q.value = 4.5;
      const gg = this.ctx.createGain();
      gg.gain.setValueAtTime(0.18, now);
      gg.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
      gate.connect(gf);
      gf.connect(gg);
      gg.connect(this.sfxGain);
      gate.start(now);
      gate.stop(now + 1.9);
    }

    [220, 261.63, 329.63, 392.0, 440.0].forEach((freq, i) => {
      if (!this.ctx || !this.musicGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + i * 0.28);
      g.gain.linearRampToValueAtTime(0.15, now + i * 0.28 + 0.65);
      g.gain.exponentialRampToValueAtTime(0.001, now + 5.0);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now + i * 0.28);
      osc.stop(now + 5.1);
    });
  }

  private playHeartbeat(volume: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [0, 0.16].forEach((offset, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 58 : 48, now + offset);
      osc.frequency.exponentialRampToValueAtTime(26, now + offset + 0.12);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(volume * (idx === 0 ? 1 : 0.72), now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    });
  }

  public dispose(): void {
    this.keeperVoice.cancel();
    try {
      this.rainNoiseNode?.stop();
      this.rainLfo?.stop();
      this.windNoiseNode?.stop();
      this.mansionDroneOsc1?.stop();
      this.mansionDroneOsc2?.stop();
      this.chaseOsc1?.stop();
      this.chaseOsc2?.stop();
      this.chaseStringOsc?.stop();
      this.keeperPresenceOsc?.stop();
      this.powerHumOsc?.stop();
      this.genOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.initialized = false;
  }
}
