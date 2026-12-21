import { motion, AnimatePresence } from 'framer-motion'
import { useState, useEffect, useCallback } from 'react'

export interface QuizQuestion {
  question: string
  options: string[]
  correct: number // index of correct option
  explanation?: string
}

// Default sample questions (used when Gemini hasn't provided custom ones)
const DEFAULT_QUESTIONS: QuizQuestion[] = [
  {
    question: 'What does "AI" stand for?',
    options: ['Automated Intelligence', 'Artificial Intelligence', 'Advanced Interface', 'Algorithm Integration'],
    correct: 1,
    explanation: 'AI stands for Artificial Intelligence — machines simulating human cognition.'
  },
  {
    question: 'Which language is KREO primarily built with?',
    options: ['Python', 'Rust', 'TypeScript', 'Go'],
    correct: 2,
    explanation: 'KREO is built with TypeScript on top of Electron + React.'
  },
  {
    question: 'What is Gemini\'s primary use in KREO?',
    options: ['Image Generation', 'Real-time Voice AI', 'Database Management', 'UI Rendering'],
    correct: 1,
    explanation: 'Gemini powers KREO\'s real-time bidirectional voice streaming via BidiGenerateContent.'
  },
  {
    question: 'What is the capital of India?',
    options: ['Mumbai', 'Bengaluru', 'New Delhi', 'Kolkata'],
    correct: 2,
    explanation: 'New Delhi is the capital and seat of government of India.'
  },
  {
    question: 'What is the speed of light approximately?',
    options: ['150,000 km/s', '300,000 km/s', '1,000,000 km/s', '3,000 km/s'],
    correct: 1,
    explanation: 'Light travels at approximately 299,792 km/s (~300,000 km/s) in a vacuum.'
  }
]

interface QuizWidgetProps {
  questions?: QuizQuestion[]
  onClose?: () => void
}

