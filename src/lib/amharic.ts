/**
 * Amharic (Ge'ez) Phonetic Normalization, Collation, and Transliteration Engine
 */

// Maps Ge'ez homophone base characters (Unicode code point offsets divisible by 8) to canonical base
// ሀ (0x1200), ሐ (0x1210), ኀ (0x1280), ኸ (0x12B8) -> ሀ (0x1200)
// ሰ (0x1230), ሠ (0x1220) -> ሰ (0x1230)
// አ (0x12A0), ዐ (0x12D0) -> አ (0x12A0)
// ጸ (0x1338), ፀ (0x1340) -> ጸ (0x1338)
const HOMOPHONE_BASE_MAP: Record<number, number> = {
  0x1210: 0x1200, // ሐ -> ሀ
  0x1280: 0x1200, // ኀ -> ሀ
  0x12b8: 0x1200, // ኸ -> ሀ
  0x1220: 0x1230, // ሠ -> ሰ
  0x12d0: 0x12a0, // ዐ -> አ
  0x1340: 0x1338, // ፀ -> ጸ
};

export function normalizeAmharic(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0x1200 && code <= 0x135a) {
      const order = code % 8;
      const base = code - order;
      const mappedBase = HOMOPHONE_BASE_MAP[base];
      if (mappedBase !== undefined) {
        out += String.fromCharCode(mappedBase + order);
        continue;
      }
    }
    out += input[i].toLowerCase();
  }
  return out.trim();
}

export function amharicIncludes(haystack: string, query: string): boolean {
  if (!query.trim()) return true;
  const normHaystack = normalizeAmharic(haystack);
  const normQuery = normalizeAmharic(query);
  if (normHaystack.includes(normQuery)) return true;

  // Also support searching Amharic fields using Latin transliteration!
  const translitQuery = normalizeAmharic(transliterateLatinToGeez(query));
  if (translitQuery && normHaystack.includes(translitQuery)) return true;
  return false;
}

export function compareAmharic(a: string, b: string): number {
  return a.localeCompare(b, 'am', { sensitivity: 'base' });
}

// Base consonant dictionary for Latin -> Ge'ez transliteration (SERA/phonetic inspired)
const CONSONANT_BASES: Record<string, number> = {
  h: 0x1200, // ሀ
  l: 0x1208, // ለ
  hh: 0x1210, // ሐ
  m: 0x1218, // መ
  ss: 0x1220, // ሠ
  r: 0x1228, // ረ
  s: 0x1230, // ሰ
  sh: 0x1238, // ሸ
  q: 0x1240, // ቀ
  b: 0x1260, // በ
  v: 0x1268, // ቨ
  t: 0x1270, // ተ
  ch: 0x1278, // ቸ
  n: 0x1290, // ነ
  ny: 0x1298, // ኘ
  k: 0x12a8, // ከ
  w: 0x12c8, // ወ
  z: 0x12d8, // ዘ
  zh: 0x12e0, // ዠ
  y: 0x12e8, // የ
  d: 0x12f0, // ደ
  j: 0x1300, // ጀ
  g: 0x1308, // ገ
  tt: 0x1320, // ጠ
  T: 0x1320,
  c: 0x1328, // ጨ
  C: 0x1328,
  p: 0x1330, // ጰ (Wait: ጰ is 0x1330, ፐ is 0x1350)
  P: 0x1330,
  ts: 0x1338, // ጸ
  f: 0x1348, // ፈ
  pp: 0x1350, // ፐ
};

// Standalone vowels mapped to አ family (0x12A0)
const VOWEL_ONLY_MAP: Record<string, string> = {
  a: 'አ',
  u: 'ኡ',
  i: 'ኢ',
  aa: 'ኣ',
  e: 'ኤ',
  ee: 'እ',
  o: 'ኦ',
};

const VOWEL_ORDER: Record<string, number> = {
  e: 0, // ä / e -> 1st order (e.g. le = ለ)
  u: 1, // 2nd order (lu = ሉ)
  i: 2, // 3rd order (li = ሊ)
  a: 3, // 4th order (la = ላ)
  ee: 4, // 5th order (lee = ሌ)
  '': 5, // 6th order sadis (l = ል)
  o: 6, // 7th order (lo = ሎ)
};

export function transliterateLatinToGeez(input: string): string {
  let result = '';
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    // Pass through Ge'ez characters, digits, whitespace
    if (/[^\x00-\x7F]/.test(ch) || /\s|\d/.test(ch)) {
      if (ch === '.') {
        result += '።';
      } else if (ch === ',') {
        result += '፣';
      } else {
        result += ch;
      }
      i++;
      continue;
    }
    if (ch === '.') {
      result += '።';
      i++;
      continue;
    }
    if (ch === ',') {
      result += '፣';
      i++;
      continue;
    }

    // Try 2-char consonant clusters first (sh, ch, ny, zh, ts, hh, ss, tt, pp)
    const two = input.slice(i, i + 2).toLowerCase();
    let base: number | undefined;
    let consLen = 0;

    if (CONSONANT_BASES[two] !== undefined) {
      base = CONSONANT_BASES[two];
      consLen = 2;
    } else if (CONSONANT_BASES[ch] !== undefined) {
      base = CONSONANT_BASES[ch];
      consLen = 1;
    } else if (CONSONANT_BASES[ch.toLowerCase()] !== undefined) {
      // Check 'p' specifically -> ፐ (0x1350) for lowercase p, ጰ (0x1330) for uppercase P
      base = ch === 'p' ? 0x1350 : CONSONANT_BASES[ch.toLowerCase()];
      consLen = 1;
    }

    if (base !== undefined) {
      const nextTwo = input.slice(i + consLen, i + consLen + 2).toLowerCase();
      const nextOne = input[i + consLen]?.toLowerCase() ?? '';
      let order = 5; // default 6th order (sadis)
      let vowelLen = 0;

      if (nextTwo === 'ee' || nextTwo === 'ie') {
        order = 4;
        vowelLen = 2;
      } else if (nextOne && VOWEL_ORDER[nextOne] !== undefined) {
        order = VOWEL_ORDER[nextOne];
        vowelLen = 1;
      }

      result += String.fromCharCode(base + order);
      i += consLen + vowelLen;
      continue;
    }

    // Check standalone vowels
    const vTwo = input.slice(i, i + 2).toLowerCase();
    const vOne = ch.toLowerCase();
    if (VOWEL_ONLY_MAP[vTwo]) {
      result += VOWEL_ONLY_MAP[vTwo];
      i += 2;
      continue;
    }
    if (VOWEL_ONLY_MAP[vOne]) {
      result += VOWEL_ONLY_MAP[vOne];
      i += 1;
      continue;
    }

    result += ch;
    i++;
  }

  return result;
}
