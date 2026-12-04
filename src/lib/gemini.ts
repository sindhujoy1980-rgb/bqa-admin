import { GoogleGenerativeAI } from '@google/generative-ai';
import { supabaseAdmin } from './supabase';
import { getTodayIST } from './date';
import { getOrFetchGospelReading } from './readings';
import { formatHindiGospelRef, transliterateDevanagariToRoman } from './catholicBible';

export interface OptionI18n {
  hi: string;
  roman: string;
  en: string;
}

export interface GeneratedQuestion {
  slot: 1;
  category: 'NT-Gospel';
  question_text: string;
  question_roman: string;
  english_question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  options_i18n?: {
    A: OptionI18n;
    B: OptionI18n;
    C: OptionI18n;
    D: OptionI18n;
  };
  correct_answer: 'A' | 'B' | 'C' | 'D';
  verse_reference: string;
  explanation: string;
  explanation_roman?: string;
  explanation_en?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  topic_tag?: string;
}

export interface DailyReadingsOutput {
  liturgical_day: string;
  gospel_ref: string;
  gospel_ref_hi: string;
  gospel_ref_roman: string;
  gospel_text: string;
  gospel_text_hi: string;
  gospel_text_roman: string;
  gospel_theme: string;
}

export interface GenerationResult {
  questions: GeneratedQuestion[];
  readings: DailyReadingsOutput;
}

async function getRecentTopics(days = 90): Promise<string[]> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const { data } = await supabaseAdmin
    .from('questions')
    .select('topic_tag, verse_reference')
    .gte('quiz_date', cutoff.toISOString().split('T')[0])
    .not('topic_tag', 'is', null);
  return (data || []).map((q: { topic_tag: string; verse_reference: string }) => `${q.topic_tag} (${q.verse_reference})`);
}

function buildPrompt(
  recentTopics: string[],
  dateStr: string,
  enText?: string,
  hiText?: string,
  gospelRef?: string,
  liturgicalDay?: string,
): string {
  const recentList = recentTopics.length ? recentTopics.slice(-20).join('\n- ') : 'None';
  return `You are a Catholic Bible expert for an Indian parish WhatsApp quiz. Target Date: ${dateStr}.
${liturgicalDay ? `Liturgical Day: ${liturgicalDay}\n` : ''}${gospelRef ? `Gospel Reference: ${gospelRef}\n` : ''}
${enText ? `ENGLISH CATHOLIC BIBLE (NRSVCE):\n${enText}\n\n` : ''}${hiText ? `HINDI CATHOLIC BIBLE (Camille Bulcke):\n${hiText}\n\n` : ''}
STRICT RULES:
- Use ONLY Catholic Bible editions: English NRSVCE and Hindi Catholic Bible ("ईसा").
- NO daily reflection needed.
- Generate EXACTLY ONE (1) MCQ question (slot 1) based strictly on today's Gospel passage.
- Provide Hindi Devanagari + Roman Hindi transliteration + English for the question AND all 4 options A/B/C/D.
- Provide answer explanation in Hindi + Roman Hindi transliteration + English (for instant right/wrong feedback).

Avoid repeating recent topics if possible:
- ${recentList}

Return ONLY valid JSON:
{
  "question": {
    "slot": 1,
    "category": "NT-Gospel",
    "question_text": "हिंदी में प्रश्न",
    "question_roman": "Roman Hindi transliteration",
    "english_question": "Question in English",
    "options": {
      "A": { "hi": "विकल्प A", "roman": "Vikalp A", "en": "Option A" },
      "B": { "hi": "विकल्प B", "roman": "Vikalp B", "en": "Option B" },
      "C": { "hi": "विकल्प C", "roman": "Vikalp C", "en": "Option C" },
      "D": { "hi": "विकल्प D", "roman": "Vikalp D", "en": "Option D" }
    },
    "correct_answer": "A",
    "verse_reference": "मत्ती 9:28 (Matthew 9:28)",
    "explanation": "1-2 sentences Hindi answer note",
    "explanation_roman": "Roman Hindi answer note",
    "explanation_en": "1-2 sentences English answer note",
    "difficulty": "easy",
    "topic_tag": "English topic"
  },
  "readings": {
    "liturgical_day": "${liturgicalDay || 'Catholic Daily Mass'}",
    "gospel_ref": "${gospelRef || 'Matthew 9:27-31'}",
    "gospel_text_roman": "Roman Hindi transliteration of the Hindi Catholic Gospel passage",
    "gospel_theme": "Short topic"
  }
}`;
}

