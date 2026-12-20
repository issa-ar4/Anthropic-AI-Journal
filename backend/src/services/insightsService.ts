import type { Pattern as PatternRecord } from '@prisma/client';
import { InsightData, EmotionRadarData } from '../types/analysis.types.js';
import { normalizeDistortion, normalizeEmotion, normalizeTheme } from './labelNormalizer.js';

type EmotionCategory = EmotionRadarData['category'];

export interface AnalysisSignals {
  score: number;
  emotions: Array<{ name: string; intensity: number; category: EmotionCategory }>;
  distortions: string[];
  themes: string[];
}

interface StoredAnalysis {
  emotions: unknown;
  sentiment: unknown;
  cognitiveDistortions: unknown;
  keyThemes: unknown;
}

export interface EntryWithAnalyses {
  id: string;
  createdAt: Date;
  analyses: StoredAnalysis[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
// Entries written in the same sitting say nothing about how long it takes to bounce back
const MIN_RECOVERY_MS = 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EMOTION_CATEGORIES: EmotionCategory[] = ['positive', 'negative', 'neutral'];

/**
 * Accept the browser's IANA time zone when it is valid, so days and hours match the user's clock
 */
export function resolveTimeZone(requested: unknown): string {
  if (typeof requested === 'string' && requested) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: requested });
      return requested;
    } catch {
      // Unknown zone, fall back to UTC
    }
  }
  return 'UTC';
}

function createLocalTimeReader(timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
  });

  return (date: Date) => {
    const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
    return {
      date: `${parts.year}-${parts.month}-${parts.day}`,
      dayOfWeek: WEEKDAYS.indexOf(parts.weekday),
      hourOfDay: Number(parts.hour) % 24,
    };
  };
}

function readScore(sentiment: unknown): number {
  const score = Number((sentiment as { score?: unknown } | null)?.score);
  return Number.isFinite(score) ? Math.max(-1, Math.min(1, score)) : 0;
}

/**
 * Read an analysis with its labels mapped onto the shared vocabulary. Each label appears at
 * most once, so an entry that lists "anxiety" and "mild anxiety" counts as one anxious entry.
 */
