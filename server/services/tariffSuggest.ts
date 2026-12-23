import type {
  TariffCategory,
  TariffRate,
  TariffSuggestResponse,
  TariffSuggestion,
} from '../../src/lib/types.ts';

export const SMARTPHONE_HS_CODE = '8517.13.00.00';

const SMARTPHONE_SINGLE_KEYWORDS = new Set([
  'iphone',
  'samsung',
  'galaxy',
  'tecno',
  'infinix',
  'redmi',
  'xiaomi',
  'pixel',
  'oppo',
  'vivo',
  'android',
  'smartphone',
  'smartphones',
  'handset',
  'handsets',
]);

const SMARTPHONE_PHRASES = [
  'mobile phone',
  'mobile phones',
  'smart phone',
  'smart phones',
  'cell phone',
  'cell phones',
  'pro max',
];

const ACCESSORY_SINGLE_KEYWORDS = new Set([
  'case',
  'cases',
  'cover',
  'covers',
  'pouch',
  'pouches',
  'glass',
  'tempered',
  'protector',
  'protectors',
  'charger',
  'chargers',
  'charging',
  'adapter',
  'adapters',
  'cable',
  'cables',
  'cord',
  'cords',
  'earbud',
  'earbuds',
  'earphone',
  'earphones',
  'headset',
  'headsets',
  'headphone',
  'headphones',
  'airpod',
  'airpods',
  'earpod',
  'earpods',
  'powerbank',
  'powerbanks',
  'qi',
  'magsafe',
  'lcd',
  'oled',
  'screen',
  'display',
  'replacement',
  'battery',
  'batteries',
  'smartwatch',
  'smartwatches',
  'band',
  'gan',
]);

const ACCESSORY_PHRASES = ['power bank', 'power banks', 'wireless charger', 'screen protector'];

const SYNONYMS: Record<string, string[]> = {
  charger: ['adapter', 'wall', 'gan', 'usb', 'type-c', 'fast', 'power', 'charging'],
  'type-c': ['usb-c', 'usb', 'cable', 'charger', 'lightning'],
  usbc: ['usb-c', 'usb', 'cable', 'charger'],
  gan: ['charger', 'adapter', 'fast', 'usb-c', 'wall'],
  powerbank: ['power', 'bank', 'battery', 'lithium', 'portable'],
  earpods: ['earbuds', 'earphones', 'bluetooth', 'headset', 'wireless', 'airpods'],
  airpods: ['earbuds', 'earphones', 'bluetooth', 'wireless', 'headset'],
  headphone: ['headset', 'earphones', 'earbuds', 'bluetooth'],
  case: ['cover', 'silicone', 'tpu', 'plastic', 'protective', 'pouch'],
  cover: ['case', 'silicone', 'tpu', 'protective'],
  glass: ['tempered', 'screen', 'protector'],
  screen: ['lcd', 'oled', 'display', 'tempered', 'protector'],
  display: ['lcd', 'oled', 'screen', 'monitor'],
  ssd: ['solid', 'state', 'drive', 'nvme', 'sata', 'storage'],
  hdd: ['hard', 'drive', 'storage', 'external'],
  ram: ['memory', 'ddr4', 'ddr5', 'module', 'laptop'],
  gpu: ['graphics', 'card', 'cooling', 'fan'],
  psu: ['power', 'adapter', 'laptop', 'desktop'],
  router: ['wifi', 'wi-fi', 'ethernet', 'switch', 'network'],
  solar: ['pv', 'panel', 'inverter', 'lifepo4', 'mppt', 'street', 'mc4'],
  panel: ['solar', 'pv', 'monocrystalline', 'polycrystalline', 'module'],
  inverter: ['hybrid', 'off-grid', 'sine', 'solar'],
  battery: ['lithium', 'lifepo4', 'lead-acid', 'tubular', 'agm', 'storage', 'power', 'bank'],
  lithium: ['lifepo4', 'battery', 'lithium-ion', 'power', 'bank'],
  light: ['street', 'flood', 'led', 'solar'],
  cable: ['wire', 'copper', 'usb-c', 'lightning', 'pv', 'charging'],
};

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

