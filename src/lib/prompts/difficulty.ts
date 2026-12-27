/**
 * Difficulty adjustments for AI Tutor Personality
 */

import type { DifficultyAdjustment } from '../types/prompts';

export const difficultyAdjustments: DifficultyAdjustment[] = [
  {
    key: 'beginner',
    label: 'Beginner',
    description: 'Fundamental concepts, gentle pacing, extensive context, simple language without jargon',
  },
  {
    key: 'intermediate',
    label: 'Intermediate',
    description: 'Mixed concepts, real-world applications, building on foundational knowledge',
  },
  {
    key: 'advanced',
    label: 'Advanced',
    description: 'Expert topics, edge cases, professional contexts, deeper technical discussion',
  },
];