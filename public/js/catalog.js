// 게임 목록: 이름, 설명, 인원, 색, 아이콘
const S = 'stroke="#1A1633" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"';

const ICONS = {
  tag: `<svg viewBox="0 0 64 64"><path d="M6 40h9M4 47h11M8 33h7" ${S} fill="none"/><circle cx="25" cy="40" r="10" fill="#fff" ${S}/><circle cx="46" cy="30" r="13" fill="#FFC21A" ${S}/><path d="M41 27v1M51 27v1" ${S}/><path d="M42 35q4 3 8 0" ${S} fill="none"/><path d="M23 38v1M28 38v1" ${S}/><path d="M34 18l-4-6M40 14l-1-6M46 15l2-6" ${S}/></svg>`,
  bomb: `<svg viewBox="0 0 64 64"><circle cx="28" cy="38" r="17" fill="#1A1633" ${S}/><rect x="31" y="15" width="10" height="8" rx="2" transform="rotate(35 36 19)" fill="#fff" ${S}/><path d="M40 14q6-8 12-4" ${S} fill="none"/><path d="M54 4l1 5M60 9l-5 1M58 15l-4-3M51 2l1 5" stroke="#FFC21A" stroke-width="3.5" stroke-linecap="round"/><path d="M20 32q2-6 8-7" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none"/></svg>`,
  paint: `<svg viewBox="0 0 64 64"><g ${S}><rect x="6" y="20" width="12" height="12" fill="#fff"/><rect x="18" y="20" width="12" height="12" fill="#2ED3B7"/><rect x="30" y="20" width="12" height="12" fill="#2ED3B7"/><rect x="6" y="32" width="12" height="12" fill="#FF6FB5"/><rect x="18" y="32" width="12" height="12" fill="#2ED3B7"/><rect x="30" y="32" width="12" height="12" fill="#fff"/><rect x="6" y="44" width="12" height="12" fill="#FF6FB5"/><rect x="18" y="44" width="12" height="12" fill="#FF6FB5"/><rect x="30" y="44" width="12" height="12" fill="#fff"/></g><path d="M44 8h14v10H44z" fill="#2ED3B7" ${S}/><path d="M51 18v8l-6 4v8" ${S} fill="none"/></svg>`,
  sumo: `<svg viewBox="0 0 64 64"><ellipse cx="32" cy="42" rx="28" ry="16" fill="#fff" ${S}/><ellipse cx="32" cy="42" rx="20" ry="10" fill="none" stroke="#1A1633" stroke-width="2" stroke-dasharray="4 4"/><circle cx="22" cy="32" r="10" fill="#FF5A3C" ${S}/><circle cx="42" cy="30" r="10" fill="#4FB3FF" ${S}/><path d="M31 18l1 6M36 16l-1 6" ${S}/></svg>`,
  tron: `<svg viewBox="0 0 64 64"><path d="M6 54V30h16V12h20" stroke="#1A1633" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M6 54V30h16V12h20" stroke="#FFC21A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M58 8v26H40v20" stroke="#1A1633" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M58 8v26H40v20" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`,
  dodge: `<svg viewBox="0 0 64 64"><ellipse cx="22" cy="54" rx="13" ry="5" fill="none" stroke="#1A1633" stroke-width="3" stroke-dasharray="4 3"/><path d="M50 6L30 30" stroke="#fff" stroke-width="10" stroke-linecap="round"/><circle cx="27" cy="34" r="11" fill="#FF8A1F" ${S}/><circle cx="24" cy="31" r="2.5" fill="#1A1633"/><circle cx="31" cy="37" r="2" fill="#1A1633"/><circle cx="52" cy="48" r="7" fill="#fff" ${S}/></svg>`,
  coin: `<svg viewBox="0 0 64 64"><g ${S}><ellipse cx="26" cy="50" rx="16" ry="6" fill="#FFC21A"/><path d="M10 50v-6M42 50v-6" fill="none"/><ellipse cx="26" cy="44" rx="16" ry="6" fill="#FFC21A"/><ellipse cx="26" cy="37" rx="16" ry="6" fill="#FFC21A"/><circle cx="46" cy="20" r="13" fill="#FFE27A"/></g><path d="M46 13v14M42 17h6a3 3 0 010 6h-4" stroke="#1A1633" stroke-width="3" stroke-linecap="round" fill="none"/></svg>`,
  nunchi: `<svg viewBox="0 0 64 64"><path d="M6 10h28v20H18l-6 6v-6H6z" fill="#fff" ${S}/><path d="M28 26h30v20h-6v7l-7-7H28z" fill="#FFC21A" ${S}/><text x="20" y="25" font-family="Black Han Sans, sans-serif" font-size="15" text-anchor="middle" fill="#1A1633">3</text><text x="43" y="42" font-family="Black Han Sans, sans-serif" font-size="15" text-anchor="middle" fill="#1A1633">3</text></svg>`,
  reaction: `<svg viewBox="0 0 64 64"><circle cx="32" cy="36" r="22" fill="#fff" ${S}/><path d="M27 8h10M32 8v6M50 16l4-4" ${S}/><path d="M35 20l-9 18h8l-3 14 11-20h-8z" fill="#8EDB3B" ${S}/></svg>`,
  draw: `<svg viewBox="0 0 64 64"><path d="M6 46q8-14 16-4t14-4 10 6" ${S} fill="none"/><path d="M40 8l14 14-24 24-16 2 2-16z" fill="#fff" ${S}/><path d="M36 12l14 14" ${S}/><path d="M16 32l14 14" ${S}/></svg>`,
  liar: `<svg viewBox="0 0 64 64"><path d="M8 20q24-12 48 0q0 22-24 30Q8 42 8 20z" fill="#fff" ${S}/><path d="M17 26q4-4 9 0M38 26q4-4 9 0" ${S} fill="none"/><path d="M24 38q8 5 16 0" ${S} fill="none"/><path d="M50 50l8 8" ${S}/><circle cx="46" cy="46" r="6" fill="#FF5A3C" ${S}/></svg>`,
  omok: `<svg viewBox="0 0 64 64"><rect x="6" y="6" width="52" height="52" rx="4" fill="#F2C46B" ${S}/><path d="M6 19h52M6 32h52M6 45h52M19 6v52M32 6v52M45 6v52" stroke="#1A1633" stroke-width="1.6"/><g ${S}><circle cx="19" cy="45" r="5.5" fill="#1A1633"/><circle cx="32" cy="32" r="5.5" fill="#1A1633"/><circle cx="45" cy="19" r="5.5" fill="#1A1633"/><circle cx="19" cy="19" r="5.5" fill="#fff"/><circle cx="45" cy="45" r="5.5" fill="#fff"/></g></svg>`,
  fencing: `<svg viewBox="0 0 64 64"><path d="M8 56L50 14M56 56L14 14" stroke="#1A1633" stroke-width="7" stroke-linecap="round"/><path d="M8 56L50 14M56 56L14 14" stroke="#E8ECF4" stroke-width="3" stroke-linecap="round"/><g ${S}><circle cx="17" cy="47" r="6" fill="#C9C6D6"/><circle cx="47" cy="47" r="6" fill="#C9C6D6"/></g><path d="M50 14l6-6M14 14l-6-6" ${S}/></svg>`,
  f1: `<svg viewBox="0 0 64 64"><g ${S}><rect x="8" y="14" width="10" height="8" rx="2" fill="#1A1633"/><rect x="8" y="42" width="10" height="8" rx="2" fill="#1A1633"/><rect x="40" y="16" width="10" height="7" rx="2" fill="#1A1633"/><rect x="40" y="41" width="10" height="7" rx="2" fill="#1A1633"/><path d="M58 32L46 27 28 25 12 26v12l16 1 18-2z" fill="#FF5A3C"/><rect x="4" y="20" width="6" height="24" fill="#1A1633"/><rect x="54" y="22" width="5" height="20" fill="#1A1633"/><circle cx="30" cy="32" r="5" fill="#fff"/></g></svg>`,
  mugunghwa: `<svg viewBox="0 0 64 64"><g ${S}><path d="M32 40v20" fill="none"/><ellipse cx="32" cy="12" rx="10" ry="9" fill="#FF6FB5"/><ellipse cx="47" cy="23" rx="10" ry="9" fill="#FF6FB5"/><ellipse cx="41" cy="40" rx="10" ry="9" fill="#FF6FB5"/><ellipse cx="23" cy="40" rx="10" ry="9" fill="#FF6FB5"/><ellipse cx="17" cy="23" rx="10" ry="9" fill="#FF6FB5"/><circle cx="32" cy="27" r="9" fill="#fff"/></g><circle cx="29" cy="26" r="2" fill="#1A1633"/><circle cx="35" cy="26" r="2" fill="#1A1633"/></svg>`,
  soccer: `<svg viewBox="0 0 64 64"><path d="M4 10h18v44H4" fill="#fff" ${S}/><path d="M4 18h18M4 26h18M4 34h18M4 42h18M12 10v44" stroke="#1A1633" stroke-width="1.5"/><circle cx="42" cy="34" r="16" fill="#fff" ${S}/><path d="M42 26l7 5-3 8h-8l-3-8z" fill="#1A1633"/></svg>`,
  ox: `<svg viewBox="0 0 64 64"><circle cx="18" cy="32" r="12" fill="none" stroke="#1A1633" stroke-width="10"/><circle cx="18" cy="32" r="12" fill="none" stroke="#4FB3FF" stroke-width="5"/><path d="M38 20l20 24M58 20L38 44" stroke="#1A1633" stroke-width="10" stroke-linecap="round"/><path d="M38 20l20 24M58 20L38 44" stroke="#FF5A3C" stroke-width="5" stroke-linecap="round"/></svg>`,
  chairs: `<svg viewBox="0 0 64 64"><g ${S}><rect x="8" y="30" width="20" height="16" rx="3" fill="#FFC21A"/><path d="M8 30V12M28 30V12M8 16h20M12 46v12M24 46v12" fill="none"/><rect x="36" y="30" width="20" height="16" rx="3" fill="#fff"/><path d="M36 30V12M56 30V12M36 16h20M40 46v12M52 46v12" fill="none"/></g><path d="M30 6l3 4M34 4v5" stroke="#FF6FB5" stroke-width="3" stroke-linecap="round"/></svg>`,
  watergun: `<svg viewBox="0 0 64 64"><g ${S}><rect x="10" y="26" width="40" height="10" rx="4" fill="#4FB3FF"/><rect x="2" y="28" width="9" height="6" rx="2" fill="#fff"/><rect x="26" y="14" width="22" height="12" rx="6" fill="#FFC21A"/><path d="M38 36h9l-3 18h-8z" fill="#4FB3FF"/></g><path d="M0 22q-2 4 0 6" stroke="#4FB3FF" stroke-width="3" fill="none"/><circle cx="4" cy="44" r="3" fill="#4FB3FF"/><circle cx="10" cy="50" r="2" fill="#4FB3FF"/></svg>`,
  beans: `<svg viewBox="0 0 64 64"><g ${S}><path d="M6 36h44q0 18-22 18T6 36z" fill="#fff"/><path d="M40 6h18v26H40z" fill="#8A5A3A"/></g><g fill="#8EDB3B" stroke="#1A1633" stroke-width="2.5"><ellipse cx="18" cy="34" rx="5" ry="4"/><ellipse cx="28" cy="32" rx="5" ry="4"/><ellipse cx="38" cy="34" rx="5" ry="4"/></g><circle cx="44" cy="18" r="2.5" fill="#FFC21A"/><path d="M52 14l4-2M52 20h5" stroke="#1A1633" stroke-width="2.5" stroke-linecap="round"/></svg>`,
  minefield: `<svg viewBox="0 0 64 64"><g ${S}><path d="M4 58h56" fill="none"/><ellipse cx="22" cy="46" rx="14" ry="7" fill="#3A355A"/><circle cx="22" cy="42" r="4" fill="#FF5A3C"/><path d="M40 30a12 12 0 0118-10M44 34a7 7 0 0110-6" fill="none" stroke="#2ED3B7"/><circle cx="46" cy="40" r="5" fill="#fff"/></g></svg>`,
  sniper: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="20" fill="none" stroke="#1A1633" stroke-width="5"/><path d="M32 4v14M32 46v14M4 32h14M46 32h14" stroke="#1A1633" stroke-width="5" stroke-linecap="round"/><circle cx="32" cy="32" r="8" fill="#4FB3FF" ${S}/></svg>`,
  discs: `<svg viewBox="0 0 64 64"><g ${S}><path d="M32 10l4 6 7-2 1 7 7 2-3 7 5 5-6 4 2 7-7 1-1 7-7-3-4 6-4-6-7 3-1-7-7-1 2-7-6-4 5-5-3-7 7-2 1-7 7 2z" fill="#C9C6D6"/><circle cx="32" cy="34" r="6" fill="#fff"/></g><path d="M52 8l8 -4M54 14l8 0" stroke="#FF5A3C" stroke-width="3" stroke-linecap="round"/></svg>`,
  spider: `<svg viewBox="0 0 64 64"><g stroke="#1A1633" stroke-width="4" stroke-linecap="round" fill="none"><path d="M32 34L14 22 6 30M32 34L12 34 4 44M32 34L14 46 10 58M32 34L50 22 58 30M32 34L52 34 60 44M32 34L50 46 54 58"/></g><circle cx="32" cy="34" r="13" fill="#3A355A" ${S}/><circle cx="32" cy="34" r="7" fill="#8EDB3B"/></svg>`,
  chess: `<svg viewBox="0 0 64 64"><g stroke="#1A1633" stroke-width="3" stroke-linejoin="round"><path d="M20 10v10M15 14h10" fill="none"/><path d="M12 46c-5-9 1-18 8-18s13 9 8 18z" fill="#fff"/><path d="M8 56v-4q0-4 4-4h16q4 0 4 4v4z" fill="#fff"/><path d="M36 46c1-7 7-9 8-14l-4 3c-2 1-4 0-4.5-1.5-.5-2 .5-3.5 2.5-5l5-4-1-3c4-.5 8 1 10 4.5 3.5 6 4.5 12 4.5 20z" fill="#2B2640"/><path d="M34 56v-4q0-4 4-4h16q4 0 4 4v4z" fill="#2B2640"/></g></svg>`,
  snipe3d: `<svg viewBox="0 0 64 64"><path d="M6 44l30-10 4 4-28 14z" fill="#6B4E32" stroke="#1A1633" stroke-width="3" stroke-linejoin="round"/><path d="M34 33l24-8" stroke="#1A1633" stroke-width="4" stroke-linecap="round"/><rect x="18" y="26" width="16" height="7" rx="3" transform="rotate(-18 26 29)" fill="#2B2640" stroke="#1A1633" stroke-width="3"/><circle cx="48" cy="14" r="9" fill="#fff" stroke="#1A1633" stroke-width="3"/><path d="M48 7v14M41 14h14" stroke="#FF5A3C" stroke-width="2.5"/></svg>`,
  blocks: `<svg viewBox="0 0 64 64"><g ${S}><rect x="8" y="40" width="12" height="12" fill="#4FB3FF"/><rect x="20" y="40" width="12" height="12" fill="#4FB3FF"/><rect x="32" y="40" width="12" height="12" fill="#4FB3FF"/><rect x="44" y="40" width="12" height="12" fill="#4FB3FF"/><rect x="20" y="16" width="12" height="12" fill="#9A6BFF"/><rect x="8" y="28" width="12" height="12" fill="#9A6BFF"/><rect x="20" y="28" width="12" height="12" fill="#9A6BFF"/><rect x="32" y="28" width="12" height="12" fill="#9A6BFF"/><rect x="44" y="16" width="12" height="12" fill="#FFC21A"/><rect x="44" y="28" width="12" height="12" fill="#FFC21A"/></g><path d="M50 4v7M46 8l4 4 4-4" stroke="#1A1633" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`,
  onecard: `<svg viewBox="0 0 64 64"><g ${S}><rect x="8" y="12" width="28" height="40" rx="4" fill="#fff" transform="rotate(-14 22 32)"/><rect x="26" y="10" width="30" height="42" rx="4" fill="#fff" transform="rotate(10 41 31)"/></g><text x="41" y="38" font-family="Black Han Sans, sans-serif" font-size="20" text-anchor="middle" fill="#FF5A3C" transform="rotate(10 41 31)">1</text><path d="M16 26l3 5 3-5-3-4z" fill="#1A1633" transform="rotate(-14 22 32)"/></svg>`,
  mafia: `<svg viewBox="0 0 64 64"><circle cx="50" cy="13" r="8" fill="#FFE27A" ${S}/><circle cx="54" cy="10" r="6" fill="#2440CF"/><g ${S}><path d="M8 42q24 8 48 0" fill="none"/><path d="M12 42q-4-18 6-22 8-3 14 2 6-5 14-2 10 4 6 22" fill="#2B2640"/><path d="M14 36h36" stroke="#FF5A3C" stroke-width="5"/><path d="M4 44q28 12 56 0" fill="none"/></g></svg>`,
  halli: `<svg viewBox="0 0 64 64"><g ${S}><rect x="6" y="20" width="24" height="34" rx="4" fill="#fff"/><path d="M34 46q0-18 14-18t14 18z" fill="#FFC21A"/><path d="M32 46h32" fill="none"/><circle cx="48" cy="24" r="3.5" fill="#FFC21A"/></g><g stroke="#1A1633" stroke-width="2.5"><circle cx="13" cy="29" r="4" fill="#FF5A3C"/><circle cx="23" cy="29" r="4" fill="#FF5A3C"/><circle cx="18" cy="37" r="4" fill="#FF5A3C"/><circle cx="13" cy="45" r="4" fill="#FF5A3C"/><circle cx="23" cy="45" r="4" fill="#FF5A3C"/></g><path d="M40 14l-3-5M48 12V6M56 14l3-5" stroke="#1A1633" stroke-width="3" stroke-linecap="round"/></svg>`,
  wordchain: `<svg viewBox="0 0 64 64"><path d="M4 8h30v18H16l-6 6v-6H4z" fill="#fff" ${S}/><path d="M30 34h30v18h-6v6l-6-6H30z" fill="#8EDB3B" ${S}/><text x="19" y="22" font-family="Black Han Sans, sans-serif" font-size="12" text-anchor="middle" fill="#1A1633">기차</text><text x="45" y="48" font-family="Black Han Sans, sans-serif" font-size="12" text-anchor="middle" fill="#1A1633">차표</text><path d="M26 26q4 6 10 8" stroke="#1A1633" stroke-width="3" stroke-linecap="round" fill="none" stroke-dasharray="3 4"/></svg>`,
  apple: `<svg viewBox="0 0 64 64"><g ${S}><circle cx="22" cy="38" r="14" fill="#FF4B5C"/><circle cx="44" cy="30" r="14" fill="#FF4B5C"/><path d="M44 16q2-8 8-9" fill="none"/></g><path d="M44 16q-8-6-12 0 6 4 12 0z" fill="#7BD148" stroke="#1A1633" stroke-width="2.5" stroke-linejoin="round"/><text x="22" y="44" font-family="Black Han Sans, sans-serif" font-size="16" text-anchor="middle" fill="#fff">3</text><text x="44" y="36" font-family="Black Han Sans, sans-serif" font-size="16" text-anchor="middle" fill="#fff">7</text><rect x="4" y="12" width="56" height="44" rx="4" fill="none" stroke="#1A1633" stroke-width="2.5" stroke-dasharray="5 4"/></svg>`,
  typing: `<svg viewBox="0 0 64 64"><g ${S}><rect x="4" y="26" width="56" height="30" rx="5" fill="#fff"/></g><g fill="#1A1633"><rect x="10" y="32" width="7" height="6" rx="1.5"/><rect x="20" y="32" width="7" height="6" rx="1.5"/><rect x="30" y="32" width="7" height="6" rx="1.5"/><rect x="40" y="32" width="7" height="6" rx="1.5"/><rect x="50" y="32" width="5" height="6" rx="1.5"/><rect x="14" y="42" width="36" height="6" rx="2"/></g><path d="M8 18h30" stroke="#1A1633" stroke-width="4" stroke-linecap="round"/><path d="M42 12v12" stroke="#FF5A3C" stroke-width="4" stroke-linecap="round"/><text x="22" y="14" font-family="Black Han Sans, sans-serif" font-size="11" text-anchor="middle" fill="#1A1633">가나다</text></svg>`,
  bingo: `<svg viewBox="0 0 64 64"><rect x="6" y="6" width="52" height="52" rx="6" fill="#fff" ${S}/><path d="M23 6v52M41 6v52M6 23h52M6 41h52" stroke="#1A1633" stroke-width="2.5"/><g fill="#FFC21A" stroke="#1A1633" stroke-width="2.5"><circle cx="14.5" cy="14.5" r="6"/><circle cx="32" cy="32" r="6"/><circle cx="49.5" cy="49.5" r="6"/></g><path d="M10 10l44 44" stroke="#FF5A3C" stroke-width="4" stroke-linecap="round"/></svg>`,
  baseball: `<svg viewBox="0 0 64 64"><circle cx="24" cy="36" r="18" fill="#fff" ${S}/><path d="M12 22q8 14 0 28M36 22q-8 14 0 28" stroke="#FF5A3C" stroke-width="2.5" fill="none" stroke-dasharray="3 3"/><g ${S}><rect x="38" y="6" width="22" height="14" rx="4" fill="#FFC21A"/></g><text x="49" y="17" font-family="Black Han Sans, sans-serif" font-size="10" text-anchor="middle" fill="#1A1633">1S2B</text></svg>`,
  mines: `<svg viewBox="0 0 64 64"><g ${S}><rect x="6" y="6" width="52" height="52" rx="4" fill="#C9C6D6"/><rect x="6" y="32" width="26" height="26" fill="#fff"/><rect x="32" y="32" width="26" height="26" fill="#fff"/></g><text x="19" y="52" font-family="Black Han Sans, sans-serif" font-size="16" text-anchor="middle" fill="#2440CF">1</text><text x="45" y="52" font-family="Black Han Sans, sans-serif" font-size="16" text-anchor="middle" fill="#3FAE4A">2</text><circle cx="45" cy="19" r="7" fill="#1A1633"/><path d="M45 8v22M34 19h22M37 11l16 16M53 11L37 27" stroke="#1A1633" stroke-width="2.5" stroke-linecap="round"/><path d="M16 26V10l10 4-10 4" fill="#FF5A3C" stroke="#1A1633" stroke-width="2.5" stroke-linejoin="round"/></svg>`,
  quoridor: `<svg viewBox="0 0 64 64"><rect x="6" y="6" width="52" height="52" rx="5" fill="#C98A4B" ${S}/><g fill="#E8B77D"><rect x="11" y="11" width="11" height="11" rx="2"/><rect x="26.5" y="11" width="11" height="11" rx="2"/><rect x="42" y="11" width="11" height="11" rx="2"/><rect x="11" y="26.5" width="11" height="11" rx="2"/><rect x="26.5" y="26.5" width="11" height="11" rx="2"/><rect x="42" y="26.5" width="11" height="11" rx="2"/><rect x="11" y="42" width="11" height="11" rx="2"/><rect x="26.5" y="42" width="11" height="11" rx="2"/><rect x="42" y="42" width="11" height="11" rx="2"/></g><rect x="10" y="22.5" width="28" height="4" rx="1.5" fill="#FFC21A" stroke="#1A1633" stroke-width="2"/><rect x="38" y="26" width="4" height="28" rx="1.5" fill="#FFC21A" stroke="#1A1633" stroke-width="2"/><circle cx="32" cy="47.5" r="5" fill="#FF5A3C" stroke="#1A1633" stroke-width="2.5"/><circle cx="32" cy="16.5" r="5" fill="#4FB3FF" stroke="#1A1633" stroke-width="2.5"/></svg>`,
  chosung: `<svg viewBox="0 0 64 64"><rect x="6" y="12" width="52" height="40" rx="8" fill="#fff" ${S}/><text x="32" y="42" font-family="Black Han Sans, sans-serif" font-size="24" text-anchor="middle" fill="#1A1633">ㄱㅊ</text><circle cx="50" cy="14" r="9" fill="#FF5A3C" ${S}/><text x="50" y="19" font-family="Black Han Sans, sans-serif" font-size="13" text-anchor="middle" fill="#fff">?</text></svg>`,
  updown: `<svg viewBox="0 0 64 64"><circle cx="30" cy="36" r="20" fill="#1A1633"/><path d="M42 20q6-8 12-4" stroke="#1A1633" stroke-width="3" fill="none"/><path d="M53 11l3-4M56 16l5-1M51 8l-1-5" stroke="#FF5A3C" stroke-width="3" stroke-linecap="round"/><text x="30" y="43" font-family="Black Han Sans, sans-serif" font-size="18" text-anchor="middle" fill="#FFC21A">37</text><path d="M8 10l5-6 5 6M8 54l5 6 5-6" stroke="#1A1633" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  othello: `<svg viewBox="0 0 64 64"><rect x="6" y="6" width="52" height="52" rx="5" fill="#1F9D6B" ${S}/><path d="M32 6v52M6 32h52M19 6v52M45 6v52M6 19h52M6 45h52" stroke="#1A1633" stroke-width="1.6" opacity=".6"/><g stroke="#1A1633" stroke-width="2.5"><circle cx="25.5" cy="25.5" r="5" fill="#fff"/><circle cx="38.5" cy="38.5" r="5" fill="#fff"/><circle cx="38.5" cy="25.5" r="5" fill="#1A1633"/><circle cx="25.5" cy="38.5" r="5" fill="#1A1633"/></g></svg>`,
  indian: `<svg viewBox="0 0 64 64"><circle cx="32" cy="40" r="16" fill="#FFD7A8" ${S}/><rect x="22" y="6" width="20" height="28" rx="3" fill="#fff" ${S}/><text x="32" y="26" font-family="Black Han Sans, sans-serif" font-size="16" text-anchor="middle" fill="#E23D6D">7</text><circle cx="26" cy="42" r="2.2" fill="#1A1633"/><circle cx="38" cy="42" r="2.2" fill="#1A1633"/><path d="M27 49q5 3 10 0" stroke="#1A1633" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>`,
  zombie: `<svg viewBox="0 0 64 64"><g ${S}><path d="M14 30l-8 4M14 38l-8 6" stroke-width="7" stroke="#1A1633"/><path d="M14 30l-8 4M14 38l-8 6" stroke-width="3.5" stroke="#8EDB3B"/><circle cx="34" cy="34" r="22" fill="#8EDB3B"/><circle cx="27" cy="30" r="5" fill="#fff"/><circle cx="41" cy="28" r="6.5" fill="#fff"/><path d="M26 44h16M29 41v6M34 41v6M39 41v6" stroke-width="2.5"/></g><circle cx="28" cy="31" r="2" fill="#E23D6D"/><circle cx="42" cy="29" r="2.5" fill="#E23D6D"/></svg>`,
  balloon: `<svg viewBox="0 0 64 64"><g ${S}><path d="M32 8c13 0 21 10 21 21 0 13-10 23-21 23S11 42 11 29C11 18 19 8 32 8z" fill="#3D9BFF"/><path d="M32 52l-4 6h8z" fill="#3D9BFF"/><path d="M8 44c6 2 8 8 4 12M56 44c-6 2-8 8-4 12" fill="none" stroke="#7FD4FF" stroke-width="4"/></g><ellipse cx="24" cy="22" rx="5" ry="7" fill="#fff" opacity=".8" transform="rotate(-30 24 22)"/></svg>`,
  yut: `<svg viewBox="0 0 64 64"><g ${S}><rect x="8" y="10" width="9" height="44" rx="4.5" fill="#F2D3A0"/><rect x="21" y="10" width="9" height="44" rx="4.5" fill="#B9784A"/><rect x="34" y="10" width="9" height="44" rx="4.5" fill="#F2D3A0"/><rect x="47" y="10" width="9" height="44" rx="4.5" fill="#F2D3A0"/></g><path d="M12.5 18v6M12.5 30v6M38.5 40l0 6" stroke="#1A1633" stroke-width="3" stroke-linecap="round"/><path d="M48 24l7 4M48 32l7 4" stroke="#1A1633" stroke-width="2.5" stroke-linecap="round"/></svg>`,
  cannon: `<svg viewBox="0 0 64 64"><g ${S}><path d="M4 54q14-14 28-6t28-2v14H4z" fill="#8EDB3B"/><path d="M30 34l20-14" stroke-width="9" stroke="#1A1633"/><path d="M30 34l20-14" stroke-width="4" stroke="#6C6A8A"/><path d="M16 46q0-14 16-14t16 14z" fill="#FFC21A"/><rect x="12" y="44" width="40" height="8" rx="4" fill="#6C6A8A"/></g><circle cx="56" cy="12" r="4" fill="#FF5A3C" stroke="#1A1633" stroke-width="2.5"/></svg>`,
  golf: `<svg viewBox="0 0 64 64"><g ${S}><path d="M44 8v40" /><path d="M44 8l14 6-14 6z" fill="#FF5A3C"/><ellipse cx="44" cy="50" rx="12" ry="4" fill="#1A1633"/><circle cx="22" cy="40" r="14" fill="#fff"/></g><circle cx="17" cy="37" r="3" fill="#1A1633"/><circle cx="27" cy="36" r="4.5" fill="#fff" stroke="#1A1633" stroke-width="2.5"/><circle cx="28" cy="37" r="2" fill="#1A1633"/><path d="M16 46q6 4 12-1" stroke="#1A1633" stroke-width="2.5" fill="#FF6FB5"/></svg>`,
  jenga: `<svg viewBox="0 0 64 64"><g ${S}><rect x="14" y="48" width="36" height="9" rx="2" fill="#E8B77D"/><rect x="14" y="39" width="10" height="9" rx="2" fill="#D9A066"/><rect x="40" y="39" width="10" height="9" rx="2" fill="#D9A066"/><rect x="14" y="30" width="36" height="9" rx="2" fill="#E8B77D"/><rect x="14" y="21" width="10" height="9" rx="2" fill="#D9A066"/><rect x="27" y="21" width="10" height="9" rx="2" fill="#D9A066"/><rect x="40" y="21" width="10" height="9" rx="2" fill="#D9A066"/><rect x="14" y="12" width="36" height="9" rx="2" fill="#E8B77D" transform="rotate(-6 32 16)"/><rect x="27" y="39" width="22" height="9" rx="2" fill="#FFC21A" transform="translate(14 0)"/></g></svg>`,
  rps: `<svg viewBox="0 0 64 64"><g ${S}><path d="M8 40q0-12 10-12h8v-12q0-4 4-4t4 4v24q0 10-12 10H18q-10 0-10-10z" fill="#FFD7A8"/><path d="M38 24l14-14M44 30l14-14" stroke-width="5" stroke-linecap="round"/></g><circle cx="44" cy="46" r="11" fill="#FFD7A8" ${S}/></svg>`,
};

