import type { GameSettings } from '../core/types';
import type { SpatialAudioParams } from '../engine/atmosphere';

export type KeeperVoiceCategory =
  | 'prowl'
  | 'taunt_hidden'
  | 'suspicious'
  | 'spotted'
  | 'chase'
  | 'attack'
  | 'inspect_hiding'
  | 'frustrated'
  | 'locked_door'
  | 'intro_welcome'
  | 'escape_rage';

export interface KeeperSpeechOptions {
  underBed?: boolean;
  seed?: number;
  textOverride?: string;
  forceSpeak?: boolean;
}

export interface KeeperSpeechParams {
  volume: number;
  pitch: number;
  rate: number;
  priority: number;
  cooldownMs: number;
}

export interface KeeperSpeakResult {
  spoken: boolean;
  text: string | null;
  volume: number;
  category: KeeperVoiceCategory;
  pitch?: number;
  rate?: number;
}

export interface CreepySyllableBurst {
  startSec: number;
  durationSec: number;
  f0Hz: number;
  formant1Hz: number;
  formant2Hz: number;
  whisperGain: number;
  raspGain: number;
}

export const KEEPER_VOICE_LINES: Record<KeeperVoiceCategory, readonly string[]> = {
  prowl: [
    'Where are you... little mouse...?',
    'Do you want to play... hide and seek...?',
    'Come out... come out... wherever you are...',
    'Every floorboard... whispers where you stepped...',
    'Locked doors... will never save you from me...',
  ],
  taunt_hidden: [
    'Shhh... I hear you breathing... right in there...',
    'Knock, knock... little guest... let me look...',
    'Holding your breath... in the dark...? Heh heh...',
    'Under the bed... or inside the wood... I always find you...',
    'Stay very quiet... I am right outside...',
  ],
  suspicious: [
    'Hmph...? Who is skulking in the dark...?',
    'I heard that... do not move a muscle...',
    'Did something drop...? Come here...',
    'Wait... who just stepped on my floor...?',
  ],
  spotted: [
    'I see you...!',
    'There you are... little mouse!',
    'Found you...! Run while you still can!',
    'Come back here... right now!',
  ],
  chase: [
    'You cannot run from these old bones...!',
    'Your last night ends right here...!',
    'Stop running... hold still for me...!',
    'Nobody escapes my house alive...!',
  ],
  attack: [
    'Time to go to sleep...!',
    'Mine... forever...!',
    'Goodnight... little mouse!',
  ],
  inspect_hiding: [
    'Did you think thin wood could hide you...?',
    'Peek-a-boo... there you are!',
    'No more hiding... little guest!',
  ],
  frustrated: [
    'Gone...? Where did you crawl off to...?',
    'Heh... hide all you want... you cannot leave...',
    'Next door I open... will be your last...',
    'Wait until I smell your fear again...',
  ],
  locked_door: [
    'Locked...? I hold every key in this house...',
    'Iron and oak will not hold me back...',
  ],
  intro_welcome: [
    'Sleepy little guest... wake up... You only have a few nights left... in my house...',
    'Heh heh... welcome home... Every locked door belongs to me...',
  ],
  escape_rage: [
    'No...! Come back here...! Nobody leaves my house...!',
    'You dare crawl past my gates...?! I am watching you...!',
    'Run into the storm, little mouse... I will find you again...!',
  ],
};

const UNDER_BED_INSPECT_LINES: readonly string[] = [
  'Peek-a-boo... look who is under the bed!',
  'Found you hiding down there... heh heh!',
];

// Tuned for creepy elderly crone / sunken elder rasp (Granny & Grandpa horror vocal register)
const CATEGORY_PROFILE: Record<
  KeeperVoiceCategory,
  { pitch: number; rate: number; priority: number; cooldownMs: number; boost: number }
> = {
  prowl: { pitch: 0.24, rate: 0.64, priority: 0, cooldownMs: 8000, boost: 0.96 },
  taunt_hidden: { pitch: 0.19, rate: 0.59, priority: 1, cooldownMs: 4000, boost: 1.12 },
  suspicious: { pitch: 0.28, rate: 0.68, priority: 1, cooldownMs: 5200, boost: 1.04 },
  locked_door: { pitch: 0.25, rate: 0.65, priority: 0, cooldownMs: 7200, boost: 0.98 },
  chase: { pitch: 0.34, rate: 0.80, priority: 1, cooldownMs: 7200, boost: 1.14 },
  frustrated: { pitch: 0.23, rate: 0.66, priority: 1, cooldownMs: 3400, boost: 1.12 },
  spotted: { pitch: 0.38, rate: 0.84, priority: 2, cooldownMs: 1700, boost: 1.24 },
  inspect_hiding: { pitch: 0.32, rate: 0.78, priority: 2, cooldownMs: 1700, boost: 1.25 },
  attack: { pitch: 0.40, rate: 0.86, priority: 2, cooldownMs: 1300, boost: 1.28 },
  intro_welcome: { pitch: 0.21, rate: 0.63, priority: 2, cooldownMs: 1200, boost: 1.22 },
  escape_rage: { pitch: 0.35, rate: 0.82, priority: 2, cooldownMs: 1200, boost: 1.28 },
};

