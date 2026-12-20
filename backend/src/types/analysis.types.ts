export interface Emotion {
  name: string;
  intensity: number; // 0-100
  category: 'positive' | 'negative' | 'neutral';
}

export interface Pattern {
  type: 'recurring_theme' | 'trigger' | 'behavioral' | 'thought_pattern';
  description: string;
  frequency: number;
  relatedEntryIds: string[];
  firstDetected: Date;
  lastDetected: Date;
}

export interface CognitiveDistortion {
  type: string;
  description: string;
  severity: 'low' | 'medium' | 'high';
  explanation: string;
  suggestion: string;
}

export interface CausalLink {
  cause: string;
  effect: string;
  confidence: number; // 0-1
  reasoning: string;
}

export interface AnalysisResult {
  entryId: string;
  emotions: Emotion[];
  sentiment: {
    overall: 'positive' | 'negative' | 'neutral' | 'mixed';
    score: number; // -1 to 1
  };
  cognitiveDistortions: CognitiveDistortion[];
  causalLinks: CausalLink[];
  keyThemes: string[];
  summary: string;
}

export interface TriggerTimingData {
  dayOfWeek: number;
  hourOfDay: number;
  count: number;
  avgSentiment: number;
  date: string; // YYYY-MM-DD in the user's time zone
}

export interface DistortionImpact {
  type: string;
  count: number;
  avgSentiment: number;
  severity: number;
}

export interface EmotionRadarData {
  emotion: string;
  intensity: number; // average across the entries it appears in
  count: number; // number of entries it appears in
  category: 'positive' | 'negative' | 'neutral';
}

export interface ThemeBubble {
  theme: string;
  count: number;
  avgSentiment: number;
}

export interface RecoveryMetrics {
  averageRecoveryDays: number;
  fastestRecoveryDays: number;
  slowestRecoveryDays: number;
  totalRecoveryEvents: number;
  improvementTrend: number | null; // null until there are enough recoveries to compare
}

export interface PatternTrend {
  patternId: string;
  weeklyFrequency: number[];
}

export interface InsightData {
  emotionalTrends: {
    entryId: string;
    date: string; // YYYY-MM-DD in the user's time zone
    timestamp: string;
    emotions: { [emotionName: string]: number };
  }[];
  topPatterns: Pattern[];
  mostCommonDistortions: {
    type: string;
    count: number;
  }[];
  overallSentimentTrend: {
    entryId: string;
    date: string;
    timestamp: string;
    score: number;
  }[];
  // Enhanced analytics
  triggerTiming: TriggerTimingData[];
  distortionImpacts: DistortionImpact[];
  emotionRadar: EmotionRadarData[];
  themeBubbles: ThemeBubble[];
  recoveryMetrics: RecoveryMetrics;
  patternTrends: PatternTrend[];
}
