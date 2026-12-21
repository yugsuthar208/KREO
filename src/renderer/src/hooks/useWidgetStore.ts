/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO WIDGET STORE — Global Micro-Widget State Manager
 * ═══════════════════════════════════════════════════════════════════════════════
 * Provides a global store for dynamically mounting/unmounting floating
 * interactive widgets (TicTacToe, Quiz, custom HTML widgets).
 * Widgets are identified by a unique key and can be toggled from any context.
 */

import { create } from 'zustand'
import type { QuizQuestion } from '../Widgets/QuizWidget'

export type WidgetType = 'tictactoe' | 'quiz' | 'custom'

export interface ActiveWidget {
  id: string
  type: WidgetType
  // Quiz-specific
  questions?: QuizQuestion[]
  // Custom HTML widget
  htmlCode?: string
  width?: number
  height?: number
}

interface WidgetStore {
  widgets: ActiveWidget[]
  openWidget: (widget: ActiveWidget) => void
  closeWidget: (id: string) => void
  closeAll: () => void
  toggleWidget: (widget: ActiveWidget) => void
}

export const useWidgetStore = create<WidgetStore>((set, get) => ({
  widgets: [],

  openWidget: (widget) => {
    set((state) => {
      // Prevent duplicate
      if (state.widgets.find(w => w.id === widget.id)) return state
      return { widgets: [...state.widgets, widget] }
    })
  },

  closeWidget: (id) => {
    set((state) => ({ widgets: state.widgets.filter(w => w.id !== id) }))
  },

  closeAll: () => {
    set({ widgets: [] })
  },

  toggleWidget: (widget) => {
    const { widgets, openWidget, closeWidget } = get()
    if (widgets.find(w => w.id === widget.id)) {
      closeWidget(widget.id)
    } else {
      openWidget(widget)
    }
  }
}))

// ─── Global helper functions (callable from anywhere) ───────────────────────

export function openTicTacToe() {
  useWidgetStore.getState().openWidget({ id: 'tictactoe', type: 'tictactoe' })
}

export function openQuiz(questions?: QuizQuestion[]) {
  useWidgetStore.getState().openWidget({ id: 'quiz', type: 'quiz', questions })
}

export function closeAllWidgets() {
  useWidgetStore.getState().closeAll()
}