export const GAMES = [
  {
    id: 'tag', name: '술래잡기', genre: 'chase', color: '#FF5A3C', min: 2, max: 8, time: '90초', ctrl: 'move',
    short: '술래에게 닿으면 내가 술래가 돼요.',
    rules: ['처음 술래는 무작위로 정해져요. 술래는 머리에 빨간 띠를 둘러요.', '술래가 다른 사람에게 닿으면 그 사람이 새 술래가 돼요. 방금 잡힌 사람은 2초 동안 못 움직여요.', '90초 동안 술래였던 시간이 가장 짧은 사람이 1등이에요.', '대시로 순간 가속할 수 있어요. 3초마다 한 번 쓸 수 있어요.'],
  },
  {
    id: 'bomb', name: '폭탄 돌리기', genre: 'chase', color: '#FFC21A', min: 2, max: 8, time: '라운드당 약 20초', ctrl: 'move',
    short: '터지기 전에 다른 사람에게 폭탄을 넘겨요.',
    rules: ['폭탄을 든 사람이 다른 사람에게 닿으면 폭탄이 넘어가요.', '폭탄은 언제 터질지 몰라요. 불꽃이 빨라지면 곧 터진다는 뜻이에요.', '터질 때 폭탄을 들고 있던 사람은 탈락해요. 마지막까지 남은 사람이 승리!', '폭탄을 든 사람은 조금 더 빨라요.'],
  },
  {
    id: 'paint', name: '땅따먹기', genre: 'versus', color: '#2ED3B7', min: 2, max: 8, time: '60초', ctrl: 'move',
    short: '돌아다니며 바닥을 내 색으로 칠해요.',
    rules: ['내가 지나간 칸이 내 색으로 칠해져요. 남의 칸도 덮어 칠할 수 있어요.', '가끔 나오는 페인트 통을 먹으면 주변이 한 번에 칠해져요.', '60초가 끝났을 때 가장 많은 칸을 가진 사람이 승리!'],
  },
  {
    id: 'sumo', name: '밀어내기 씨름', genre: 'survive', color: '#4FB3FF', min: 2, max: 8, time: '최대 90초', ctrl: 'move',
    short: '부딪혀서 상대를 경기장 밖으로 밀어내요.',
    rules: ['둥근 경기장 위에서 서로 부딪혀 밀어내요. 대시로 박으면 훨씬 세게 밀려요.', '경기장 밖으로 떨어지면 목숨이 하나 줄어요. 목숨은 3개예요.', '시간이 지날수록 경기장이 작아져요. 마지막까지 남은 사람이 승리!'],
  },
  {
    id: 'tron', name: '꼬리 피하기', genre: 'survive', color: '#9A6BFF', min: 2, max: 8, time: '3라운드', ctrl: 'turn',
    short: '지나간 자리가 벽이 돼요. 끝까지 살아남아요.',
    rules: ['모두 계속 앞으로 달리고, 지나간 자리에 내 색 꼬리가 남아요.', '벽이나 누구의 꼬리든 부딪히면 그 라운드에서 탈락해요.', '오래 살아남을수록 점수를 많이 받아요. 3라운드 합계로 순위를 정해요.', '방향키나 화면 조이스틱으로 방향을 바꿔요. 대시는 잠깐 2배 속도예요.'],
  },
  {
    id: 'dodge', name: '운석 피하기', genre: 'survive', color: '#FF8A1F', min: 1, max: 8, time: '살아남는 만큼', ctrl: 'move',
    short: '떨어지는 운석을 마지막까지 피해요.',
    rules: ['바닥에 빨간 원이 보이면 곧 그 자리에 운석이 떨어져요.', '운석에 맞으면 탈락! 시간이 지날수록 운석이 많아지고 빨라져요.', '마지막까지 버틴 사람이 승리. 혼자서도 기록 도전을 할 수 있어요.'],
  },
  {
    id: 'coin', name: '코인 쟁탈전', genre: 'versus', color: '#8EDB3B', min: 2, max: 8, time: '60초', ctrl: 'move',
    short: '코인을 모으고, 부딪혀서 남의 코인을 떨어뜨려요.',
    rules: ['맵에 나오는 코인을 먹으면 1점, 큰 별 코인은 5점이에요.', '대시로 다른 사람을 들이받으면 그 사람의 코인 일부가 바닥에 쏟아져요.', '60초 뒤 코인이 가장 많은 사람이 승리!'],
  },
  {
    id: 'nunchi', name: '눈치게임', genre: 'quick', color: '#FF6FB5', min: 3, max: 10, time: '5라운드', ctrl: 'button',
    short: '1부터 차례로 외치되, 남과 겹치면 탈락!',
    rules: ['모두 함께 1부터 숫자를 하나씩 외쳐요. 버튼을 누르면 다음 숫자를 외친 거예요.', '두 사람 이상이 거의 동시에(0.5초 안에) 누르면 겹쳐서 모두 벌점!', '끝까지 안 누르고 마지막에 남은 사람도 벌점이에요. 20초 안에 안 누른 사람도 벌점!', '5라운드 동안 벌점이 가장 적은 사람이 승리!'],
  },
  {
    id: 'reaction', name: '반응속도 대결', genre: 'quick', color: '#12A39A', min: 1, max: 10, time: '5라운드', ctrl: 'button',
    short: '화면이 초록색이 되는 순간 누구보다 빨리 눌러요.',
    rules: ['화면이 빨간색일 때 기다려요. 초록색으로 바뀌는 순간 화면을 눌러요.', '노란색은 함정이에요! 초록색이 아닐 때 누르면 그 라운드는 0점.', '빠른 순서대로 점수를 받고, 5라운드 합계로 순위를 정해요.'],
  },
  {
    id: 'draw', name: '그림 맞히기', genre: 'brain', color: '#E23D6D', min: 2, max: 8, time: '한 사람당 70초', ctrl: 'draw',
    short: '한 명이 제시어를 그리고, 나머지가 맞혀요.',
    rules: ['차례가 된 사람은 제시어 3개 중 하나를 고르거나, 직접 제시어를 적어서 그림을 그려요. 글자를 쓰면 안 돼요!', '나머지는 채팅에 정답을 입력해요. 빨리 맞힐수록 점수가 높아요.', '누군가 맞힐 때마다 그린 사람도 점수를 받아요.', '시간이 지나면 글자 힌트가 하나씩 열려요.'],
  },
  {
    id: 'liar', name: '라이어 게임', genre: 'brain', color: '#3FAE4A', min: 3, max: 8, time: '3라운드', ctrl: 'chat',
    short: '제시어를 모르는 한 사람, 라이어를 찾아내요.',
    rules: ['한 명만 빼고 모두 같은 제시어를 받아요. 제시어를 모르는 사람이 라이어예요.', '차례대로 제시어에 대한 힌트를 한 줄씩 말해요. 너무 쉬우면 라이어도 눈치채요!', '토론 후 라이어라고 생각하는 사람에게 투표해요.', '라이어가 지목되면 제시어를 맞힐 기회가 있어요. 맞히면 라이어 승리!'],
  },
  {
    id: 'omok', name: '오목', genre: 'table', color: '#F2C46B', min: 2, max: 8, time: '한 수 30초', ctrl: 'board',
    short: '돌 다섯 개를 먼저 한 줄로 놓으면 승리.',
    rules: ['두 사람이 번갈아 바둑판에 돌을 놓아요. 흑이 먼저 둬요.', '가로, 세로, 대각선 중 하나로 다섯 개를 먼저 이으면 승리!', '한 수에 30초가 지나면 차례가 넘어가요.', '3명 이상이면 이긴 사람은 남고, 다음 사람이 도전해요. 나머지는 구경해요.'],
  },
  {
    id: 'mugunghwa', name: '무궁화 꽃이 피었습니다', genre: 'chase', color: '#D9A6FF', min: 1, max: 10, time: '최대 2분', ctrl: 'move',
    short: '술래 꽃이 돌아보면 멈춰요. 먼저 도착하면 승리!',
    rules: ['오른쪽 끝의 술래 꽃이 "무궁화 꽃이 피었습니다"를 외치는 동안 앞으로 달려요.', '꽃이 돌아보며 "멈춰!"가 뜨면 바로 멈춰야 해요. 움직이다 걸리면 출발선으로 돌아가요.', '외치는 속도가 매번 달라요. 빨리 외치거나 중간에 멈칫할 때를 조심!', '분홍색 도착 구역에 먼저 들어간 순서대로 순위가 정해져요.'],
  },
  {
    id: 'soccer', name: '미니 축구', genre: 'versus', color: '#5DBB63', min: 2, max: 10, time: '2분', ctrl: 'move',
    short: '두 팀으로 나눠서 공을 상대 골대에 넣어요.',
    rules: ['들어온 순서대로 빨강팀과 파랑팀으로 나뉘어요. 몸 둘레 색이 우리 팀 색이에요.', '공에 부딪히면 공이 굴러가요. 슛 버튼(스페이스)을 누르면서 부딪히면 세게 차요.', '빨강팀은 오른쪽, 파랑팀은 왼쪽 골대에 넣어야 해요.', '2분 뒤 골을 더 많이 넣은 팀이 승리!'],
  },
  {
    id: 'ox', name: 'OX 퀴즈', genre: 'brain', color: '#FF9E7A', min: 1, max: 12, time: '10문제', ctrl: 'move',
    short: '문제를 보고 O나 X 쪽으로 뛰어가요.',
    rules: ['위에 문제가 나오면 9초 안에 맞다고 생각하면 왼쪽 O, 아니면 오른쪽 X로 가요.', '가운데 줄 위에 서 있으면 답을 안 한 거예요.', '밀기 버튼(스페이스)으로 다른 사람을 반대편으로 밀어낼 수도 있어요!', '10문제 중 가장 많이 맞힌 사람이 승리. 정답이 나올 때 짧은 해설도 보여 줘요.'],
  },
  {
    id: 'fencing', name: '미니 펜싱', genre: 'versus', color: '#7FD8FF', min: 2, max: 8, time: '5점 먼저', ctrl: 'fence',
    short: '찌르고 막는 1:1 칼싸움. 5점을 먼저 따면 승리.',
    rules: ['찌르기 버튼으로 앞으로 쭉 뻗으며 찔러요. 칼끝이 상대 몸에 닿으면 1점!', '상대가 찌르는 순간 막기를 누르면 막아내고, 상대는 잠깐 휘청거려요. 너무 일찍 막으면 소용없어요.', '경기장 끝 빨간 구역 밖으로 밀려나면 상대가 1점을 얻어요.', '3명 이상이면 이긴 사람이 남고 다음 사람이 도전해요.'],
  },
  {
    id: 'f1', name: '미니 F1', genre: 'versus', color: '#C6F05A', min: 1, max: 8, time: '5바퀴', ctrl: 'drive',
    short: '서킷을 5바퀴 먼저 도는 자동차 경주.',
    rules: ['체크무늬 출발선에서 출발해서 트랙을 5바퀴 돌면 골인이에요.', '잔디로 나가면 속도가 확 줄어요. 코너에서는 속도를 줄여요.', '부스터를 쓰면 잠깐 아주 빨라져요. 5초마다 한 번 쓸 수 있어요.', '1등이 골인하면 나머지는 25초 안에 들어와야 해요.'],
  },
  {
    id: 'chairs', name: '의자 뺏기', genre: 'survive', color: '#FFD84D', min: 2, max: 10, time: '1명 남을 때까지', ctrl: 'move',
    short: '음악이 멈추면 의자에 먼저 앉아요. 의자는 늘 하나 모자라요.',
    rules: ['음악이 나오는 동안에는 분홍 점선 원 밖에 있어야 해요. 가운데 의자들은 빙글빙글 돌아요.', '음악이 뚝 멈추고 "앉아!"가 뜨면 빈 의자에 먼저 닿는 사람이 앉아요.', '의자는 사람 수보다 하나 적어요. 못 앉은 사람은 탈락하고 의자가 하나 줄어요.', '밀치기(스페이스)로 경쟁자를 밀어낼 수 있어요. 마지막 1명이 승리!'],
  },
  {
    id: 'watergun', name: '물총 조립 대결', genre: 'mp', color: '#4FD1FF', min: 2, max: 8, time: '1명 남을 때까지', ctrl: 'arrows',
    short: '순서대로 방향키를 눌러 물총을 먼저 만들고 친구를 쏴요.',
    rules: ['라운드마다 조립 순서(방향키)가 나와요. 모두 같은 순서예요.', '순서대로 빨리 누르면 물총이 완성돼요. 틀리면 부품이 빠져서 처음부터 다시!', '물총을 완성하면 쏠 사람을 골라요. 가장 먼저 쏜 한 명만 맞힐 수 있어요.', '물총에 3번 맞으면 탈락. 마지막까지 남은 사람이 승리!'],
  },
  {
    id: 'beans', name: '집주인 몰래 콩 먹기', genre: 'mp', color: '#B4D86A', min: 2, max: 10, time: '60초', ctrl: 'tap',
    short: '집주인이 안 볼 때 콩을 최대한 많이 먹어요.',
    rules: ['집주인이 자는 동안 "콩 먹기" 버튼을 연타해서 콩을 먹어요. 가끔 왕콩(+5)이 나와요.', '쿵쿵 발소리가 나고 문고리가 흔들리면 곧 집주인이 문을 열어요. 바로 손을 떼요!', '집주인이 보고 있을 때 먹으면 걸려서 콩의 절반을 빼앗기고 잠깐 못 먹어요.', '가끔은 고양이 소리일 뿐이에요. 60초 뒤 콩이 가장 많은 사람이 승리!'],
  },
  {
    id: 'minefield', name: '지뢰밭 건너기', genre: 'mp', color: '#E8C872', min: 1, max: 8, time: '잡힐 때까지', ctrl: 'move',
    short: '탐지기로 지뢰를 찾으며 건너요. 뒤에서 청소차가 쫓아와요.',
    rules: ['땅속에 지뢰가 숨어 있어요. 가만히 서 있으면 탐지기가 주변 지뢰를 빨간 점으로 보여줘요.', '탐지한 지뢰는 나에게만 보여요. 지뢰를 밟으면 뒤로 크게 튕겨나요.', '왼쪽에서 노란 청소차가 점점 빨리 쫓아와요. 잡히면 탈락!', '오른쪽 탈출구에 먼저 들어간 순서대로 순위가 정해져요.'],
  },
  {
    id: 'sniper', name: '저격수 피하기', genre: 'mp', color: '#7ED6C2', min: 2, max: 8, time: '라운드당 28초', ctrl: 'sniper',
    short: '한 명은 물풍선 저격수, 나머지는 숨으면서 건너가요.',
    rules: ['라운드마다 한 명이 저격수가 돼요. 나머지는 왼쪽에서 오른쪽 초록 구역까지 건너가야 해요.', '빨간 조준점이 보이는 곳으로 물풍선이 떨어져요. 맞으면 이번 라운드는 탈락!', '파라솔 밑에 있으면 물풍선에 맞지 않아요. 하지만 28초 안에 건너야 해요.', '건너면 1점, 저격수는 맞힐 때마다 1점. 저격수를 돌아가며 해요.'],
  },
  {
    id: 'discs', name: '튕기는 원반 피하기', genre: 'mp', color: '#B89CFF', min: 2, max: 8, time: '1명 남을 때까지', ctrl: 'discs',
    short: '벽에서 튀어나와 튕기는 원반을 피하고, 내 원반으로 친구를 노려요.',
    rules: ['벽의 빨간 구멍에서 원반이 튀어나와 벽과 기둥에 계속 튕겨요. 닿으면 탈락!', '원반 발사 버튼(스페이스)을 누르면 바라보는 쪽으로 내 원반을 날려요. 5초마다 쓸 수 있어요.', '시간이 지날수록 원반이 많아지고 빨라져요. 마지막까지 남은 사람이 승리!'],
  },
  {
    id: 'spider', name: '거미 로봇 던지기', genre: 'mp', color: '#9BD770', min: 2, max: 8, time: '1명 남을 때까지', ctrl: 'throw',
    short: '나에게 붙은 거미 로봇을 시간 안에 친구에게 던져요.',
    rules: ['거미 로봇이 누군가에게 달라붙어요. 로봇의 숫자가 0이 되면 붙어 있는 사람이 탈락해요.', '던지기 버튼(스페이스)을 누르면 바라보는 쪽으로 로봇을 던져요. 맞은 사람에게 붙어요.', '빗나가면 바닥에 떨어진 로봇이 가장 가까운 사람에게 기어가요. 던진 사람에게는 1초 동안 안 와요.', '라운드마다 한 명씩 탈락하고, 마지막까지 남은 사람이 승리!'],
  },
  {
    id: 'chess', name: '체스', genre: 'table', color: '#C9A27A', min: 2, max: 8, time: '한 사람당 5분', ctrl: 'chess',
    short: '진짜 체스 규칙 그대로. 상대 킹을 체크메이트하면 승리.',
    rules: ['말을 누르면 갈 수 있는 칸이 점으로 보여요. 그 칸을 누르면 움직여요. 백이 먼저 둬요.', '캐슬링, 앙파상, 폰 승진(퀸·룩·비숍·나이트 중 선택)까지 모두 돼요.', '각자 5분, 한 수 둘 때마다 3초가 늘어나요. 시간이 다 되면 져요.', '무승부 제안과 기권 버튼이 있어요. 3명 이상이면 이긴 사람이 남고 다음 사람이 도전해요.'],
  },
  {
    id: 'snipe3d', name: '3D 저격전', genre: 'versus', color: '#7FB8E8', min: 1, max: 8, time: '4분 또는 15킬', ctrl: 'fps',
    short: '1인칭 3D 맵에서 저격총으로 겨루는 개인전.',
    rules: ['마을, 저격탑 3개, 급수탑이 있는 3D 맵에서 모두가 서로의 적이에요. 계단으로 높은 곳에 올라갈 수 있어요.', '조준경(우클릭)을 켜야 정확해요. 그냥 쏘면 총알이 많이 퍼져요. 조준경은 살짝 흔들리고, Shift로 숨을 참으면 잠깐 멈춰요.', '머리를 맞히면 한 방, 몸은 두 방이에요. 한 발 쏠 때마다 노리쇠를 당겨야 해서 1초쯤 걸리고, 5발 쏘면 재장전해요.', '죽으면 3.5초 뒤 다시 나타나요. 4분 안에 15킬을 먼저 하거나, 시간이 끝났을 때 킬이 가장 많은 사람이 승리!'],
  },
  {
    id: 'blocks', name: '블록 쌓기 대전', genre: 'versus', color: '#4FB3FF', min: 1, max: 8, time: '살아남는 만큼', ctrl: 'blocks',
    short: '테트리스처럼 줄을 지우면 상대에게 방해 줄이 가요.',
    rules: ['떨어지는 블록을 돌리고 옮겨서 가로줄을 꽉 채우면 그 줄이 사라져요.', '한 번에 2줄 이상 지우면 다른 사람 보드 아래에 방해 줄이 올라가요. 4줄은 4줄, 연속으로 지우면(콤보) 더 많이 보내요.', '내게 올 방해 줄은 보드 왼쪽 빨간 막대로 보여요. 그 전에 줄을 지우면 막을 수 있어요.', '블록이 맨 위까지 차면 탈락. 20초마다 빨라져요. 마지막까지 남은 사람이 승리!'],
  },
  {
    id: 'onecard', name: '원카드', genre: 'table', color: '#E23D6D', min: 2, max: 6, time: '약 5분', ctrl: 'cards',
    short: '같은 무늬나 숫자를 내서 카드를 먼저 다 털면 승리.',
    rules: ['맨 위 카드와 무늬나 숫자가 같은 카드를 한 장 내요. 낼 카드가 없으면 한 장 가져가요.', '공격 카드: 2는 2장, A는 3장, 스페이드 A는 5장, 흑백 조커는 5장, 컬러 조커는 7장을 먹여요. 공격 카드로 받아치면 쌓여서 넘어가요.', '7은 무늬 바꾸기, J는 다음 사람 건너뛰기, Q는 방향 바꾸기, K는 한 장 더 내기예요.', '카드가 1장 남으면 "원카드!" 버튼을 먼저 눌러야 해요. 남이 먼저 누르면 1장 벌칙. 카드가 16장이 되면 파산이에요.'],
  },
  {
    id: 'mafia', name: '마피아', genre: 'brain', color: '#A79BFF', min: 4, max: 10, time: '약 10분', ctrl: 'chat',
    short: '밤에는 마피아가 몰래 한 명을 노리고, 낮에는 투표로 마피아를 찾아요.',
    rules: ['시작하면 각자 몰래 역할을 받아요. 마피아, 의사, 경찰, 시민이 있어요. 마피아끼리는 서로를 알아요.', '밤: 마피아는 없앨 사람을, 의사는 살릴 사람을, 경찰은 조사할 사람을 골라요. 마피아끼리는 밤에 몰래 대화할 수 있어요.', '낮: 밤에 일어난 일이 공개되고 모두 대화해요. 그 다음 마피아 같은 사람에게 투표해서 가장 많이 받은 사람을 내보내요.', '마피아를 모두 찾으면 시민 승리, 마피아 수가 시민 수와 같아지면 마피아 승리!'],
  },
  {
    id: 'halli', name: '할리갈리', genre: 'table', color: '#FFC21A', min: 2, max: 6, time: '약 3분', ctrl: 'bell',
    short: '같은 과일이 딱 5개 보이면 종을 먼저 치세요!',
    rules: ['차례대로 내 카드 더미에서 한 장씩 뒤집어요. 카드에는 과일이 1~5개 그려져 있어요.', '펼쳐진 맨 위 카드들 중 한 과일이 합쳐서 딱 5개가 되면 종을 쳐요. 먼저 친 사람이 펼쳐진 카드를 모두 가져가요.', '5개가 아닌데 치면 다른 사람들에게 카드를 한 장씩 줘야 해요.', '카드가 떨어지면 탈락. 마지막까지 남거나 3분 뒤 카드가 가장 많은 사람이 승리!'],
  },
  {
    id: 'wordchain', name: '끝말잇기', genre: 'brain', color: '#8EDB3B', min: 2, max: 8, time: '약 5분', ctrl: 'words',
    short: '앞 사람 단어의 끝 글자로 시작하는 단어를 이어 가요.',
    rules: ['차례가 되면 앞 단어의 마지막 글자로 시작하는 두 글자 이상의 단어를 입력해요. 두음법칙(녀→여, 리→이, 라→나 등)도 돼요.', '이미 나온 단어는 다시 쓸 수 없어요. 시간은 점점 줄어들어요.', '끝투 단어(음식·애니·게임 이름 등 포함), 표준국어대사전, 우리말샘, 위키백과 제목까지 60만 단어로 검사해요. 사전에 없으면 바로 거절돼요. 다음 사람이 이을 단어가 없는 "한방 단어"도 돼요(첫 단어만 빼고).', '시간 안에 못 말하면 목숨(하트)을 잃어요. 그러면 하트를 깎게 만든 사람(마지막 단어를 낸 사람)이 새 시작 단어를 아무 글자로나 정하고, 하트를 잃은 사람이 이어 가요. 목숨 2개를 다 잃으면 탈락, 마지막까지 남은 사람이 승리!'],
  },
  {
    id: 'apple', name: '사과 게임', genre: 'quick', color: '#FF4B5C', min: 1, max: 10, time: '2분', ctrl: 'drag',
    short: '사과를 네모로 묶어서 숫자 합이 10이 되면 터져요.',
    rules: ['모두 똑같은 사과밭을 받아요. 사과마다 1~9 숫자가 적혀 있어요.', '손가락이나 마우스로 끌어서 네모를 그려요. 네모 안 사과 숫자의 합이 딱 10이면 사과가 사라지고 개수만큼 점수를 받아요.', '네모는 몇 개를 묶어도 돼요. 많이 묶을수록 점수가 커요.', '2분 뒤 점수가 가장 높은 사람이 승리!'],
  },
  {
    id: 'typing', name: '타자 대결', genre: 'quick', color: '#7FB8E8', min: 1, max: 10, time: '5문장', ctrl: 'type',
    short: '같은 문장을 누가 먼저 정확하게 치나 겨뤄요.',
    rules: ['매 라운드 모두 같은 문장이 나와요. 속담, 잰말놀이, 재미있는 문장이 섞여 있어요.', '문장을 그대로 똑같이 쳐야 끝나요. 틀린 글자는 빨갛게 보여요. 붙여넣기는 안 돼요.', '먼저 끝낸 순서대로 점수를 받고, 내 타수도 알려 줘요.', '시간은 각자 화면에서 재서 핑과 상관없어요. 5문장 합계로 순위를 정해요.'],
  },
  {
    id: 'bingo', name: '빙고', genre: 'table', color: '#FFE27A', min: 2, max: 8, time: '약 3분', ctrl: 'bingo',
    short: '1~25 숫자판에서 차례로 부르고, 3줄을 먼저 완성하면 빙고!',
    rules: ['처음 15초 동안 내 빙고판의 숫자 배치를 섞을 수 있어요.', '차례가 되면 내 판에서 숫자 하나를 눌러 불러요. 그 숫자는 모두의 판에서 지워져요.', '가로, 세로, 대각선으로 한 줄이 다 지워지면 1줄이에요.', '3줄을 먼저 만든 사람이 승리! 동시에 3줄이면 같이 1등이에요.'],
  },
  {
    id: 'baseball', name: '숫자야구', genre: 'brain', color: '#C8F59A', min: 1, max: 10, time: '3라운드', ctrl: 'keypad',
    short: '숨겨진 숫자를 스트라이크·볼 힌트로 가장 빨리 맞혀요.',
    rules: ['서로 다른 숫자로 된 비밀 번호를 모두가 동시에 맞혀요. 1·2라운드는 3자리, 3라운드는 4자리예요.', '숫자와 자리가 모두 맞으면 스트라이크(S), 숫자만 맞고 자리가 다르면 볼(B)이에요. 예: 정답 123에 135를 치면 1S 1B.', '숫자 칩을 눌러 "아닌 숫자"로 표시해 두면 생각하기 쉬워요. 이 표시는 나만 봐요.', '먼저 맞힌 순서대로 3·2·1점. 세 라운드 합계로 순위를 정해요.'],
  },
  {
    id: 'mines', name: '지뢰찾기 대결', genre: 'brain', color: '#C9C6D6', min: 1, max: 10, time: '최대 4분', ctrl: 'mines',
    short: '똑같은 지뢰밭을 누가 먼저 다 여나 겨뤄요.',
    rules: ['모두 같은 판을 받고, 가운데 빈 곳은 처음부터 열려 있어요.', '숫자는 주변 8칸에 있는 지뢰 개수예요. 지뢰가 없는 칸을 모두 열면 끝!', '깃발은 우클릭, 길게 누르기, 또는 깃발 버튼으로 꽂아요. 숫자를 누르면 주변을 한 번에 열어요(깃발 수가 맞을 때).', '지뢰를 밟으면 5초 동안 못 움직여요. 먼저 다 연 순서대로, 못 끝내면 많이 연 순서대로 순위가 정해져요.'],
  },
  {
    id: 'quoridor', name: '쿼리도', genre: 'table', color: '#C98A4B', min: 2, max: 4, time: '약 5분', ctrl: 'quoridor',
    short: '내 말을 반대편 끝까지 옮겨요. 벽을 세워 상대 길을 막을 수 있어요.',
    rules: ['내 차례에 말을 한 칸 옮기거나, 벽 하나를 세워요. 둘 중 하나만 할 수 있어요.', '벽은 두 칸 길이예요. 상대가 돌아가게 만들 수는 있지만, 길을 완전히 막아 버리는 벽은 못 세워요.', '상대 말이 바로 앞에 있으면 뛰어넘을 수 있어요. 뒤가 벽으로 막혀 있으면 대각선으로 비켜 가요.', '벽은 2명이면 10개, 3명이면 7개, 4명이면 5개씩. 반대편 끝 줄에 먼저 닿으면 승리!'],
  },
  {
    id: 'chosung', name: '초성 퀴즈', genre: 'brain', color: '#FFB3C7', min: 1, max: 10, time: '8라운드', ctrl: 'type',
    short: 'ㄱㅊ → 기차, 고추, 김치… 초성에 맞는 단어를 먼저 말해요.',
    rules: ['라운드마다 초성이 나와요. 예: ㄱㅊ', '그 초성에 맞는 단어를 입력하고 엔터. 다른 사람이 먼저 말한 단어는 안 돼요. 많이 맞힐수록 점수가 올라가요.', '단어는 끝말잇기와 같은 60만 단어 사전으로 검사해요.', '한 라운드는 25초, 8라운드 합계로 순위를 정해요. 라운드가 끝나면 아무도 못 찾은 단어도 보여 줘요.'],
  },
  {
    id: 'updown', name: '숫자 폭탄', genre: 'quick', color: '#FF8A5B', min: 2, max: 10, time: '약 3분', ctrl: 'bingo',
    short: '1~100 중 숨은 폭탄 숫자를 피해서 범위를 좁혀요. 폭탄을 밟으면 탈락!',
    rules: ['1부터 100 사이에 폭탄 숫자가 하나 숨어 있어요.', '차례대로 숫자를 하나 골라요. 폭탄이 아니면 범위가 좁아져요. 예: 50을 골랐는데 폭탄이 더 작으면 1~49만 남아요.', '폭탄 숫자를 고른 사람은 탈락하고 새 폭탄으로 다시 시작해요.', '마지막까지 남은 사람이 승리! 차례 시간은 10초예요.'],
  },
  {
    id: 'othello', name: '오셀로', genre: 'table', color: '#1F9D6B', min: 2, max: 8, time: '약 5분', ctrl: 'board',
    short: '상대 돌을 내 돌 사이에 끼우면 뒤집혀요. 많이 차지하면 승리.',
    rules: ['내 돌을 놓아서 상대 돌을 내 돌 두 개 사이에 끼우면, 그 사이 돌이 모두 내 색으로 뒤집혀요. 가로·세로·대각선 다 돼요.', '뒤집을 수 있는 곳에만 놓을 수 있어요. 놓을 수 있는 곳은 점으로 보여요.', '놓을 곳이 없으면 자동으로 넘어가요. 둘 다 못 놓으면 끝, 돌이 많은 사람이 승리!', '3명 이상이면 이긴 사람이 남고 다음 사람이 도전해요. 한 수에 30초.'],
  },
  {
    id: 'indian', name: '인디언 포커', genre: 'table', color: '#F2A65A', min: 2, max: 6, time: '8판', ctrl: 'cards',
    short: '남의 카드는 보이는데 내 카드만 안 보여요. 승부할까, 포기할까?',
    rules: ['판마다 1~10 카드를 한 장씩 받아요. 다른 사람 카드는 보이지만 내 카드는 나만 못 봐요.', '모두 동시에 "승부" 또는 "포기"를 골라요. 다른 사람 표정(채팅)을 보고 눈치껏!', '승부한 사람 중 숫자가 가장 큰 사람이 판돈을 모두 가져요. 포기하면 처음 낸 1개만 잃어요.', '10을 들고 포기하면 벌칙 5개! 칩 20개로 시작해서 8판 뒤 칩이 가장 많은 사람이 승리.'],
  },
  {
    id: 'rps', name: '가위바위보 토너먼트', genre: 'quick', color: '#8FD3FF', min: 2, max: 16, time: '약 3분', ctrl: 'rps',
    short: '1대1 가위바위보, 3판 2선승 토너먼트로 우승자를 가려요.',
    rules: ['대진표대로 둘씩 붙어요. 사람 수가 홀수면 한 명은 부전승이에요.', '"가위바위보!" 3초 안에 낼 것을 골라요. 안 고르면 아무거나 나가요. 비기면 다시 해요.', '3판 중 2판을 먼저 이기면 다음 라운드로 올라가요. 내 경기가 없을 땐 다른 경기를 구경해요.', '마지막까지 이긴 사람이 우승! 모두 동시에 내고 결과는 함께 공개돼요.'],
  },
  {
    id: 'zombie', name: '좀비 감염', genre: 'chase', color: '#8EDB3B', min: 2, max: 12, time: '75초', ctrl: 'move',
    short: '좀비에게 닿으면 나도 좀비! 끝까지 사람으로 살아남아요.',
    rules: ['처음엔 좀비가 1명(7명 이상이면 2명)이에요. 좀비는 2초 뒤에 깨어나요.', '좀비가 사람에게 닿으면 그 사람도 좀비가 돼서 같이 쫓아가요.', '사람은 대시로 순간 가속해서 도망칠 수 있어요. 사람이 1명 남으면 좀비가 더 빨라져요.', '75초 뒤까지 사람으로 남은 사람이 모두 1등! 좀비가 된 사람은 오래 버틴 순서대로 순위가 정해져요.'],
  },
  {
    id: 'balloon', name: '물풍선 대전', genre: 'versus', color: '#3D9BFF', min: 2, max: 8, time: '최대 2분 30초', ctrl: 'balloon',
    short: '물풍선을 놓아 십자 물줄기로 친구를 물방울에 가둬요.',
    rules: ['스페이스(폰은 물풍선 버튼)로 발밑에 물풍선을 놓아요. 2.6초 뒤에 십자 모양으로 물줄기가 뻗어요.', '물줄기에 맞으면 물방울에 갇혀요. 갇힌 사람에게 다른 사람이 닿거나, 3초가 넘으면 펑! 탈락이에요.', '상자를 터뜨리면 아이템이 나와요. 물풍선+1, 물줄기+1, 신발(빨라짐), 바늘(갇혔을 때 스페이스로 탈출).', '물풍선은 놓은 뒤 빠져나가면 벽처럼 막혀요. 길을 막아서 가둬 보세요! 마지막까지 남으면 승리.'],
  },
  {
    id: 'yut', name: '윷놀이', genre: 'table', color: '#B9784A', min: 2, max: 8, time: '약 10분', ctrl: 'yut',
    short: '윷을 던져 말 4개를 먼저 다 내보내요. 잡고, 업고, 지름길로!',
    rules: ['윷을 던져서 도(1)·개(2)·걸(3)·윷(4)·모(5)만큼 말을 움직여요. 뒤에 표시된 윷 하나만 뒤집히면 빽도(-1)!', '윷이나 모가 나오거나 상대 말을 잡으면 한 번 더 던져요. 모아 둔 결과는 원하는 순서로 써요.', '내 말끼리 같은 칸에 서면 업혀서 같이 움직여요. 모서리나 가운데에 멈추면 지름길로 가요.', '4명까지는 각자, 5명부터는 두 팀으로 나눠요. 말을 모두 먼저 내보내면 승리!'],
  },
  {
    id: 'cannon', name: '대포 쏘기', genre: 'versus', color: '#FFC21A', min: 2, max: 6, time: '약 5분', ctrl: 'cannon',
    short: '각도와 힘을 맞춰 포탄을 날려요. 바람을 잘 봐야 해요!',
    rules: ['차례가 오면 각도와 힘을 정해서 쏴요. 화면을 끌었다 놓거나, ←→ 각도 · ↑↓ 힘 · 스페이스 발사.', '바람이 포탄을 밀어요. 화면 위쪽 바람 표시를 보고 조준해요.', '포탄이 터진 곳은 땅이 파여요. 가까이 맞을수록 피해가 커요. 땅 밖으로 떨어지면 바로 탈락!', '차례마다 탱크를 조금 옮길 수도 있어요(A·D 또는 이동 버튼). 마지막까지 살아남으면 승리. 한 차례 20초.'],
  },
  {
    id: 'golf', name: '병맛 골프', genre: 'versus', color: '#FF6FB5', min: 1, max: 8, time: '5홀', ctrl: 'golf',
    short: '다 같이 동시에 치는 이상한 골프. 남의 공도 막 쳐내요.',
    rules: ['공을 끌었다 놓으면 반대 방향으로 날아가요. 많이 당길수록 세게 나가요.', '모두 동시에 쳐요. 공끼리 부딪히면 튕겨 나가요. 남의 공을 구멍 근처에서 밀어내도 돼요.', '홀마다 풍차, 점프대, 순간이동, 미끄러운 얼음 같은 이상한 장애물이 있어요.', '5홀 동안 친 횟수를 더해서 적은 사람이 1등. 한 홀은 60초, 못 넣으면 벌타가 붙어요.'],
  },
  {
    id: 'jenga', name: '젠가', genre: 'table', color: '#E8B77D', min: 2, max: 8, time: '약 5분', ctrl: 'jenga',
    short: '블록을 하나씩 빼서 위에 올려요. 무너뜨린 사람이 져요.',
    rules: ['내 차례에 탑에서 블록 하나를 눌러 고른 뒤, 천천히 끌어서 빼요. 너무 빨리 빼면 탑이 흔들려요.', '뺀 블록은 맨 위에 올려요. 맨 위 두 층에서는 뺄 수 없어요.', '한쪽 끝 블록만 남기면 탑이 크게 기울어요. 가운데만 남기거나 양 끝을 남기면 비교적 안전해요.', '탑을 무너뜨린 사람이 꼴찌, 나머지는 성공한 횟수로 순위가 정해져요. 한 차례 25초.'],
  },
];

