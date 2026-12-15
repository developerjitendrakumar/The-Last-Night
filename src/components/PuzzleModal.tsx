import React, { useState } from 'react';
import { ITEM_BY_ID } from '../game/core/constants';
import { ITEM_PURPOSE_MAP } from '../game/mechanics/gameplaySystems';
import { useGameStore } from '../stores/gameStore';
import { ItemIcon } from './ItemIcons';

interface PuzzleModalProps {
  onSubmitArchiveCode: (code: string) => boolean;
  onStationAction: (stationId: 'electrical_power' | 'generator' | 'security_system') => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  key: 'Keys',
  tool: 'Tools',
  equipment: 'Equipment',
  special: 'Documents',
};

export const PuzzleModal: React.FC<PuzzleModalProps> = ({
  onSubmitArchiveCode,
  onStationAction,
}) => {
  const archiveKeypadOpen = useGameStore((s) => s.archiveKeypadOpen);
  const setArchiveKeypadOpen = useGameStore((s) => s.setArchiveKeypadOpen);
  const activeDocumentId = useGameStore((s) => s.activeDocumentId);
  const setActiveDocumentId = useGameStore((s) => s.setActiveDocumentId);
  const inspectedItemId = useGameStore((s) => s.inspectedItemId);
  const setInspectedItemId = useGameStore((s) => s.setInspectedItemId);
  const activeStationPanel = useGameStore((s) => s.activeStationPanel);
  const setActiveStationPanel = useGameStore((s) => s.setActiveStationPanel);
  const puzzles = useGameStore((s) => s.puzzles);
  const inventoryIds = useGameStore((s) => s.inventoryIds);

  const [digits, setDigits] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 1. DRAMATIC FULL-SCREEN ITEM INSPECTION OVERLAY (inspired by survival-horror close-up view)
  if (inspectedItemId) {
    const item = ITEM_BY_ID[inspectedItemId];
    if (!item) return null;
    const purpose = ITEM_PURPOSE_MAP[item.id];
    const breadcrumb = CATEGORY_LABELS[item.category] ?? 'Items';

    return (
      <div
        className="fixed inset-0 z-40 flex flex-col justify-between p-6 sm:p-10 overflow-y-auto horror-scroll"
        style={{
          background:
            'radial-gradient(circle at 34% 50%, #241c13 0%, #0b0d12 52%, #040507 100%)',
        }}
        role="dialog"
        aria-modal="true"
        aria-label={`Inspect ${item.name}`}
      >
        {/* Top Breadcrumb */}
        <div className="flex items-center justify-end">
          <div className="text-xs tracking-[0.14em] text-[#c9a86c]">
            Inventory / {breadcrumb}
          </div>
        </div>

        {/* Center Showcase: Large Floating Item Art + Right Editorial Description */}
        <div className="max-w-4xl w-full mx-auto grid grid-cols-1 md:grid-cols-12 items-center gap-8 my-auto">
          <div className="md:col-span-6 flex items-center justify-center">
            <div
              className="w-60 h-60 sm:w-72 sm:h-72 flex items-center justify-center"
              style={{
                filter: 'drop-shadow(0 20px 36px rgba(0, 0, 0, 0.85))',
              }}
            >
              <ItemIcon itemId={item.id} className="w-52 h-52 sm:w-60 sm:h-60" />
            </div>
          </div>

          <div className="md:col-span-6 text-left">
            <h2 className="font-display text-2xl sm:text-3xl uppercase tracking-[0.12em] text-[#f3ece0]">
              {item.name}
            </h2>
            {purpose && (
              <p className="mt-3 text-sm text-[#e0bc7b] font-medium leading-relaxed">
                {purpose.summary}
              </p>
            )}
            <p className="mt-2.5 text-sm text-[#b8b0a3] leading-relaxed">
              {item.description}
            </p>
            {item.documentText && (
              <div className="mt-4 p-3.5 bg-[#15120e] border border-[#c98a3c]/35 text-xs text-[#e5d9c5] leading-relaxed">
                {item.documentText}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Close Action */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setInspectedItemId(null)}
            className="px-6 py-2 text-xs uppercase tracking-[0.2em] text-[#ede5d8] hover:text-[#ffffff] border-b-2 border-[#9e2a2b] cursor-pointer"
          >
            × Close
          </button>
        </div>
      </div>
    );
  }

  // 2. INTERACTIVE INDUSTRIAL STATION PANEL (Electrical Breaker / Diesel Generator / Security Terminal)
  if (activeStationPanel) {
    const stationMeta =
      activeStationPanel === 'electrical_power'
        ? {
            title: 'Main Electrical Breaker Panel',
            subtitle: 'Entrance Hall Utility Cabinet · 240V Circuit Bus',
            solved: puzzles.electrical_power,
            prereqMet: true,
            prereqMsg: '',
            slots: [
              {
                id: 'fuse_cartridge',
                name: 'Ceramic Fuse Cartridge',
                hint: 'Found inside the Ground Floor Study',
                installed: puzzles.electricalComponentsInstalled.includes('fuse_cartridge'),
              },
              {
                id: 'copper_wire',
                name: 'Copper Wire Coil',
                hint: 'Found inside the Kitchen Pantry',
                installed: puzzles.electricalComponentsInstalled.includes('copper_wire'),
              },
            ],
            readyVerb: 'Install',
          }
        : activeStationPanel === 'generator'
        ? {
            title: 'Backup Diesel Generator',
            subtitle: 'Basement Generator Room · Auxiliary Estate Power',
            solved: puzzles.generator,
            prereqMet: true,
            prereqMsg: '',
            slots: [
              {
                id: 'fuel_canister',
                name: 'Diesel Fuel Canister',
                hint: 'Found in the East Garage Annex',
                installed: puzzles.generatorComponentsInstalled.includes('fuel_canister'),
              },
              {
                id: 'spark_plug',
                name: 'Ignition Spark Plug',
                hint: 'Found in the Basement Workshop',
                installed: puzzles.generatorComponentsInstalled.includes('spark_plug'),
              },
            ],
            readyVerb: 'Install',
          }
        : {
            title: 'Mansion Security Terminal',
            subtitle: 'Upper Hallway · Front Door & Perimeter Deadlocks',
            solved: puzzles.security_system,
            prereqMet: puzzles.generator,
            prereqMsg: 'Auxiliary power offline. Repair the Basement Backup Diesel Generator first.',
            slots: [
              {
                id: 'security_card',
                name: 'Security Access Card',
                hint: 'Found in the Upper Master Bedroom',
                installed: puzzles.security_system,
              },
            ],
            readyVerb: 'Swipe',
          };

    const nextReadySlot = stationMeta.slots.find(
      (slot) => !slot.installed && inventoryIds.includes(slot.id)
    );
    const installedCount = stationMeta.slots.filter((s) => s.installed).length;
    const totalSlots = stationMeta.slots.length;
    const gaugeAngle = stationMeta.solved ? 55 : installedCount > 0 ? 0 : -55;

    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(5, 7, 10, 0.88)' }}
        role="dialog"
        aria-modal="true"
        aria-label={stationMeta.title}
      >
        <div className="w-full max-w-lg bg-[#16191f] border-2 border-[#464e59] shadow-2xl max-h-[90vh] overflow-y-auto horror-scroll">
          {/* Industrial Metal Cabinet Header with Glowing Status LEDs */}
          <div className="px-5 py-4 bg-[#0f1217] border-b border-white/10 flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                {/* 3 industrial indicator LEDs */}
                <span
                  className="w-3 h-3 rounded-full inline-block border border-black/60"
                  style={{
                    backgroundColor: stationMeta.solved ? '#34d378' : '#cc3333',
                    boxShadow: stationMeta.solved
                      ? '0 0 10px rgba(52, 211, 120, 0.8)'
                      : '0 0 10px rgba(204, 51, 51, 0.8)',
                  }}
                  aria-hidden="true"
                />
                <span
                  className="w-3 h-3 rounded-full inline-block border border-black/60"
                  style={{
                    backgroundColor:
                      stationMeta.solved || installedCount > 0 ? '#e3b859' : '#3b352d',
                  }}
                  aria-hidden="true"
                />
                <span className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#a8b0bc]">
                  {stationMeta.solved
                    ? 'ONLINE · SYSTEM ACTIVE'
                    : `FAULT · ${installedCount}/${totalSlots} CONNECTED`}
                </span>
              </div>
              <h2 className="font-display text-lg text-[#ede5d8] mt-1">{stationMeta.title}</h2>
              <p className="text-[11px] text-[#8f96a0]">{stationMeta.subtitle}</p>
            </div>

            {/* Analog Pressure/Voltage Dial SVG */}
            <svg viewBox="0 0 64 64" className="w-14 h-14 shrink-0" aria-hidden="true">
              <circle cx="32" cy="32" r="28" fill="#0a0c10" stroke="#5b6470" strokeWidth="3" />
              <path d="M14 42 A21 21 0 1 1 50 42" fill="none" stroke="#3c434d" strokeWidth="4" />
              <path
                d="M14 42 A21 21 0 0 1 28 12"
                fill="none"
                stroke="#b53334"
                strokeWidth="4"
              />
              <path
                d="M42 14 A21 21 0 0 1 50 42"
                fill="none"
                stroke="#3da368"
                strokeWidth="4"
              />
              <g transform={`rotate(${gaugeAngle} 32 32)`}>
                <line x1="32" y1="34" x2="32" y2="12" stroke="#e3b859" strokeWidth="2.5" strokeLinecap="round" />
              </g>
              <circle cx="32" cy="32" r="4" fill="#c9a05c" />
            </svg>
          </div>

          {/* Cabinet Body: Prerequisite Alert + Component Slots */}
          <div className="p-5 space-y-3">
            {!stationMeta.prereqMet && (
              <div className="p-3 bg-[#241315] border border-[#b53334]/60 text-xs text-[#f0b4b4]">
                {stationMeta.prereqMsg}
              </div>
            )}

            {stationMeta.slots.map((slot) => {
              const carried = inventoryIds.includes(slot.id);
              return (
                <div
                  key={slot.id}
                  className={`p-3 border flex items-center justify-between gap-3 ${
                    slot.installed
                      ? 'bg-[#101c16] border-[#3da368]/60'
                      : carried
                      ? 'bg-[#1c1811] border-[#c98a3c]/60'
                      : 'bg-[#0e1116] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 bg-[#0a0c10] border border-white/10 flex items-center justify-center shrink-0">
                      <ItemIcon itemId={slot.id} className="w-9 h-9" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-[#ede5d8]">{slot.name}</div>
                      <div className="text-[11px] text-[#9a9387] mt-0.5">
                        {slot.installed
                          ? 'Connected and energized'
                          : carried
                          ? 'In your inventory — ready to fit'
                          : slot.hint}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono-num uppercase tracking-wider px-2 py-1 border shrink-0 ${
                      slot.installed
                        ? 'text-[#53b87a] border-[#53b87a]/50 bg-[#0d1f15]'
                        : carried
                        ? 'text-[#f0c975] border-[#c98a3c]/60 bg-[#261d12]'
                        : 'text-[#8c857b] border-white/10 bg-[#14171e]'
                    }`}
                  >
                    {slot.installed ? 'Fitted' : carried ? 'Ready' : 'Missing'}
                  </span>
                </div>
              );
            })}

            {/* Action Footer */}
            <div className="pt-3 flex items-center justify-between gap-3 border-t border-white/10">
              {stationMeta.solved ? (
                <div className="text-xs font-medium text-[#53b87a]">
                  Mechanism restored and locked online.
                </div>
              ) : nextReadySlot && stationMeta.prereqMet ? (
                <button
                  type="button"
                  onClick={() => onStationAction(activeStationPanel)}
                  className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider bg-[#9e2a2b] hover:bg-[#b53334] border border-[#c98a3c]/50 text-[#f5efe6] cursor-pointer"
                >
                  {stationMeta.readyVerb} {nextReadySlot.name}
                </button>
              ) : (
                <div className="text-xs text-[#a89f93]">
                  {stationMeta.prereqMet
                    ? 'Collect the missing component(s) to operate this panel.'
                    : 'Restore auxiliary power before overriding.'}
                </div>
              )}

              <button
                type="button"
                onClick={() => setActiveStationPanel(null)}
                className="px-4 py-2 text-xs uppercase tracking-wider bg-[#1a1f29] hover:bg-[#252c3b] border border-white/15 text-[#d8d0c4] cursor-pointer shrink-0"
              >
                Close [Esc]
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. ARCHIVE VAULT COMBINATION KEYPAD
  if (archiveKeypadOpen) {
    const pressDigit = (d: string) => {
      setErrorMsg(null);
      if (digits.length < 4) setDigits((prev) => prev + d);
    };

    const handleSubmit = () => {
      const ok = onSubmitArchiveCode(digits);
      if (ok) {
        setDigits('');
        setErrorMsg(null);
      } else {
        setErrorMsg('Invalid combination. Check the Music Room & Nursery notes.');
        setDigits('');
      }
    };

    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(5, 7, 10, 0.86)' }}
        role="dialog"
        aria-modal="true"
        aria-label="Locked Archive Keypad"
      >
        <div className="w-full max-w-xs bg-[#11141b] border border-[#c98a3c]/40 p-6 max-h-[90vh] overflow-y-auto horror-scroll">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base text-[#ede5d8] tracking-wider">Archive Vault Lock</h2>
            <button
              type="button"
              onClick={() => {
                setDigits('');
                setErrorMsg(null);
                setArchiveKeypadOpen(false);
              }}
              className="text-xs text-[#9a9387] hover:text-[#ede5d8] cursor-pointer"
            >
              Close
            </button>
          </div>

          <div className="h-12 bg-[#080a0e] border border-white/15 flex items-center justify-center font-mono-num text-2xl tracking-[0.45em] text-[#e3b859] mb-4">
            {digits.padEnd(4, '·')}
          </div>

          {errorMsg && <p className="text-xs text-[#e05d5d] mb-3 leading-snug">{errorMsg}</p>}

          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'].map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  if (key === 'C') {
                    setDigits('');
                    setErrorMsg(null);
                  } else if (key === 'OK') {
                    handleSubmit();
                  } else {
                    pressDigit(key);
                  }
                }}
                className={`py-3 text-sm font-mono-num font-semibold border cursor-pointer transition-colors ${
                  key === 'OK'
                    ? 'bg-[#9e2a2b] hover:bg-[#b53334] border-[#c98a3c]/40 text-[#f5efe6]'
                    : 'bg-[#171b24] hover:bg-[#232936] border-white/10 text-[#ede5d8]'
                }`}
              >
                {key}
              </button>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-[#8f887d] text-center">
            Clues lie in the Upper Music Room &amp; Abandoned Nursery.
          </p>
        </div>
      </div>
    );
  }

  // 4. RECOVERED DOCUMENT READER
  if (activeDocumentId) {
    const doc = ITEM_BY_ID[activeDocumentId];
    if (!doc) return null;
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(5, 7, 10, 0.86)' }}
        role="dialog"
        aria-modal="true"
        aria-label={doc.name}
      >
        <div className="w-full max-w-lg bg-[#191612] border border-[#c98a3c]/45 p-6 max-h-[90vh] overflow-y-auto horror-scroll">
          <div className="text-[11px] uppercase tracking-[0.16em] text-[#c98a3c]">
            Recovered Document
          </div>
          <h2 className="font-display text-xl text-[#ede5d8] mt-1">{doc.name}</h2>
          <p className="mt-4 text-sm text-[#e0d5c3] leading-relaxed whitespace-pre-line">
            {doc.documentText}
          </p>
          <div className="mt-6 flex justify-end">
            <button
              type="button"
              onClick={() => setActiveDocumentId(null)}
              className="px-5 py-2 text-xs font-semibold uppercase tracking-wider bg-[#2a231c] hover:bg-[#382e24] border border-[#c98a3c]/50 text-[#f0dec2] cursor-pointer"
            >
              Keep in Journal [Esc]
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
