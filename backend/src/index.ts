import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import path from 'node:path';
import rateLimit from 'express-rate-limit';
import authRoutes from './api/routes/auth.routes.js';
import entryRoutes from './api/routes/entries.routes.js';
import { errorHandler } from './middleware/error.middleware.js';

// Load the workspace env first for local development, with backend/.env as a fallback.
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const app = express();
const PORT = process.env.PORT || 5000;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));

// Behind Vercel's proxy, so take the client IP from X-Forwarded-For for rate limiting
app.set('trust proxy', 1);

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
});
app.use('/api', limiter);

// Body parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ 
    status: 'healthy', 
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development'
  });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/entries', entryRoutes);

// Import and register analysis routes
import analysisRoutes from './api/routes/analysis.routes.js';
app.use('/api', analysisRoutes);

// Import and register canvas routes
import canvasRoutes from './api/routes/canvas.routes.js';
app.use('/api/canvas', canvasRoutes);

// Import and register session routes
import sessionRoutes from './api/routes/session.routes.js';
app.use('/api/sessions', sessionRoutes);

// Error handling
app.use(errorHandler);

// 404 handler
app.use('*', (_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Vercel runs the backend as its own long-lived service (see vercel.json), so
// this binds a port everywhere: local dev, Docker, Render, Railway and Vercel
// alike. PORT is supplied by the platform in production.
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📍 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🔗 API: http://localhost:${PORT}/api`);
});

export default app;
