import { GoogleGenerativeAI } from '@google/generative-ai';
import { supabaseAdmin } from './supabase';
import {
  fetchCatholicHindiGospelText,
  fetchNrsvceEnglishGospelText,
  formatHindiGospelRef,
  transliterateDevanagariToRoman,
} from './catholicBible';

export type GospelReading = {
  liturgical_day: string;
  gospel: string;
  gospel_ref?: string;
  gospel_ref_hi?: string;
  gospel_ref_roman?: string;
  gospel_theme: string;
  gospel_text?: string;        // English NRSVCE
  gospel_text_hi?: string;     // Hindi Catholic Bible
  gospel_text_roman?: string;  // Roman Hindi transliteration
  source_en?: string;
  source_hi?: string;
};

function decodeHtmlText(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Scrape Catholic Mass Gospel reference & liturgical day from Universalis. */
export async function scrapeUniversalisRef(dateStr: string): Promise<GospelReading | null> {
  try {
    const compact = dateStr.replace(/-/g, '');
    const url = `https://universalis.com/${compact}/mass.htm`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BibleQuizAdmin/1.0)' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;

    const html = await res.text();
    const feastMatch = html.match(/<span[^>]*id="feastname"[^>]*>([\s\S]*?)<\/span>/i);
    const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const liturgical_day = feastMatch
      ? decodeHtmlText(feastMatch[1])
      : h1Match ? decodeHtmlText(h1Match[1]) : 'Ordinary Time';

    const tableRegex = /<table[^>]*class="each"[^>]*>([\s\S]*?)<\/table>/gi;
    let gospel = '';
    let gospelSectionStart = -1;
    let match: RegExpExecArray | null;
    while ((match = tableRegex.exec(html)) !== null) {
      const ths = [...match[1].matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map(m => decodeHtmlText(m[1]));
      if (ths.length >= 2 && ths[0].toLowerCase() === 'gospel' && !gospel) {
        gospel = ths[1];
        gospelSectionStart = match.index + match[0].length;
      }
    }
    if (!gospel) return null;

    let gospel_theme = '';
    if (gospelSectionStart !== -1) {
      const afterGospel = html.slice(gospelSectionStart, gospelSectionStart + 1800);
      const h4Match = afterGospel.match(/<h4[^>]*>([\s\S]*?)<\/h4>/i);
      if (h4Match) gospel_theme = decodeHtmlText(h4Match[1]);
    }

    return { liturgical_day, gospel, gospel_ref: gospel, gospel_theme };
  } catch (err: unknown) {
    console.error('[Readings] Universalis scrape error:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

async function getCandidateGeminiKeys(): Promise<string[]> {
  const { data: keySetting } = await supabaseAdmin
    .from('app_settings')
    .select('value')
    .eq('key', 'gemini_key')
    .maybeSingle();

  return Array.from(new Set([
    (keySetting?.value as string | null) || '',
    process.env.GEMINI_API_KEY || '',
  ].filter(Boolean)));
}

async function runGeminiText(prompt: string, candidateKeys: string[]): Promise<string | null> {
  const models = Array.from(new Set([
    process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    'gemini-2.5-flash',
    'gemini-2.0-flash',
  ]));

  for (const apiKey of candidateKeys) {
    const genAI = new GoogleGenerativeAI(apiKey);
    for (const modelName of models) {
      try {
        const model = genAI.getGenerativeModel({ model: modelName });
        const result = await model.generateContent(prompt);
        return result.response.text().trim();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401') || msg.includes('UNAUTHENTICATED') || msg.includes('API_KEY_INVALID')) {
          break;
        }
      }
    }
  }
  return null;
}

async function fetchGospelFromGemini(dateStr: string, candidateKeys: string[]): Promise<GospelReading | null> {
  const formattedDate = new Date(dateStr + 'T12:00:00Z').toLocaleDateString('en-US', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

  const prompt = `What is the Catholic daily Mass Gospel reading for ${formattedDate} according to the Roman Rite liturgical calendar?

Return ONLY valid JSON (no markdown):
{
  "liturgical_day": "e.g. Friday of the 1st Week of Advent",
  "gospel": "Gospel reference, e.g. Matthew 9:27-31",
  "gospel_theme": "One short sentence topic"
}`;

  const raw = await runGeminiText(prompt, candidateKeys);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/\s*```$/i, '').trim()) as GospelReading;
    if (!parsed.gospel?.trim()) return null;
    return {
      liturgical_day: parsed.liturgical_day || '',
      gospel: parsed.gospel.trim(),
      gospel_ref: parsed.gospel.trim(),
      gospel_theme: parsed.gospel_theme || '',
    };
  } catch {
    return null;
  }
}

/**
 * Retrieve authentic Catholic Gospel reading (NRSVCE English + Hindi Catholic + Roman Transliteration).
 * Reflections are intentionally excluded.
 */
export async function getOrFetchGospelReading(
  dateStr: string,
  forceRefresh = false,
): Promise<{ readings: GospelReading | null; source: 'cache' | 'catholic_bible' | 'gemini' | 'none' }> {
  const { data: metaRow } = await supabaseAdmin
    .from('app_settings')
    .select('value')
    .eq('key', `reading_multilingual_${dateStr}`)
    .maybeSingle();

  let meta: Record<string, string> | null = null;
  if (typeof metaRow?.value === 'string' && metaRow.value.trim()) {
    try { meta = JSON.parse(metaRow.value); } catch {}
  }

  if (!forceRefresh && meta?.gospelRef && meta?.sourceEn === 'NRSVCE' && meta?.sourceHi === 'CatholicHindi(Jayesu)' && meta?.gospelTextRoman) {
    return {
      readings: {
        liturgical_day: meta.liturgicalDay || '',
        gospel: meta.gospelRef,
        gospel_ref: meta.gospelRef,
        gospel_ref_hi: meta.gospelRefHi || '',
        gospel_ref_roman: meta.gospelRefRoman || '',
        gospel_theme: meta.gospelTheme || '',
        gospel_text: meta.gospelTextEn || '',
        gospel_text_hi: meta.gospelTextHi || '',
        gospel_text_roman: meta.gospelTextRoman || '',
        source_en: meta.sourceEn,
        source_hi: meta.sourceHi,
      },
      source: 'cache',
    };
  }

  // Get liturgical day & Gospel reference
  const { data: cached } = await supabaseAdmin
    .from('daily_readings')
    .select('liturgical_day, gospel, gospel_ref, gospel_theme, gospel_text')
    .eq('reading_date', dateStr)
    .maybeSingle();

  let base = (!forceRefresh && (cached?.gospel_ref || cached?.gospel))
    ? {
        liturgical_day: cached.liturgical_day || '',
        gospel: (cached.gospel_ref || cached.gospel) as string,
        gospel_theme: cached.gospel_theme || '',
      }
    : await scrapeUniversalisRef(dateStr);

  let source: 'catholic_bible' | 'gemini' | 'none' = base?.gospel ? 'catholic_bible' : 'none';
  const candidateKeys = await getCandidateGeminiKeys();

  if (!base?.gospel && candidateKeys.length > 0) {
    const gem = await fetchGospelFromGemini(dateStr, candidateKeys);
    if (gem?.gospel) {
      base = gem;
      source = 'gemini';
    }
  }

  if (!base?.gospel) {
    return { readings: null, source: 'none' };
  }

  const [nrsvceEn, catholicHi] = await Promise.all([
    fetchNrsvceEnglishGospelText(base.gospel),
    fetchCatholicHindiGospelText(base.gospel),
  ]);

  let gospelTextEn = nrsvceEn || meta?.gospelTextEn || cached?.gospel_text || '';
  let gospelTextHi = catholicHi || meta?.gospelTextHi || '';
  let gospelTextRoman = meta?.gospelTextRoman || '';

  if ((!gospelTextEn || !gospelTextHi) && candidateKeys.length > 0) {
    const fillRaw = await runGeminiText(
      `Provide the Catholic Bible text for ${base.gospel}:\nReturn ONLY valid JSON: {"en":"NRSVCE text","hi":"Catholic Hindi Bible text using ईसा"}`,
      candidateKeys
    );
    if (fillRaw) {
      try {
        const parsed = JSON.parse(fillRaw.replace(/^```json\s*/i, '').replace(/\s*```$/i, '').trim()) as { en?: string; hi?: string };
        if (!gospelTextEn && parsed.en) gospelTextEn = parsed.en.trim();
        if (!gospelTextHi && parsed.hi) gospelTextHi = parsed.hi.trim();
      } catch {}
    }
  }

  if (gospelTextHi && (!gospelTextRoman || forceRefresh || catholicHi !== meta?.gospelTextHi)) {
    if (candidateKeys.length > 0) {
      const tr = await runGeminiText(
        `Transliterate this Hindi Catholic Bible Gospel passage into clean readable Roman Hindi, preserving verse numbers like (27). Return ONLY plain text:\n\n${gospelTextHi}`,
        candidateKeys
      );
      if (tr && !/[\u0900-\u097F]/.test(tr)) gospelTextRoman = tr;
    }
    if (!gospelTextRoman) {
      gospelTextRoman = transliterateDevanagariToRoman(gospelTextHi);
    }
  }

  const { refHi, refRoman } = formatHindiGospelRef(base.gospel);
  const newMeta = {
    readingDate: dateStr,
    liturgicalDay: base.liturgical_day || 'Catholic Daily Mass',
    gospelRef: base.gospel,
    gospelRefHi: refHi,
    gospelRefRoman: refRoman,
    gospelTheme: base.gospel_theme || '',
    gospelTextEn,
    gospelTextHi,
    gospelTextRoman,
    sourceEn: nrsvceEn ? 'NRSVCE' : 'gemini',
    sourceHi: catholicHi ? 'CatholicHindi(Jayesu)' : 'gemini',
  };

  await Promise.all([
    supabaseAdmin.from('daily_readings').upsert({
      reading_date: dateStr,
      liturgical_day: newMeta.liturgicalDay,
      gospel: base.gospel,
      gospel_ref: base.gospel,
      gospel_text: gospelTextEn,
      gospel_theme: newMeta.gospelTheme,
      reflection_hi: '',
      reflection_en: '',
    }, { onConflict: 'reading_date' }),
    supabaseAdmin.from('app_settings').upsert({
      key: `reading_multilingual_${dateStr}`,
      value: JSON.stringify(newMeta),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'key' }),
  ]);

  return {
    readings: {
      liturgical_day: newMeta.liturgicalDay,
      gospel: base.gospel,
      gospel_ref: base.gospel,
      gospel_ref_hi: refHi,
      gospel_ref_roman: refRoman,
      gospel_theme: newMeta.gospelTheme,
      gospel_text: gospelTextEn,
      gospel_text_hi: gospelTextHi,
      gospel_text_roman: gospelTextRoman,
      source_en: newMeta.sourceEn,
      source_hi: newMeta.sourceHi,
    },
    source: source === 'gemini' ? 'gemini' : 'catholic_bible',
  };
}