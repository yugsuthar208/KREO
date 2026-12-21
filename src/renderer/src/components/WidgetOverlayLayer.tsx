/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO WIDGET OVERLAY LAYER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Renders all active floating widgets from the global widget store.
 * Each widget is draggable and can be independently closed.
 */

import { AnimatePresence, motion } from 'framer-motion'
import { lazy, Suspense, useEffect } from 'react'
import { useWidgetStore } from '../hooks/useWidgetStore'

const TicTacToe = lazy(() => import('../Widgets/TicTacToe'))
const QuizWidget = lazy(() => import('../Widgets/QuizWidget'))

function DraggableWidget({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      drag
      dragMomentum={false}
      dragElastic={0.05}
      initial={{ opacity: 0, scale: 0.8, y: 30 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.8, y: 30 }}
      transition={{ type: 'spring', stiffness: 300, damping: 28 }}
      className="cursor-grab active:cursor-grabbing"
    >
      {children}
    </motion.div>
  )
}

export default function WidgetOverlayLayer() {
  const { widgets, closeWidget, openWidget, closeAll } = useWidgetStore()

  // Listen for voice-AI dispatched widget events
  useEffect(() => {
    const handleOpen = (e: any) => {
      const { type, questions } = e.detail || {}
      if (type === 'tictactoe') openWidget({ id: 'tictactoe', type: 'tictactoe' })
      if (type === 'quiz') openWidget({ id: 'quiz', type: 'quiz', questions })
    }
    const handleCloseAll = () => closeAll()
    window.addEventListener('kreo-open-widget', handleOpen)
    window.addEventListener('kreo-close-all-widgets', handleCloseAll)
    return () => {
      window.removeEventListener('kreo-open-widget', handleOpen)
      window.removeEventListener('kreo-close-all-widgets', handleCloseAll)
    }
  }, [openWidget, closeAll])

  return (
    <div
      className="fixed inset-0 pointer-events-none z-[9000] flex flex-col items-end justify-end gap-4 p-8"
      style={{ bottom: 80 }}
    >
      <AnimatePresence>
        {widgets.map((widget) => (
          <div key={widget.id} className="pointer-events-auto">
            <DraggableWidget>
              <Suspense
                fallback={
                  <div className="flex items-center justify-center w-64 h-32 rounded-2xl border border-emerald-500/20 bg-black/60 backdrop-blur-2xl">
                    <span className="font-mono text-[10px] text-emerald-400 animate-pulse">INITIALIZING WIDGET...</span>
                  </div>
                }
              >
                {widget.type === 'tictactoe' && (
                  <TicTacToe onClose={() => closeWidget(widget.id)} />
                )}
                {widget.type === 'quiz' && (
                  <QuizWidget
                    questions={widget.questions}
                    onClose={() => closeWidget(widget.id)}
                  />
                )}
              </Suspense>
            </DraggableWidget>
          </div>
        ))}
      </AnimatePresence>
    </div>
  )
}
