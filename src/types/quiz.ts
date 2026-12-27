export interface QuizMCQQuestion {
  id: string;
  type: 'mcq';
  concept: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

export interface QuizShortQuestion {
  id: string;
  type: 'short';
  concept: string;
  question: string;
  sampleAnswer: string;
  keyPoints: string[];
}

export type QuizQuestion = QuizMCQQuestion | QuizShortQuestion;

export interface MasteryQuiz {
  topic: string;
  questions: QuizQuestion[];
}

export interface ShortGradeResult {
  correct: boolean;
  score: 0 | 1;
  feedback: string;
  weakConcept?: string;
}
