export const colors = [1,2,3,4]

export function start(size, color = 0) {
  return { size, board: Array(size*size).fill(0), color, phase:'take', used:false }
}

export function count(state, color) {
  return state.board.filter(value => value === color).length
}

export function startMatch(size) {
  return {...start(size),asked:[],current:null}
}

export function selectQuestion(state,id) {
  if (state.phase !== 'take' || state.current !== null || !Number.isInteger(id) ||
      id < 0 || id >= state.board.length || state.asked.includes(id)) return state
  return {...state,current:id}
}

// 通常問題は取得時に確定。アタックチャンスの取得と除去は同じ1問。
export function applyPanel(state,index) {
  if (state.current === null) return state
  const next = play(state,index)
  if (next === state) return state
  if (next.phase === 'remove') return next
  const asked = state.current === 'attack' ? state.asked : [...state.asked,state.current]
  const attack = !next.used && count(next,0) === next.size
  return {...next,asked,current:attack ? 'attack' : null}
}

export function winners(state) {
  const best = Math.max(...colors.map(c => count(state,c)))
  return colors.filter(c => count(state,c) === best)
}

// 各方向の判定はすべて取得前の盤面で行う。
function scan({board,size,color}, index) {
  const flips = []
  let adjacent = false
  for (const dx of [-1,0,1]) {
    for (const dy of [-1,0,1]) {
      if (!dx && !dy) continue
      const line = []
      let x = index % size + dx
      let y = Math.floor(index / size) + dy
      while (x >= 0 && x < size && y >= 0 && y < size) {
        const i = y*size + x
        if (!board[i]) break
        adjacent = true
        if (board[i] === color) {
          flips.push(...line)
          break
        }
        line.push(i)
        x += dx
        y += dy
      }
    }
  }
  return { adjacent, flips }
}

export function moves(state) {
  const {board, color, size, phase} = state
  if (!color || phase === 'end') return []
  if (phase === 'remove') {
    const rivals = board.flatMap((value,i) => value && value !== color ? [i] : [])
    // 単色でも1枚空け、最後まで規定の問題数で進行する。
    return rivals.length ? rivals : board.flatMap((value,i) => value ? [i] : [])
  }
  if (!board.some(Boolean)) return size === 4 ? [5,6,9,10] : [12]
  const captures = []
  const neighbors = []
  board.forEach((value,i) => {
    if (value) return
    const { adjacent, flips } = scan(state,i)
    if (flips.length) captures.push(i)
    if (adjacent) neighbors.push(i)
  })
  return captures.length ? captures : neighbors
}

export function play(state,index) {
  if (!moves(state).includes(index)) return state
  const board = state.board.slice()
  if (state.phase === 'remove') {
    board[index] = 0
    return {...state,board,color:0,phase:'take'}
  }
  board[index] = state.color
  for (const i of scan(state,index).flips) board[i] = state.color
  const remaining = count({board},0)
  if (!state.used && remaining === state.size - 1) {
    return {...state,board,used:true,phase:'remove'}
  }
  return {...state,board,color:0,phase:remaining ? 'take' : 'end'}
}
