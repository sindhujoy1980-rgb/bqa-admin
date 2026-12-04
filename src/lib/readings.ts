import { GoogleGenerativeAI } from '@google/generative-ai';
import { supabaseAdmin } from './supabase';

export type GospelReading = {
  liturgical_day: string;
  gospel:         string;
  gospel_theme:   string;
  gospel_text?:   string;
  reflection_hi?: string;
  reflection_en?: string;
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

/** Scrape today's Catholic Mass Gospel reading from Universalis. */
export async function scrapeUniversalisGospel(dateStr: string): Promise<GospelReading | null> {
  try {
    const compact = dateStr.replace(/-/g, '');
    const url = `https://universalis.com/${compact}/mass.htm`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BibleQuizAdmin/1.0)' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`[Readings] Universalis HTTP ${res.status} for ${dateStr}`);
      return null;
    }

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

    if (!gospel) {
      console.error(`[Readings] Universalis: no Gospel section found for ${dateStr}`);
      return null;
    }

    let gospel_theme = '';
    let gospel_text = '';
    if (gospelSectionStart !== -1) {
      const afterGospel = html.slice(gospelSectionStart);
      const endIdx = afterGospel.search(/<div[^>]*class="audioclip"|<div[^>]*style="[^"]*border:\s*black|<p[^>]*class="rubric"/i);
      const chunk = endIdx !== -1 ? afterGospel.slice(0, endIdx) : afterGospel.slice(0, 3500);

      const h4Match = chunk.match(/<h4[^>]*>([\s\S]*?)<\/h4>/i);
      if (h4Match) gospel_theme = decodeHtmlText(h4Match[1]);

      const paras = [...chunk.matchAll(/<div[^>]*class="pi?"[^>]*>([\s\S]*?)<\/div>/gi)]
        .map(m => decodeHtmlText(m[1]))
        .filter(Boolean);
      gospel_text = paras.join(' ');
      if (!gospel_theme && gospel_text) {
        gospel_theme = gospel_text.slice(0, 180);
      }
    }

    return { liturgical_day, gospel, gospel_theme, gospel_text };
  } catch (err: unknown) {
    console.error('[Readings] Universalis scrape error:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

async function fetchGospelFromGemini(dateStr: string, candidateKeys: string[]): Promise<GospelReading | null> {
  const models = Array.from(new Set([
    process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.0-flash',
  ]));

  const formattedDate = new Date(dateStr + 'T12:00:00Z').toLocaleDateString('en-US', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

  const prompt = `What is the Catholic daily Mass Gospel reading for ${formattedDate} according to the Roman Rite liturgical calendar?

Return ONLY valid JSON (no markdown, no explanation):
{
  "liturgical_day": "e.g. Tuesday of the 1st Week of Advent",
  "gospel": "Gospel reference, e.g. Luke 10:21-24",
  "gospel_theme": "One sentence theme of today's gospel"
}`;

  for (const apiKey of candidateKeys) {
    if (!apiKey) continue;
    const genAI = new GoogleGenerativeAI(apiKey);
    for (const modelName of models) {
      try {
        const model = genAI.getGenerativeModel({ model: modelName });
        const result = await model.generateContent(prompt);
        const raw = result.response.text()
          .trim()
          .replace(/^```json\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        const parsed = JSON.parse(raw) as GospelReading;
        if (!parsed.gospel?.trim()) throw new Error('Missing gospel in Gemini response');
        return {
          liturgical_day: parsed.liturgical_day || '',
          gospel:         parsed.gospel.trim(),
          gospel_theme:   parsed.gospel_theme || '',
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[Readings] Gemini (${modelName}) failed:`, msg.slice(0, 140));
        if (msg.includes('401') || msg.includes('UNAUTHENTICATED') || msg.includes('API_KEY_INVALID')) {
          break; // Try next API key instead of repeating auth error on every model
        }
      }
    }
  }
  return null;
}

/**
 * Retrieve the Gospel reading for a YYYY-MM-DD date from DB cache,
 * falling back to Universalis (live liturgical calendar) then Gemini AI.
 */
export async function getOrFetchGospelReading(
  dateStr: string,
  forceRefresh = false,
): Promise<{ readings: GospelReading | null; source: 'cache' | 'universalis' | 'gemini' | 'none' }> {
  if (!forceRefresh) {
    const { data: cached } = await supabaseAdmin
      .from('daily_readings')
      .select('liturgical_day, gospel, gospel_ref, gospel_theme, gospel_text, reflection_hi, reflection_en')
      .eq('reading_date', dateStr)
      .maybeSingle();

    const cachedGospel = cached?.gospel || cached?.gospel_ref;
    if (cached && cachedGospel) {
      return {
        readings: {
          liturgical_day: cached.liturgical_day || '',
          gospel:         cachedGospel,
          gospel_theme:   cached.gospel_theme || cached.reflection_en || '',
          gospel_text:    cached.gospel_text || '',
          reflection_hi:  cached.reflection_hi || '',
          reflection_en:  cached.reflection_en || '',
        },
        source: 'cache',
      };
    }
  }

  // Primary: Universalis (authoritative Roman Rite calendar, no API key required)
  let readings = await scrapeUniversalisGospel(dateStr);
  let source: 'universalis' | 'gemini' | 'none' = readings ? 'universalis' : 'none';

  // Fallback: Gemini AI (try both DB key and env var in case DB key is disabled)
  if (!readings?.gospel) {
    const { data: keySetting } = await supabaseAdmin
      .from('app_settings')
      .select('value')
      .eq('key', 'gemini_key')
      .maybeSingle();

    const candidateKeys = Array.from(new Set([
      (keySetting?.value as string | null) || '',
      process.env.GEMINI_API_KEY || '',
    ].filter(Boolean)));

    if (candidateKeys.length > 0) {
      readings = await fetchGospelFromGemini(dateStr, candidateKeys);
      if (readings?.gospel) source = 'gemini';
    }
  }

  if (!readings?.gospel) {
    return { readings: null, source: 'none' };
  }

  const upsertPayload: Record<string, string> = {
    reading_date:   dateStr,
    liturgical_day: readings.liturgical_day || '',
    gospel:         readings.gospel,
    gospel_ref:     readings.gospel,
    gospel_theme:   readings.gospel_theme || '',
  };
  if (readings.gospel_text) {
    upsertPayload.gospel_text = readings.gospel_text;
  }

  const { error: upsertErr } = await supabaseAdmin
    .from('daily_readings')
    .upsert(upsertPayload, { onConflict: 'reading_date' });

  if (upsertErr) {
    console.error('[Readings] Cache upsert error:', upsertErr.message);
  }

  return { readings, source };
}
