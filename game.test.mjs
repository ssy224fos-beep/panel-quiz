import test from 'node:test'
import assert from 'node:assert/strict'
import {questionSets} from './questions.mjs'

test('セットA・B・Cの通常問題と専用問題の計51問に重複や空欄がない',()=>{
  assert.deepEqual(Object.keys(questionSets),['A','B','C','D'])
  assert.deepEqual(questionSets.C.categories.map(c=>c.name),['国旗','ポケモン','ドラゴンボール','都道府県'])
  const prompts = new Set()
  assert.deepEqual(questionSets.D,{size:5,categories:[],attackQuestion:null})
  for (const key of ['A','B','C']) {
    const {size,categories,attackQuestion} = questionSets[key]
    assert.equal(size,4)
    assert.equal(categories.length,4)
    for (const category of categories) {
      assert.ok(category.name.trim())
      assert.equal(category.items.length,4)
    }
    for (const [prompt,answer] of [...categories.flatMap(c => c.items),attackQuestion]) {
      assert.ok(prompt.trim() && answer.trim())
      prompts.add(prompt)
    }
  }
  assert.equal(prompts.size,51)
})

test('セットCの国旗は各レベルで別の旗を使う',()=>{
  const flags = questionSets.C.categories[0].items.map(item => item[2])
  assert.deepEqual(flags,['japan','france','germany','sweden'])
})
import {start, moves, play, winners, startMatch, selectQuestion, applyPanel} from './game.mjs'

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
  for (const single of [true,false]) {
    test(size+'×'+size+'で専用問題を1回だけ挟む・'+(single?'単色':'複数色'),()=>{
      let s = startMatch(size)
      const total = size*size
      for (let n=0;n<=total;n++) {
        const attack = n === total-size
        if (attack) {
          assert.equal(s.current,'attack')
          assert.equal(selectQuestion(s,0),s)
        } else {
          assert.equal(s.current,null)
          const id = total-1-s.asked.length
          s = selectQuestion(s,id)
          assert.equal(s.current,id)
        }
        s = {...s,color:single ? 1 : n%4+1}
        const previous = s
        s = applyPanel(s,moves(s)[0])
        assert.equal(s.asked.length,n+1-Number(n>=total-size))
        assert.equal(previous.asked.length,n-Number(n>total-size))
        if (attack) {
          assert.equal(s.phase,'remove')
          const choices = moves(s)
          assert.ok(choices.length)
          assert.ok(choices.every(i=>single ? s.board[i]===s.color : s.board[i]!==s.color))
          const prior = s
          s = applyPanel(s,choices[0])
          assert.equal(s.asked.length,prior.asked.length)
          assert.equal(s.current,null)
        }
        assert.equal(selectQuestion(s,total-1),s)
      }
      assert.equal(s.phase,'end')
      assert.equal(new Set(s.asked).size,total)
    })
  }
}
test('同点',()=>assert.deepEqual(winners({board:[1,2,3,4]}),[1,2,3,4]))

import {parseQuizPage,drawQuestions} from './questions.mjs'

test('PDFのルビ・注記を除き、折り返した問題と答えを対応させる',()=>{
  const item=(str,x,y,font=9)=>({str,transform:[font,0,0,font,x,y]})
  const items=[item('1.',41,656),item('日本で',75,656),item('にほん',75,664,5),
    item('どこでしょう？',75,640),item('東京',373,656),item('都',373,640),
    item('【補足】',373,624),item('解説',75,610)]
  assert.deepEqual(parseQuizPage(items),[['日本でどこでしょう？','東京都']])
})

test('セットDは通常25問と専用1問を重複せずに抽選する',()=>{
  const pool = Array.from({length:50},(_,i)=>[String(i),'答え'])
  const deck = drawQuestions(pool)
  assert.equal(new Set(deck).size,26)
  assert.ok(deck.every(pair=>pool.includes(pair)))
  assert.throws(()=>drawQuestions(pool.slice(0,25)))
})
