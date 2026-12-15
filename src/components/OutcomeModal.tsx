import React from 'react';
import { DIFFICULTY_CONFIGS } from '../game/core/constants';
import { useGameStore } from '../stores/gameStore';

interface OutcomeModalProps {
  onReplay: () => void;
  onMainMenu: () => void;
}

export const OutcomeModal: React.FC<OutcomeModalProps> = ({ onReplay, onMainMenu }) => {
  const outcome = useGameStore((s) => s.outcome);
  const campaignMeta = useGameStore((s) => s.campaignMeta);

  if (!outcome) return null;

  const mins = Math.floor(outcome.elapsedSeconds / 60);
  const secs = Math.floor(outcome.elapsedSeconds % 60);
  const timeText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-30 flex items-end sm:items-center justify-center p-4 sm:p-8"
      style={{
        background: outcome.victory
          ? 'linear-gradient(180deg, rgba(6,8,12,0.22) 0%, rgba(6,8,12,0.82) 72%, rgba(6,8,12,0.95) 100%)'
          : 'rgba(6, 7, 10, 0.88)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={outcome.victory ? 'Escape Complete' : 'Game Over'}
    >
      <div className="w-full max-w-lg bg-[#10131a]/95 border border-white/15 p-6 sm:p-8 max-h-[90vh] overflow-y-auto horror-scroll">
        <div
          className={`text-xs uppercase tracking-[0.2em] ${
            outcome.victory ? 'text-[#c98a3c]' : 'text-[#c94747]'
          }`}
        >
          {outcome.victory ? 'You Survived The Last Night' : 'Trapped Forever'}
        </div>

        <h2 className="font-display text-2xl sm:text-3xl text-[#f0e9dd] mt-2 tracking-wide">
          {outcome.victory ? outcome.endingTitle : 'Game Over'}
        </h2>

        <p className="mt-3 text-sm text-[#c4bcb0] leading-relaxed">
          {outcome.victory
            ? outcome.endingSummary
            : 'The Keeper has sealed every exit. The mansion falls silent until the next guest awakens.'}
        </p>

        {/* Tabular Stats Row */}
        <div className="grid grid-cols-3 gap-3 py-4 my-5 border-y border-white/10">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#8f887d]">
              {outcome.victory ? 'Escape Time' : 'Time Survived'}
            </div>
            <div className="font-mono-num text-lg text-[#ede5d8] mt-0.5">{timeText}</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#8f887d]">
              {outcome.victory ? 'Endings Found' : 'Act Reached'}
            </div>
            <div className="font-mono-num text-lg text-[#ede5d8] mt-0.5">
              {outcome.victory ? `${campaignMeta.completedEndings.length} / 3` : `${outcome.actReached} / 5`}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#8f887d]">Puzzles Solved</div>
            <div className="font-mono-num text-lg text-[#ede5d8] mt-0.5">
              {outcome.puzzlesSolved} / {outcome.totalPuzzles}
            </div>
          </div>
        </div>

        <div className="text-xs text-[#8f887d] mb-5">
          Difficulty: {DIFFICULTY_CONFIGS[outcome.difficulty].label}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onReplay}
            className="px-6 py-2.5 bg-[#9e2a2b] hover:bg-[#b53334] text-[#f5efe6] text-xs font-semibold uppercase tracking-widest cursor-pointer"
          >
            {outcome.victory ? 'Play Again' : 'Try Again'}
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="px-5 py-2.5 bg-[#181c25] hover:bg-[#222835] border border-white/15 text-[#ede5d8] text-xs font-medium uppercase tracking-widest cursor-pointer"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
};
