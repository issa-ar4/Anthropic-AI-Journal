import { InsightData } from '../../types/analysis.types';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { AlertCircle, Sparkles } from 'lucide-react';
import { format } from 'date-fns';

interface EmotionalTrendsChartProps {
  data: InsightData;
}

const HOUR_MS = 60 * 60 * 1000;
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export default function EmotionalTrendsChart({ data }: EmotionalTrendsChartProps) {
  // Plot the emotions that show up in the most entries
  const emotionCounts = new Map<string, number>();
  data.emotionalTrends.forEach((point) => {
    Object.keys(point.emotions).forEach((emotion) => {
      emotionCounts.set(emotion, (emotionCounts.get(emotion) || 0) + 1);
    });
  });
  const emotionNames = [...emotionCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([emotion]) => emotion);

  // Colors for emotions
  const colors = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'];

  return (
    <div className="space-y-6">
      {/* Combined Sentiment & Emotion Trends */}
      <div className="bg-white p-8 rounded-lg shadow">
        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-purple-600" />
          Combined Emotional & Sentiment Analysis
        </h3>
        <p className="text-sm text-gray-600 mb-4">
          See exactly which emotions caused sentiment shifts
        </p>
        {data.emotionalTrends.length > 0 && data.overallSentimentTrend.length > 0 && (() => {
          // One point per entry: merge each entry's sentiment with its emotions
          const emotionsByEntry = new Map(data.emotionalTrends.map(point => [point.entryId, point.emotions]));
          const mergedData = data.overallSentimentTrend.map(sentimentPoint => {
            const emotions = emotionsByEntry.get(sentimentPoint.entryId);
            const result: any = { time: new Date(sentimentPoint.timestamp).getTime(), sentiment: sentimentPoint.score };

            if (emotions) {
              emotionNames.forEach(emotion => {
                const value = emotions[emotion];
                // Set to null instead of 0 to prevent rendering at bottom of chart
                result[emotion] = value && value > 0 ? value : null;
              });
            }

            return result;
          });

          const times = mergedData.map(point => point.time as number);
          const firstTime = Math.min(...times);
          const lastTime = Math.max(...times);
          const span = lastTime - firstTime;
          // Pad the axis so a single entry or a burst of entries isn't drawn against the edge
          const padding = Math.max(span * 0.05, HOUR_MS / 2);
          // When every entry falls within about a day, label the axis by time instead of date
          const tickFormat = span < 36 * HOUR_MS ? 'h:mm a' : 'MMM d';

          return (
            <>
              <ResponsiveContainer width="100%" height={350}>
                <LineChart data={mergedData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="time"
                    type="number"
                    scale="time"
                    domain={[firstTime - padding, lastTime + padding]}
                    tick={{ fontSize: 12 }}
                    tickFormatter={(time) => format(new Date(time), tickFormat)}
                  />
                  <YAxis 
                    yAxisId="left"
                    domain={[-1, 1]} 
                    tick={{ fontSize: 12 }}
                    label={{ value: 'Sentiment', angle: -90, position: 'insideLeft', style: { fontSize: 12 } }}
                  />
                  <YAxis 
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]} 
                    tick={{ fontSize: 12 }}
                    label={{ value: 'Emotion Intensity', angle: 90, position: 'insideRight', style: { fontSize: 12 } }}
                  />
                  <Tooltip
                    labelFormatter={(time) => format(new Date(time as number), 'MMM d, h:mm a')}
                  />
                  <Legend />
                  
                  {/* Sentiment line */}
                  <Line 
                    yAxisId="left"
                    type="monotone" 
                    dataKey="sentiment" 
                    name="Overall Sentiment"
                    stroke="#6366f1" 
                    strokeWidth={3}
                    dot={{ fill: '#6366f1', r: 4 }}
                  />
                  
                  {/* Top emotions */}
                  {emotionNames.map((emotion, idx) => (
                    <Line
                      key={emotion}
                      yAxisId="right"
                      type="monotone"
                      dataKey={emotion}
                      name={capitalize(emotion)}
                      stroke={colors[idx]}
                      strokeWidth={2}
                      dot={{ fill: colors[idx], r: 3 }}
                      strokeDasharray="5 5"
                      connectNulls={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
              
              <div className="mt-4 p-3 bg-indigo-50 rounded-lg border border-indigo-200">
                <p className="text-xs text-gray-700">
                  <strong>How to read:</strong> The solid line shows overall sentiment (-1 to +1). 
                  Dashed lines show specific emotion intensities (0-100). Look for correlations between emotions and sentiment dips.
                </p>
              </div>
            </>
          );
        })()}
        {(!data.emotionalTrends.length || !data.overallSentimentTrend.length) && (
          <p className="text-gray-500 text-center py-8">Not enough data yet</p>
        )}
      </div>

      {/* Common Cognitive Distortions */}
      {data.mostCommonDistortions.length > 0 && (
        <div className="bg-white p-8 rounded-lg shadow">
          <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-amber-600" />
            Most Common Thinking Patterns
          </h3>
          <div className="space-y-3">
            {data.mostCommonDistortions.map((distortion, idx) => {
              const maxCount = Math.max(...data.mostCommonDistortions.map(d => d.count));
              const percentage = (distortion.count / maxCount) * 100;
              
              // Severity depends on how many of your entries show the pattern, not on how it
              // compares with the others (the most common one isn't always a concern)
              const share = distortion.count / Math.max(data.emotionalTrends.length, 1);
              const getSeverity = () => {
                if (distortion.count >= 3 && share >= 0.4) return 'high';
                if (distortion.count >= 2 && share >= 0.2) return 'medium';
                return 'low';
              };
              
              const severity = getSeverity();
              
              const getSeverityColor = () => {
                if (severity === 'high') return 'bg-red-500';
                if (severity === 'medium') return 'bg-amber-500';
                return 'bg-blue-500';
              };
              
              const getSeverityBadge = () => {
                if (severity === 'high') return 'bg-red-100 text-red-700 border-red-300';
                if (severity === 'medium') return 'bg-amber-100 text-amber-700 border-amber-300';
                return 'bg-blue-100 text-blue-700 border-blue-300';
              };
              
              return (
                <div key={idx}>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium capitalize">
                        {distortion.type.replace(/_/g, ' ')}
                      </span>
                      {severity === 'high' && (
                        <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${getSeverityBadge()}`}>
                          Needs Attention
                        </span>
                      )}
                    </div>
                    <span className="text-gray-600">{distortion.count}x</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className={`h-2 rounded-full ${getSeverityColor()}`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-4 pt-4 border-t border-gray-200">
            <div className="flex items-center gap-4 text-xs text-gray-600">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-blue-500"></div>
                <span>Low frequency</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-amber-500"></div>
                <span>Medium frequency</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-red-500"></div>
                <span>High frequency (needs attention)</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
