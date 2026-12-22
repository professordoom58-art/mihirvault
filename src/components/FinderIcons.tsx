"use client";

import React from "react";

/**
 * Pixel-crisp macOS vibrant sky-blue folder icon matching the reference design.
 */
export function MacFolderIcon({
  className = "w-[88px] h-[72px]",
  highlighted = false,
}: {
  className?: string;
  highlighted?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 112 90"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} transition-transform duration-150 ${
        highlighted ? "scale-105" : ""
      }`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="macFolderBack" x1="56" y1="6" x2="56" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#35A9F4" />
          <stop offset="100%" stopColor="#2A95DF" />
        </linearGradient>
        <linearGradient id="macFolderFront" x1="56" y1="18" x2="56" y2="84" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#58C5FF" />
          <stop offset="55%" stopColor="#45B9FF" />
          <stop offset="100%" stopColor="#39AEFA" />
        </linearGradient>
        <filter id="folderSoftShadow" x="0" y="2" width="112" height="88" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#1E88D8" floodOpacity="0.18" />
        </filter>
      </defs>
      <g filter="url(#folderSoftShadow)">
        <path
          d="M11 14C11 9.58172 14.5817 6 19 6H38.8C41.3 6 43.65 7.18 45.15 9.18L48.4 13.5C49.5 14.95 51.2 15.8 53.02 15.8H93C97.4183 15.8 101 19.3817 101 23.8V35H11V14Z"
          fill="url(#macFolderBack)"
        />
        <rect
          x="11"
          y="18.5"
          width="90"
          height="63.5"
          rx="8.5"
          fill="url(#macFolderFront)"
        />
        <path
          d="M19.5 19.5H92.5"
          stroke="rgba(255,255,255,0.42)"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

/**
 * Clean macOS-styled spreadsheet document icon (.xlsx / .xlsm / .csv)
 */
export function MacSheetFileIcon({
  extension,
  hasPivot = false,
  hasQuery = false,
  className = "w-[74px] h-[74px]",
}: {
  extension: string;
  hasPivot?: boolean;
  hasQuery?: boolean;
  className?: string;
}) {
  const isCsv = extension.toLowerCase() === ".csv";
  const badgeColor = isCsv ? "#0EA5E9" : "#189E59";
  const badgeText = extension.replace(".", "").toUpperCase() || "XLSX";

  return (
    <svg
      viewBox="0 0 88 88"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <filter id="docShadow" x="6" y="4" width="76" height="82" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="4" stdDeviation="3.5" floodColor="#000000" floodOpacity="0.11" />
        </filter>
      </defs>
      <g filter="url(#docShadow)">
        <path
          d="M19 14C19 10.6863 21.6863 8 25 8H53.2C54.79 8 56.32 8.63 57.44 9.76L69.24 21.56C70.37 22.68 71 24.21 71 25.8V74C71 77.3137 68.3137 80 65 80H25C21.6863 80 19 77.3137 19 74V14Z"
          fill="#FFFFFF"
          stroke="#E4E4E8"
          strokeWidth="1.2"
        />
        <path
          d="M54 8.5V20.5C54 22.7091 55.7909 24.5 58 24.5H70.5"
          fill="#F1F1F4"
        />
        <path
          d="M54 8.5V20.5C54 22.7091 55.7909 24.5 58 24.5H70.5"
          stroke="#E2E2E8"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />

        <rect x="27" y="30" width="36" height="22" rx="3" fill={isCsv ? "#F0F9FF" : "#F0FDF4"} stroke={isCsv ? "#BAE6FD" : "#BBF7D0"} strokeWidth="1" />
        <line x1="27" y1="37" x2="63" y2="37" stroke={isCsv ? "#7DD3FC" : "#86EFAC"} strokeWidth="1" />
        <line x1="27" y1="44.5" x2="63" y2="44.5" stroke={isCsv ? "#BAE6FD" : "#BBF7D0"} strokeWidth="1" />
        <line x1="39" y1="30" x2="39" y2="52" stroke={isCsv ? "#BAE6FD" : "#BBF7D0"} strokeWidth="1" />
        <line x1="51" y1="30" x2="51" y2="52" stroke={isCsv ? "#BAE6FD" : "#BBF7D0"} strokeWidth="1" />

        <rect x="25" y="58" width="40" height="14" rx="4" fill={badgeColor} />
        <text
          x="45"
          y="67.5"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="8.5"
          fontWeight="700"
          fontFamily="-apple-system, BlinkMacSystemFont, sans-serif"
          letterSpacing="0.04em"
        >
          {badgeText.slice(0, 5)}
        </text>

        {(hasPivot || hasQuery) && (
          <circle
            cx="65"
            cy="15"
            r="5.5"
            fill={hasPivot ? "#48BCFF" : "#8B5CF6"}
            stroke="#FFFFFF"
            strokeWidth="1.8"
          />
        )}
      </g>
    </svg>
  );
}

export function FinderGridIcon({ active }: { active: boolean }) {
  const stroke = active ? "#18181B" : "#8E8E93";
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="2.2" y="2.2" width="6.2" height="6.2" rx="1.3" stroke={stroke} strokeWidth="1.6" />
      <rect x="11.6" y="2.2" width="6.2" height="6.2" rx="1.3" stroke={stroke} strokeWidth="1.6" />
      <rect x="2.2" y="11.6" width="6.2" height="6.2" rx="1.3" stroke={stroke} strokeWidth="1.6" />
      <rect x="11.6" y="11.6" width="6.2" height="6.2" rx="1.3" stroke={stroke} strokeWidth="1.6" />
    </svg>
  );
}

export function FinderListIcon({ active }: { active: boolean }) {
  const stroke = active ? "#18181B" : "#8E8E93";
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <line x1="2.5" y1="3.5" x2="17.5" y2="3.5" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" />
      <line x1="2.5" y1="7.8" x2="17.5" y2="7.8" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" />
      <line x1="2.5" y1="12.2" x2="17.5" y2="12.2" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" />
      <line x1="2.5" y1="16.5" x2="17.5" y2="16.5" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
