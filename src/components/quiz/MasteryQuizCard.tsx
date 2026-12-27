'use client';

import { useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  getSpeechRecognitionConstructor,
  type SpeechRecognitionLike,
} from '@/lib/voice/live-speech';
import type { MasteryQuiz, ShortGradeResult } from '@/types/quiz';
import type { MasteryScore } from '@/types/storage';

interface MasteryQuizCardProps {
  quiz: MasteryQuiz;
  onComplete: (result: MasteryScore) => void;
  onReviewWeakConcepts: (concepts: string[]) => void;
  onRetake: () => void;
  onClose: () => void;
}

interface QuestionResult {
  questionId: string;
  concept: string;
  correct: boolean;
  feedback: string;
  selectedOptionIndex?: number;
  userText?: string;
}

export function MasteryQuizCard({
  quiz,
  onComplete,
  onReviewWeakConcepts,
  onRetake,
  onClose,
}: MasteryQuizCardProps) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [results, setResults] = useState<Record<string, QuestionResult>>({});
  const [shortAnswer, setShortAnswer] = useState('');
  const [grading, setGrading] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const total = quiz.questions.length;
  const current = quiz.questions[currentIdx];
  const currentResult = current ? results[current.id] : undefined;

  const stopMic = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    setIsRecording(false);
  };

  const toggleMic = () => {
    if (isRecording) {
      stopMic();
      return;
    }
    const Recognition = getSpeechRecognitionConstructor();
    if (!Recognition) return;
    const rec = new Recognition();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = (event) => {
      let spoken = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) {
          spoken += `${event.results[i][0]?.transcript ?? ''} `;
        }
      }
      if (spoken.trim()) {
        setShortAnswer((prev) => `${prev}${prev ? ' ' : ''}${spoken.trim()}`);
      }
    };
    rec.onerror = () => setIsRecording(false);
    rec.onend = () => setIsRecording(false);
    recognitionRef.current = rec;
    try {
      rec.start();
      setIsRecording(true);
    } catch {
      setIsRecording(false);
    }
  };

  const finalizeQuiz = (allResults: Record<string, QuestionResult>) => {
    const entries = Object.values(allResults);
    const score = entries.filter((r) => r.correct).length;
    const weakConcepts = Array.from(
      new Set(entries.filter((r) => !r.correct).map((r) => r.concept))
    );
    setFinished(true);
    onComplete({
      score,
      total,
      weakConcepts,
      completedAt: Date.now(),
    });
  };

  const handleSelectMCQ = (optionIdx: number) => {
    if (!current || current.type !== 'mcq' || currentResult) return;
    const correct = optionIdx === current.correctIndex;
    const nextResult: QuestionResult = {
      questionId: current.id,
      concept: current.concept,
      correct,
      selectedOptionIndex: optionIdx,
      feedback: correct
        ? `Correct — ${current.explanation}`
        : `Not quite. The right answer is "${current.options[current.correctIndex]}". ${current.explanation}`,
    };
    setResults((prev) => ({ ...prev, [current.id]: nextResult }));
  };

  const handleGradeShort = async () => {
    if (!current || current.type !== 'short' || !shortAnswer.trim() || grading) return;
    stopMic();
    setGrading(true);
    setGradeError(null);

    try {
      const response = await fetch('/api/quiz/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concept: current.concept,
          question: current.question,
          sampleAnswer: current.sampleAnswer,
          keyPoints: current.keyPoints,
          userAnswer: shortAnswer.trim(),
        }),
      });

      const payload = (await response.json()) as ShortGradeResult & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || 'Could not grade your answer.');
      }

      const nextResult: QuestionResult = {
        questionId: current.id,
        concept: payload.weakConcept || current.concept,
        correct: payload.correct,
        userText: shortAnswer.trim(),
        feedback: payload.feedback,
      };
      setResults((prev) => ({ ...prev, [current.id]: nextResult }));
    } catch (err) {
      setGradeError(err instanceof Error ? err.message : 'Unable to grade right now.');
    } finally {
      setGrading(false);
    }
  };

  const handleNext = () => {
    stopMic();
    if (currentIdx + 1 < total) {
      setCurrentIdx((idx) => idx + 1);
    } else {
      finalizeQuiz(results);
    }
  };

  const finalScore = Object.values(results).filter((r) => r.correct).length;
  const weakConcepts = Array.from(
    new Set(
      Object.values(results)
        .filter((r) => !r.correct)
        .map((r) => r.concept)
    )
  );

  return (
    <div className="my-4 rounded-2xl border border-champagne/35 bg-espresso p-5 shadow-[0_12px_36px_rgba(0,0,0,0.38)] animate-[fade-up_220ms_ease-out]">
      {/* Header */}
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-widest text-champagne">
            <Award className="h-3.5 w-3.5" aria-hidden="true" />
            5-Question Mastery Check
          </div>
          <h3 className="mt-0.5 font-serif text-lg text-alabaster">{quiz.topic}</h3>
        </div>

        <div className="flex items-center gap-2">
          {!finished && (
            <span className="rounded-full border border-stone-border bg-stone px-2.5 py-0.5 font-mono text-[11px] text-sand">
              {currentIdx + 1} / {total}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              stopMic();
              onClose();
            }}
            aria-label="Close quiz"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-sand hover:bg-stone hover:text-alabaster cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Subtle progress bar */}
      <div className="mb-5 h-1 w-full overflow-hidden rounded-full bg-stone">
        <div
          className="h-full rounded-full bg-champagne transition-[width] duration-300"
          style={{
            width: `${finished ? 100 : ((currentIdx + (currentResult ? 1 : 0)) / total) * 100}%`,
          }}
        />
      </div>

      {finished ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-border bg-stone p-4">
            <div>
              <p className="text-xs uppercase tracking-wider text-sand">Final Score</p>
              <p className="mt-0.5 font-serif text-3xl text-alabaster">
                {finalScore}
                <span className="text-lg text-sand"> / {total}</span>
              </p>
            </div>
            <p className="max-w-xs text-right text-xs leading-relaxed text-sand">
              {finalScore === total
                ? 'Outstanding mastery — you nailed every concept.'
                : finalScore >= 3
                  ? 'Solid foundation. Review the highlighted concepts below to lock it in.'
                  : 'Great practice run. Revisit the weak spots below and try again.'}
            </p>
          </div>

          {weakConcepts.length > 0 && (
            <div className="rounded-xl border border-terracotta/30 bg-terracotta/8 p-3.5">
              <p className="mb-2 text-xs font-medium text-[#f0b49e]">Concepts to review</p>
              <div className="flex flex-wrap gap-1.5">
                {weakConcepts.map((concept) => (
                  <span
                    key={concept}
                    className="rounded-full border border-terracotta/35 bg-obsidian/50 px-2.5 py-1 text-[11px] text-alabaster"
                  >
                    {concept}
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onReviewWeakConcepts(weakConcepts)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-champagne px-3 py-1.5 text-xs font-medium text-obsidian hover:bg-champagne-hover cursor-pointer"
              >
                Review weak concepts with tutor
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onRetake}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-border bg-stone px-3.5 py-2 text-xs text-alabaster hover:border-champagne/50 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              New Check
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-champagne px-4 py-2 text-xs font-medium text-obsidian hover:bg-champagne-hover cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      ) : current ? (
        <div className="space-y-4">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-sand/80">
              {current.type === 'mcq' ? 'Multiple Choice' : 'In Your Own Words'} · {current.concept}
            </span>
            <p className="mt-1.5 text-[15px] leading-relaxed text-alabaster">
              {current.question}
            </p>
          </div>

          {current.type === 'mcq' ? (
            <div className="space-y-2">
              {current.options.map((option, idx) => {
                const answered = Boolean(currentResult);
                const isSelected = currentResult?.selectedOptionIndex === idx;
                const isCorrectOption = idx === current.correctIndex;

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={answered}
                    onClick={() => handleSelectMCQ(idx)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors',
                      !answered &&
                        'border-stone-border bg-stone text-alabaster hover:border-champagne/60 hover:bg-user-bubble cursor-pointer',
                      answered &&
                        isCorrectOption &&
                        'border-eucalyptus/70 bg-eucalyptus/15 text-alabaster',
                      answered &&
                        isSelected &&
                        !isCorrectOption &&
                        'border-terracotta/70 bg-terracotta/15 text-alabaster',
                      answered &&
                        !isSelected &&
                        !isCorrectOption &&
                        'border-stone-border/60 bg-stone/50 text-sand/65'
                    )}
                  >
                    <span>
                      <span className="mr-2 font-mono text-xs text-sand">
                        {String.fromCharCode(65 + idx)}.
                      </span>
                      {option}
                    </span>
                    {answered && isCorrectOption && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-eucalyptus" />
                    )}
                    {answered && isSelected && !isCorrectOption && (
                      <XCircle className="h-4 w-4 shrink-0 text-terracotta" />
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2.5">
              <textarea
                rows={3}
                disabled={Boolean(currentResult) || grading}
                value={shortAnswer}
                onChange={(e) => setShortAnswer(e.target.value)}
                placeholder="Write a clear 1–3 sentence explanation in your own words…"
                className="w-full resize-none rounded-xl border border-stone-border bg-stone px-3.5 py-2.5 text-sm text-alabaster placeholder:text-sand/65 focus:border-champagne/60 focus:outline-none disabled:opacity-65"
              />

              {gradeError && (
                <p className="text-xs text-[#f0b49e]">{gradeError}</p>
              )}

              {!currentResult && (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={toggleMic}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer',
                      isRecording
                        ? 'border-terracotta/50 bg-terracotta/15 text-[#f0b49e]'
                        : 'border-stone-border bg-stone text-sand hover:border-eucalyptus/50 hover:text-alabaster'
                    )}
                  >
                    {isRecording ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                        Stop mic
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                        Speak answer
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleGradeShort()}
                    disabled={!shortAnswer.trim() || grading}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-champagne px-4 py-2 text-xs font-medium text-obsidian hover:bg-champagne-hover disabled:opacity-45 cursor-pointer"
                  >
                    {grading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {grading ? 'Grading…' : 'Check Answer'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Immediate grading feedback */}
          {currentResult && (
            <div
              className={cn(
                'rounded-xl border p-3 text-xs leading-relaxed',
                currentResult.correct
                  ? 'border-eucalyptus/45 bg-eucalyptus/12 text-[#b9d9cf]'
                  : 'border-terracotta/45 bg-terracotta/12 text-[#f0b49e]'
              )}
            >
              {currentResult.feedback}
            </div>
          )}

          {/* Navigation */}
          {currentResult && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleNext}
                className="rounded-xl bg-champagne px-4 py-2 text-xs font-medium text-obsidian hover:bg-champagne-hover cursor-pointer"
              >
                {currentIdx + 1 < total ? 'Next Question' : 'See Final Score'}
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
