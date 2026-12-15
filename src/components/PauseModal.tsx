import React from 'react';
import { DIFFICULTY_CONFIGS } from '../game/core/constants';
import { useGameStore } from '../stores/gameStore';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  onResume,
  onRestart,
  onMainMenu,
}) => {
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const difficulty = useGameStore((s) => s.difficulty);
  const act = useGameStore((s) => s.act);
  const roomName = useGameStore((s) => s.roomName);
  const elapsedSeconds = useGameStore((s) => s.elapsedSeconds);
  const attemptsRemaining = useGameStore((s) => s.attemptsRemaining);

  const mins = Math.floor(elapsedSeconds / 60);
  const secs = Math.floor(elapsedSeconds % 60);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(5, 7, 10, 0.84)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Game Paused"
    >
      <div className="w-full max-w-sm bg-[#11141b] border border-white/15 p-6 max-h-[90vh] overflow-y-auto horror-scroll">
        <div className="text-[11px] uppercase tracking-[0.18em] text-[#c98a3c]">Paused</div>
        <h2 className="font-display text-2xl text-[#ede5d8] mt-1 tracking-wide">The Last Night</h2>

        <div className="grid grid-cols-3 gap-2 py-4 my-4 border-y border-white/10 text-center">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#8f887d]">Act</div>
            <div className="font-mono-num text-sm text-[#ede5d8] mt-0.5">{act} / 5</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#8f887d]">Time</div>
            <div className="font-mono-num text-sm text-[#ede5d8] mt-0.5">
              {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#8f887d]">Nights</div>
            <div className="font-mono-num text-sm text-[#ede5d8] mt-0.5">{attemptsRemaining}</div>
          </div>
        </div>

        <div className="text-xs text-[#9a9387] mb-5">
          {roomName} · {DIFFICULTY_CONFIGS[difficulty].label} · Progress saved.
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 bg-[#9e2a2b] hover:bg-[#b53334] text-[#f5efe6] text-xs font-semibold uppercase tracking-widest cursor-pointer"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="w-full py-2.5 bg-[#181c25] hover:bg-[#222835] border border-white/15 text-[#ede5d8] text-xs font-medium uppercase tracking-widest cursor-pointer"
          >
            Settings
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 bg-[#181c25] hover:bg-[#222835] border border-white/15 text-[#ede5d8] text-xs font-medium uppercase tracking-widest cursor-pointer"
          >
            Restart Campaign
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="w-full py-2.5 text-[#a89f93] hover:text-[#ede5d8] text-xs uppercase tracking-widest cursor-pointer"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
};
