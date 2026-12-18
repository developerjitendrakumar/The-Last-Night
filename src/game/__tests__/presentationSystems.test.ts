import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDynamicFov,
  computeFlashlightFlicker,
  computeSpatialAudio,
  createInitialStormState,
  getZoneAtmosphere,
  stepLightningStorm,
} from '../engine/atmosphere';

test('getZoneAtmosphere distinguishes basement, ground, upper, attic, and outdoor fog & lightning response', () => {
  const basementOff = getZoneAtmosphere('basement', false, 0);
  const basementOn = getZoneAtmosphere('basement', true, 0);
  const outdoorCalm = getZoneAtmosphere('outdoor', false, 0);
  const outdoorFlash = getZoneAtmosphere('outdoor', false, 0.9);
  const groundCalm = getZoneAtmosphere('ground', false, 0);

  assert.ok(basementOff.fogDensity > outdoorCalm.fogDensity, 'basement should have denser fog than outdoors');
  assert.ok(basementOff.fogDensity > groundCalm.fogDensity, 'basement should have denser fog than ground floor');
  assert.ok(basementOn.hemiIntensity > basementOff.hemiIntensity, 'restoring power lifts basement ambient slightly');
  assert.ok(outdoorFlash.moonIntensity > outdoorCalm.moonIntensity + 1.5, 'lightning boosts outdoor moonlight');
  assert.notEqual(outdoorFlash.fogHex, outdoorCalm.fogHex, 'lightning shifts outdoor storm sky/fog tint');
});

test('computeFlashlightFlicker returns zero when off or empty, steady when healthy, and sputters on low battery or Keeper proximity', () => {
  const off = computeFlashlightFlicker(80, 20, 1.0, false);
  assert.equal(off.intensityMultiplier, 0);
  assert.equal(off.coneOpacity, 0);
  assert.equal(off.isFlickering, false);

  const empty = computeFlashlightFlicker(0, 20, 1.0, true);
  assert.equal(empty.intensityMultiplier, 0);

  const healthy = computeFlashlightFlicker(90, 18, 2.5, true);
  assert.equal(healthy.intensityMultiplier, 1);
  assert.equal(healthy.isFlickering, false);
  assert.ok(healthy.coneOpacity > 0);

  // Sample across time when battery is low (< 20%)
  let sawLowDip = false;
  for (let i = 0; i < 60; i++) {
    const res = computeFlashlightFlicker(8, 20, i * 0.05, true);
    assert.equal(res.isFlickering, true);
    if (res.intensityMultiplier < 0.75) sawLowDip = true;
  }
  assert.equal(sawLowDip, true, 'low battery must cause visible flashlight sputter dips');

  // Sample across time when Keeper is very close (< 7.5m)
  let sawProximityFlicker = false;
  for (let i = 0; i < 60; i++) {
    const res = computeFlashlightFlicker(95, 2.5, i * 0.05, true);
    if (res.isFlickering && res.intensityMultiplier < 0.85) {
      sawProximityFlicker = true;
    }
  }
  assert.equal(sawProximityFlicker, true, 'nearby Keeper must cause electrical flashlight interference');
});

test('computeSpatialAudio calculates accurate left/right stereo pan, distance rolloff, and floor occlusion', () => {
  const listener = { x: 0, y: 1.68, z: 0 };

  // Listener facing -Z (yaw = 0): +X is right, -X is left, -Z is ahead
  const rightSound = computeSpatialAudio({ x: 5, y: 1.68, z: 0 }, listener, 0, 26);
  const leftSound = computeSpatialAudio({ x: -5, y: 1.68, z: 0 }, listener, 0, 26);
  const frontSound = computeSpatialAudio({ x: 0, y: 1.68, z: -5 }, listener, 0, 26);

  assert.ok(rightSound.pan > 0.9, `expected right pan > 0.9, got ${rightSound.pan}`);
  assert.ok(leftSound.pan < -0.9, `expected left pan < -0.9, got ${leftSound.pan}`);
  assert.ok(Math.abs(frontSound.pan) < 0.05, `expected centered pan for sound ahead, got ${frontSound.pan}`);
  assert.equal(rightSound.sameFloor, true);
  assert.ok(rightSound.gain > 0.5);

  // Beyond max distance -> zero gain
  const tooFar = computeSpatialAudio({ x: 30, y: 1.68, z: 0 }, listener, 0, 26);
  assert.equal(tooFar.gain, 0);

  // Different floor -> attenuated gain and lowpass muffled
  const upstairsSound = computeSpatialAudio({ x: 5, y: 5.4, z: 0 }, listener, 0, 26);
  assert.equal(upstairsSound.sameFloor, false);
  assert.ok(upstairsSound.gain < rightSound.gain, 'different floor should attenuate audio gain');
  assert.ok(upstairsSound.lowpassHz < 1100, 'different floor should muffle frequencies via lowpass');
});

