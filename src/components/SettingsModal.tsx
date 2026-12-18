import React, { useState } from 'react';
import type { QualityLevel } from '../game/core/types';
import { isPersistentStorageAvailable } from '../game/save/saveSystem';
import { useGameStore } from '../stores/gameStore';

interface SettingsModalProps {
  onApplySettings: () => void;
}

const QUALITIES: QualityLevel[] = ['low', 'medium', 'high', 'ultra'];

export const SettingsModal: React.FC<SettingsModalProps> = ({ onApplySettings }) => {
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const settings = useGameStore((s) => s.settings);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const resetSettings = useGameStore((s) => s.resetSettings);
  const hasSave = useGameStore((s) => s.hasSave);
  const wipeSaveData = useGameStore((s) => s.wipeSaveData);

  const [confirmClear, setConfirmClear] = useState(false);

  if (!settingsOpen) return null;

  const storagePersistent = isPersistentStorageAvailable();

  const update = (patch: Partial<typeof settings>) => {
    updateSettings(patch);
    onApplySettings();
  };

  const handleResetDefaults = () => {
    resetSettings();
    onApplySettings();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(5, 7, 10, 0.88)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <div className="w-full max-w-lg bg-[#11141b] border border-white/15 p-6 max-h-[86vh] overflow-y-auto horror-scroll">
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <h2 className="font-display text-xl text-[#ede5d8] tracking-wide">Settings</h2>
          <button
            type="button"
            onClick={() => {
              setConfirmClear(false);
              setSettingsOpen(false);
            }}
            className="text-sm text-[#9a9387] hover:text-[#ede5d8] px-2 py-1 cursor-pointer"
          >
            Done
          </button>
        </div>

        <div className="space-y-5 mt-5 text-sm">
          {/* Audio */}
          <div className="space-y-3">
            <h3 className="text-xs uppercase tracking-[0.16em] text-[#c98a3c]">Audio</h3>
            <label className="block">
              <div className="flex justify-between text-xs text-[#c8c0b4] mb-1">
                <span>Master Volume</span>
                <span className="font-mono-num">{Math.round(settings.masterVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) => update({ masterVolume: Number(e.target.value) })}
                className="w-full accent-[#c98a3c]"
              />
            </label>
            <label className="block">
              <div className="flex justify-between text-xs text-[#c8c0b4] mb-1">
                <span>Music &amp; Ambience</span>
                <span className="font-mono-num">{Math.round(settings.musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.musicVolume}
                onChange={(e) => update({ musicVolume: Number(e.target.value) })}
                className="w-full accent-[#c98a3c]"
              />
            </label>
            <label className="block">
              <div className="flex justify-between text-xs text-[#c8c0b4] mb-1">
                <span>Sound Effects</span>
                <span className="font-mono-num">{Math.round(settings.sfxVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.sfxVolume}
                onChange={(e) => update({ sfxVolume: Number(e.target.value) })}
                className="w-full accent-[#c98a3c]"
              />
            </label>
          </div>

          {/* Controls */}
          <div className="space-y-3 pt-4 border-t border-white/10">
            <h3 className="text-xs uppercase tracking-[0.16em] text-[#c98a3c]">Controls &amp; Camera</h3>
            <label className="block">
              <div className="flex justify-between text-xs text-[#c8c0b4] mb-1">
                <span>Mouse Sensitivity</span>
                <span className="font-mono-num">{settings.mouseSensitivity.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.4}
                step={0.05}
                value={settings.mouseSensitivity}
                onChange={(e) => update({ mouseSensitivity: Number(e.target.value) })}
                className="w-full accent-[#c98a3c]"
              />
            </label>
            <label className="block">
              <div className="flex justify-between text-xs text-[#c8c0b4] mb-1">
                <span>Touch Look Sensitivity</span>
                <span className="font-mono-num">{settings.touchSensitivity.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.4}
                step={0.05}
                value={settings.touchSensitivity}
                onChange={(e) => update({ touchSensitivity: Number(e.target.value) })}
                className="w-full accent-[#c98a3c]"
              />
            </label>
            <label className="block">
              <div className="flex justify-between text-xs text-[#c8c0b4] mb-1">
                <span>Mobile Controls Scale</span>
                <span className="font-mono-num">{settings.mobileButtonScale.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.8}
                max={1.3}
                step={0.05}
                value={settings.mobileButtonScale}
                onChange={(e) => update({ mobileButtonScale: Number(e.target.value) })}
                className="w-full accent-[#c98a3c]"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-[#c8c0b4] py-1 cursor-pointer">
              <span>Camera Head Bob</span>
              <input
                type="checkbox"
                checked={settings.headBob}
                onChange={(e) => update({ headBob: e.target.checked })}
                className="w-4 h-4 accent-[#c98a3c]"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-[#c8c0b4] py-1 cursor-pointer">
              <span>Story Mode (Animated Intro &amp; Ending)</span>
              <input
                type="checkbox"
                checked={settings.storyMode}
                onChange={(e) => update({ storyMode: e.target.checked })}
                className="w-4 h-4 accent-[#c98a3c]"
              />
            </label>
          </div>

          {/* Graphics Quality */}
          <div className="space-y-2.5 pt-4 border-t border-white/10">
            <h3 className="text-xs uppercase tracking-[0.16em] text-[#c98a3c]">Graphics Quality</h3>
            <div className="grid grid-cols-4 gap-1 p-1 bg-[#0b0d12] border border-white/10">
              {QUALITIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => update({ quality: q })}
                  className={`py-2 text-xs uppercase tracking-wider cursor-pointer ${
                    settings.quality === q
                      ? 'bg-[#2a231c] text-[#f0dec2] border border-[#c98a3c]/60'
                      : 'text-[#9a9387] hover:text-[#ede5d8] border border-transparent'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Save Management & Reset */}
          <div className="pt-4 border-t border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-[#ede5d8] font-medium">Saved Campaign</div>
                <div className="text-[11px] text-[#8f887d]">
                  {!storagePersistent
                    ? 'Browser storage is restricted — progress persists only for this session.'
                    : hasSave
                    ? 'A local save slot is stored in this browser.'
                    : 'No active save data.'}
                </div>
              </div>
              {hasSave && (
                confirmClear ? (
                  <button
                    type="button"
                    onClick={() => {
                      wipeSaveData();
                      setConfirmClear(false);
                    }}
                    className="px-3 py-1.5 text-xs bg-[#9e2a2b] text-[#f5efe6] cursor-pointer whitespace-nowrap"
                  >
                    Confirm Clear
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="px-3 py-1.5 text-xs border border-white/15 text-[#c8c0b4] hover:text-[#ede5d8] cursor-pointer whitespace-nowrap"
                  >
                    Clear Save
                  </button>
                )
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={handleResetDefaults}
                className="px-3 py-1.5 text-xs border border-white/15 text-[#c8c0b4] hover:text-[#ede5d8] cursor-pointer"
              >
                Reset Defaults
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
