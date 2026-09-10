import { Router } from 'express';
import { body } from 'express-validator';
import {
  createEntry,
  getEntries,
  getEntry,
  updateEntry,
  deleteEntry,
  getUnanalyzedEntries,
} from '../controllers/entryController.js';
import { authMiddleware } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validation.middleware.js';

const router = Router();

// All entry routes require authentication
router.use(authMiddleware);

// Validation rules
const entryValidation = [
  body('title').optional().trim().isLength({ max: 200 }),
  body('content').notEmpty().trim(),
];

// Routes
router.post('/', entryValidation, validate, createEntry);
router.get('/unanalyzed', getUnanalyzedEntries); // Must be before /:id route
router.get('/', getEntries);
router.get('/:id', getEntry);
router.put('/:id', entryValidation, validate, updateEntry);
router.delete('/:id', deleteEntry);

export default router;
