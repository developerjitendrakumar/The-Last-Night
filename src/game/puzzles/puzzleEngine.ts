import { ARCHIVE_COMBINATION } from '../core/constants';
import type { ActNumber, EndingId, PuzzleId, PuzzleState } from '../core/types';

export interface PuzzleActionResult {
  success: boolean;
  solvedPuzzleId?: PuzzleId;
  consumedItemId?: string;
  triggeredEnding?: EndingId;
  unlockedDoorId?: string;
  message: string;
  noiseIntensity: number;
}

export function computeCampaignAct(puzzles: PuzzleState, discoveredLab: boolean): ActNumber {
  if (
    puzzles.main_gate ||
    puzzles.carPartsInstalled.length >= 2 ||
    puzzles.tunnelStepsCompleted.length >= 2 ||
    (puzzles.security_system && (puzzles.archive_code || puzzles.water_system))
  ) {
    return 5;
  }
  if (puzzles.secret_laboratory || puzzles.archive_code || puzzles.security_system) {
    return 4;
  }
  if (puzzles.generator || puzzles.water_system || discoveredLab) {
    return 3;
  }
  if (puzzles.locked_bedroom) {
    return 2;
  }
  return 1;
}

export function countSolvedPuzzles(puzzles: PuzzleState): number {
  let count = 0;
  if (puzzles.locked_bedroom) count++;
  if (puzzles.electrical_power) count++;
  if (puzzles.generator) count++;
  if (puzzles.security_system) count++;
  if (puzzles.archive_code) count++;
  if (puzzles.water_system) count++;
  if (puzzles.secret_laboratory) count++;
  if (puzzles.main_gate) count++;
  return count;
}

export function getCurrentObjective(
  puzzles: PuzzleState,
  inventoryIds: readonly string[],
  hasFlashlight: boolean
): string {
  if (!hasFlashlight) {
    return 'Pick up the Brass Flashlight on the guest room table.';
  }
  if (!puzzles.locked_bedroom) {
    return inventoryIds.includes('guest_room_key')
      ? 'Unlock the Guest Bedroom door with the Guest Room Key.'
      : 'Search the Guest Bedroom for the Guest Room Key.';
  }
  if (puzzles.carPartsInstalled.length > 0 && puzzles.generator) {
    return 'Finish repairing and starting the Vintage Escape Sedan in the East Garage Annex to escape.';
  }
  if (puzzles.tunnelStepsCompleted.length > 0 && puzzles.water_system) {
    return 'Finish opening the Underground Tunnel Exit beneath the Basement Workshop to escape.';
  }
  if (!puzzles.electrical_power) {
    const missing = 2 - puzzles.electricalComponentsInstalled.length;
    return `Restore Mansion Power: install ${missing} missing breaker part${missing > 1 ? 's' : ''} (Fuse in Study, Wire in Pantry) at the Hall Panel.`;
  }
  if (!puzzles.generator) {
    return 'Descend to the Basement (Key in Library) and repair the Generator with Diesel Fuel & Spark Plug.';
  }
  if (!puzzles.security_system) {
    return 'Find the Security Access Card (Upper Master Bedroom) and disable the Upper Hall Security Terminal.';
  }
  if (!puzzles.archive_code && !puzzles.water_system) {
    return 'Crack the Locked Archive code (Music Room + Nursery clues) or drain the Basement Water Pump.';
  }
  if (!puzzles.secret_laboratory && puzzles.water_system) {
    return 'Investigate the Secret Underground Laboratory in the Basement for escape evidence.';
  }
  return 'Complete an escape route: Main Iron Gate (Courtyard), Garage Sedan (East Annex), or Secret Tunnel (Basement).';
}

/**
 * Handles interacting with any of the 8 puzzle stations or 3 escape stations.
 * Mutates a shallow copy of puzzleState and returns the updated state + action result.
 */
