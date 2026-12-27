export const colors = [1,2,3,4]

export function start(size, color = 0) {
  return { size, board: Array(size*size).fill(0), color, phase:'take', used:false }
}

export function count(state, color) {
  return state.board.filter(value => value === color).length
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
    return board.flatMap((value,i) => value && value !== color ? [i] : [])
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
    const removal = {...state,board,used:true,phase:'remove'}
    if (moves(removal).length) return removal
    return {...removal,color:0,phase:'take'}
  }
  return {...state,board,color:0,phase:remaining ? 'take' : 'end'}
}