export async function generateDailyContent(apiKey?: string, dateStr = getTodayIST()): Promise<GenerationResult> {
  const key = apiKey || process.env.GEMINI_API_KEY || '';
  if (!key) throw new Error('No Gemini API key available. Please set it in Settings.');

  const { readings: fetched } = await getOrFetchGospelReading(dateStr, false);

  const genAI = new GoogleGenerativeAI(key);
  const modelName = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const model = genAI.getGenerativeModel({ model: modelName });

  const recentTopics = await getRecentTopics(90);
  const prompt = buildPrompt(
    recentTopics,
    dateStr,
    fetched?.gospel_text,
    fetched?.gospel_text_hi,
    fetched?.gospel_ref || fetched?.gospel,
    fetched?.liturgical_day,
  );
  const MAX_RETRIES = parseInt(process.env.GEMINI_MAX_RETRIES || '3', 10);

  let lastRawResponse = '';
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const result = await model.generateContent(prompt);
      const raw = result.response.text()
        .trim()
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      lastRawResponse = raw.slice(0, 300);

      const parsed = JSON.parse(raw);
      const rq = parsed.question || (Array.isArray(parsed) ? parsed[0] : parsed);
      const opts = rq.options || {};
      const mkOpt = (k: 'A' | 'B' | 'C' | 'D', leg: string): OptionI18n => {
        const hi = String(opts[k]?.hi || rq[leg] || `विकल्प ${k}`).trim();
        return {
          hi,
          roman: String(opts[k]?.roman || transliterateDevanagariToRoman(hi)).trim(),
          en: String(opts[k]?.en || `Option ${k}`).trim(),
        };
      };
      const optA = mkOpt('A', 'option_a');
      const optB = mkOpt('B', 'option_b');
      const optC = mkOpt('C', 'option_c');
      const optD = mkOpt('D', 'option_d');

      const q: GeneratedQuestion = {
        slot: 1,
        category: 'NT-Gospel',
        question_text: String(rq.question_text || '').trim(),
        question_roman: String(rq.question_roman || transliterateDevanagariToRoman(rq.question_text || '')).trim(),
        english_question: String(rq.english_question || '').trim(),
        option_a: optA.hi,
        option_b: optB.hi,
        option_c: optC.hi,
        option_d: optD.hi,
        options_i18n: { A: optA, B: optB, C: optC, D: optD },
        correct_answer: (['A', 'B', 'C', 'D'].includes(String(rq.correct_answer).toUpperCase())
          ? String(rq.correct_answer).toUpperCase()
          : 'A') as 'A' | 'B' | 'C' | 'D',
        verse_reference: String(rq.verse_reference || fetched?.gospel_ref || '').trim(),
        explanation: String(rq.explanation || '').trim(),
        explanation_roman: String(rq.explanation_roman || transliterateDevanagariToRoman(rq.explanation || '')).trim(),
        explanation_en: String(rq.explanation_en || '').trim(),
        difficulty: (['easy', 'medium', 'hard'].includes(rq.difficulty) ? rq.difficulty : 'medium') as 'easy' | 'medium' | 'hard',
        topic_tag: rq.topic_tag,
      };

      const gospelRef = fetched?.gospel_ref || fetched?.gospel || parsed.readings?.gospel_ref || q.verse_reference;
      const { refHi, refRoman } = formatHindiGospelRef(gospelRef);
      const gospelHi = fetched?.gospel_text_hi || parsed.readings?.gospel_text_hi || '';

      const readings: DailyReadingsOutput = {
        liturgical_day: fetched?.liturgical_day || parsed.readings?.liturgical_day || 'Catholic Daily Mass',
        gospel_ref: gospelRef,
        gospel_ref_hi: refHi,
        gospel_ref_roman: refRoman,
        gospel_text: fetched?.gospel_text || parsed.readings?.gospel_text || '',
        gospel_text_hi: gospelHi,
        gospel_text_roman: fetched?.gospel_text_roman || parsed.readings?.gospel_text_roman || transliterateDevanagariToRoman(gospelHi),
        gospel_theme: fetched?.gospel_theme || parsed.readings?.gospel_theme || '',
      };

      return { questions: [q], readings };
    } catch (err: unknown) {
      lastRawResponse = err instanceof Error ? err.message : String(err);
      await new Promise(r => setTimeout(r, 1500 * attempt));
    }
  }
  throw new Error(`Gemini generation failed: ${lastRawResponse}`);
}

export async function saveQuestions(questions: GeneratedQuestion[], quizDate: string): Promise<void> {
  const q = questions[0];
  if (!q) return;

  await supabaseAdmin.from('questions').delete().eq('quiz_date', quizDate).gt('slot', 1);

  const { error } = await supabaseAdmin
    .from('questions')
    .upsert([{
      quiz_date: quizDate,
      slot: 1,
      category: q.category,
      question_text: q.question_text,
      question_roman: q.question_roman || null,
      english_question: q.english_question || null,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      correct_answer: q.correct_answer,
      verse_reference: q.verse_reference,
      difficulty: q.difficulty,
      explanation: q.explanation,
      topic_tag: q.topic_tag || null,
      status: 'pending',
      generated_by: 'gemini',
    }], { onConflict: 'quiz_date,slot' });

  if (error) throw new Error(`[Supabase] Save failed: ${error.message}`);

  await Promise.all([
    supabaseAdmin.from('quizzes').upsert({ quiz_date: quizDate, published: false }, { onConflict: 'quiz_date' }),
    supabaseAdmin.from('app_settings').upsert({
      key: `question_i18n_${quizDate}`,
      value: JSON.stringify({
        options: q.options_i18n,
        explanation_roman: q.explanation_roman || '',
        explanation_en: q.explanation_en || '',
      }),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'key' }),
  ]);
}

export async function saveReadings(readings: DailyReadingsOutput, readingDate: string): Promise<void> {
  await Promise.all([
    supabaseAdmin.from('daily_readings').upsert({
      reading_date: readingDate,
      liturgical_day: readings.liturgical_day,
      gospel: readings.gospel_ref,
      gospel_ref: readings.gospel_ref,
      gospel_text: readings.gospel_text,
      gospel_theme: readings.gospel_theme,
      reflection_hi: '',
      reflection_en: '',
    }, { onConflict: 'reading_date' }),
    supabaseAdmin.from('app_settings').upsert({
      key: `reading_multilingual_${readingDate}`,
      value: JSON.stringify({
        readingDate,
        liturgicalDay: readings.liturgical_day,
        gospelRef: readings.gospel_ref,
        gospelRefHi: readings.gospel_ref_hi,
        gospelRefRoman: readings.gospel_ref_roman,
        gospelTextEn: readings.gospel_text,
        gospelTextHi: readings.gospel_text_hi,
        gospelTextRoman: readings.gospel_text_roman,
        gospelTheme: readings.gospel_theme,
        sourceEn: 'NRSVCE',
        sourceHi: 'CatholicHindi(Jayesu)',
      }),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'key' }),
  ]);
}