export interface VoiceDescriptorLike {
  name: string;
  lang: string;
  default?: boolean;
}

const PREFERRED_MALE_TOKENS = [
  'grandpa',
  'fred',
  'albert',
  'google uk english male',
  'microsoft george',
  'microsoft david',
  'microsoft mark',
  'daniel',
  'arthur',
  'oliver',
  'reed',
  'ralph',
  'microsoft ryan',
  'microsoft guy',
  'alex',
  'rishi',
  'male',
];

export function pickKeeperSpeechVoice<T extends VoiceDescriptorLike>(voices: readonly T[]): T | null {
  if (!voices || voices.length === 0) return null;

  let best: T | null = null;
  let bestScore = -Infinity;

  for (const voice of voices) {
    const name = voice.name.toLowerCase();
    const lang = voice.lang.toLowerCase();
    let score = 0;

    if (lang.startsWith('en-gb')) score += 26;
    else if (lang.startsWith('en-us')) score += 22;
    else if (lang.startsWith('en')) score += 16;

    for (let i = 0; i < PREFERRED_MALE_TOKENS.length; i++) {
      if (name.includes(PREFERRED_MALE_TOKENS[i])) {
        score += 62 - i * 2;
        break;
      }
    }

    if (name.includes('female') || name.includes('samantha') || name.includes('victoria') || name.includes('zira')) {
      score -= 24;
    }

    if (voice.default) score += 2;

    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }

  return best;
}

/**
 * Generates deterministic syllabic throat-formant & breathy whisper bursts
 * matched to a spoken horror phrase's punctuation pauses & vocal intensity.
 */
export function buildCreepySpeechCadence(
  category: KeeperVoiceCategory,
  text: string,
  rate = 0.72
): CreepySyllableBurst[] {
  const safeRate = Math.max(0.45, Math.min(1.2, rate));
  const tokens = text
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  const words = tokens.length > 0 ? tokens : ['shhh...'];

  const isWhispery =
    category === 'taunt_hidden' ||
    category === 'prowl' ||
    category === 'intro_welcome' ||
    category === 'frustrated';
  const isFierce =
    category === 'spotted' ||
    category === 'attack' ||
    category === 'escape_rage' ||
    category === 'chase' ||
    category === 'inspect_hiding';

  const baseF0 = isFierce ? 98 : isWhispery ? 72 : 84;
  const f1Base = isWhispery ? 330 : 410;
  const f2Base = isFierce ? 1320 : 1060;

  const bursts: CreepySyllableBurst[] = [];
  let cursor = 0.04;
  const maxWords = Math.min(14, words.length);

  for (let i = 0; i < maxWords; i++) {
    const w = words[i];
    const cleanLen = w.replace(/[^a-zA-Z0-9]/g, '').length;
    const rawDur = (0.14 + Math.min(5, cleanLen) * 0.032) / safeRate;
    const dur = Math.max(0.11, Math.min(0.46, rawDur));
    const inflect = ((i % 3) - 1) * (isFierce ? 9 : 5) - (i === maxWords - 1 ? 10 : 0);

    bursts.push({
      startSec: cursor,
      durationSec: dur,
      f0Hz: Math.max(54, baseF0 + inflect),
      formant1Hz: f1Base + ((i * 53) % 140),
      formant2Hz: f2Base + ((i * 97) % 240),
      whisperGain: isWhispery ? 0.92 : 0.62,
      raspGain: isFierce ? 0.96 : 0.68,
    });

    const hasPause = w.includes('...') || w.endsWith('?') || w.endsWith('!') || w.endsWith(',');
    cursor += dur + (hasPause ? 0.19 / safeRate : 0.055 / safeRate);
    if (cursor > 4.4) break;
  }

  return bursts;
}

export function computeKeeperSpeechParams(
  category: KeeperVoiceCategory,
  spatial: SpatialAudioParams,
  settings: Pick<GameSettings, 'muted' | 'masterVolume' | 'sfxVolume'>
): KeeperSpeechParams {
  const prof = CATEGORY_PROFILE[category];
  if (settings.muted || settings.masterVolume <= 0.01 || settings.sfxVolume <= 0.01) {
    return {
      volume: 0,
      pitch: prof.pitch,
      rate: prof.rate,
      priority: prof.priority,
      cooldownMs: prof.cooldownMs,
    };
  }

  if (spatial.distance > 28 || spatial.gain < 0.03) {
    return {
      volume: 0,
      pitch: prof.pitch,
      rate: prof.rate,
      priority: prof.priority,
      cooldownMs: prof.cooldownMs,
    };
  }

  const rawVol = spatial.gain * prof.boost * settings.sfxVolume * settings.masterVolume;
  const volume = Math.max(0.08, Math.min(1, rawVol));

  return {
    volume,
    pitch: prof.pitch,
    rate: prof.rate,
    priority: prof.priority,
    cooldownMs: prof.cooldownMs,
  };
}