test('computeDynamicFov adjusts smoothly for hiding, sprinting, chasing, and death lunge', () => {
  const base = 70;
  const hiding = computeDynamicFov(base, false, false, true, 0);
  const sprint = computeDynamicFov(base, true, false, false, 0);
  const chase = computeDynamicFov(base, false, true, false, 0);
  const sprintChase = computeDynamicFov(base, true, true, false, 0);
  const deathMid = computeDynamicFov(base, false, false, false, 0.25);

  assert.ok(hiding < base, 'hiding narrows FOV for claustrophobia');
  assert.ok(sprint > base, 'sprinting widens FOV');
  assert.ok(chase > base, 'active chase widens FOV');
  assert.ok(sprintChase <= base + 8.5, 'combined sprint+chase FOV stays bounded');
  assert.ok(deathMid < base, 'death strike initial lunge pulls FOV in tightly');
});

test('stepLightningStorm deterministically triggers a lightning flash and delayed thunder clap', () => {
  let state = createInitialStormState();
  let sawFlash = false;
  let peakFlash = 0;
  let sawThunder = false;

  // Advance 15 seconds in 0.05s steps
  for (let i = 0; i < 300; i++) {
    const step = stepLightningStorm(state, 0.05);
    state = step.nextState;
    if (step.flashIntensity > 0.5) sawFlash = true;
    if (step.flashIntensity > peakFlash) peakFlash = step.flashIntensity;
    if (step.triggerThunder) sawThunder = true;
  }

  assert.equal(sawFlash, true, 'storm should trigger a lightning flash within 15s');
  assert.ok(peakFlash > 0.85, `lightning peak should reach bright intensity, got ${peakFlash}`);
  assert.equal(sawThunder, true, 'delayed thunder clap should fire after the lightning flash');
});

test('computeSpatialAudio extends default terror hearing range to 34m and exposes overhead verticalDelta', () => {
  const listener = { x: 0, y: 0, z: 0 };
  const downHall = computeSpatialAudio({ x: 0, y: 0, z: -28 }, listener, 0);
  assert.ok(downHall.gain > 0, 'Keeper at 28m should still be audibly approaching within 34m range');

  const overhead = computeSpatialAudio({ x: 2, y: 3.6, z: 0 }, listener, 0);
  assert.equal(overhead.sameFloor, false);
  assert.ok(overhead.verticalDelta > 2.2, 'upstairs source should report positive overhead verticalDelta');
});

test('HorrorSoundEngine synthesizes mansion ambience, pickups, hiding transitions, and Keeper approach/frustration audio safely', async () => {
  const { HorrorSoundEngine } = await import('../audio/soundEngine');
  const makeParam = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
  });
  const makeNode = () => ({
    gain: makeParam(),
    frequency: makeParam(),
    Q: makeParam(),
    pan: makeParam(),
    type: 'sine',
    buffer: null as unknown,
    loop: false,
    connect() {},
    start() {},
    stop() {},
  });
  class MockAudioContext {
    state = 'running';
    currentTime = 1.0;
    sampleRate = 44100;
    destination = {};
    resume = async () => {};
    close = async () => {};
    createGain = () => makeNode();
    createBiquadFilter = () => makeNode();
    createOscillator = () => makeNode();
    createStereoPanner = () => makeNode();
    createBuffer = (_c: number, len: number) => ({
      getChannelData: () => new Float32Array(len),
    });
    createBufferSource = () => makeNode();
  }

  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = { AudioContext: MockAudioContext };
  try {
    const sound = new HorrorSoundEngine({
      masterVolume: 0.8,
      musicVolume: 0.6,
      sfxVolume: 0.8,
      mouseSensitivity: 1,
      touchSensitivity: 1,
      headBob: true,
      quality: 'high',
      mobileButtonScale: 1,
      muted: false,
      storyMode: true,
    });
    sound.initOnUserGesture();
    assert.equal(sound.isInitialized(), true);

    const spatial = computeSpatialAudio({ x: 3, y: 3.6, z: -4 }, { x: 0, y: 0, z: 0 }, 0);
    sound.updateMenuAtmosphere(0.2);
    sound.updateAtmosphere(0.2, 8, false, true, true, false, spatial, false, 'ground', true, true);
    sound.playKeeperFootstep(spatial, true);
    sound.playKeeperUnpredictableCue('taunt_mutter', spatial);
    sound.playKeeperUnpredictableCue('frustrated_snarl', spatial);
    sound.playKeeperFrustratedSound(spatial, true);
    sound.playPickup('key');
    sound.playPickup('document');
    sound.playPickup('tool');
    sound.playPickup('battery');
    sound.playPickup('medkit');
    sound.playHidingTransition(true, 'wardrobe');
    sound.playHidingTransition(false, 'under_bed');
    sound.playCheckpointChime();
    sound.playFootstep(true, false, 'basement');
    sound.playFootstep(false, false, 'outdoor');
    sound.playKeeperVoice('taunt_hidden', spatial);
    sound.playKeeperVoice('spotted', spatial);
    sound.dispose();
    assert.equal(sound.isInitialized(), false);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});

