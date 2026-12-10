import React from 'react';

interface TewaMascotProps {
  mood?: 'happy' | 'cheering' | 'encouraging' | 'thinking';
  size?: number;
  className?: string;
}

/**
 * Friendly original mascot "Tewa-chan" (てわちゃん) — an expressive signing companion
 * inspired by Duolingo's friendly learning coach, crafted in warm coral & jade tones.
 */
export const TewaMascot: React.FC<TewaMascotProps> = ({
  mood = 'happy',
  size = 96,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`tewa-mascot ${className}`}
      aria-hidden="true"
    >
      {/* Soft shadow */}
      <ellipse cx="60" cy="110" rx="34" ry="7" fill="rgba(27,34,48,0.12)" />

      {/* Left waving hand */}
      <g
        transform={
          mood === 'cheering'
            ? 'translate(16, 42) rotate(-28)'
            : mood === 'encouraging'
              ? 'translate(18, 60) rotate(-10)'
              : 'translate(16, 54) rotate(-18)'
        }
      >
        <rect x="0" y="0" width="22" height="26" rx="11" fill="#F8D8BE" stroke="#1B2230" strokeWidth="3" />
        <rect x="3" y="-11" width="6" height="14" rx="3" fill="#F8D8BE" stroke="#1B2230" strokeWidth="2.5" />
        <rect x="10" y="-13" width="6" height="16" rx="3" fill="#F8D8BE" stroke="#1B2230" strokeWidth="2.5" />
      </g>

      {/* Right waving hand */}
      <g
        transform={
          mood === 'cheering'
            ? 'translate(84, 34) rotate(24)'
            : mood === 'thinking'
              ? 'translate(74, 72) rotate(-15)'
              : 'translate(82, 50) rotate(18)'
        }
      >
        <rect x="0" y="0" width="22" height="26" rx="11" fill="#F8D8BE" stroke="#1B2230" strokeWidth="3" />
        <rect x="5" y="-13" width="6" height="16" rx="3" fill="#F8D8BE" stroke="#1B2230" strokeWidth="2.5" />
        <rect x="12" y="-11" width="6" height="14" rx="3" fill="#F8D8BE" stroke="#1B2230" strokeWidth="2.5" />
      </g>

      {/* Body (plump vibrant emerald/teal rounded character) */}
      <rect x="26" y="22" width="68" height="82" rx="34" fill="#58CC02" stroke="#1B2230" strokeWidth="3.5" />
      {/* Belly patch */}
      <ellipse cx="60" cy="80" rx="22" ry="18" fill="#DDF8C6" />
      {/* Little head tuft */}
      <path d="M54 22 C54 11, 64 10, 62 22" fill="#58CC02" stroke="#1B2230" strokeWidth="3" strokeLinecap="round" />
      <path d="M62 22 C66 12, 74 14, 68 23" fill="#58CC02" stroke="#1B2230" strokeWidth="3" strokeLinecap="round" />

      {/* Face white mask */}
      <ellipse cx="47" cy="52" rx="14" ry="15" fill="#FFFFFF" />
      <ellipse cx="73" cy="52" rx="14" ry="15" fill="#FFFFFF" />

      {/* Eyes */}
      {mood === 'cheering' ? (
        <>
          <path d="M40 53 Q47 44 54 53" stroke="#1B2230" strokeWidth="3.5" strokeLinecap="round" fill="none" />
          <path d="M66 53 Q73 44 80 53" stroke="#1B2230" strokeWidth="3.5" strokeLinecap="round" fill="none" />
        </>
      ) : (
        <>
          <circle cx="48" cy="52" r="6" fill="#1B2230" />
          <circle cx="46" cy="50" r="2.2" fill="#FFFFFF" />
          <circle cx="72" cy="52" r="6" fill="#1B2230" />
          <circle cx="70" cy="50" r="2.2" fill="#FFFFFF" />
        </>
      )}

      {/* Rosy cheeks */}
      <ellipse cx="36" cy="63" rx="5.5" ry="3.5" fill="rgba(224,90,71,0.35)" />
      <ellipse cx="84" cy="63" rx="5.5" ry="3.5" fill="rgba(224,90,71,0.35)" />

      {/* Mouth / Beak-smile */}
      {mood === 'encouraging' ? (
        <path d="M54 67 Q60 63 66 67" stroke="#1B2230" strokeWidth="3" strokeLinecap="round" fill="none" />
      ) : mood === 'cheering' ? (
        <path d="M51 63 Q60 76 69 63 Z" fill="#FF9600" stroke="#1B2230" strokeWidth="2.8" strokeLinejoin="round" />
      ) : (
        <path d="M53 64 Q60 72 67 64" stroke="#1B2230" strokeWidth="3.2" strokeLinecap="round" fill="none" />
      )}

      {/* Coral scarf */}
      <path d="M32 76 Q60 88 88 76 L86 84 Q60 95 34 84 Z" fill="#E05A47" stroke="#1B2230" strokeWidth="2.5" />
    </svg>
  );
};
