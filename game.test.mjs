import test from 'node:test'
import assert from 'node:assert/strict'
import {start, moves, play, winners} from './game.mjs'

test('最終手で反転した後に優勝を判定する',()=>{
  const before = {...start(4,1),used:true,board:[
    0,2,2,1,
    1,1,1,1,
    1,2,2,2,
    2,2,2,2
  ]}
  assert.deepEqual(winners(before),[2])
  const after = play(before,0)
  assert.equal(after.phase,'end')
  assert.deepEqual(winners(after),[1])
})

test('最終手で4色が4枚ずつなら全員が優勝',()=>{
  const before = {...start(4,4),used:true,board:[
    0,1,1,1,
    2,3,3,4,
    2,3,3,4,
    2,2,4,1
  ]}
  const after = play(before,0)
  assert.equal(after.phase,'end')
  assert.deepEqual(winners(after),[1,2,3,4])
})

test('初手と隣接', () => {
  assert.deepEqual(moves(start(4,1)), [5,6,9,10])
  const first = start(5,1)
  assert.deepEqual(moves(first), [12])
  const next = play(first,12)
  assert.deepEqual(moves({...next,color:2}), [6,7,8,11,13,16,17,18])
  assert.equal(play(first,0),first)
})

test('8方向で複数色を挟み、行端を越えない', () => {
  const s = start(5,1)
  for (const step of [1,4,5,6,-1,-4,-5,-6]) {
    s.board[12+step]=2
    s.board[12+2*step]=1
  }
  assert.deepEqual(moves(s),[12])
  assert.equal(play(s,12).board.filter(c=>c===1).length,17)
  s.board.fill(0)
  s.board.splice(1,3,1,3,2)
  assert.deepEqual(moves(s),[4])
  assert.equal(play(s,4).board[2],1)
  s.board.fill(0)
  s.board[5]=2
  s.board[6]=1
  assert.ok(!moves(s).includes(4))
})

for (const size of [4,5]) {
  test(size+'枚幅で最後まで進行',()=>{
    let s=start(size,1)
    let attacks=0
    for(let turn=0;turn< size*size+1;turn++){
      s={...s,color:turn%4+1}
      s=play(s,moves(s)[0])
      if(s.phase==='remove'){
        attacks++
        assert.equal(s.board.filter(c=>!c).length,size-1)
        const previous=s
        const i=moves(s)[0]
        assert.ok(s.board[i] && s.board[i]!==s.color)
        s=play(s,i)
        assert.equal(s.board[i],0)
        assert.ok(previous.board[i])
      }
    }
    assert.equal(attacks,1)
    assert.equal(s.phase,'end')
    assert.deepEqual(moves(s),[])
  })
  test(size+'枚幅で単独占有',()=>{
    let s=start(size,1)
    for(let i=0;i<size*size;i++){
      s=play({...s,color:1},moves({...s,color:1})[0])
      assert.notEqual(s.phase,'remove')
    }
    assert.deepEqual(winners(s),[1])
  })
}
test('同点',()=>assert.deepEqual(winners({board:[1,2,3,4]}),[1,2,3,4]))