export class KeeperVoiceController {
  private lastLineByCategory = new Map<string, number>();
  private lastSpokenAtMs = -Infinity;
  private lastSpokenPriority = -1;
  private lastCategoryAtMs = new Map<KeeperVoiceCategory, number>();

  public selectLine(
    category: KeeperVoiceCategory,
    options?: KeeperSpeechOptions
  ): string {
    const pool =
      category === 'inspect_hiding' && options?.underBed
        ? UNDER_BED_INSPECT_LINES
        : KEEPER_VOICE_LINES[category];

    const key = category === 'inspect_hiding' && options?.underBed ? 'inspect_under_bed' : category;
    const prevIdx = this.lastLineByCategory.get(key) ?? -1;

    let idx: number;
    if (pool.length <= 1) {
      idx = 0;
    } else if (typeof options?.seed === 'number') {
      idx = Math.abs(Math.floor(options.seed)) % pool.length;
      if (idx === prevIdx) idx = (idx + 1) % pool.length;
    } else {
      idx = Math.floor(Math.random() * pool.length);
      if (idx === prevIdx) idx = (idx + 1) % pool.length;
    }

    this.lastLineByCategory.set(key, idx);
    return pool[idx];
  }

  public canSpeak(
    category: KeeperVoiceCategory,
    params: KeeperSpeechParams,
    nowMs: number,
    isCurrentlySpeaking: boolean
  ): { allowed: boolean; shouldInterrupt: boolean } {
    if (params.volume <= 0) {
      return { allowed: false, shouldInterrupt: false };
    }

    const lastSameCat = this.lastCategoryAtMs.get(category) ?? -Infinity;
    if (nowMs - lastSameCat < params.cooldownMs) {
      return { allowed: false, shouldInterrupt: false };
    }

    const elapsedSinceAny = nowMs - this.lastSpokenAtMs;

    if (params.priority >= 2) {
      // Critical events (spotted, inspect_hiding, attack) interrupt ongoing chatter immediately
      if (elapsedSinceAny < 950 && this.lastSpokenPriority >= 2) {
        return { allowed: false, shouldInterrupt: false };
      }
      return { allowed: true, shouldInterrupt: isCurrentlySpeaking };
    }

    if (isCurrentlySpeaking) {
      if (params.priority > this.lastSpokenPriority && elapsedSinceAny >= 1800) {
        return { allowed: true, shouldInterrupt: true };
      }
      return { allowed: false, shouldInterrupt: false };
    }

    const minGlobalGapMs = params.priority === 1 ? 2600 : 5200;
    if (elapsedSinceAny < minGlobalGapMs) {
      return { allowed: false, shouldInterrupt: false };
    }

    return { allowed: true, shouldInterrupt: false };
  }

  public speak(
    category: KeeperVoiceCategory,
    spatial: SpatialAudioParams,
    settings: Pick<GameSettings, 'muted' | 'masterVolume' | 'sfxVolume'>,
    nowMs = Date.now(),
    options?: KeeperSpeechOptions
  ): KeeperSpeakResult {
    const params = computeKeeperSpeechParams(category, spatial, settings);
    const synth =
      typeof window !== 'undefined' && 'speechSynthesis' in window
        ? window.speechSynthesis
        : undefined;
    const isSpeaking = Boolean(synth?.speaking);

    const gate = options?.forceSpeak
      ? { allowed: params.volume > 0, shouldInterrupt: isSpeaking }
      : this.canSpeak(category, params, nowMs, isSpeaking);
    if (!gate.allowed) {
      return { spoken: false, text: null, volume: params.volume, category };
    }

    const line = options?.textOverride?.trim() || this.selectLine(category, options);
    this.lastSpokenAtMs = nowMs;
    this.lastSpokenPriority = params.priority;
    this.lastCategoryAtMs.set(category, nowMs);

    const jitter = typeof options?.seed === 'number' ? 0 : (Math.random() - 0.5) * 0.05;
    const spokenPitch = Math.max(0.12, Math.min(0.8, params.pitch + jitter * 0.7));
    const spokenRate = Math.max(0.52, Math.min(1.05, params.rate + jitter * 0.5));

    if (synth && typeof SpeechSynthesisUtterance !== 'undefined') {
      try {
        if (gate.shouldInterrupt) {
          synth.cancel();
        }
        const utterance = new SpeechSynthesisUtterance(line);
        const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
        const picked = pickKeeperSpeechVoice(voices);
        if (picked) {
          utterance.voice = picked;
        }
        utterance.lang = picked?.lang || 'en-US';
        utterance.pitch = spokenPitch;
        utterance.rate = spokenRate;
        utterance.volume = params.volume;
        synth.speak(utterance);
      } catch {
        // Ignore restricted Web Speech contexts while still keeping gameplay & Web Audio stable
      }
    }

    return {
      spoken: true,
      text: line,
      volume: params.volume,
      category,
      pitch: spokenPitch,
      rate: spokenRate,
    };
  }

  public cancel(): void {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}