export function readAnalysisSignals(analysis: StoredAnalysis): AnalysisSignals {
  const emotions = new Map<string, { name: string; intensity: number; category: EmotionCategory }>();
  for (const emotion of Array.isArray(analysis.emotions) ? analysis.emotions : []) {
    const name = normalizeEmotion(emotion?.name);
    if (!name) continue;

    const intensity = Math.max(0, Math.min(100, Number(emotion.intensity) || 0));
    const category = EMOTION_CATEGORIES.includes(emotion.category) ? emotion.category : 'neutral';
    const existing = emotions.get(name);
    if (!existing || intensity > existing.intensity) {
      emotions.set(name, { name, intensity, category });
    }
  }

  const distortions = (Array.isArray(analysis.cognitiveDistortions) ? analysis.cognitiveDistortions : [])
    .map((distortion) => normalizeDistortion(distortion?.type))
    .filter((type): type is string => Boolean(type));

  const themes = (Array.isArray(analysis.keyThemes) ? analysis.keyThemes : []).flatMap(normalizeTheme);

  return {
    score: readScore(analysis.sentiment),
    emotions: [...emotions.values()],
    distortions: [...new Set(distortions)],
    themes: [...new Set(themes)],
  };
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Count how many entries mention each label and the average sentiment of those entries
 */
function tallyBySentiment(entries: Array<{ score: number; labels: string[] }>) {
  const stats = new Map<string, { count: number; sentimentTotal: number }>();
  for (const { score, labels } of entries) {
    for (const label of labels) {
      const current = stats.get(label) ?? { count: 0, sentimentTotal: 0 };
      current.count += 1;
      current.sentimentTotal += score;
      stats.set(label, current);
    }
  }
  return [...stats].map(([label, { count, sentimentTotal }]) => ({
    label,
    count,
    avgSentiment: sentimentTotal / count,
  }));
}

export function buildInsights(
  entries: EntryWithAnalyses[],
  patterns: PatternRecord[],
  timeZone: string
): InsightData {
  const toLocalTime = createLocalTimeReader(timeZone);
  const analyzed = entries
    .filter((entry) => entry.analyses.length > 0)
    .map((entry) => ({
      id: entry.id,
      createdAt: entry.createdAt,
      ...toLocalTime(entry.createdAt),
      ...readAnalysisSignals(entry.analyses[0]),
    }));

  // One point per analyzed entry, in the order they were written
  const emotionalTrends = analyzed.map((entry) => ({
    entryId: entry.id,
    date: entry.date,
    timestamp: entry.createdAt.toISOString(),
    emotions: Object.fromEntries(entry.emotions.map((emotion) => [emotion.name, emotion.intensity])),
  }));

  const overallSentimentTrend = analyzed.map((entry) => ({
    entryId: entry.id,
    date: entry.date,
    timestamp: entry.createdAt.toISOString(),
    score: entry.score,
  }));

  // Impact weighs how often a distortion appears by how low those entries were;
  // distortions that only show up in upbeat entries carry no weight
  const distortionImpacts = tallyBySentiment(
    analyzed.map((entry) => ({ score: entry.score, labels: entry.distortions }))
  )
    .map(({ label, count, avgSentiment }) => ({
      type: label,
      count,
      avgSentiment,
      severity: count * Math.max(0, -avgSentiment),
    }))
    .sort((a, b) => b.severity - a.severity || b.count - a.count);

  const mostCommonDistortions = [...distortionImpacts]
    .sort((a, b) => b.count - a.count || b.severity - a.severity)
    .slice(0, 5)
    .map(({ type, count }) => ({ type, count }));

  const themeBubbles = tallyBySentiment(analyzed.map((entry) => ({ score: entry.score, labels: entry.themes })))
    .map(({ label, count, avgSentiment }) => ({ theme: label, count, avgSentiment }))
    .sort((a, b) => b.count - a.count);

  const triggerTiming = analyzed.map((entry) => ({
    dayOfWeek: entry.dayOfWeek,
    hourOfDay: entry.hourOfDay,
    count: 1,
    avgSentiment: entry.score,
    date: entry.date,
  }));

  // Rank emotions by how many entries they appear in, so one intense entry can't dominate
  const emotionStats = new Map<string, { count: number; intensityTotal: number; categories: Record<EmotionCategory, number> }>();
  for (const entry of analyzed) {
    for (const emotion of entry.emotions) {
      const stats = emotionStats.get(emotion.name) ?? {
        count: 0,
        intensityTotal: 0,
        categories: { positive: 0, negative: 0, neutral: 0 },
      };
      stats.count += 1;
      stats.intensityTotal += emotion.intensity;
      stats.categories[emotion.category] += 1;
      emotionStats.set(emotion.name, stats);
    }
  }

  const emotionRadar = [...emotionStats]
    .map(([emotion, stats]) => ({
      emotion,
      intensity: stats.intensityTotal / stats.count,
      count: stats.count,
      category: EMOTION_CATEGORIES.reduce((best, category) =>
        stats.categories[category] > stats.categories[best] ? category : best
      ),
    }))
    .sort((a, b) => b.count - a.count || b.intensity - a.intensity);

  // Time from the lowest point of a dip to the next entry back above neutral
  const recoveryDays: number[] = [];
  let lowPoint: (typeof analyzed)[number] | null = null;
  for (const entry of analyzed) {
    if (entry.score < -0.3) {
      if (!lowPoint || entry.score < lowPoint.score) {
        lowPoint = entry;
      }
    } else if (lowPoint && entry.score > 0) {
      const elapsed = entry.createdAt.getTime() - lowPoint.createdAt.getTime();
      if (elapsed >= MIN_RECOVERY_MS) {
        recoveryDays.push(elapsed / DAY_MS);
      }
      lowPoint = null;
    }
  }

  // Positive when recent recoveries are faster than earlier ones; needs a few to compare
  let improvementTrend: number | null = null;
  if (recoveryDays.length >= 4) {
    const half = Math.floor(recoveryDays.length / 2);
    const earlier = average(recoveryDays.slice(0, half));
    const later = average(recoveryDays.slice(-half));
    improvementTrend = earlier > 0 ? ((earlier - later) / earlier) * 100 : null;
  }

  const recoveryMetrics = {
    averageRecoveryDays: recoveryDays.length > 0 ? average(recoveryDays) : 0,
    fastestRecoveryDays: recoveryDays.length > 0 ? Math.min(...recoveryDays) : 0,
    slowestRecoveryDays: recoveryDays.length > 0 ? Math.max(...recoveryDays) : 0,
    totalRecoveryEvents: recoveryDays.length,
    improvementTrend,
  };

  // Weekly frequency of each pattern over the last 8 weeks
  const entryDates = new Map(entries.map((entry) => [entry.id, entry.createdAt]));
  const patternTrends = patterns.map((pattern) => {
    const weeklyFrequency = new Array(8).fill(0);
    for (const entryId of pattern.relatedEntryIds as string[]) {
      const createdAt = entryDates.get(entryId);
      if (createdAt) {
        const weeksAgo = Math.floor((Date.now() - createdAt.getTime()) / WEEK_MS);
        if (weeksAgo < 8) {
          weeklyFrequency[7 - weeksAgo] += 1;
        }
      }
    }
    return { patternId: pattern.id, weeklyFrequency };
  });

  return {
    emotionalTrends,
    topPatterns: patterns.map((pattern) => ({
      type: pattern.type as any,
      description: pattern.description,
      frequency: pattern.frequency,
      relatedEntryIds: pattern.relatedEntryIds as string[],
      firstDetected: pattern.firstDetected,
      lastDetected: pattern.lastDetected,
    })),
    mostCommonDistortions,
    overallSentimentTrend,
    triggerTiming,
    distortionImpacts,
    emotionRadar,
    themeBubbles,
    recoveryMetrics,
    patternTrends,
  };
}