export default function QuizWidget({ questions = DEFAULT_QUESTIONS, onClose }: QuizWidgetProps) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [phase, setPhase] = useState<'question' | 'result' | 'done'>('question')
  const [timeLeft, setTimeLeft] = useState(15)

  const current = questions[currentIndex]
  const isLast = currentIndex === questions.length - 1

  // Timer
  useEffect(() => {
    if (phase !== 'question') return
    if (timeLeft <= 0) {
      handleAnswer(-1) // timeout → wrong
      return
    }
    const t = setTimeout(() => setTimeLeft(prev => prev - 1), 1000)
    return () => clearTimeout(t)
  }, [timeLeft, phase])

  const handleAnswer = useCallback((optionIndex: number) => {
    if (selected !== null || phase !== 'question') return
    setSelected(optionIndex)
    if (optionIndex === current.correct) setScore(s => s + 1)
    setPhase('result')
  }, [selected, phase, current])

  const next = useCallback(() => {
    if (isLast) {
      setPhase('done')
    } else {
      setCurrentIndex(i => i + 1)
      setSelected(null)
      setTimeLeft(15)
      setPhase('question')
    }
  }, [isLast])

  const restart = useCallback(() => {
    setCurrentIndex(0)
    setSelected(null)
    setScore(0)
    setTimeLeft(15)
    setPhase('question')
  }, [])

  const percentage = Math.round((score / questions.length) * 100)
  const timerColor = timeLeft > 8 ? 'text-emerald-400' : timeLeft > 4 ? 'text-yellow-400' : 'text-red-400'

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.85 }}
      className="flex flex-col gap-4 p-6 rounded-2xl border border-emerald-500/20 bg-black/65 backdrop-blur-2xl shadow-2xl"
      style={{ width: 340, minHeight: 380 }}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-widest text-emerald-400">KREO QUIZ ENGINE</span>
          {phase !== 'done' && (
            <div className="flex gap-1 mt-1">
              {questions.map((_, i) => (
                <div
                  key={i}
                  className={`h-1 rounded-full flex-1 transition-all duration-300 ${
                    i < currentIndex ? 'bg-emerald-500' :
                    i === currentIndex ? 'bg-emerald-500/50' :
                    'bg-white/10'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-3">
          {phase === 'question' && (
            <span className={`font-mono text-sm font-bold ${timerColor}`}>{timeLeft}s</span>
          )}
          {onClose && (
            <button onClick={onClose} className="text-white/30 hover:text-red-400 transition-colors font-mono text-xs">✕</button>
          )}
        </div>
      </div>

      <AnimatePresence mode="wait">
        {phase === 'done' ? (
          <motion.div
            key="done"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-center gap-4 py-4"
          >
            <div className="relative w-24 h-24 flex items-center justify-center">
              <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="42" stroke="rgba(255,255,255,0.05)" strokeWidth="8" fill="none" />
                <circle
                  cx="50" cy="50" r="42"
                  stroke={percentage >= 80 ? '#10b981' : percentage >= 50 ? '#eab308' : '#ef4444'}
                  strokeWidth="8" fill="none"
                  strokeDasharray={`${2 * Math.PI * 42}`}
                  strokeDashoffset={`${2 * Math.PI * 42 * (1 - percentage / 100)}`}
                  style={{ transition: 'stroke-dashoffset 1s ease' }}
                />
              </svg>
              <span className="font-mono text-2xl font-bold text-white">{percentage}%</span>
            </div>
            <div className="text-center">
              <p className="font-mono text-emerald-400 text-sm">
                {percentage >= 80 ? '⚡ NEURAL MATCH ACHIEVED' : percentage >= 50 ? '✅ SOLID PERFORMANCE' : '⚠️ RECALIBRATE'}
              </p>
              <p className="text-white/40 font-mono text-xs mt-1">{score} / {questions.length} CORRECT</p>
            </div>
            <button
              onClick={restart}
              className="px-5 py-2 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 font-mono text-[11px] uppercase tracking-widest hover:bg-emerald-500/30 transition-colors"
            >
              RETRY PROTOCOL
            </button>
          </motion.div>
        ) : (
          <motion.div
            key={currentIndex}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -30 }}
            className="flex flex-col gap-3"
          >
            {/* Question */}
            <p className="text-white text-sm font-medium leading-relaxed">
              <span className="text-emerald-400 font-mono text-xs mr-2">Q{currentIndex + 1}.</span>
              {current.question}
            </p>

            {/* Options */}
            <div className="flex flex-col gap-2">
              {current.options.map((opt, i) => {
                const isCorrect = i === current.correct
                const isSelected = i === selected
                const showResult = phase === 'result'
                let cls = 'border-white/10 bg-white/5 hover:bg-white/10 text-white/80 cursor-pointer'
                if (showResult && isCorrect) cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-300 cursor-default'
                else if (showResult && isSelected && !isCorrect) cls = 'border-red-500 bg-red-500/15 text-red-300 cursor-default line-through'
                else if (showResult) cls = 'border-white/5 bg-white/3 text-white/30 cursor-default'

                return (
                  <motion.button
                    key={i}
                    whileTap={phase === 'question' ? { scale: 0.97 } : {}}
                    onClick={() => handleAnswer(i)}
                    className={`text-left px-3 py-2 rounded-xl border text-xs font-mono transition-all duration-200 ${cls}`}
                  >
                    <span className="mr-2 opacity-50">{String.fromCharCode(65 + i)}.</span>
                    {opt}
                  </motion.button>
                )
              })}
            </div>

            {/* Explanation + Next */}
            {phase === 'result' && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col gap-2"
              >
                {current.explanation && (
                  <p className="text-white/40 font-mono text-[10px] italic px-1">{current.explanation}</p>
                )}
                <button
                  onClick={next}
                  className="self-end px-4 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 font-mono text-[11px] uppercase tracking-widest hover:bg-emerald-500/30 transition-colors"
                >
                  {isLast ? 'VIEW RESULTS →' : 'NEXT →'}
                </button>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
