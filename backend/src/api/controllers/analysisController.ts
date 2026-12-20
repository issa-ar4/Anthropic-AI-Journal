import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../lib/prisma.js';
import { claudeService } from '../../services/claudeService.js';
import { buildInsights, readAnalysisSignals, resolveTimeZone } from '../../services/insightsService.js';
import { AppError } from '../../middleware/error.middleware.js';


/**
 * Analyze a single journal entry
 * POST /api/analyze/:entryId
 */
export const analyzeEntry = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { entryId } = req.params;
    const userId = req.user!.userId;

    // Check if entry exists and belongs to user
    const entry = await prisma.journalEntry.findFirst({
      where: { id: entryId, userId },
    });

    if (!entry) {
      throw new AppError('Journal entry not found', 404);
    }

    // Check if analysis already exists
    const existingAnalysis = await prisma.analysis.findFirst({
      where: { entryId },
      orderBy: { createdAt: 'desc' },
    });

    // If analysis exists and is recent (< 1 hour), return it
    if (existingAnalysis && 
        Date.now() - existingAnalysis.createdAt.getTime() < 3600000) {
      res.json({
        analysis: {
          ...existingAnalysis,
          emotions: existingAnalysis.emotions,
          sentiment: existingAnalysis.sentiment,
          cognitiveDistortions: existingAnalysis.cognitiveDistortions,
          causalLinks: existingAnalysis.causalLinks,
          keyThemes: existingAnalysis.keyThemes,
        },
        cached: true,
      });
      return;
    }

    // Perform analysis using Claude
    const analysis = await claudeService.analyzeEntry(
      entryId,
      entry.content,
      entry.title || undefined
    );

    // Save analysis to database
    const savedAnalysis = await prisma.analysis.create({
      data: {
        entryId,
        emotions: analysis.emotions as any,
        sentiment: analysis.sentiment as any,
        cognitiveDistortions: analysis.cognitiveDistortions as any,
        causalLinks: analysis.causalLinks as any,
        keyThemes: analysis.keyThemes,
        summary: analysis.summary,
      },
    });

    res.json({ analysis: savedAnalysis, cached: false });
    return;
  } catch (error) {
    next(error);
  }
};

/**
 * Analyze multiple entries in batch
 * POST /api/analyze/batch
 */
export const analyzeBatch = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { entryIds } = req.body;
    const userId = req.user!.userId;

    if (!Array.isArray(entryIds) || entryIds.length === 0) {
      throw new AppError('entryIds must be a non-empty array', 400);
    }

    // Get all entries
    const entries = await prisma.journalEntry.findMany({
      where: {
        id: { in: entryIds },
        userId,
      },
    });

    if (entries.length === 0) {
      throw new AppError('No valid entries found', 404);
    }

    // Analyze each entry
    const results = await Promise.all(
      entries.map(async (entry) => {
        // Check for existing analysis
        const existing = await prisma.analysis.findFirst({
          where: { entryId: entry.id },
          orderBy: { createdAt: 'desc' },
        });

        if (existing && Date.now() - existing.createdAt.getTime() < 3600000) {
          return { entryId: entry.id, analysis: existing, cached: true };
        }

        const analysis = await claudeService.analyzeEntry(
          entry.id,
          entry.content,
          entry.title || undefined
        );

        const saved = await prisma.analysis.create({
          data: {
            entryId: entry.id,
            emotions: analysis.emotions as any,
            sentiment: analysis.sentiment as any,
            cognitiveDistortions: analysis.cognitiveDistortions as any,
            causalLinks: analysis.causalLinks as any,
            keyThemes: analysis.keyThemes,
            summary: analysis.summary,
          },
        });

        return { entryId: entry.id, analysis: saved, cached: false };
      })
    );

    res.json({ results });
  } catch (error) {
    next(error);
  }
};

/**
 * Get aggregated insights for user
 * GET /api/insights
 */
