import { start, moves, play, count, winners, colors } from './game.mjs'

const names = ['空き','赤','緑','白','青']
const styles = ['empty','red','green','white','blue']
const get = selector => document.querySelector(selector)
const board = get('#board')
const teams = get('#teams')
const history = []
let state
const editor = get('#editor')
const chanceBanner = get('#chance')
const inputs = []
const drafts = []
const finalButton = get('#final')
const answerButton = get('#answer')
const sampleImage = 'data:image/jpeg;base64,/* SAMPLE */'
let questionImage = sampleImage
let revealing = false

const picker = get('#picture')
const pictureStatus = get('#picture-status')
get('#select-picture').onclick = () => picker.click()
get('#sample').onclick = () => {
  if (questionImage !== sampleImage) URL.revokeObjectURL(questionImage)
  questionImage = sampleImage
  get('#sample').hidden = true
  pictureStatus.textContent = 'サンプルを使用'
}
picker.onchange = async () => {
  const file = picker.files[0]
  if (!file) return
  picker.value = ''
  const url = URL.createObjectURL(file)
  const preview = new Image()
  preview.src = url
  const controls = document.querySelectorAll('#setup button')
  for (const button of controls) button.disabled = true
  try {
    await preview.decode()
    if (questionImage !== sampleImage) URL.revokeObjectURL(questionImage)
    questionImage = url
    get('#sample').hidden = false
    pictureStatus.textContent = '選択した画像を使用'
  } catch {
    URL.revokeObjectURL(url)
    pictureStatus.textContent = '読み込めませんでした。元の画像を使用します'
  } finally {
    for (const button of controls) button.disabled = false
  }
}

finalButton.onclick = () => {
  if (state.phase !== 'end') return
  revealing = !revealing
  render()
}

// 盤面を作り直した場合は、古い演出の完了通知を無視する。
async function afterFlips(lastCard,done) {
  if (lastCard) {
    const animations = lastCard.getAnimations()
    await Promise.allSettled(animations.map(animation => animation.finished))
    if (!board.contains(lastCard)) return
  }
  done()
}

answerButton.onclick = () => {
  if (!revealing || answerButton.hidden) return
  answerButton.hidden = true
  flipPanels(() => true,() => {
    const image = document.createElement('img')
    image.src = questionImage
    image.alt = '最終問題の正解画像'
    image.className = 'answer-image'
    board.replaceChildren(image)
    get('#phase').textContent = '正解発表'
    get('h2').textContent = '正解はこちら！'
  })
}

function flipPanels(include,done) {
  let lastCard
  let delay = 0
  state.board.forEach((owner,index) => {
    const tile = board.children[index]
    if (tile.tagName !== 'BUTTON' || !include(owner)) return
    lastCard = flipTile(tile,index,delay)
    delay += 120
  })
  afterFlips(lastCard,done)
}

function flipTile(tile,index,delay) {
  const card = document.createElement('div')
  card.className = 'flip'
  card.style.animationDelay = delay + 'ms'
  const back = document.createElement('span')
  // 盤面大の同じ画像をずらし、各パネルの範囲だけを切り出す。
  const image = document.createElement('img')
  image.alt = ''
  image.src = questionImage
  image.style.left = -(index % state.size)*100 + '%'
  image.style.top = -Math.floor(index / state.size)*100 + '%'
  back.append(image)
  tile.replaceWith(card)
  card.append(tile,back)
  return card
}

function nameField(parent,c) {
  const label = document.createElement('label')
  const badge = document.createElement('span')
  badge.className = styles[c]
  badge.textContent = names[c]
  const input = document.createElement('input')
  input.placeholder = '名前を入力'
  input.maxLength = 12
  input.autocomplete = 'off'
  label.append(badge,input)
  parent.append(label)
  return input
}

for (const c of colors) {
  inputs[c] = nameField(get('#players'),c)
  drafts[c] = nameField(get('#edits'),c)
}

function player(c) {
  return inputs[c].value.trim() || names[c]
}

get('#edit').onclick = () => {
  for (const c of colors) drafts[c].value = inputs[c].value
  editor.showModal()
}
get('#cancel').onclick = () => editor.close()
get('#save').onclick = () => {
  for (const c of colors) inputs[c].value = drafts[c].value
  editor.close()
  render()
}

let timer
function dismissChance() {
  clearTimeout(timer)
  chanceBanner.hidden = true
}
chanceBanner.onclick = dismissChance

