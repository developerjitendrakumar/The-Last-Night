import React from 'react';

interface ItemIconProps {
  itemId: string;
  className?: string;
}

export const ItemIcon: React.FC<ItemIconProps> = ({ itemId, className = 'w-12 h-12' }) => {
  switch (itemId) {
    case 'guest_room_key':
    case 'basement_key':
    case 'garage_key':
    case 'main_gate_key':
    case 'archive_key': {
      const palette =
        itemId === 'guest_room_key'
          ? { main: '#d5a858', hi: '#f2d99b', dark: '#735320' }
          : itemId === 'basement_key'
          ? { main: '#8c949c', hi: '#c5ccd4', dark: '#464d54' }
          : itemId === 'garage_key'
          ? { main: '#c9884c', hi: '#edb882', dark: '#6d411c' }
          : itemId === 'archive_key'
          ? { main: '#c85050', hi: '#f08a8a', dark: '#6e1e1e' }
          : { main: '#e2bd68', hi: '#fff0be', dark: '#7c5d1d' };
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <circle cx="28" cy="48" r="16" stroke={palette.main} strokeWidth="5.5" />
          <circle cx="28" cy="48" r="9" stroke={palette.hi} strokeWidth="2" opacity="0.7" />
          <circle cx="28" cy="48" r="4" fill={palette.dark} />
          <rect x="42" y="44" width="38" height="8" rx="2" fill={palette.main} />
          <rect x="44" y="45.5" width="34" height="2" fill={palette.hi} opacity="0.65" />
          <path
            d="M62 52v13h5v-7h5v10h6V52H62z"
            fill={palette.main}
            stroke={palette.dark}
            strokeWidth="1.5"
          />
          <rect x="45" y="42" width="4" height="12" rx="1" fill={palette.dark} />
        </svg>
      );
    }

    case 'car_ignition_key':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <rect x="14" y="34" width="26" height="28" rx="6" fill="#232833" stroke="#9ea8b8" strokeWidth="2.5" />
          <circle cx="23" cy="48" r="4" fill="#0d1016" stroke="#7d8696" strokeWidth="1.5" />
          <path d="M40 44h38l4 4-4 4H40v-8z" fill="#c7d0db" stroke="#5d6673" strokeWidth="1.5" />
          <path d="M54 52v5h5v-5m9 0v6h6v-6" stroke="#c7d0db" strokeWidth="3" />
          <rect x="44" y="46.5" width="31" height="2" fill="#5d6673" />
        </svg>
      );

    case 'flashlight':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <g transform="rotate(-28 48 48)">
            <rect x="14" y="40" width="46" height="16" rx="3" fill="#4f4232" stroke="#c9a05c" strokeWidth="2.5" />
            <path d="M60 36l16-6v36l-16-6V36z" fill="#705a3b" stroke="#dfc185" strokeWidth="2.5" />
            <ellipse cx="76" cy="48" rx="3.5" ry="15" fill="#fff0b8" />
            <rect x="30" y="37" width="10" height="4" rx="1" fill="#c98a3c" />
            <path d="M22 40v16M27 40v16M48 40v16" stroke="#2c2319" strokeWidth="2" />
          </g>
        </svg>
      );

    case 'hammer':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <g transform="rotate(-35 48 48)">
            <rect x="43" y="34" width="10" height="50" rx="3" fill="#6b4423" stroke="#3a2311" strokeWidth="2" />
            <rect x="43" y="64" width="10" height="16" rx="2" fill="#2c241e" />
            <path
              d="M24 22h34c7 0 13 4 17 11l-7 3c-4-4-8-5-12-5H24V22z"
              fill="#7c848e"
              stroke="#c5cdd6"
              strokeWidth="2"
            />
            <rect x="20" y="19" width="11" height="17" rx="2" fill="#9ea7b2" stroke="#474f59" strokeWidth="2" />
          </g>
        </svg>
      );

    case 'wrench':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <g transform="rotate(-38 48 48)">
            <rect x="42" y="32" width="12" height="48" rx="3" fill="#9e332d" stroke="#531715" strokeWidth="2" />
            <rect x="34" y="18" width="28" height="10" rx="2" fill="#8b949e" stroke="#414952" strokeWidth="2" />
            <rect x="38" y="28" width="20" height="8" rx="1" fill="#707982" stroke="#3a4149" strokeWidth="2" />
            <rect x="44" y="36" width="8" height="7" fill="#c9a05c" />
          </g>
        </svg>
      );

    case 'bolt_cutters':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <path d="M36 42L24 78" stroke="#9e2a2b" strokeWidth="7" strokeLinecap="round" />
          <path d="M60 42L72 78" stroke="#9e2a2b" strokeWidth="7" strokeLinecap="round" />
          <path d="M36 42L44 20l4 10-6 14z" fill="#8d96a0" stroke="#3e454e" strokeWidth="2" />
          <path d="M60 42L52 20l-4 10 6 14z" fill="#8d96a0" stroke="#3e454e" strokeWidth="2" />
          <circle cx="48" cy="40" r="5" fill="#c9a05c" stroke="#2c2419" strokeWidth="2" />
        </svg>
      );

    case 'screwdriver':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <g transform="rotate(-38 48 48)">
            <rect x="41" y="50" width="14" height="32" rx="5" fill="#c98a3c" stroke="#5c3b14" strokeWidth="2" />
            <rect x="43" y="54" width="10" height="24" rx="2" fill="#a86d26" />
            <rect x="46" y="16" width="4" height="34" fill="#c6ced8" stroke="#5d6672" strokeWidth="1.2" />
            <path d="M44 16h8l-1-6h-6l-1 6z" fill="#e2e8f0" />
          </g>
        </svg>
      );

    case 'fuse_cartridge':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <rect x="34" y="16" width="28" height="14" rx="2" fill="#c99c4a" stroke="#6d501d" strokeWidth="2" />
          <rect x="34" y="66" width="28" height="14" rx="2" fill="#c99c4a" stroke="#6d501d" strokeWidth="2" />
          <rect x="36" y="30" width="24" height="36" fill="#d8cfc0" stroke="#7d7468" strokeWidth="2" />
          <path d="M48 30v36" stroke="#c98a3c" strokeWidth="3" strokeDasharray="4 3" />
          <path d="M43 44l5-6-2 10 7-4-5 10" stroke="#9e2a2b" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'copper_wire':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <circle cx="48" cy="48" r="24" stroke="#b86b3a" strokeWidth="7" />
          <circle cx="48" cy="48" r="18" stroke="#df9362" strokeWidth="3.5" />
          <circle cx="48" cy="48" r="12" stroke="#85451d" strokeWidth="3" />
          <path d="M68 58c8 4 12 10 10 18" stroke="#df9362" strokeWidth="4" strokeLinecap="round" />
          <path d="M28 58c-7 5-10 11-7 18" stroke="#b86b3a" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );

    case 'fuel_canister':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <path d="M26 26h28l16 14v40H26V26z" fill="#9e2a2b" stroke="#e26a6a" strokeWidth="2" />
          <rect x="30" y="18" width="20" height="8" rx="2" fill="#701c1d" stroke="#d15a5a" strokeWidth="1.5" />
          <path d="M58 24l12 10-4 5-12-10 4-5z" fill="#c9a05c" />
          <path d="M34 44l28 28M62 44L34 72" stroke="#631617" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );

    case 'spark_plug':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <rect x="44" y="14" width="8" height="10" rx="2" fill="#c9a05c" />
          <rect x="38" y="24" width="20" height="26" rx="3" fill="#e6dfd3" stroke="#8a8278" strokeWidth="2" />
          <path d="M38 31h20M38 38h20" stroke="#5378a6" strokeWidth="2.5" />
          <rect x="34" y="50" width="28" height="12" rx="1" fill="#8b949e" stroke="#3f4750" strokeWidth="2" />
          <rect x="40" y="62" width="16" height="14" fill="#6b747e" stroke="#3a4149" strokeWidth="2" />
          <path d="M48 76v6h7v-4" stroke="#d4dce6" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case 'security_card':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <rect x="14" y="26" width="68" height="44" rx="4" fill="#1e2c3e" stroke="#6fa4d8" strokeWidth="2.5" />
          <rect x="14" y="34" width="68" height="9" fill="#0d141e" />
          <rect x="22" y="49" width="14" height="11" rx="2" fill="#d9b25f" />
          <path d="M42 52h30M42 58h20" stroke="#92bddf" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case 'car_battery':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <rect x="16" y="30" width="64" height="46" rx="3" fill="#232833" stroke="#6f7a8a" strokeWidth="2.5" />
          <rect x="24" y="22" width="12" height="8" rx="1" fill="#c94646" />
          <rect x="60" y="22" width="12" height="8" rx="1" fill="#5d8ec9" />
          <path d="M30 43v12M24 49h12M60 49h12" stroke="#e6dfd3" strokeWidth="3" strokeLinecap="round" />
          <path d="M49 40l-6 12h7l-4 12 10-15h-7l4-9z" fill="#e3b859" />
        </svg>
      );

    case 'tunnel_valve_wheel':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <circle cx="48" cy="48" r="28" stroke="#a63c33" strokeWidth="7" />
          <circle cx="48" cy="48" r="28" stroke="#df766c" strokeWidth="1.5" opacity="0.6" />
          <path d="M48 20v56M20 48h56M28 28l40 40M68 28L28 68" stroke="#852c25" strokeWidth="5" />
          <circle cx="48" cy="48" r="9" fill="#5e6772" stroke="#c9d2dc" strokeWidth="2" />
        </svg>
      );

    case 'battery_pack_1':
    case 'battery_pack_2':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <rect x="22" y="24" width="22" height="52" rx="3" fill="#243547" stroke="#c9a05c" strokeWidth="2" />
          <rect x="28" y="18" width="10" height="6" rx="1" fill="#d4dce6" />
          <rect x="52" y="24" width="22" height="52" rx="3" fill="#243547" stroke="#c9a05c" strokeWidth="2" />
          <rect x="58" y="18" width="10" height="6" rx="1" fill="#d4dce6" />
          <path d="M33 38l-4 10h5l-3 10 7-12h-5l3-8z" fill="#53b87a" />
          <path d="M63 38l-4 10h5l-3 10 7-12h-5l3-8z" fill="#53b87a" />
        </svg>
      );

    case 'medkit':
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <rect x="16" y="28" width="64" height="48" rx="4" fill="#d8d2c6" stroke="#7d776d" strokeWidth="2.5" />
          <path d="M36 28v-8h24v8" stroke="#7d776d" strokeWidth="4" />
          <path d="M48 39v26M35 52h26" stroke="#b53334" strokeWidth="8" strokeLinecap="square" />
        </svg>
      );

    default:
      // Aged documents / dossiers
      return (
        <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
          <path d="M24 14h34l14 14v54H24V14z" fill="#dfd2b8" stroke="#998462" strokeWidth="2.5" />
          <path d="M58 14v14h14" fill="#c7b594" stroke="#998462" strokeWidth="2" />
          <path d="M32 36h32M32 46h28M32 56h24" stroke="#5b4d38" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="58" cy="68" r="7" fill="#9e2a2b" stroke="#e07070" strokeWidth="1.5" />
        </svg>
      );
  }
};
