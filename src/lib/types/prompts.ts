/**
 * Prompt type definitions for AI Tutor Personality
 */

export type Subject = 
  | 'programming'
  | 'english'
  | 'cs'
  | 'math'
  | 'science'
  | 'general';

export type Difficulty = 
  | 'beginner'
  | 'intermediate'
  | 'advanced';

export interface TutorPrompt {
  subject: Subject;
  difficulty: Difficulty;
  prompt: string;
}

export interface SubjectDefinition {
  key: Subject;
  name: string;
  description: string;
}

export interface DifficultyAdjustment {
  key: Difficulty;
  label: string;
  description: string;
}