const victory = get('#victory')
get('#show-board').onclick = () => victory.close()

function celebrate() {
  const leaders = winners(state)
  get('#award').textContent = leaders.length > 1 ? '同点優勝' : '優勝'
  get('#score').textContent = count(state,leaders[0]) + ' 枚獲得'
  const champions = get('#champions')
  champions.replaceChildren()
  for (const c of leaders) {
    const row = document.createElement('span')
    const dot = document.createElement('i')
    dot.className = styles[c]
    dot.setAttribute('aria-label',names[c])
    row.append(dot,player(c))
    champions.append(row)
  }
  const confetti = get('#confetti')
  confetti.replaceChildren()
  for (let i=0; i<72; i++) {
    const piece = document.createElement('i')
    piece.style.left = Math.random()*100 + '%'
    piece.style.background = ['#ffe271','#ff6377','#64e1b1','#fff','#66bcff'][i%5]
    piece.style.animationDelay = Math.random()*2 + 's'
    piece.style.animationDuration = 2.5 + Math.random()*2 + 's'
    confetti.append(piece)
  }
  victory.showModal()
}

for (const button of document.querySelectorAll('[data-size]')) {
  button.onclick = () => {
    state = start(Number(button.dataset.size))
    revealing = false
    get('#setup').hidden = true
    get('main').hidden = false
    render()
  }
}

get('#undo').onclick = () => {
  if (history.length) {
    state = history.pop()
    revealing = false
    render()
  }
}

get('#reset').onclick = () => {
  if (history.length && !confirm('現在のゲームを終了し、サイズ選択に戻りますか？')) return
  history.length = 0
  get('main').hidden = true
  get('#setup').hidden = false
}

function choose(index) {
  const next = play(state,index)
  if (next === state) return
  history.push(state)
  state = next
  render()
  if (state.phase === 'end') {
    celebrate()
  } else if (!state.used && count(state,0) === state.size) {
    chanceBanner.hidden = false
    chanceBanner.focus({preventScroll:true})
    timer = setTimeout(dismissChance,3200)
  }
}

function render() {
  const { size, color, phase, used } = state
  const remaining = count(state,0)
  const removing = phase === 'remove'
  const finished = phase === 'end'
  const chance = removing || (!used && remaining === size)
  const options = moves(state)
  get('#phase').textContent = finished ? '最終結果' : chance ? 'アタックチャンス' : 'パネル選択'
  get('#left').textContent = '残り ' + remaining + ' 枚'
  const heading = get('h2')
  const leaders = finished ? winners(state) : []
  finalButton.hidden = !finished
  answerButton.hidden = true
  finalButton.textContent = revealing ? '最終盤面に戻る' : '最終問題'
  get('#edit').hidden = revealing
  if (revealing) {
    get('#phase').textContent = '最終問題'
    heading.textContent = '何の画像でしょう？'
  } else if (finished) heading.textContent = leaders.map(player).join('・') + ' 優勝！'
  else if (removing) heading.textContent = '空けるパネルを選択'
  else if (color) heading.textContent = player(color) + ' が取れるパネル'
  else heading.textContent = '正解者の色を選択'
  get('#undo').disabled = !history.length

  board.style.setProperty('--size',size)
  board.replaceChildren()
  state.board.forEach((owner,i) => {
    const tile = document.createElement('button')
    tile.className = styles[owner]
    tile.textContent = i+1
    tile.setAttribute('aria-label',(i+1)+'番 '+names[owner])
    tile.disabled = !options.includes(i)
    if (!tile.disabled) {
      tile.classList.add(removing ? 'target' : 'available')
      tile.onclick = () => choose(i)
    }
    board.append(tile)
  })
  if (revealing) {
    flipPanels(owner => leaders.includes(owner),() => { answerButton.hidden = false })
  }

  teams.replaceChildren()
  for (const c of colors) {
    const button = document.createElement('button')
    button.className = styles[c]
    button.disabled = phase !== 'take'
    button.setAttribute('aria-pressed',color === c)
    const label = document.createElement('b')
    label.textContent = player(c)
    const score = document.createElement('span')
    score.innerHTML = '<strong>'+count(state,c)+'</strong> <small>枚</small>'
    button.append(label,score)
    button.onclick = () => {
      state = {...state,color:c}
      render()
    }
    teams.append(button)
  }
}