test('KeeperVoiceController picks deep male voices, enforces cooldown/priority interrupts, and speaks via Web Speech', async () => {
  const {
    KeeperVoiceController,
    computeKeeperSpeechParams,
    pickKeeperSpeechVoice,
  } = await import('../audio/keeperVoice');

  const picked = pickKeeperSpeechVoice([
    { name: 'Google US English Female', lang: 'en-US', default: true },
    { name: 'Google UK English Male', lang: 'en-GB', default: false },
    { name: 'Fallback Voice', lang: 'fr-FR', default: false },
  ]);
  assert.equal(picked?.name, 'Google UK English Male');

  const closeSpatial = computeSpatialAudio({ x: 0, y: 0, z: -4 }, { x: 0, y: 0, z: 0 }, 0);
  const farSpatial = computeSpatialAudio({ x: 0, y: 0, z: -32 }, { x: 0, y: 0, z: 0 }, 0);
  const activeSettings = { muted: false, masterVolume: 0.9, sfxVolume: 0.85 };

  const mutedParams = computeKeeperSpeechParams('spotted', closeSpatial, {
    muted: true,
    masterVolume: 0.9,
    sfxVolume: 0.85,
  });
  assert.equal(mutedParams.volume, 0);

  const farParams = computeKeeperSpeechParams('prowl', farSpatial, activeSettings);
  assert.equal(farParams.volume, 0);

  const closeParams = computeKeeperSpeechParams('taunt_hidden', closeSpatial, activeSettings);
  assert.ok(closeParams.volume > 0.3 && closeParams.pitch < 0.5 && closeParams.rate < 0.85);

  const spokenCalls: Array<{ text: string; pitch: number; rate: number; volume: number }> = [];
  let cancelCount = 0;
  let mockSpeaking = false;

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevUtterance = (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;
  (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = class MockUtterance {
    text: string;
    voice: unknown = null;
    lang = 'en-US';
    pitch = 1;
    rate = 1;
    volume = 1;
    constructor(text: string) {
      this.text = text;
    }
  };
  (globalThis as Record<string, unknown>).window = {
    speechSynthesis: {
      get speaking() {
        return mockSpeaking;
      },
      getVoices: () => [{ name: 'Microsoft George - English (United Kingdom)', lang: 'en-GB' }],
      speak(u: { text: string; pitch: number; rate: number; volume: number }) {
        mockSpeaking = true;
        spokenCalls.push({ text: u.text, pitch: u.pitch, rate: u.rate, volume: u.volume });
      },
      cancel() {
        cancelCount++;
        mockSpeaking = false;
      },
    },
  };

  try {
    const ctrl = new KeeperVoiceController();

    const first = ctrl.speak('prowl', closeSpatial, activeSettings, 10_000, { seed: 0 });
    assert.equal(first.spoken, true);
    assert.ok(first.text && first.text.length > 5);
    assert.equal(spokenCalls.length, 1);

    // Immediate ambient spam while speaking should be suppressed
    const spam = ctrl.speak('locked_door', closeSpatial, activeSettings, 10_500);
    assert.equal(spam.spoken, false);
    assert.equal(spokenCalls.length, 1);

    // High-priority detection should interrupt ambient prowl speech immediately
    const spot = ctrl.speak('spotted', closeSpatial, activeSettings, 10_800, { seed: 1 });
    assert.equal(spot.spoken, true);
    assert.equal(cancelCount, 1);
    assert.equal(spokenCalls.length, 2);

    // Under-bed inspection picks bed-specific spoken line
    const bed = ctrl.speak('inspect_hiding', closeSpatial, activeSettings, 13_000, {
      underBed: true,
      seed: 1,
    });
    assert.equal(bed.spoken, true);
    assert.ok(bed.text && /down there|under the bed/i.test(bed.text));

    ctrl.cancel();
    assert.equal(cancelCount, 3);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
    if (prevUtterance === undefined) {
      delete (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;
    } else {
      (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = prevUtterance;
    }
  }
});

test('buildCreepySpeechCadence generates Granny/Grandpa whisper and rasp bursts matched to phrase pauses', async () => {
  const { buildCreepySpeechCadence, pickKeeperSpeechVoice } = await import('../audio/keeperVoice');

  const pickedElder = pickKeeperSpeechVoice([
    { name: 'Google US English Female', lang: 'en-US', default: true },
    { name: 'Microsoft George - English (United Kingdom)', lang: 'en-GB' },
    { name: 'Grandpa (English (United States))', lang: 'en-US' },
  ]);
  assert.ok(pickedElder?.name.includes('Grandpa'));

  const tauntBursts = buildCreepySpeechCadence('taunt_hidden', 'Shhh... I hear you breathing...', 0.59);
  assert.equal(tauntBursts.length, 5);
  assert.ok(tauntBursts[0].whisperGain > tauntBursts[0].raspGain, 'taunt_hidden favors airy creepy whisper');
  assert.ok(tauntBursts[1].startSec - (tauntBursts[0].startSec + tauntBursts[0].durationSec) > 0.25, 'Ellipsis adds eerie dramatic pause');

  const rageBursts = buildCreepySpeechCadence('escape_rage', 'Nobody leaves my house!', 0.82);
  assert.equal(rageBursts.length, 4);
  assert.ok(rageBursts[0].raspGain > rageBursts[0].whisperGain, 'escape_rage emphasizes harsh glottal rasp');
});