function normalizeQuery(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasPhrase(normalizedText: string, phrases: string[]): string[] {
  const padded = ` ${normalizedText} `;
  return phrases.filter((phrase) => padded.includes(` ${phrase} `));
}

function expandTokens(tokens: string[]): string[] {
  const expanded = new Set<string>(tokens);
  for (const token of tokens) {
    const clean = token.replace(/-/g, '');
    expanded.add(clean);
    const list = SYNONYMS[token] ?? SYNONYMS[clean];
    if (list) {
      for (const s of list) expanded.add(s);
    }
  }
  return Array.from(expanded);
}

function detectQueryIntent(query: string) {
  const normalized = normalizeQuery(query);
  const rawTokens = tokenize(query);
  const tokenSet = new Set(rawTokens);

  const matchedAccessoryPhrases = hasPhrase(normalized, ACCESSORY_PHRASES);
  const matchedAccessoryWords = rawTokens.filter((t) => ACCESSORY_SINGLE_KEYWORDS.has(t));
  const hasExplicitAccessoryWord =
    matchedAccessoryPhrases.length > 0 || matchedAccessoryWords.length > 0;

  const matchedSmartphonePhrases = hasPhrase(normalized, SMARTPHONE_PHRASES);
  const matchedSmartphoneWords = rawTokens.filter((t) => SMARTPHONE_SINGLE_KEYWORDS.has(t));
  const hasStandalonePhoneWord = tokenSet.has('phone') || tokenSet.has('phones');

  const hasSmartphoneSignal =
    matchedSmartphonePhrases.length > 0 ||
    matchedSmartphoneWords.length > 0 ||
    (hasStandalonePhoneWord && !hasExplicitAccessoryWord);

  return {
    normalized,
    rawTokens,
    hasExplicitAccessoryWord,
    hasSmartphoneSignal,
    smartphoneMatches: Array.from(new Set([...matchedSmartphoneWords, ...matchedSmartphonePhrases])),
  };
}

function isHsPrefixMatch(rawTokens: string[], hsDigits: string): string | null {
  for (const tok of rawTokens) {
    const cleanDigits = tok.replace(/\./g, '');
    if (/^\d{4,}$/.test(cleanDigits) && hsDigits.startsWith(cleanDigits)) {
      return tok;
    }
  }
  return null;
}

function deterministicScore(
  tariff: TariffRate,
  intent: ReturnType<typeof detectQueryIntent>,
  preferredCategory?: TariffCategory,
): TariffSuggestion {
  const { normalized, rawTokens, hasExplicitAccessoryWord, hasSmartphoneSignal, smartphoneMatches } =
    intent;
  const expandedTokens = expandTokens(rawTokens);
  const haystackText = `${tariff.description} ${tariff.hsCode} ${tariff.category.replace(/_/g, ' ')}`;
  const haystackTokens = new Set(tokenize(haystackText));
  // Also include hyphen-stripped tokens for matching e.g. "usbc" <-> "usb-c"
  for (const t of Array.from(haystackTokens)) {
    haystackTokens.add(t.replace(/-/g, ''));
  }
  const hsDigits = tariff.hsCode.replace(/\./g, '');
  const hsPrefix = isHsPrefixMatch(rawTokens, hsDigits);

  // Direct HS prefix lookup always wins regardless of category/intent.
  if (hsPrefix) {
    return {
      ...tariff,
      confidence: 95,
      matchReason: `Matched HS prefix ${hsPrefix}`,
    };
  }

  // Never match phone accessory items unless the query explicitly contains accessory words.
  const isAccessoryItem = tariff.category === 'PHONE_ACCESSORIES';
  if (isAccessoryItem && !hasExplicitAccessoryWord) {
    return {
      ...tariff,
      confidence: 0,
      matchReason: 'No accessory keywords in query',
    };
  }

  // Strong smartphone / mobile handset alias match (when not asking for an accessory).
  if (tariff.hsCode === SMARTPHONE_HS_CODE && hasSmartphoneSignal && !hasExplicitAccessoryWord) {
    const uniqueHits = smartphoneMatches.length > 0 ? smartphoneMatches : ['phone'];
    const confidence = Math.min(96, 82 + Math.min(uniqueHits.length, 3) * 5);
    return {
      ...tariff,
      confidence,
      matchReason: `Matched smartphone keyword: ${uniqueHits.slice(0, 3).join(', ')}`,
    };
  }

  let score = 0;
  const matchedTerms: string[] = [];

  for (const tok of rawTokens) {
    const clean = tok.replace(/-/g, '');
    if (haystackTokens.has(tok) || haystackTokens.has(clean)) {
      score += 28;
      matchedTerms.push(tok);
    }
  }

  for (const tok of expandedTokens) {
    if (rawTokens.includes(tok)) continue;
    const clean = tok.replace(/-/g, '');
    if (haystackTokens.has(tok) || haystackTokens.has(clean)) {
      score += 10;
      if (matchedTerms.length < 4) matchedTerms.push(tok);
    }
  }

  if (matchedTerms.length >= 2) score += 12;
  if (normalized.length >= 3 && ` ${normalizeQuery(tariff.description)} `.includes(` ${normalized} `)) {
    score += 35;
  }

  // Only give a small category nudge when at least one real keyword matched.
  if (preferredCategory && tariff.category === preferredCategory && matchedTerms.length > 0) {
    score += 10;
  }

  const confidence = Math.max(0, Math.min(98, Math.round(score)));
  const uniqueMatches = Array.from(new Set(matchedTerms)).slice(0, 4);
  const matchReason =
    uniqueMatches.length > 0
      ? `Matched terms: ${uniqueMatches.join(', ')}`
      : 'No strong keyword match — confirm HS code with clearing agent';

  return {
    ...tariff,
    confidence,
    matchReason,
  };
}

interface GeminiRankItem {
  hs_code: string;
  confidence: number;
  reason: string;
}

async function tryGeminiRanking(
  query: string,
  catalog: TariffRate[],
  intent: ReturnType<typeof detectQueryIntent>,
  geminiApiKey?: string,
): Promise<GeminiRankItem[] | null> {
  const apiKey = geminiApiKey?.trim();
  if (!apiKey) return null;

  const eligibleCatalog =
    intent.hasSmartphoneSignal && !intent.hasExplicitAccessoryWord
      ? catalog.filter((t) => t.category !== 'PHONE_ACCESSORIES')
      : catalog;

  const catalogLines = eligibleCatalog
    .map((t) => `${t.hsCode} | ${t.category} | ${t.description}`)
    .join('\n');

  const prompt = [
    'You are an HS code classification helper for Nigeria China-to-Lagos imports.',
    'ONLY pick up to 3 hs_code values from the list below that best match the product description.',
    'Do NOT match phone accessories (cases, covers, screen protectors, chargers, cables, earbuds) unless the description explicitly mentions an accessory word.',
    'If no item matches strongly, return low confidence (< 50).',
    'Do NOT invent rates, taxes, or codes outside the list.',
    'Return ONLY a JSON array: [{"hs_code":"...","confidence":0-100,"reason":"short phrase"}]',
    '',
    `Product description: "${query}"`,
    '',
    'Available HS catalog:',
    catalogLines,
  ].join('\n');

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    const parsed = JSON.parse(text) as unknown;
    if (!Array.isArray(parsed)) return null;

    const validCodes = new Set(eligibleCatalog.map((c) => c.hsCode));
    const filtered = parsed
      .filter(
        (item): item is GeminiRankItem =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as GeminiRankItem).hs_code === 'string' &&
          validCodes.has((item as GeminiRankItem).hs_code) &&
          typeof (item as GeminiRankItem).confidence === 'number',
      )
      .slice(0, 3);

    return filtered.length > 0 ? filtered : null;
  } catch {
    return null;
  }
}

