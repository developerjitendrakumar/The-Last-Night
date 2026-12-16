import type { EndingId, GameSettings, KeeperAudioCueKind } from '../core/types';
import { isAudioStateResumable } from '../core/browserCompat';
import type { SpatialAudioParams } from '../engine/atmosphere';

export class HorrorSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private chaseGain: GainNode | null = null;
  private chaseStringGain: GainNode | null = null;
  private genGain: GainNode | null = null;
  private rainNoiseNode: AudioBufferSourceNode | null = null;
  private chaseOsc1: OscillatorNode | null = null;
  private chaseOsc2: OscillatorNode | null = null;
  private chaseStringOsc: OscillatorNode | null = null;
  private genOsc: OscillatorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private settings: GameSettings;
  private initialized = false;
  private heartbeatTimer = 0;
  private keeperBreathTimer = 1.8;
  private ambientCreakTimer = 8;
  private dripAudioTimer = 2.4;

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
      this.chaseGain = this.ctx.createGain();
      this.chaseStringGain = this.ctx.createGain();
      this.genGain = this.ctx.createGain();

      this.sfxGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.ambientGain.connect(this.musicGain);
      this.chaseGain.connect(this.musicGain);
      this.chaseStringGain.connect(this.musicGain);
      this.genGain.connect(this.sfxGain);
      this.masterGain.connect(this.ctx.destination);

      this.chaseGain.gain.value = 0;
      this.chaseStringGain.gain.value = 0;
      this.genGain.gain.value = 0;
      this.ambientGain.gain.value = 0.22;

      // Create reusable 2-second filtered noise buffer
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 2, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Ambient storm wind & rain loop
      const rain = this.ctx.createBufferSource();
      rain.buffer = buf;
      rain.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 540;
      rainFilter.Q.value = 0.65;
      rain.connect(rainFilter);
      rainFilter.connect(this.ambientGain);
      rain.start();
      this.rainNoiseNode = rain;

      // Tense low horror chase drone (dissonant tritone)
      const osc1 = this.ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 55;
      const osc2 = this.ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 77.78; // D#2 tritone
      const chaseFilter = this.ctx.createBiquadFilter();
      chaseFilter.type = 'lowpass';
      chaseFilter.frequency.value = 250;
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

      // Generator rumble loop
      const gOsc = this.ctx.createOscillator();
      gOsc.type = 'sawtooth';
      gOsc.frequency.value = 42;
      const gFilter = this.ctx.createBiquadFilter();
      gFilter.type = 'lowpass';
      gFilter.frequency.value = 115;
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
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const master = settings.muted ? 0 : settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(settings.sfxVolume, now, 0.04);
    this.musicGain.gain.setTargetAtTime(settings.musicVolume, now, 0.04);
  }

  public setPaused(paused: boolean): void {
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

  public updateAtmosphere(
    dt: number,
    keeperDist: number,
    isChasing: boolean,
    isHiding: boolean,
    generatorRunning: boolean,
    isOutdoor: boolean,
    keeperSpatial?: SpatialAudioParams,
    isBasement = false
  ): void {
    if (!this.ctx || !this.initialized) return;
    const now = this.ctx.currentTime;

    // Rain / wind swells outdoors
    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(isOutdoor ? 0.36 : isBasement ? 0.1 : 0.16, now, 0.4);
    }

    // Sub-bass proximity drone + bowed dissonance swell during Chase
    const proximityTension = Math.max(0, 1 - keeperDist / 16) * 0.18;
    if (this.chaseGain) {
      const targetChase = isChasing ? 0.35 : proximityTension;
      this.chaseGain.gain.setTargetAtTime(targetChase, now, 0.22);
    }
    if (this.chaseStringGain && this.chaseStringOsc) {
      const targetStr = isChasing ? 0.11 : Math.max(0, 1 - keeperDist / 10) * 0.04;
      this.chaseStringGain.gain.setTargetAtTime(targetStr, now, 0.28);
      // Subtle unsettling micro-detune creep
      this.chaseStringOsc.frequency.setTargetAtTime(
        isChasing ? 311.13 + Math.sin(now * 2.4) * 14 : 293.66,
        now,
        0.18
      );
    }

    // Generator hum when repaired (stronger in basement)
    if (this.genGain) {
      this.genGain.gain.setTargetAtTime(generatorRunning ? (isBasement ? 0.16 : 0.07) : 0, now, 0.4);
    }

    // Heartbeat pulse when Keeper is near or while hiding
    const danger = isChasing ? 1 : Math.max(0, 1 - keeperDist / 13.5);
    if (danger > 0.15 || isHiding) {
      const beatInterval = Math.max(0.34, 1.05 - danger * 0.68);
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = beatInterval;
        this.playHeartbeat(0.18 + danger * 0.4);
      }
    }

    // Directional Keeper raspy breathing when stalking within 14m
    if (keeperSpatial && keeperSpatial.gain > 0.04 && keeperDist < 14.5) {
      this.keeperBreathTimer -= dt;
      if (this.keeperBreathTimer <= 0) {
        this.keeperBreathTimer = isChasing ? 0.95 : 1.9 + Math.random() * 0.8;
        this.playKeeperRaspyBreath(keeperSpatial, isChasing);
      }
    }

    // Basement dripping water droplets
    if (isBasement) {
      this.dripAudioTimer -= dt;
      if (this.dripAudioTimer <= 0) {
        this.dripAudioTimer = 1.6 + Math.random() * 2.8;
        this.playWaterDrip((Math.random() - 0.5) * 1.4);
      }
    }

    // Occasional distant mansion wood creak panned across stereo field
    this.ambientCreakTimer -= dt;
    if (this.ambientCreakTimer <= 0) {
      this.ambientCreakTimer = 10 + Math.random() * 14;
      this.playFloorCreak(0.12, (Math.random() - 0.5) * 1.6);
    }
  }

  public playThunderClap(isOutdoor: boolean, pan = 0): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(pan, isOutdoor ? 1200 : 420);

    // Deep thunder rumble noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isOutdoor ? 420 : 210, now);
    filter.frequency.exponentialRampToValueAtTime(52, now + 2.8);

    const g = this.ctx.createGain();
    const peak = isOutdoor ? 0.42 : 0.22;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.08);
    g.gain.exponentialRampToValueAtTime(peak * 0.45, now + 0.65);
    g.gain.exponentialRampToValueAtTime(0.001, now + 3.1);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + 3.2);
  }

  public playWaterDrip(pan = 0): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(pan, 3200);
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const base = 780 + Math.random() * 280;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.48, now + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private playKeeperRaspyBreath(spatial: SpatialAudioParams, isChasing: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const vol = Math.min(0.24, spatial.gain * (isChasing ? 0.28 : 0.16));
    if (vol < 0.01) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(spatial.pan, spatial.lowpassHz);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isChasing ? 460 : 320, now);
    filter.frequency.linearRampToValueAtTime(isChasing ? 240 : 190, now + 0.55);
    filter.Q.value = 3.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(now, Math.random() * 0.8, 0.65);
  }

  public playKeeperUnpredictableCue(
    kind: KeeperAudioCueKind,
    spatial: SpatialAudioParams
  ): void {
    if (!this.ctx || !this.sfxGain || !this.initialized) return;
    if (spatial.gain < 0.015) return;

    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(spatial.pan, spatial.lowpassHz);
    const baseVol = Math.min(0.32, spatial.gain * 0.34);

    switch (kind) {
      case 'lantern_creak': {
        // Rusty iron handle squeak + swinging bail link chime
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
        g.gain.linearRampToValueAtTime(baseVol * 0.55, now + 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

        osc.connect(bp);
        bp.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.38);
        break;
      }

      case 'raspy_mutter': {
        // Unsettling 2-syllable low sub-vocal throat rattle & breath hiss
        for (let i = 0; i < 2; i++) {
          const offset = i * 0.24;
          const vOsc = this.ctx.createOscillator();
          vOsc.type = 'sawtooth';
          const pitch = (i === 0 ? 104 : 92) + Math.random() * 16;
          vOsc.frequency.setValueAtTime(pitch, now + offset);
          vOsc.frequency.linearRampToValueAtTime(pitch * 0.78, now + offset + 0.19);

          const formant = this.ctx.createBiquadFilter();
          formant.type = 'bandpass';
          formant.frequency.setValueAtTime(i === 0 ? 310 : 250, now + offset);
          formant.frequency.linearRampToValueAtTime(190, now + offset + 0.18);
          formant.Q.value = 4.0;

          const vg = this.ctx.createGain();
          vg.gain.setValueAtTime(0.001, now + offset);
          vg.gain.linearRampToValueAtTime(baseVol * 0.62, now + offset + 0.045);
          vg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.21);

          vOsc.connect(formant);
          formant.connect(vg);
          vg.connect(out);
          vOsc.start(now + offset);
          vOsc.stop(now + offset + 0.23);
        }
        break;
      }

      case 'keyring_jangle': {
        // Irregular metallic ring cluster when shifting stance or peering down corridors
        const hits = 3 + Math.floor(Math.random() * 2);
        for (let i = 0; i < hits; i++) {
          const offset = i * (0.045 + Math.random() * 0.035);
          const osc = this.ctx.createOscillator();
          osc.type = 'triangle';
          const freq = 1950 + Math.random() * 1150;
          osc.frequency.setValueAtTime(freq, now + offset);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.74, now + offset + 0.075);

          const kg = this.ctx.createGain();
          kg.gain.setValueAtTime(baseVol * (0.34 - i * 0.05), now + offset);
          kg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.08);

          osc.connect(kg);
          kg.connect(out);
          osc.start(now + offset);
          osc.stop(now + offset + 0.09);
        }
        break;
      }

      case 'heavy_exhale': {
        // Sharp nasal sniff followed by a damp guttural exhale near doors or hiding spots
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
        g.gain.linearRampToValueAtTime(baseVol * 0.85, now + 0.09);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

        src.connect(bp);
        bp.connect(g);
        g.connect(out);
        src.start(now, Math.random() * 0.8, 0.64);
        break;
      }

      case 'knife_scrape': {
        // Cold steel blade rasp across wood or stone right before checking a hiding spot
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
        g.gain.linearRampToValueAtTime(baseVol * 0.5, now + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

        osc.connect(bp);
        bp.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.28);
        break;
      }

      case 'distant_thud': {
        // Hollow muffled boot/lantern thud carried through floorboards
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(92, now);
        osc.frequency.exponentialRampToValueAtTime(28, now + 0.22);

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(baseVol * 0.9, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

        osc.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.26);
        break;
      }
    }
  }

  public playFootstep(sprinting: boolean, crouching: boolean, outdoor: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchJitter = 0.92 + Math.random() * 0.16;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = (outdoor ? 480 : 280) * pitchJitter;

    const gain = this.ctx.createGain();
    const vol = crouching ? 0.08 : sprinting ? 0.32 : 0.19;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now, Math.random() * 1.2, 0.12);

    if (!outdoor && Math.random() < 0.18) {
      this.playFloorCreak(crouching ? 0.06 : 0.14);
    }
  }

  public playKeeperFootstep(distanceOrSpatial: number | SpatialAudioParams): void {
    if (!this.ctx || !this.sfxGain) return;
    const spatial: SpatialAudioParams =
      typeof distanceOrSpatial === 'number'
        ? {
            pan: 0,
            gain: Math.pow(Math.max(0, 1 - distanceOrSpatial / 24), 2),
            distance: distanceOrSpatial,
            sameFloor: true,
            lowpassHz: 4200,
          }
        : distanceOrSpatial;

    const vol = spatial.gain * 0.48;
    if (vol < 0.01) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(spatial.pan, spatial.lowpassHz);

    // Heavy boot thud
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(76 + Math.random() * 12, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.17);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.2);

    // Metallic iron keyring clink synced to Keeper's stride!
    if (spatial.sameFloor && spatial.gain > 0.06) {
      const keyOsc = this.ctx.createOscillator();
      keyOsc.type = 'triangle';
      keyOsc.frequency.setValueAtTime(2150 + Math.random() * 480, now + 0.03);
      keyOsc.frequency.exponentialRampToValueAtTime(1650, now + 0.09);
      const kGain = this.ctx.createGain();
      kGain.gain.setValueAtTime(spatial.gain * 0.065, now + 0.03);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      keyOsc.connect(kGain);
      kGain.connect(out);
      keyOsc.start(now + 0.03);
      keyOsc.stop(now + 0.11);
    }
  }

  public playFloorCreak(volume = 0.18, pan = 0): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const out = this.createSpatialOut(pan);
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160 + Math.random() * 40, now);
    osc.frequency.linearRampToValueAtTime(115, now + 0.28);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 4.5;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.32);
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

  public playPickup(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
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
    // Brass-stinger dissonance + heavy blunt sub-impact + ear-ringing shock tail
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

    // Sub-bass impact hit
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

    // Subtle high tinnitus ring fading out as player collapses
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

  public playKeeperSpotted(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [110, 155.56, 233.08].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.32);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.55);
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
    filter.frequency.exponentialRampToValueAtTime(780, now + 0.22);
    filter.Q.value = 2.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.16);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0.1, 0.3);
  }

  public playKeeperDoorSound(distanceOrSpatial: number | SpatialAudioParams, locked: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const spatial: SpatialAudioParams =
      typeof distanceOrSpatial === 'number'
        ? {
            pan: 0,
            gain: Math.pow(Math.max(0, 1 - distanceOrSpatial / 24), 2),
            distance: distanceOrSpatial,
            sameFloor: true,
            lowpassHz: 4200,
          }
        : distanceOrSpatial;
    const vol = spatial.gain * 0.3;
    if (vol < 0.012) return;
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
            gain: Math.pow(Math.max(0, 1 - distanceOrSpatial / 18), 2),
            distance: distanceOrSpatial,
            sameFloor: true,
            lowpassHz: 4200,
          }
        : distanceOrSpatial;
    const vol = spatial.gain * 0.32;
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

    // Cinematic ending-specific SFX signature
    if (endingId === 'garage') {
      // Vintage V8 engine ignition + revving getaway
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
      // Heavy iron estate gate groan swinging wide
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

    // Haunting relief chord progression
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
    try {
      this.rainNoiseNode?.stop();
      this.chaseOsc1?.stop();
      this.chaseOsc2?.stop();
      this.chaseStringOsc?.stop();
      this.genOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.initialized = false;
  }
}
