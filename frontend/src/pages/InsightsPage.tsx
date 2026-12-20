import { useEffect, useRef, useState } from 'react';
import { useIsMutating, useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';
import { analysisService } from '../services/analysisService';
import { Loader2, TrendingUp, Brain, AlertCircle, RefreshCw } from 'lucide-react';
import EmotionalTrendsChart from '../components/analysis/EmotionalTrendsChart';
import PatternList from '../components/analysis/PatternList';
import InsightsSummary from '../components/analysis/InsightsSummary';
import ActionableRecommendations from '../components/analysis/ActionableRecommendations';
import DateRangeSelector from '../components/analysis/DateRangeSelector';
import TriggerTimingHeatmap from '../components/analysis/TriggerTimingHeatmap';
import DistortionImpactChart from '../components/analysis/DistortionImpactChart';
import EmotionalRadarChart from '../components/analysis/EmotionalRadarChart';
import ThemeContextBubbles from '../components/analysis/ThemeContextBubbles';
import RecoveryRateCard from '../components/analysis/RecoveryRateCard';

// Days and hours are counted on the user's clock, not the server's
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DETECT_PATTERNS_KEY = ['detectPatterns'];

export default function InsightsPage() {
  const [dateRange, setDateRange] = useState(30);
  const queryClient = useQueryClient();

  const { data: insights, isLoading: insightsLoading } = useQuery({
    queryKey: ['insights', dateRange],
    queryFn: () => analysisService.getInsights(dateRange, timeZone),
  });

  const { data: patternsData, isLoading: patternsLoading } = useQuery({
    queryKey: ['patterns'],
    queryFn: () => analysisService.getPatterns(),
  });

  const { mutate: detectPatterns } = useMutation({
    mutationKey: DETECT_PATTERNS_KEY,
    mutationFn: () => analysisService.detectPatterns(timeZone),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patterns'] });
      queryClient.invalidateQueries({ queryKey: ['insights'] });
    },
  });

  // Read detection progress from the shared mutation cache rather than useMutation's result.
  // That result stops updating when React StrictMode replays effects while a detection
  // started on mount is in flight, which left the spinner running forever.
  const isDetectingPatterns = useIsMutating({ mutationKey: DETECT_PATTERNS_KEY }) > 0;
  const detectionErrors = useMutationState({
    filters: { mutationKey: DETECT_PATTERNS_KEY },
    select: (mutation) => mutation.state.error,
  });
  const lastDetectionError = detectionErrors[detectionErrors.length - 1] as any;

  // Detect patterns automatically (once per visit) when entries were analyzed since the
  // last run, unless a detection is already running
  const autoDetectStarted = useRef(false);
  useEffect(() => {
    if (
      patternsData?.needsDetection &&
      !autoDetectStarted.current &&
      queryClient.isMutating({ mutationKey: DETECT_PATTERNS_KEY }) === 0
    ) {
      autoDetectStarted.current = true;
      detectPatterns();
    }
  }, [patternsData?.needsDetection, detectPatterns, queryClient]);

  const isLoading = insightsLoading || patternsLoading;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  const hasData = insights && (
    insights.emotionalTrends.length > 0 ||
    insights.topPatterns.length > 0 ||
    insights.mostCommonDistortions.length > 0
  );

  if (!hasData) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="mb-8">
          <h1 className="text-4xl md:text-5xl font-bold mb-3 bg-gradient-to-r from-purple-600 to-blue-600 bg-clip-text text-transparent">Insights</h1>
          <p className="text-gray-600 text-lg">AI-powered analysis of your mental patterns</p>
        </div>
        <div className="bg-white rounded-2xl shadow-xl p-16 text-center border border-gray-100">
          <div className="w-20 h-20 bg-gradient-to-br from-purple-100 to-blue-100 rounded-2xl flex items-center justify-center mx-auto mb-6">
            <Brain className="w-10 h-10 text-purple-600" />
          </div>
          <h3 className="text-2xl font-bold text-gray-900 mb-3">
            No insights yet
          </h3>
          <p className="text-gray-600 mb-8 text-lg max-w-md mx-auto">
            Create journal entries and analyze them to see patterns and trends in your mental wellness journey
          </p>
          <a
            href="/journal"
            className="inline-flex items-center gap-2 px-8 py-4 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-xl hover:shadow-2xl hover:scale-105 transition-all font-semibold text-lg"
          >
            Go to Journal
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto">
      <div className="mb-10">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-4xl md:text-5xl font-bold mb-3 bg-gradient-to-r from-purple-600 to-blue-600 bg-clip-text text-transparent">Insights</h1>
            <p className="text-gray-600 text-lg">
              AI-powered analysis of your journal entries
            </p>
          </div>
          <DateRangeSelector selectedRange={dateRange} onRangeChange={setDateRange} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-10">
        {/* Stats Cards */}
        <div className="group bg-white p-8 rounded-2xl shadow-lg hover:shadow-2xl transition-all hover:-translate-y-1 border border-gray-100">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-gradient-to-br from-purple-500 to-purple-600 rounded-xl group-hover:scale-110 transition-transform">
              <TrendingUp className="w-6 h-6 text-white" />
            </div>
            <div>
              <p className="text-sm text-gray-600 font-medium mb-1">Entries Analyzed</p>
              <p className="text-3xl font-bold text-gray-900">
                {insights?.emotionalTrends.length || 0}
              </p>
            </div>
          </div>
        </div>

        <div className="group bg-white p-8 rounded-2xl shadow-lg hover:shadow-2xl transition-all hover:-translate-y-1 border border-gray-100">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl group-hover:scale-110 transition-transform">
              <Brain className="w-6 h-6 text-white" />
            </div>
            <div>
              <p className="text-sm text-gray-600 font-medium mb-1">Patterns Detected</p>
              <p className="text-3xl font-bold text-gray-900">
                {isDetectingPatterns ? (
                  <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
                ) : (
                  patternsData?.patterns.length || 0
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="group bg-white p-8 rounded-2xl shadow-lg hover:shadow-2xl transition-all hover:-translate-y-1 border border-gray-100">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-gradient-to-br from-amber-500 to-amber-600 rounded-xl group-hover:scale-110 transition-transform">
              <AlertCircle className="w-6 h-6 text-white" />
            </div>
            <div>
              <p className="text-sm text-gray-600">Distortion Types</p>
              <p className="text-2xl font-bold text-gray-900">
                {insights?.distortionImpacts?.length || 0}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* AI-Generated Summary */}
      {insights && <InsightsSummary data={insights} />}

      {/* Actionable Recommendations */}
      {insights && patternsData && (
        <ActionableRecommendations data={insights} patterns={patternsData.patterns} />
      )}

      {/* Recovery Rate - Highlighted */}
      {insights?.recoveryMetrics && insights.recoveryMetrics.totalRecoveryEvents > 0 && (
        <div className="mt-10">
          <RecoveryRateCard data={insights.recoveryMetrics} />
        </div>
      )}

      {/* Two Column Layout for Key Insights */}
      <div className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Emotional Radar */}
        {insights?.emotionRadar && insights.emotionRadar.length > 0 && (
          <EmotionalRadarChart data={insights.emotionRadar} />
        )}

        {/* Trigger Timing Heatmap */}
        {insights?.triggerTiming && insights.triggerTiming.length > 0 && (
          <TriggerTimingHeatmap data={insights.triggerTiming} />
        )}
      </div>

      {/* Distortion Impact - Full Width */}
      {insights?.distortionImpacts && insights.distortionImpacts.length > 0 && (
        <div className="mt-10">
          <DistortionImpactChart data={insights.distortionImpacts} />
        </div>
      )}

      {/* Theme Bubbles - Full Width */}
      {insights?.themeBubbles && insights.themeBubbles.length > 0 && (
        <div className="mt-10">
          <ThemeContextBubbles data={insights.themeBubbles} />
        </div>
      )}

      {/* Emotional Trends - Combined Chart */}
      {insights && <div className="mt-10"><EmotionalTrendsChart data={insights} /></div>}

      {/* Patterns with Trends */}
      <div className="mt-10 bg-white p-8 rounded-2xl shadow-lg border border-gray-100">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold flex items-center gap-3">
            <div className="p-2 bg-gradient-to-br from-purple-500 to-purple-600 rounded-xl">
              <Brain className="w-6 h-6 text-white" />
            </div>
            Detected Patterns
          </h2>
          <button
            onClick={() => detectPatterns()}
            disabled={isDetectingPatterns}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-purple-700 bg-purple-50 rounded-lg hover:bg-purple-100 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${isDetectingPatterns ? 'animate-spin' : ''}`} />
            {isDetectingPatterns ? 'Detecting...' : 'Refresh patterns'}
          </button>
        </div>
        {isDetectingPatterns ? (
          <div className="flex items-center justify-center gap-3 py-12 text-gray-600">
            <Loader2 className="w-6 h-6 animate-spin text-purple-600" />
            Looking for patterns across your entries...
          </div>
        ) : (
          <>
            {lastDetectionError && (
              <p className="mb-4 text-sm text-red-600">
                Pattern detection failed: {lastDetectionError.response?.data?.error || lastDetectionError.message}.
                Try refreshing again in a moment.
              </p>
            )}
            <PatternList
              patterns={patternsData?.patterns ?? []}
              patternTrends={insights?.patternTrends}
            />
          </>
        )}
      </div>
    </div>
  );
}