export const CTRL_TEXT = {
  move: '방향키나 WASD로 이동, 스페이스로 대시. 폰은 화면의 조이스틱과 버튼을 써요.',
  turn: '방향키나 WASD로 방향 전환, 스페이스로 대시. 폰은 화면의 조이스틱과 버튼을 써요.',
  button: '화면의 큰 버튼을 누르거나 스페이스 키',
  draw: '그리는 사람은 손가락이나 마우스로 그리고, 나머지는 채팅으로 정답을 입력해요.',
  chat: '채팅으로 힌트를 쓰고, 버튼으로 투표해요.',
  tap: '버튼이나 화면을 눌러요. 키보드는 스페이스.',
  board: '바둑판의 원하는 칸을 눌러 돌을 놓아요.',
  fps: 'WASD 이동, 마우스로 보기, 좌클릭 발사, 우클릭이나 Q로 조준경, Shift 숨참기, Space 점프, C 앉기, R 재장전, Tab 점수판. 폰은 왼쪽 조이스틱으로 이동, 오른쪽 화면을 끌어서 보기, 버튼으로 발사·조준.',
  chess: '움직일 말을 누르고, 점이 찍힌 칸을 눌러요. 화면을 누르거나 클릭으로만 해요.',
  sniper: '달리는 사람: 방향키나 WASD로 이동, 스페이스로 대시. 저격수: 화면을 누르면 그곳으로 물풍선 발사(방향키로 조준하고 스페이스로 발사도 돼요).',
  discs: '방향키나 WASD로 이동, 스페이스로 원반 발사. 폰은 조이스틱과 발사 버튼.',
  throw: '방향키나 WASD로 이동, 스페이스로 던지기. 폰은 조이스틱과 던지기 버튼.',
  arrows: '방향키나 WASD로 조립, 숫자 키나 쏘기 버튼으로 발사. 폰은 화면의 방향 버튼을 눌러요.',
  fence: '←→로 앞뒤 이동, 스페이스로 찌르기, ↑로 막기. 폰은 조이스틱 좌우로 이동, 위로 올리면 막기, 찌르기 버튼.',
  drive: '↑ 가속, ↓ 브레이크, ←→ 핸들, 스페이스 부스터. 폰은 조이스틱으로 가고 싶은 방향을 가리키면 그쪽으로 달려요.',
  blocks: '←→ 이동, ↑나 X 오른쪽 돌리기, Z 왼쪽 돌리기, ↓ 천천히 내리기, 스페이스 바로 내리기, C 홀드. 폰·패드는 아래 버튼을 눌러요.',
  cards: '낼 카드를 눌러요. 낼 게 없으면 "한 장 가져오기"를 눌러요.',
  bell: '내 차례에 "뒤집기"(스페이스), 과일이 5개면 종(엔터나 화면의 종)을 눌러요.',
  words: '입력칸에 단어를 쓰고 엔터.',
  drag: '손가락이나 마우스로 끌어서 네모를 그려요.',
  type: '입력칸에 문장을 그대로 쳐요.',
  bingo: '내 차례에 빙고판의 숫자를 눌러요.',
  keypad: '화면 숫자 버튼이나 키보드 숫자, 엔터로 확인.',
  mines: '누르면 열기, 우클릭·길게 누르기·깃발 버튼으로 깃발.',
  quoridor: '말: 빛나는 칸을 눌러 이동. 벽: "벽 세우기"를 누르고 칸 사이를 눌러요(돌리기 버튼이나 R 키로 가로·세로).',
  board: '돌을 놓을 칸을 눌러요.',
  rps: '가위·바위·보 중 하나를 눌러요. 키보드 1·2·3도 돼요.',
  balloon: '방향키나 WASD로 이동, 스페이스로 물풍선. 폰은 조이스틱과 물풍선 버튼.',
  yut: '"윷 던지기"를 누르고, 쓸 결과를 고른 뒤 움직일 말을 눌러요.',
  cannon: '화면을 끌었다 놓아서 발사. 키보드는 ←→ 각도, ↑↓ 힘, A·D 이동, 스페이스 발사.',
  golf: '공을 손가락이나 마우스로 끌었다 놓아요. 당긴 반대쪽으로 날아가요.',
  jenga: '블록을 누르고 바깥쪽으로 천천히 끌어서 빼요. 그다음 맨 위 빈 자리를 눌러 올려요.',
};

