import type { TariffCategory, TariffRate, TariffSuggestResponse, TariffSuggestion } from '../../src/lib/types.ts';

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
  battery: ['lithium', 'lifepo4', 'lead-acid', 'tubular', 'agm', 'storage', 'power bank'],
  lithium: ['lifepo4', 'battery', 'lithium-ion', 'power bank'],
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

function deterministicScore(query: string, tariff: TariffRate, preferredCategory?: TariffCategory): TariffSuggestion {
  const rawTokens = tokenize(query);
  const expandedTokens = expandTokens(rawTokens);
  const haystack = `${tariff.description} ${tariff.hsCode} ${tariff.category.replace('_', ' ')}`.toLowerCase();
  const hsDigits = tariff.hsCode.replace(/\./g, '');

  let score = 0;
  const matchedTerms: string[] = [];

  if (preferredCategory && tariff.category === preferredCategory) {
    score += 18;
  }

  for (const tok of rawTokens) {
    if (hsDigits.startsWith(tok.replace(/\./g, '')) && tok.replace(/\./g, '').length >= 4) {
      score += 85;
      matchedTerms.push(`HS prefix ${tok}`);
      continue;
    }
    if (haystack.includes(tok)) {
      score += 28;
      matchedTerms.push(tok);
    }
  }

  for (const tok of expandedTokens) {
    if (rawTokens.includes(tok)) continue;
    if (haystack.includes(tok)) {
      score += 10;
      if (matchedTerms.length < 4) matchedTerms.push(tok);
    }
  }

  // Slight specificity boost if multiple exact tokens match
  if (matchedTerms.length >= 2) score += 12;
  if (query.trim().length > 0 && haystack.includes(query.trim().toLowerCase())) {
    score += 35;
  }

  const confidence = Math.max(0, Math.min(98, Math.round(score)));
  const uniqueMatches = Array.from(new Set(matchedTerms)).slice(0, 4);
  const matchReason =
    uniqueMatches.length > 0
      ? `Matched terms: ${uniqueMatches.join(', ')}`
      : 'Category baseline suggestion — confirm HS code with clearing agent';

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
): Promise<GeminiRankItem[] | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const catalogLines = catalog
    .map((t) => `${t.hsCode} | ${t.category} | ${t.description}`)
    .join('\n');

  const prompt = [
    'You are an HS code classification helper for Nigeria China-to-Lagos imports.',
    'ONLY pick up to 3 hs_code values from the list below that best match the product description.',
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

    const validCodes = new Set(catalog.map((c) => c.hsCode));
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
}): Promise<TariffSuggestResponse> {
  const { query, category, catalog } = params;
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
      rankingEngine: 'DETERMINISTIC',
    };
  }

  // Try bounded Gemini ranking first if GEMINI_API_KEY is configured
  const geminiItems = await tryGeminiRanking(trimmed, catalog);
  if (geminiItems) {
    const byCode = new Map(catalog.map((c) => [c.hsCode, c]));
    const suggestions: TariffSuggestion[] = geminiItems.map((item) => {
      const dbRecord = byCode.get(item.hs_code)!;
      // Duty rates, VAT flags, and permits always come strictly from PostgreSQL
      return {
        ...dbRecord,
        confidence: Math.max(0, Math.min(99, Math.round(item.confidence))),
        matchReason: item.reason?.slice(0, 120) || 'Gemini HS ranking from verified catalog',
      };
    });
    const topConf = suggestions[0]?.confidence ?? 0;
    const secondConf = suggestions[1]?.confidence ?? 0;
    const needsAgentReview = topConf < 65 || (suggestions.length >= 2 && topConf - secondConf < 10 && topConf < 80);

    return {
      query,
      suggestions,
      needsAgentReview,
      rankingEngine: 'GEMINI_ASSIST',
    };
  }

  // Deterministic synonym & keyword ranking fallback
  const scored = catalog
    .map((t) => deterministicScore(trimmed, t, category))
    .sort((a, b) => b.confidence - a.confidence || a.hsCode.localeCompare(b.hsCode));

  const suggestions = scored.slice(0, 3);
  const topConf = suggestions[0]?.confidence ?? 0;
  const secondConf = suggestions[1]?.confidence ?? 0;
  const needsAgentReview = topConf < 65 || (suggestions.length >= 2 && topConf - secondConf < 8 && topConf < 80);

  return {
    query,
    suggestions,
    needsAgentReview,
    rankingEngine: 'DETERMINISTIC',
  };
}
