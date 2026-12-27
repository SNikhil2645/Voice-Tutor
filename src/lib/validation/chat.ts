import { z } from 'zod';

export const subjectSchema = z.enum([
  'programming',
  'english',
  'cs',
  'math',
  'science',
  'general',
]);

export const difficultySchema = z.enum(['beginner', 'intermediate', 'advanced']);

export const chatMessageInputSchema = z.object({
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string().min(1).max(20000),
});

export const chatRequestSchema = z
  .object({
    message: z.string().min(1).max(20000).optional(),
    messages: z.array(chatMessageInputSchema).max(60).optional(),
    subject: subjectSchema.optional(),
    difficulty: difficultySchema.optional(),
    voiceMode: z.boolean().optional(),
    tutoringStyle: z.enum(['direct', 'socratic']).optional(),
  })
  .refine(
    (data) => Boolean(data.message?.trim()) || Boolean(data.messages && data.messages.length > 0),
    { message: 'Either message or messages must be provided.' }
  );

export const quizGenerateRequestSchema = z.object({
  messages: z.array(chatMessageInputSchema).min(1).max(60),
});

export const quizGradeRequestSchema = z.object({
  concept: z.string().min(1).max(200),
  question: z.string().min(1).max(2000),
  sampleAnswer: z.string().max(4000).optional(),
  keyPoints: z.array(z.string()).max(10).optional(),
  userAnswer: z.string().min(1).max(4000),
});

export const voiceSessionRequestSchema = z.object({
  subject: subjectSchema.optional(),
  difficulty: difficultySchema.optional(),
});

export const voiceConnectRequestSchema = z.object({
  sessionId: z.string().min(1),
  ephemeralToken: z.string().min(1),
});