export function icon(id) { return ICONS[id] || ''; }
export function gameById(id) { return GAMES.find((g) => g.id === id); }

// 참가자 색 (방장이 겹치지 않게 배정)
export const PLAYER_COLORS = [
  '#FF5A3C', '#FFC21A', '#2ED3B7', '#4FB3FF', '#9A6BFF', '#FF6FB5',
  '#8EDB3B', '#FF8A1F', '#12A39A', '#E23D6D', '#3FAE4A', '#B5651D',
];

// 처음 화면의 장르 칸 (순서대로 보여줌)
export const GENRES = [
  { id: 'mp', name: '목숨 건 파티 게임', desc: '머신 파티 미니게임 중 평가가 좋았던 것들을 우리 오락실 버전으로 만들었어요. 지면 탈락!', order: ['minefield', 'watergun', 'sniper', 'discs', 'spider', 'beans'] },
  { id: 'chase', name: '술래·도망', desc: '쫓고, 도망가고, 들키지 않기.' },
  { id: 'survive', name: '살아남기', desc: '마지막까지 버티는 사람이 승리.' },
  { id: 'versus', name: '대결·스포츠', desc: '실력으로 붙는 한판 승부.' },
  { id: 'quick', name: '순발력·눈치', desc: '손이 빠르거나, 눈치가 빠르거나.' },
  { id: 'table', name: '카드·보드게임', desc: '둘러앉아 하던 그 게임들.', order: ['yut', 'jenga', 'onecard', 'halli', 'indian', 'quoridor', 'othello', 'bingo', 'omok', 'chess'] },
  { id: 'brain', name: '머리 쓰기·말하기', desc: '생각하고, 말하고, 속이는 게임.' },
];