export function interactWithPuzzleStation(
  stationId: string,
  puzzles: PuzzleState,
  inventoryIds: readonly string[],
  codeInput?: string
): { nextPuzzles: PuzzleState; result: PuzzleActionResult } {
  const next: PuzzleState = {
    ...puzzles,
    electricalComponentsInstalled: [...puzzles.electricalComponentsInstalled],
    generatorComponentsInstalled: [...puzzles.generatorComponentsInstalled],
    carPartsInstalled: [...puzzles.carPartsInstalled],
    tunnelStepsCompleted: [...puzzles.tunnelStepsCompleted],
  };

  switch (stationId) {
    case 'electrical_power': {
      if (next.electrical_power) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'The electrical breaker panel is already humming with steady power.', noiseIntensity: 0 },
        };
      }
      const needed = ['fuse_cartridge', 'copper_wire'];
      const candidate = needed.find(
        (id) => inventoryIds.includes(id) && !next.electricalComponentsInstalled.includes(id)
      );
      if (!candidate) {
        const haveCount = next.electricalComponentsInstalled.length;
        return {
          nextPuzzles: next,
          result: {
            success: false,
            message: `Breaker incomplete (${haveCount}/2). Needs Ceramic Fuse Cartridge (Study) and Copper Wire Coil (Pantry).`,
            noiseIntensity: 2,
          },
        };
      }
      next.electricalComponentsInstalled.push(candidate);
      if (next.electricalComponentsInstalled.length >= 2) {
        next.electrical_power = true;
        return {
          nextPuzzles: next,
          result: {
            success: true,
            solvedPuzzleId: 'electrical_power',
            consumedItemId: candidate,
            message: 'Power restored! Mansion corridor lamps flicker back to life.',
            noiseIntensity: 18,
          },
        };
      }
      return {
        nextPuzzles: next,
        result: {
          success: true,
          consumedItemId: candidate,
          message: 'Component installed in breaker panel (1/2). One part still missing.',
          noiseIntensity: 11,
        },
      };
    }

    case 'generator': {
      if (next.generator) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'The backup diesel generator is already running.', noiseIntensity: 0 },
        };
      }
      const needed = ['fuel_canister', 'spark_plug'];
      const candidate = needed.find(
        (id) => inventoryIds.includes(id) && !next.generatorComponentsInstalled.includes(id)
      );
      if (!candidate) {
        const haveCount = next.generatorComponentsInstalled.length;
        return {
          nextPuzzles: next,
          result: {
            success: false,
            message: `Generator stalled (${haveCount}/2). Requires Diesel Fuel Canister and Ignition Spark Plug.`,
            noiseIntensity: 2,
          },
        };
      }
      next.generatorComponentsInstalled.push(candidate);
      if (next.generatorComponentsInstalled.length >= 2) {
        next.generator = true;
        return {
          nextPuzzles: next,
          result: {
            success: true,
            solvedPuzzleId: 'generator',
            consumedItemId: candidate,
            message: 'The diesel generator roars to life! Security grid and garage circuits energized.',
            noiseIntensity: 20,
          },
        };
      }
      return {
        nextPuzzles: next,
        result: {
          success: true,
          consumedItemId: candidate,
          message: 'Installed generator component (1/2).',
          noiseIntensity: 12,
        },
      };
    }

    case 'security_system': {
      if (next.security_system) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Mansion security lockdown is already disabled.', noiseIntensity: 0 },
        };
      }
      if (!next.generator) {
        return {
          nextPuzzles: next,
          result: {
            success: false,
            message: 'Security terminal has no auxiliary power. Repair the Basement Generator first.',
            noiseIntensity: 3,
          },
        };
      }
      if (!inventoryIds.includes('security_card')) {
        return {
          nextPuzzles: next,
          result: {
            success: false,
            message: 'Access denied. Requires Security Access Card (Upper Master Bedroom).',
            noiseIntensity: 6,
          },
        };
      }
      next.security_system = true;
      return {
        nextPuzzles: next,
        result: {
          success: true,
          solvedPuzzleId: 'security_system',
          consumedItemId: 'security_card',
          unlockedDoorId: 'door_main_entrance',
          message: 'Lockdown overridden! Main entrance bolts and perimeter relays disengaged.',
          noiseIntensity: 17,
        },
      };
    }

    case 'archive_code': {
      if (next.archive_code) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Archive lock is already open.', noiseIntensity: 0 },
        };
      }
      if (inventoryIds.includes('archive_key') && codeInput === undefined) {
        next.archive_code = true;
        return {
          nextPuzzles: next,
          result: {
            success: true,
            solvedPuzzleId: 'archive_code',
            consumedItemId: 'archive_key',
            unlockedDoorId: 'door_locked_archive',
            message: 'Archive Master Key turned the vault cylinder. Locked Archive opened.',
            noiseIntensity: 12,
          },
        };
      }
      if (codeInput === ARCHIVE_COMBINATION) {
        next.archive_code = true;
        return {
          nextPuzzles: next,
          result: {
            success: true,
            solvedPuzzleId: 'archive_code',
            unlockedDoorId: 'door_locked_archive',
            message: 'Combination 4729 accepted! The Locked Archive door swings unlatched.',
            noiseIntensity: 13,
          },
        };
      }
      return {
        nextPuzzles: next,
        result: {
          success: false,
          message: 'Incorrect combination. Inspect the Music Room sheet music and Nursery diary for clues.',
          noiseIntensity: 9,
        },
      };
    }

    case 'water_system': {
      if (next.water_system) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Water sump is already drained.', noiseIntensity: 0 },
        };
      }
      if (!inventoryIds.includes('wrench')) {
        return {
          nextPuzzles: next,
          result: {
            success: false,
            message: 'The corroded pump valve is seized tight. Needs a Heavy Pipe Wrench (Mechanical Room).',
            noiseIntensity: 3,
          },
        };
      }
      next.water_system = true;
      return {
        nextPuzzles: next,
        result: {
          success: true,
          solvedPuzzleId: 'water_system',
          unlockedDoorId: 'door_secret_lab',
          message: 'Valves cranked open! Floodwater drains away, unsealing the Secret Underground Laboratory.',
          noiseIntensity: 19,
        },
      };
    }

    case 'secret_laboratory': {
      if (next.secret_laboratory) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Laboratory escape archives already examined.', noiseIntensity: 0 },
        };
      }
      next.secret_laboratory = true;
      return {
        nextPuzzles: next,
        result: {
          success: true,
          solvedPuzzleId: 'secret_laboratory',
          message: 'You uncovered the Keeper’s secret experiments and all three escape blueprints!',
          noiseIntensity: 6,
        },
      };
    }

    case 'escape_main_gate': {
      if (!next.generator) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Gate motor dead. Repair the Basement Generator first.', noiseIntensity: 4 },
        };
      }
      if (!next.security_system) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Electronic security deadlock active. Disable the Security Terminal first.', noiseIntensity: 6 },
        };
      }
      if (!inventoryIds.includes('main_gate_key')) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Heavy padlock intact. Find the Main Gate Key inside the Locked Archive.', noiseIntensity: 4 },
        };
      }
      next.main_gate = true;
      return {
        nextPuzzles: next,
        result: {
          success: true,
          solvedPuzzleId: 'main_gate',
          consumedItemId: 'main_gate_key',
          triggeredEnding: 'main_gate',
          message: 'The Main Iron Gate swings wide into the stormy forest!',
          noiseIntensity: 20,
        },
      };
    }

    case 'escape_garage_car': {
      if (!next.generator) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Garage door hoist has no power. Repair the Basement Generator first.', noiseIntensity: 4 },
        };
      }
      if (!next.carPartsInstalled.includes('car_battery')) {
        if (inventoryIds.includes('car_battery')) {
          next.carPartsInstalled.push('car_battery');
          return {
            nextPuzzles: next,
            result: {
              success: true,
              consumedItemId: 'car_battery',
              message: '12V Battery clamped under the hood! Now use the Sedan Ignition Key to start the car.',
              noiseIntensity: 14,
            },
          };
        }
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Engine bay missing battery. Find the 12V Car Battery in Attic Storage.', noiseIntensity: 3 },
        };
      }
      if (!inventoryIds.includes('car_ignition_key')) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Battery connected! Find the Sedan Ignition Key in the Secret Laboratory.', noiseIntensity: 3 },
        };
      }
      next.carPartsInstalled.push('car_ignition_key');
      next.main_gate = true;
      return {
        nextPuzzles: next,
        result: {
          success: true,
          consumedItemId: 'car_ignition_key',
          triggeredEnding: 'garage',
          message: 'The engine roars! You smash through the garage gate and escape into the night!',
          noiseIntensity: 22,
        },
      };
    }

    case 'escape_tunnel_gate': {
      if (!next.water_system) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Storm culvert flooded! Drain the Water Pump Room first.', noiseIntensity: 3 },
        };
      }
      if (!next.tunnelStepsCompleted.includes('bolt_cutters')) {
        if (inventoryIds.includes('bolt_cutters')) {
          next.tunnelStepsCompleted.push('bolt_cutters');
          return {
            nextPuzzles: next,
            result: {
              success: true,
              message: 'Padlock chains snapped with Bolt Cutters! Now attach the Iron Tunnel Valve Wheel.',
              noiseIntensity: 16,
            },
          };
        }
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Exit grate chained shut. Find Industrial Bolt Cutters in the Basement Prison Cells.', noiseIntensity: 3 },
        };
      }
      if (!inventoryIds.includes('tunnel_valve_wheel')) {
        return {
          nextPuzzles: next,
          result: { success: false, message: 'Chains severed! Find the Iron Tunnel Valve Wheel in the Hidden Attic Room.', noiseIntensity: 3 },
        };
      }
      next.tunnelStepsCompleted.push('tunnel_valve_wheel');
      next.main_gate = true;
      return {
        nextPuzzles: next,
        result: {
          success: true,
          consumedItemId: 'tunnel_valve_wheel',
          triggeredEnding: 'secret_tunnel',
          message: 'The iron storm grate rolls open! You escape through the underground tunnel!',
          noiseIntensity: 18,
        },
      };
    }

    default:
      return {
        nextPuzzles: next,
        result: { success: false, message: 'Nothing happens.', noiseIntensity: 0 },
      };
  }
}
