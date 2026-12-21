import { motion } from 'framer-motion'
import { useState, useCallback } from 'react'

type Cell = 'X' | 'O' | null
type GameStatus = 'playing' | 'won' | 'draw'

function calculateWinner(squares: Cell[]): Cell {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ]
  for (const [a, b, c] of lines) {
    if (squares[a] && squares[a] === squares[b] && squares[a] === squares[c]) {
      return squares[a]
    }
  }
  return null
}

function getAIMove(squares: Cell[]): number {
  // Minimax lite: try to win, block, or center
  const empty = squares.map((s, i) => s === null ? i : -1).filter(i => i !== -1)
  // Try to win
  for (const i of empty) {
    const test = [...squares]; test[i] = 'O'
    if (calculateWinner(test) === 'O') return i
  }
  // Block player
  for (const i of empty) {
    const test = [...squares]; test[i] = 'X'
    if (calculateWinner(test) === 'X') return i
  }
  // Center
  if (squares[4] === null) return 4
  // Random
  return empty[Math.floor(Math.random() * empty.length)]
}

interface TicTacToeProps {
  onClose?: () => void
}

export default function TicTacToe({ onClose }: TicTacToeProps) {
  const [squares, setSquares] = useState<Cell[]>(Array(9).fill(null))
  const [isPlayerTurn, setIsPlayerTurn] = useState(true)
  const [status, setStatus] = useState<GameStatus>('playing')
  const [winnerLabel, setWinnerLabel] = useState('')
  const [winningLine, setWinningLine] = useState<number[]>([])

  const reset = useCallback(() => {
    setSquares(Array(9).fill(null))
    setIsPlayerTurn(true)
    setStatus('playing')
    setWinnerLabel('')
    setWinningLine([])
  }, [])

  const handleClick = useCallback((index: number) => {
    if (!isPlayerTurn || squares[index] || status !== 'playing') return

    const next = [...squares]
    next[index] = 'X'

    const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]
    const checkWinner = (s: Cell[]) => {
      for (const line of lines) {
        const [a, b, c] = line
        if (s[a] && s[a] === s[b] && s[a] === s[c]) return { winner: s[a], line }
      }
      return null
    }

    const result = checkWinner(next)
    if (result) {
      setSquares(next)
      setStatus('won')
      setWinnerLabel('⚡ YOU WIN')
      setWinningLine(result.line)
      return
    }

    if (next.every(s => s !== null)) {
      setSquares(next)
      setStatus('draw')
      setWinnerLabel('— DRAW —')
      return
    }

    setSquares(next)
    setIsPlayerTurn(false)

    // AI move with slight delay for feel
    setTimeout(() => {
      const aiIndex = getAIMove(next)
      if (aiIndex === undefined) return
      const aiNext = [...next]
      aiNext[aiIndex] = 'O'
      const aiResult = checkWinner(aiNext)
      if (aiResult) {
        setSquares(aiNext)
        setStatus('won')
        setWinnerLabel('🤖 KREO WINS')
        setWinningLine(aiResult.line)
      } else if (aiNext.every(s => s !== null)) {
        setSquares(aiNext)
        setStatus('draw')
        setWinnerLabel('— DRAW —')
      } else {
        setSquares(aiNext)
        setIsPlayerTurn(true)
      }
    }, 400)
  }, [squares, isPlayerTurn, status])

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8 }}
      className="relative flex flex-col items-center gap-4 p-6 rounded-2xl border border-emerald-500/20 bg-black/60 backdrop-blur-2xl shadow-2xl"
      style={{ width: 280, minHeight: 320 }}
    >
      {/* Header */}
      <div className="flex w-full items-center justify-between">
        <div className="flex flex-col">
          <span className="font-mono text-[10px] uppercase tracking-widest text-emerald-400">KREO × TIC-TAC-TOE</span>
          <span className="font-mono text-[9px] text-white/30">
            {status === 'playing' ? (isPlayerTurn ? 'YOUR TURN (X)' : 'KREO THINKING...') : winnerLabel}
          </span>
        </div>
        {onClose && (
          <button onClick={onClose} className="text-white/30 hover:text-red-400 transition-colors font-mono text-xs">✕</button>
        )}
      </div>

      {/* Grid */}
      <div className="grid grid-cols-3 gap-2">
        {squares.map((cell, i) => {
          const isWinCell = winningLine.includes(i)
          return (
            <motion.button
              key={i}
              whileTap={{ scale: 0.9 }}
              onClick={() => handleClick(i)}
              className={`relative flex items-center justify-center w-16 h-16 rounded-xl border text-2xl font-bold transition-all duration-200 select-none
                ${isWinCell ? 'border-emerald-400 bg-emerald-500/20 shadow-[0_0_16px_rgba(16,185,129,0.5)]' : 'border-white/10 bg-white/5 hover:bg-white/10'}
                ${!cell && status === 'playing' && isPlayerTurn ? 'cursor-pointer' : 'cursor-default'}
              `}
            >
              {cell === 'X' && <span className="text-emerald-400">X</span>}
              {cell === 'O' && <span className="text-cyan-400">O</span>}
            </motion.button>
          )
        })}
      </div>

      {/* Status / Reset */}
      {status !== 'playing' && (
        <motion.button
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          onClick={reset}
          className="mt-2 px-5 py-2 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 font-mono text-[11px] uppercase tracking-widest hover:bg-emerald-500/30 transition-colors"
        >
          PLAY AGAIN
        </motion.button>
      )}

      {/* Turn indicator glow */}
      {status === 'playing' && !isPlayerTurn && (
        <motion.div
          animate={{ opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 1, repeat: Infinity }}
          className="absolute bottom-3 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(6,182,212,0.8)]"
        />
      )}
    </motion.div>
  )
}