export const getInsights = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = req.user!.userId;
    const { days = 30 } = req.query;
    const timeZone = resolveTimeZone(req.query.tz);

    const daysAgo = new Date();
    daysAgo.setDate(daysAgo.getDate() - Number(days));

    // Get recent entries with analyses
    const entries = await prisma.journalEntry.findMany({
      where: {
        userId,
        createdAt: { gte: daysAgo },
      },
      include: {
        analyses: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    // Get patterns
    const patterns = await prisma.pattern.findMany({
      where: { userId },
      orderBy: { frequency: 'desc' },
      take: 10,
    });

    res.json(buildInsights(entries, patterns, timeZone));
  } catch (error) {
    next(error);
  }
};

/**
 * Find patterns across user's entries
 * POST /api/patterns/detect
 */
export const detectPatterns = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = req.user!.userId;
    const { limit = 20 } = req.query;
    const timeZone = resolveTimeZone(req.query.tz);

    // Get recent entries with their latest analysis
    const entries = await prisma.journalEntry.findMany({
      where: { userId },
      include: {
        analyses: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
      take: Number(limit),
    });

    if (entries.length < 3) {
      res.json({
        patterns: [],
        message: 'Need at least 3 entries to detect patterns'
      });
      return;
    }

    const existing = await prisma.pattern.findMany({ where: { userId } });

    // Use Claude to find patterns, reading entries oldest first
    const chronological = [...entries].reverse();
    const result = await claudeService.findPatterns(
      chronological.map(e => ({
        id: e.id,
        content: e.content,
        title: e.title || undefined,
        createdAt: e.createdAt,
        signals: e.analyses[0] ? readAnalysisSignals(e.analyses[0]) : undefined,
      })),
      { timeZone, previousDescriptions: existing.map((p) => p.description) }
    );

    // Dates come from the entries a pattern appears in. A pattern Claude described the same
    // way before keeps its original first date.
    const patternKey = (type: string, description: string) => `${type}:${description.toLowerCase()}`;
    const previousFirstDates = new Map(existing.map((p) => [patternKey(p.type, p.description), p.firstDetected]));
    const entryTimes = new Map(chronological.map((e) => [e.id, e.createdAt.getTime()]));

    const detected = result.patterns.map((p) => {
      const times = p.relatedEntryIds.map((id) => entryTimes.get(id)!);
      const earliest = new Date(Math.min(...times));
      const previousFirst = previousFirstDates.get(patternKey(p.type, p.description));

      return {
        userId,
        type: p.type,
        description: p.description,
        frequency: p.frequency,
        relatedEntryIds: p.relatedEntryIds,
        firstDetected: previousFirst && previousFirst < earliest ? previousFirst : earliest,
        lastDetected: new Date(Math.max(...times)),
      };
    });

    // Patterns describe the current entries, so each run replaces the previous set
    // instead of piling up reworded duplicates
    await prisma.$transaction([
      prisma.pattern.deleteMany({ where: { userId } }),
      ...(detected.length > 0 ? [prisma.pattern.createMany({ data: detected })] : []),
    ]);

    const savedPatterns = await prisma.pattern.findMany({
      where: { userId },
      orderBy: [
        { frequency: 'desc' },
        { lastDetected: 'desc' },
      ],
    });

    res.json({ patterns: savedPatterns });
  } catch (error) {
    next(error);
  }
};

/**
 * Get all patterns for user
 * GET /api/patterns
 */
export const getPatterns = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = req.user!.userId;

    const [patterns, analyzedEntryCount, latestAnalysis] = await Promise.all([
      prisma.pattern.findMany({
        where: { userId },
        orderBy: [
          { frequency: 'desc' },
          { lastDetected: 'desc' },
        ],
      }),
      prisma.journalEntry.count({ where: { userId, analyses: { some: {} } } }),
      prisma.analysis.findFirst({
        where: { entry: { userId } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
    ]);

    // Every detection run recreates the patterns, so their creation time is when it last ran.
    // Detection is due when nothing has been detected yet or entries were analyzed since then.
    const lastRun = patterns.reduce<Date | null>(
      (latest, p) => (!latest || p.createdAt > latest ? p.createdAt : latest),
      null
    );
    const needsDetection = analyzedEntryCount >= 3 &&
      (!lastRun || (latestAnalysis !== null && latestAnalysis.createdAt > lastRun));

    res.json({ patterns, needsDetection });
  } catch (error) {
    next(error);
  }
};
