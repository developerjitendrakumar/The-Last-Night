import React, { useState } from 'react';
import { ITEM_BY_ID, PUZZLE_HINTS } from '../game/core/constants';
import { ITEM_PURPOSE_MAP } from '../game/mechanics/gameplaySystems';
import { useGameStore } from '../stores/gameStore';
import { ItemIcon } from './ItemIcons';

interface InventoryModalProps {
  onClose: () => void;
  onEquip: (id: string) => void;
  onUse: (id: string) => void;
  onDrop: (id: string) => void;
  onInspect: (id: string) => void;
  onRecoverDropped: (id?: string) => void;
}

type TabFilter = 'items' | 'resources' | 'documents' | 'objectives' | 'dropped';

const FLOOR_LABELS: Record<string, string> = {
  basement: 'Basement',
  ground: 'Ground Floor',
  upper: 'Upper Floor',
  attic: 'Attic',
  outdoor: 'Estate Grounds',
};

export const InventoryModal: React.FC<InventoryModalProps> = ({
  onClose,
  onEquip,
  onUse,
  onDrop,
  onInspect,
  onRecoverDropped,
}) => {
  const inventoryIds = useGameStore((s) => s.inventoryIds);
  const equippedItemId = useGameStore((s) => s.equippedItemId);
  const hasFlashlight = useGameStore((s) => s.hasFlashlight);
  const flashlightBattery = useGameStore((s) => s.flashlightBattery);
  const stamina = useGameStore((s) => s.stamina);
  const checkpointName = useGameStore((s) => s.checkpointName);
  const droppedItems = useGameStore((s) => s.droppedItems);
  const puzzles = useGameStore((s) => s.puzzles);

  const [tab, setTab] = useState<TabFilter>('items');
  const [selectedId, setSelectedId] = useState<string | null>(equippedItemId ?? inventoryIds[0] ?? null);

  const items = inventoryIds
    .map((id) => ITEM_BY_ID[id])
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const filtered =
    tab === 'items'
      ? items.filter((i) => i.category === 'key' || i.category === 'tool')
      : tab === 'resources'
      ? items.filter((i) => i.category === 'equipment' || i.consumable)
      : tab === 'documents'
      ? items.filter((i) => Boolean(i.documentText))
      : items;

  const selected =
    selectedId && ITEM_BY_ID[selectedId] && inventoryIds.includes(selectedId)
      ? ITEM_BY_ID[selectedId]
      : filtered[0] ?? null;

  const equippedDef = equippedItemId ? ITEM_BY_ID[equippedItemId] : null;
  const purpose = selected ? ITEM_PURPOSE_MAP[selected.id] : null;

  const tabs: { id: TabFilter; label: string }[] = [
    { id: 'items', label: 'Items' },
    { id: 'resources', label: 'Resources' },
    { id: 'documents', label: 'Documents' },
    { id: 'objectives', label: 'Objectives' },
    { id: 'dropped', label: droppedItems.length > 0 ? `Dropped (${droppedItems.length})` : 'Dropped' },
  ];

  // Live readiness for all 3 independent escape routes
  const routes = [
    {
      title: 'Route A · Main Iron Gate',
      steps: [
        { label: 'Repair Diesel Generator', done: puzzles.generator },
        { label: 'Disable Upper Security Terminal', done: puzzles.security_system },
        { label: 'Crack Locked Archive (4729) & Take Gate Key', done: puzzles.archive_code || inventoryIds.includes('main_gate_key') },
      ],
    },
    {
      title: 'Route B · Garage Escape Sedan',
      steps: [
        { label: 'Repair Diesel Generator', done: puzzles.generator },
        { label: 'Pry Attic Storage (Hammer) & Fit 12V Battery', done: puzzles.carPartsInstalled.includes('car_battery') || inventoryIds.includes('car_battery') },
        { label: 'Drain Sump & Find Ignition Key in Secret Lab', done: puzzles.carPartsInstalled.includes('car_ignition_key') || inventoryIds.includes('car_ignition_key') },
      ],
    },
    {
      title: 'Route C · Underground Storm Tunnel',
      steps: [
        { label: 'Drain Flooded Basement Water Pump (Wrench)', done: puzzles.water_system },
        { label: 'Cut Grate Chains (Prison Bolt Cutters)', done: puzzles.tunnelStepsCompleted.includes('bolt_cutters') || inventoryIds.includes('bolt_cutters') },
        { label: 'Unscrew Secret Attic & Fit Valve Wheel', done: puzzles.tunnelStepsCompleted.includes('tunnel_valve_wheel') || inventoryIds.includes('tunnel_valve_wheel') },
      ],
    },
  ];

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(5, 7, 10, 0.88)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Inventory"
    >
      <div className="w-full max-w-3xl bg-[#10131a] border border-[#c98a3c]/35 flex flex-col max-h-[88vh] shadow-2xl">
        {/* Top Equipped & Condition Header (inspired by tactile survival-horror case) */}
        <div className="px-5 py-4 border-b border-white/10 bg-[#0b0e14] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 bg-[#151923] border border-[#c98a3c]/45 flex items-center justify-center shrink-0">
              {equippedDef ? (
                <ItemIcon itemId={equippedDef.id} className="w-11 h-11" />
              ) : hasFlashlight ? (
                <ItemIcon itemId="flashlight" className="w-11 h-11" />
              ) : (
                <span className="text-[10px] uppercase text-[#6e6860]">Empty</span>
              )}
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.18em] text-[#c98a3c]">
                Equipped
              </div>
              <h2 className="font-display text-lg text-[#ede5d8] leading-tight">
                {equippedDef ? equippedDef.name : hasFlashlight ? 'Brass Flashlight' : 'Hands Empty'}
              </h2>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#9a9387] mt-0.5 font-mono-num">
                <span>Lamp {hasFlashlight ? `${flashlightBattery}%` : 'None'}</span>
                <span>·</span>
                <span>Stamina {stamina}%</span>
                <span>·</span>
                <span className="text-[#c9b492]">Checkpoint: {checkpointName}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs uppercase tracking-wider text-[#e6dfd3] bg-[#1a1f29] hover:bg-[#262d3c] border border-white/15 cursor-pointer"
          >
            Close [I]
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-5 py-2.5 border-b border-white/10 overflow-x-auto bg-[#0e1118]">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-1.5 text-xs uppercase tracking-wider font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-[#2a2219] text-[#f4e2c2] border border-[#c98a3c]/65'
                  : 'text-[#9a9387] hover:text-[#ede5d8] border border-transparent'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 horror-scroll">
          {tab === 'objectives' ? (
            <div className="space-y-5">
              {/* 3 Independent Escape Routes Tracker */}
              <div>
                <div className="text-[11px] uppercase tracking-[0.16em] text-[#c98a3c] mb-2.5">
                  Three Independent Escape Routes
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {routes.map((route) => (
                    <div key={route.title} className="p-3 bg-[#0b0e14] border border-white/10">
                      <div className="text-xs font-semibold text-[#ede5d8] mb-2">{route.title}</div>
                      <ul className="space-y-1.5">
                        {route.steps.map((s) => (
                          <li key={s.label} className="flex items-start gap-2 text-[11px] leading-snug">
                            <span className={s.done ? 'text-[#53b87a]' : 'text-[#736c63]'}>
                              {s.done ? '✓' : '○'}
                            </span>
                            <span className={s.done ? 'text-[#c9dec9]' : 'text-[#9a9387]'}>
                              {s.label}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>

              {/* Mansion Puzzles & Clues */}
              <div>
                <div className="text-[11px] uppercase tracking-[0.16em] text-[#c98a3c] mb-2.5">
                  Mansion Mechanisms &amp; Clues
                </div>
                <div className="space-y-2.5">
                  {PUZZLE_HINTS.map((h) => {
                    const done = puzzles[h.id];
                    return (
                      <div
                        key={h.id}
                        className="p-3 bg-[#0b0e14] border border-white/10 flex items-start justify-between gap-4"
                      >
                        <div>
                          <div className="text-xs font-semibold text-[#ede5d8]">{h.title}</div>
                          <p className="text-[11px] text-[#a89f93] mt-1 leading-relaxed">{h.hint}</p>
                        </div>
                        <span
                          className={`text-[11px] font-mono-num whitespace-nowrap shrink-0 ${
                            done ? 'text-[#53b87a]' : 'text-[#c98a3c]'
                          }`}
                        >
                          {done ? 'Solved' : 'Active'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : tab === 'dropped' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-[#0b0e14] border border-[#c98a3c]/30">
                <div>
                  <div className="text-xs font-semibold text-[#ede5d8]">
                    Misplaced &amp; Dropped Item Safeguard
                  </div>
                  <p className="text-[11px] text-[#9a9387] mt-0.5">
                    Dropped items stay where you left them in the mansion. If you ever misplace a crucial key or tool, return it safely to its original pedestal.
                  </p>
                </div>
                {droppedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onRecoverDropped()}
                    className="px-3.5 py-2 text-xs uppercase tracking-wider bg-[#2a2219] hover:bg-[#3a2e22] border border-[#c98a3c]/60 text-[#f4e2c2] cursor-pointer shrink-0"
                  >
                    Recover All ({droppedItems.length})
                  </button>
                )}
              </div>

              {droppedItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#8f887d] border border-white/10 bg-[#0b0e14]">
                  No items are currently dropped on the estate grounds.
                </div>
              ) : (
                <div className="space-y-2">
                  {droppedItems.map((entry) => {
                    const def = ITEM_BY_ID[entry.itemId];
                    if (!def) return null;
                    return (
                      <div
                        key={entry.itemId}
                        className="p-3 bg-[#0b0e14] border border-white/10 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-[#151923] border border-white/10 flex items-center justify-center shrink-0">
                            <ItemIcon itemId={def.id} className="w-8 h-8" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-[#ede5d8]">{def.name}</div>
                            <div className="text-[11px] text-[#9a9387]">
                              Left in {entry.roomName} ({FLOOR_LABELS[entry.floor] ?? entry.floor})
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRecoverDropped(entry.itemId)}
                          className="px-3 py-1.5 text-[11px] uppercase tracking-wider bg-[#1a1f29] hover:bg-[#272f3d] border border-[#c98a3c]/45 text-[#f0dec2] cursor-pointer shrink-0"
                        >
                          Return to Pedestal
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              {/* Visual Tactile Item Slot Grid (Left 7 cols) */}
              <div className="md:col-span-7">
                {filtered.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#8f887d] border border-white/10 bg-[#0b0e14]">
                    No items in this section yet. Explore the mansion to collect keys, tools, parts, and documents.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2.5">
                    {filtered.map((item) => {
                      const isSelected = selected?.id === item.id;
                      const isEquipped = equippedItemId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedId(item.id)}
                          aria-label={item.name}
                          className={`relative p-2.5 flex flex-col items-center justify-between border transition-colors cursor-pointer min-h-[108px] ${
                            isSelected
                              ? 'bg-[#1c1915] border-[#c98a3c]'
                              : 'bg-[#0b0e14] border-white/12 hover:border-white/30'
                          }`}
                        >
                          {isEquipped && (
                            <span className="absolute top-1.5 right-1.5 text-[9px] font-mono-num uppercase tracking-wider px-1 py-0.5 bg-[#9e2a2b] text-[#f5efe6]">
                              EQ
                            </span>
                          )}
                          <div className="my-auto pt-1">
                            <ItemIcon itemId={item.id} className="w-12 h-12" />
                          </div>
                          <span className="mt-1.5 text-[11px] font-medium text-[#e6dfd3] text-center leading-tight line-clamp-2">
                            {item.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Inspector Detail Pane (Right 5 cols) */}
              <div className="md:col-span-5 p-4 bg-[#0b0e14] border border-white/12 flex flex-col justify-between min-h-[260px]">
                {selected ? (
                  <>
                    <div>
                      <div className="flex items-center gap-3 pb-3 border-b border-white/10">
                        <div className="w-14 h-14 bg-[#141822] border border-[#c98a3c]/35 flex items-center justify-center shrink-0">
                          <ItemIcon itemId={selected.id} className="w-11 h-11" />
                        </div>
                        <div>
                          <div className="text-[10px] uppercase tracking-[0.16em] text-[#c98a3c]">
                            {selected.category}
                          </div>
                          <h3 className="font-display text-base text-[#ede5d8] leading-snug mt-0.5">
                            {selected.name}
                          </h3>
                        </div>
                      </div>

                      {purpose && (
                        <div className="mt-3 px-2.5 py-2 bg-[#16130f] border border-[#c98a3c]/30 text-[11px] text-[#e8d5b5]">
                          <span className="uppercase tracking-wider text-[10px] text-[#c98a3c] block mb-0.5">
                            Purpose
                          </span>
                          {purpose.summary}
                        </div>
                      )}

                      <p className="text-xs text-[#b8b0a3] mt-3 leading-relaxed">
                        {selected.description}
                      </p>
                      {selected.documentText && (
                        <div className="mt-3 p-2.5 bg-[#151310] border border-[#c98a3c]/25 text-[11px] text-[#e3d7c3] italic leading-relaxed line-clamp-4">
                          &ldquo;{selected.documentText}&rdquo;
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-4 mt-4 border-t border-white/10">
                      {selected.documentText || selected.consumable || equippedItemId !== selected.id ? (
                        <button
                          type="button"
                          onClick={() => onUse(selected.id)}
                          className="px-3.5 py-2 text-xs font-semibold uppercase tracking-wider bg-[#9e2a2b] hover:bg-[#b53334] text-[#f5efe6] cursor-pointer"
                        >
                          {selected.documentText ? 'Read' : selected.consumable ? 'Use' : 'Equip'}
                        </button>
                      ) : (
                        <span className="px-3 py-2 text-xs font-semibold uppercase tracking-wider bg-[#1a241d] border border-[#53b87a]/45 text-[#7ad19b]">
                          Equipped
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onInspect(selected.id)}
                        className="px-3 py-2 text-xs uppercase tracking-wider bg-[#221d16] hover:bg-[#31291f] border border-[#c98a3c]/60 text-[#f4e2c2] cursor-pointer"
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() => onDrop(selected.id)}
                        className="px-3 py-2 text-xs uppercase tracking-wider text-[#b8b0a3] hover:text-[#ede5d8] border border-white/10 cursor-pointer"
                      >
                        Drop
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="m-auto text-xs text-[#8f887d] text-center">
                    Select an item from the grid to inspect its purpose and actions.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
