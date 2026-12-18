import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, DIFFICULTY_CONFIGS } from '../core/constants';
import type { Difficulty, EndingId } from '../core/types';
import { KeeperVoiceController, KEEPER_VOICE_LINES } from '../audio/keeperVoice';
import { loadSettings, SETTINGS_STORAGE_KEY } from '../save/saveSystem';
import {
  ENDING_STORY_DURATION,
  INTRO_STORY_DURATION,
  evaluateEndingStoryKeyframe,
  evaluateIntroStoryKeyframe,
  getIntroWelcomeSpeech,
} from '../engine/storyCutscenes';

test('Story Mode defaults to enabled for first-time players and persists via settings', () => {
  assert.equal(DEFAULT_SETTINGS.storyMode, true);

  const memory = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v);
    },
    removeItem: (k: string) => {
      memory.delete(k);
    },
  };

  assert.equal(loadSettings(mockStorage).storyMode, true);

  mockStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ storyMode: false }));
  assert.equal(loadSettings(mockStorage).storyMode, false);

  mockStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ masterVolume: 0.5 }));
  assert.equal(loadSettings(mockStorage).storyMode, true);
});

test('Intro Story Cutscene plays animated arrival, ambush, and Guest Bedroom awakening across all difficulties', () => {
  const difficulties: Difficulty[] = ['easy', 'normal', 'hard', 'nightmare'];

  for (const diff of difficulties) {
    const nights = DIFFICULTY_CONFIGS[diff].maxAttempts;
    const speech = getIntroWelcomeSpeech(diff);
    assert.ok(speech.includes(String(nights)), `Expected welcome line for ${diff} to state ${nights} nights`);

    const arrival = evaluateIntroStoryKeyframe(2.0, diff);
    assert.equal(arrival.phase, 'arrival');
    assert.equal(arrival.floor, 'outdoor');
    assert.ok(arrival.subtitle.includes(`${nights} Night`));
    assert.ok(arrival.cameraPos.z < 36.2 && arrival.cameraPos.z > 16);

    const ambushStrike = evaluateIntroStoryKeyframe(8.35, diff);
    assert.equal(ambushStrike.phase, 'ambush');
    assert.equal(ambushStrike.keeperVisible, true);
    assert.equal(ambushStrike.keeperAction, 'attack_strike');

    const blackout = evaluateIntroStoryKeyframe(10.0, diff);
    assert.equal(blackout.phase, 'blackout');
    assert.equal(blackout.fadeAlpha, 1);

    const wakeEnd = evaluateIntroStoryKeyframe(INTRO_STORY_DURATION, diff);
    assert.equal(wakeEnd.phase, 'awakening');
    assert.equal(wakeEnd.floor, 'ground');
    assert.equal(wakeEnd.fadeAlpha, 0);
    // Ends smoothly right at Guest Bedroom playerSpawn eye height
    assert.ok(Math.abs(wakeEnd.cameraPos.x - -11.9) < 0.05);
    assert.ok(Math.abs(wakeEnd.cameraPos.y - 1.56) < 0.05);
    assert.ok(Math.abs(wakeEnd.cameraPos.z - 9.4) < 0.05);
  }
});

test('Ending Story Cutscene leaves the grounds first then shows Keeper watching angrily for all 3 endings', () => {
  const endings: EndingId[] = ['main_gate', 'garage', 'secret_tunnel'];

  for (const ending of endings) {
    const depart = evaluateEndingStoryKeyframe(4.4, ending);
    assert.equal(depart.phase, 'escape_departure');
    if (ending === 'main_gate') {
      assert.ok(depart.cameraPos.z > 32, 'Player camera must move beyond main iron gate');
      assert.ok(depart.gateOpenAmount > 1.2);
    } else if (ending === 'garage') {
      assert.equal(depart.carHeadlights, true);
      assert.ok(depart.carPos && depart.carPos.z > 28, 'Escape sedan must exit past main road');
    } else {
      assert.ok(depart.cameraPos.x < -28, 'Player camera must exit outside western perimeter fence');
    }

    const keeperRage = evaluateEndingStoryKeyframe(ENDING_STORY_DURATION - 1.5, ending);
    assert.equal(keeperRage.phase, 'keeper_rage');
    assert.equal(keeperRage.keeperVisible, true);
    assert.equal(keeperRage.keeperAction, 'angry');
    assert.equal(keeperRage.keeperSpeed, 0);
  }
});

test('Keeper voice supports intro_welcome and escape_rage lines with forceSpeak', () => {
  assert.ok(KEEPER_VOICE_LINES.intro_welcome.length >= 2);
  assert.ok(KEEPER_VOICE_LINES.escape_rage.length >= 2);

  const controller = new KeeperVoiceController();
  const spatial = {
    pan: 0,
    gain: 0.9,
    distance: 5,
    sameFloor: true,
    verticalDelta: 0,
    lowpassHz: 4200,
  };
  const settings = { muted: false, masterVolume: 0.8, sfxVolume: 0.85 };

  const introRes = controller.speak('intro_welcome', spatial, settings, 100, {
    textOverride: getIntroWelcomeSpeech('nightmare'),
    forceSpeak: true,
  });
  assert.equal(introRes.spoken, true);
  assert.ok(introRes.text?.includes('2 nights'));

  const rageRes = controller.speak('escape_rage', spatial, settings, 200, {
    forceSpeak: true,
  });
  assert.equal(rageRes.spoken, true);
  assert.ok(rageRes.text && rageRes.text.length > 5);
});