export async function suggestTariffs(params: {
  query: string;
  category?: TariffCategory;
  catalog: TariffRate[];
  geminiApiKey?: string;
}): Promise<TariffSuggestResponse> {
  const { query, category, catalog, geminiApiKey } = params;
  const trimmed = query.trim();

  if (trimmed.length === 0) {
    const pool = category ? catalog.filter((t) => t.category === category) : catalog;
    const top = pool.slice(0, 3).map((t) => ({
      ...t,
      confidence: 50,
      matchReason: 'Popular category item — type a description for sharper ranking',
    }));
    return {
      query,
      suggestions: top,
      needsAgentReview: true,
      noExactMatch: true,
      rankingEngine: 'DETERMINISTIC',
    };
  }

  const intent = detectQueryIntent(trimmed);
  const geminiItems = await tryGeminiRanking(trimmed, catalog, intent, geminiApiKey);
  if (geminiItems) {
    const byCode = new Map(catalog.map((c) => [c.hsCode, c]));
    const suggestions: TariffSuggestion[] = geminiItems.map((item) => {
      const dbRecord = byCode.get(item.hs_code)!;
      return {
        ...dbRecord,
        confidence: Math.max(0, Math.min(99, Math.round(item.confidence))),
        matchReason: item.reason?.slice(0, 120) || 'Gemini HS ranking from verified catalog',
      };
    });
    const topConf = suggestions[0]?.confidence ?? 0;
    const secondConf = suggestions[1]?.confidence ?? 0;
    const noExactMatch = topConf < 65;
    const isSmartphoneSelected = suggestions[0]?.hsCode === SMARTPHONE_HS_CODE;
    const needsAgentReview =
      noExactMatch ||
      isSmartphoneSelected ||
      (suggestions.length >= 2 && topConf - secondConf < 10 && topConf < 80);

    return {
      query,
      suggestions,
      needsAgentReview,
      noExactMatch,
      rankingEngine: 'GEMINI_ASSIST',
    };
  }

  const candidateCatalog =
    intent.hasSmartphoneSignal && !intent.hasExplicitAccessoryWord
      ? catalog.filter((t) => t.category !== 'PHONE_ACCESSORIES')
      : catalog;

  const scored = candidateCatalog
    .map((t) => deterministicScore(t, intent, category))
    .filter((s) => s.confidence > 0)
    .sort((a, b) => b.confidence - a.confidence || a.hsCode.localeCompare(b.hsCode));

  const suggestions = scored.slice(0, 3);
  const topConf = suggestions[0]?.confidence ?? 0;
  const secondConf = suggestions[1]?.confidence ?? 0;
  const noExactMatch = suggestions.length === 0 || topConf < 65;
  const isSmartphoneSelected = suggestions[0]?.hsCode === SMARTPHONE_HS_CODE;
  const needsAgentReview =
    noExactMatch ||
    isSmartphoneSelected ||
    (suggestions.length >= 2 && topConf - secondConf < 8 && topConf < 80);

  return {
    query,
    suggestions,
    needsAgentReview,
    noExactMatch,
    rankingEngine: 'DETERMINISTIC',
  };
}
