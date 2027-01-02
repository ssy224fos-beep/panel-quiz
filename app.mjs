import { startMatch, moves, applyPanel, count, winners, colors, selectQuestion } from './game.mjs'
import { questionSets, parseQuizPage, drawQuestions } from './questions.mjs'

const names = ['空き','赤','緑','白','青']
const styles = ['empty','red','green','white','blue']
const get = selector => document.querySelector(selector)
const screenButton = get('#screen')
const root = document.documentElement
function syncScreen() {
  const active = !!(document.fullscreenElement || document.webkitFullscreenElement)
  screenButton.textContent = active ? '全画面を解除' : '全画面表示'
  screenButton.setAttribute('aria-pressed',active)
}
screenButton.onclick = async () => {
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (document.exitFullscreen) await document.exitFullscreen()
      else await document.webkitExitFullscreen()
    } else {
      if (root.requestFullscreen) await root.requestFullscreen()
      else await root.webkitRequestFullscreen()
    }
  } catch (error) {
    console.warn('全画面表示を切り替えられませんでした',error.message)
    alert('全画面表示が使えません。iPadではSafariの共有メニューから「ホーム画面に追加」して開いてください。')
  }
}
document.addEventListener('fullscreenchange',syncScreen)
document.addEventListener('webkitfullscreenchange',syncScreen)

// Safariではタップ中に直接再生を開始し、専用問題でも同じ要素を再利用する。
const cue = get('#question-sound')
const retrySound = get('#sound-retry')
let activeSound
let audioContext
let cueBuffer
let cueSource
let soundRequest = 0

// タップ時に再生を許可し、時間差で始まる特別問題にも同じ音源を使う。
function prepareCue() {
  try {
    if (!audioContext || audioContext.state === 'closed') {
      audioContext = new AudioContext()
      const bytes = Uint8Array.from(atob(cue.src.split(',')[1]),ch=>ch.charCodeAt(0))
      audioContext.decodeAudioData(bytes.buffer,buffer=>{ cueBuffer = buffer },()=>{})
    }
    if (audioContext.state !== 'running') audioContext.resume().catch(()=>{})
  } catch {
    // Web Audio 非対応時は既存の audio 要素で再生する。
  }
}
async function playCue(sound = cue) {
  retrySound.hidden = true
  const request = ++soundRequest
  cueSource?.stop()
  cueSource = null
  if (activeSound) activeSound.pause()
  activeSound = sound
  retrySound.textContent = sound === cue ? '出題音を再生できません。タップで再試行' : '判定音を再生できません。タップで再試行'
  try {
    if (sound === cue) {
      prepareCue()
      if (cueBuffer && audioContext.state === 'running') {
        cueSource = audioContext.createBufferSource()
        cueSource.buffer = cueBuffer
        cueSource.connect(audioContext.destination)
        cueSource.start()
        return
      }
    }
    if (sound.error) sound.load()
    sound.currentTime = 0
    await sound.play()
  } catch (error) {
    if (request === soundRequest) retrySound.hidden = false
  }
}
get('#try-sound').onclick = () => playCue()
retrySound.onclick = () => playCue(activeSound)
const board = get('#board')
const teams = get('#teams')
const history = []
let state
let previewing = false
let reviewing = false
let choosingPlayer = false
let showSolution = false
const editor = get('#editor')
const chanceBanner = get('#chance')
const nextQuestion = get('#next-question')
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
get('#sim-change').onclick = () => get('#sim-picture').click()
picker.onchange = get('#sim-picture').onchange = async ({target:picker}) => {
  const file = picker.files[0]
  if (!file) return
  picker.value = ''
  const url = URL.createObjectURL(file)
  const preview = new Image()
  preview.src = url
  const controls = document.querySelectorAll('#setup button, #sim-change')
  for (const button of controls) button.disabled = true
  try {
    await preview.decode()
    if (questionImage !== sampleImage) URL.revokeObjectURL(questionImage)
    questionImage = url
    get('#sample').hidden = false
    pictureStatus.textContent = '選択した画像を使用'
    if (simulation.open) simulateFinal()
  } catch {
    URL.revokeObjectURL(url)
    pictureStatus.textContent = '読み込めませんでした。元の画像を使用します'
    if (simulation.open) alert(pictureStatus.textContent)
  } finally {
    for (const button of controls) button.disabled = false
  }
}

finalButton.onclick = () => {
  if (state.phase !== 'end') return
  revealing = !revealing
  render()
  if (revealing) prepareFinalMusic()
}

// 盤面を作り直した場合は、古い演出の完了通知を無視する。
async function afterFlips(board,lastCard,done) {
  if (lastCard) {
    const animations = lastCard.getAnimations()
    await Promise.allSettled(animations.map(animation => animation.finished))
    if (!board.contains(lastCard)) return
  }
  done()
}

const finalMusic = get('#final-bgm')
let tourDuration = 19270
const musicRetry = get('#play-music')
const simMusicRetry = get('#sim-music')
let musicRun = 0
function prepareFinalMusic() {
  // iOS Safariでもパネル演出の前にタップ操作内で音源を有効にする。
  finalMusic.play().catch(()=>{})
  finalMusic.pause()
}
function stopFinalMusic() {
  musicRun++
  musicRetry.hidden = simMusicRetry.hidden = true
  finalMusic.pause()
  finalMusic.currentTime = 0
}
function startFinalMusic() {
  stopFinalMusic()
  if (Number.isFinite(finalMusic.duration) && finalMusic.duration > 0) {
    tourDuration = finalMusic.duration * 1000
  }
  const run = musicRun
  const retry = simulation.open ? simMusicRetry : musicRetry
  finalMusic.play().catch(error=>{
    if (run !== musicRun || error.name === 'AbortError') return
    retry.hidden = false
    retry.textContent = finalMusic.error ? 'BGM読込失敗・再試行' : 'BGMを再生'
  })
}
musicRetry.onclick = simMusicRetry.onclick = () => {
  if (finalMusic.error) finalMusic.load()
  startFinalMusic()
}

let imageTour
function startImageTour(board,ready) {
  const images = board.querySelectorAll('.flip img')
  const first = images[0]
  if (!first) return
  if (!first.naturalWidth) {
    first.onload = () => {
      if (board.contains(first)) startImageTour(board,ready)
    }
    return
  }
  startFinalMusic()
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // 縦長・横長の写真も拡大中は盤面の端まで埋める。
    const ratio = first.naturalWidth / first.naturalHeight
    const zoom = Math.max(ratio,1/ratio)*3.2
    const x = 36*(Math.min(1,ratio)*zoom-1)
    const y = 36*(Math.min(1,1/ratio)*zoom-1)
    imageTour = [
      {transform:`translate(${x}%,${y}%) scale(${zoom})`,offset:0},
      {transform:`translate(${-x}%,${-y}%) scale(${zoom})`,offset:.72,easing:'ease-in-out'},
      {transform:'translate(0%,0%) scale(1)',offset:1}
    ]
    for (const image of images) image.animate(imageTour,tourDuration)
  }
  board.classList.remove('zoom-start')
  ready()
}

const locationPrompt = 'この場所はどこでしょう？'
const locationAnswer = 'A.　西宮神社'
function setupFinalJudge(controls,area) {
  for (const [label,correct] of [['正解',true],['不正解',false]]) {
    const button = document.createElement('button')
    button.textContent = label
    button.onclick = () => showResult(correct,area)
    controls.append(button)
  }
}
setupFinalJudge(get('#final-judge'),board)

answerButton.onclick = () => {
  if (!revealing || answerButton.hidden) return
  answerButton.hidden = true
  showFullImage(board,state.size,() => {
    get('#phase').textContent = '正解発表'
    get('main h2').textContent = state.setId === 'C' ? locationAnswer : '正解はこちら！'
    get('#final-judge').hidden = state.setId !== 'C'
  })
}

function showFullImage(board,size,done) {
  stopFinalMusic()
  const motion = board.querySelector('.flip img')?.getAnimations()[0]
  flipPanels(board,size,() => true,() => {
    const image = document.createElement('img')
    image.src = questionImage
    image.alt = '最終問題の正解画像'
    image.className = 'answer-image'
    board.replaceChildren(image)
    done()
  })
  if (motion && motion.currentTime !== null) {
    for (const image of board.querySelectorAll('.flip img')) {
      if (!image.getAnimations().length) {
        image.animate(imageTour,tourDuration).currentTime = motion.currentTime
      }
    }
  }
}

function flipPanels(board,size,include,done) {
  let lastCard
  let delay = 0
  Array.from(board.children).forEach((tile,index) => {
    if (tile.tagName !== 'BUTTON' || !include(index)) return
    lastCard = flipTile(tile,index,delay,size)
    delay += 120
  })
  afterFlips(board,lastCard,done)
}

function flipTile(tile,index,delay,size) {
  const card = document.createElement('div')
  card.className = 'flip'
  card.style.animationDelay = delay + 'ms'
  const back = document.createElement('span')
  // 盤面大の同じ画像をずらし、各パネルの範囲だけを切り出す。
  const image = document.createElement('img')
  image.alt = ''
  image.src = questionImage
  image.style.left = -(index % size)*100 + '%'
  image.style.top = -Math.floor(index / size)*100 + '%'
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

get('#quiz-edit').onclick = get('#edit').onclick = () => {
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
  const wasVisible = !chanceBanner.hidden
  clearTimeout(timer)
  chanceBanner.hidden = true
  if (wasVisible && state?.current === 'attack') {
    playCue()
    render()
  }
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

let pdfPool = []
const pdfInput = get('#quiz-pdf')
const pdfStatus = get('#pdf-status')
pdfInput.onchange = async () => {
  const file = pdfInput.files[0]
  if (!file) return
  pdfInput.disabled = true
  pdfPool = []
  syncBoardSize()
  let doc
  try {
    // PDFの内容は端末内だけで扱い、公開データやストレージに保存しない。
    const base = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/'
    pdfStatus.textContent = 'PDFを読み込み中…'
    const pdf = await import(base+'build/pdf.min.mjs')
    pdf.GlobalWorkerOptions.workerSrc = base+'build/pdf.worker.min.mjs'
    doc = await pdf.getDocument({data:await file.arrayBuffer(),cMapUrl:base+'cmaps/',cMapPacked:true,isEvalSupported:false}).promise
    const pairs = new Map()
    for (let page=5;page<=Math.min(doc.numPages,65);page++) {
      const content = await (await doc.getPage(page)).getTextContent()
      for (const [q,a] of parseQuizPage(content.items)) pairs.set(q,a)
    }
    if (pairs.size < 26) throw new Error('問題不足')
    pdfPool = [...pairs]
    pdfStatus.textContent = pdfPool.length+'問を読み込みました'
  } catch (error) {
    pdfStatus.textContent = '読み込めませんでした。通信環境と問題集PDFを確認してください。'
    pdfInput.value = ''
  } finally {
    pdfInput.disabled = false
    syncBoardSize()
    doc?.destroy()
  }
}

const sizeButtons = document.querySelectorAll('[data-size]')
function syncBoardSize() {
  const set = questionSets[get('input[name="question-set"]:checked').value]
  get('#pdf-settings').hidden = set.size !== 5
  for (const button of sizeButtons) {
    button.hidden = Number(button.dataset.size) !== set.size
    button.disabled = set.size === 5 && !pdfPool.length
    button.querySelector('small').textContent = !button.disabled
      ? set.size**2+'枚・全'+(set.size**2+1)+'問'
      : '問題集PDFを選択してください'
  }
}
get('#question-sets').onchange = syncBoardSize
syncBoardSize()
for (const button of sizeButtons) {
  button.onclick = () => {
    const setId = get('input[name="question-set"]:checked').value
    const set = questionSets[setId]
    if (button.disabled || set.size !== Number(button.dataset.size)) return
    prepareCue()
    state = {...startMatch(set.size),setId}
    if (set.size === 5) state.deck = drawQuestions(pdfPool)
    resetStep()
    revealing = false
    get('#setup').hidden = true
    render()
    get('#try-sound').hidden = true
  }
}

get('#quiz-undo').onclick = get('#undo').onclick = () => {
  if (history.length) {
    state = history.pop()
    resetStep()
    revealing = false
    render()
  }
}

get('#quit').onclick = get('#reset').onclick = () => {
  if (history.length && !confirm('現在のゲームを終了し、サイズ選択に戻りますか？')) return
  history.length = 0
  dismissChance()
  get('#quiz').hidden = true
  get('main').hidden = true
  get('#setup').hidden = false
  get('#try-sound').hidden = false
  retrySound.hidden = true
  document.body.prepend(screenButton)
}

async function animateRemoval(tile) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!reduced) {
    await tile.animate([{opacity:1},{opacity:.15},{opacity:1}],{
      duration:450,iterations:5,easing:'ease-in-out'
    }).finished
  }
  await tile.animate([{opacity:1},{opacity:0}],{
    duration:reduced ? 180 : 650,easing:'ease-out',fill:'forwards'
  }).finished
}

async function choose(index) {
  const main = get('main')
  if (main.inert) return
  const next = applyPanel(state,index)
  if (next === state) return
  if (state.phase === 'remove') {
    main.inert = true
    const tile = board.children[index]
    for (const panel of board.children) {
      panel.disabled = true
      panel.classList.remove('target')
    }
    try {
      await animateRemoval(tile)
    } catch {
      // 演出が中断されても、選んだ1枚の除去は確定する。
    } finally {
      main.inert = false
    }
  }
  history.push(state)
  state = next
  resetStep()
  reviewing = state.phase === 'take'
  render()
  if (state.phase === 'end') celebrate()
}

nextQuestion.onclick = () => {
  if (!reviewing) return
  reviewing = false
  if (state.deck && state.current === null) return startRandom()
  if (state.current === 'attack') {
    prepareCue()
    chanceBanner.hidden = false
    chanceBanner.focus({preventScroll:true})
    timer = setTimeout(dismissChance,3200)
  }
  render()
}

function resetStep() {
  flagAnimation?.cancel()
  flagAnimation = null
  revealedCount = 0
  paused = false
  previewing = false
  reviewing = false
  choosingPlayer = false
  showSolution = false
}

const result = get('#result')
result.oncancel = event => event.preventDefault()
function showResult(correct,finalBoard = null) {
  if (result.open) return
  playCue(get(correct ? '#correct-sound' : '#incorrect-sound'))
  const question = (finalBoard || get('#question')).getBoundingClientRect()
  result.style.top = (question.top + question.height/2)+'px'
  result.style.left = (question.left + question.width/2)+'px'
  result.setAttribute('aria-label',correct ? '正解' : '不正解')
  get('#success-image').hidden = !correct
  get('#failure-image').hidden = correct
  result.showModal()
  setTimeout(() => {
    if (finalBoard) {
      result.close()
      return
    }
    if (!correct && paused && state.size === 5) {
      result.close()
      resumeQuestion()
      return
    }
    choosingPlayer = true
    render()
    result.close()
  },1900)
}
get('#correct').onclick = () => showResult(true)
get('#incorrect').onclick = () => showResult(false)
get('#show-solution').onclick = () => {
  showSolution = !showSolution
  render()
}
get('#peek').onclick = () => {
  previewing = true
  render()
}
get('#previous').onclick = () => {
  previewing = false
  choosingPlayer = false
  state = {...state,color:0}
  render()
}
get('#back-step').onclick = () => {
  if (state.current !== 'attack') {
    state = {...state,current:null}
    resetStep()
  }
  render()
}

const bank = get('#bank')
const bankSet = get('#bank-set')
const bankSize = get('#bank-size')
const bankGenre = get('#bank-genre')
const bankSearch = get('#bank-search')
const bankAnswers = get('#bank-answers')
const bankList = get('#bank-list')
const specialGenre = 'アタックチャンス'
for (const key of Object.keys(questionSets)) bankSet.add(new Option('セット'+key,key))

function refreshGenres() {
  const genres = new Set()
  for (const [key,set] of Object.entries(questionSets)) {
    if (set.size !== Number(bankSize.value) || (bankSet.value && key !== bankSet.value)) continue
    for (const genre of set.categories.slice(0,Number(bankSize.value))) genres.add(genre.name)
  }
  if (bankSize.value === '5' && pdfPool.length) genres.add('ランダム出題')
  if (genres.size && bankSize.value === '4') genres.add(specialGenre)
  const previous = bankGenre.value
  bankGenre.replaceChildren(new Option('全ジャンル',''))
  for (const name of genres) bankGenre.add(new Option(name,name))
  if (genres.has(previous)) bankGenre.value = previous
  renderBank()
}

function renderBank() {
  const size = Number(bankSize.value)
  const query = bankSearch.value.trim().normalize('NFKC').toLowerCase()
  const rows = []
  function addRow(key,genre,number,[prompt,answer,flag]) {
    if (bankGenre.value && genre !== bankGenre.value) return
    if (!prompt.normalize('NFKC').toLowerCase().includes(query)) return
    const row = document.createElement('article')
    const info = document.createElement('b')
    info.textContent = 'セット'+key+'　'+number+'　'+genre
    if (flag) {
      const picture = document.createElement('div')
      picture.className = 'flag '+flag
      picture.setAttribute('role','img')
      picture.setAttribute('aria-label','問題の国旗')
      info.append(picture)
    }
    const question = document.createElement('p')
    question.textContent = prompt
    const solution = document.createElement('strong')
    solution.textContent = answer
    const toggle = document.createElement('button')
    function showAnswer(show) {
      solution.hidden = !show
      toggle.textContent = show ? '答えを隠す' : '答えを見る'
      toggle.setAttribute('aria-expanded',show)
    }
    toggle.onclick = () => showAnswer(solution.hidden)
    showAnswer(bankAnswers.getAttribute('aria-pressed') === 'true')
    const controls = document.createElement('div')
    controls.append(solution,toggle)
    row.append(info,question,controls)
    rows.push(row)
  }
  for (const [key,set] of Object.entries(questionSets)) {
    if (set.size !== Number(bankSize.value) || (bankSet.value && key !== bankSet.value)) continue
    if (size === 5) {
      pdfPool.forEach((pair,i)=>addRow(key,'ランダム出題',String(i+1),pair))
      continue
    }
    const genres = set.categories.slice(0,size)
    for (let level=0;level<size;level++) {
      genres.forEach((genre,column) => {
        const id = level*size+column+1
        addRow(key,genre.name,id+'番　レベル'+(level+1),genre.items[level])
      })
    }
    if (set.attackQuestion) addRow(key,specialGenre,'専用',set.attackQuestion)
  }
  get('#bank-count').textContent = rows.length+'問'
  bankList.replaceChildren(...rows)
  if (!rows.length) bankList.textContent = size === 5 && !pdfPool.length
    ? 'セットDを選んで問題集PDFを読み込んでください'
    : '該当する問題はありません'
  bankList.scrollTop = 0
}

function toggleAnswers(visible) {
  bankAnswers.setAttribute('aria-pressed',visible)
  bankAnswers.textContent = visible ? '答えを一括で隠す' : '答えを一括表示'
}
bankAnswers.onclick = () => {
  const y = bankList.scrollTop
  toggleAnswers(bankAnswers.getAttribute('aria-pressed') !== 'true')
  renderBank()
  bankList.scrollTop = y
}
bankSet.onchange = () => {
  if (bankSet.value) bankSize.value = String(questionSets[bankSet.value].size)
  refreshGenres()
}
bankSize.onchange = () => {
  if (bankSet.value && questionSets[bankSet.value].size !== Number(bankSize.value)) bankSet.value = ''
  refreshGenres()
}
bankGenre.onchange = bankSearch.oninput = renderBank
get('#open-bank').onclick = () => {
  bankSet.value = bankGenre.value = bankSearch.value = ''
  bankSize.value = '4'
  toggleAnswers(false)
  refreshGenres()
  bank.showModal()
}
get('#close-bank').onclick = () => bank.close()
bank.onclose = () => bankList.replaceChildren()

function renderMenu(size,asked) {
  const menu = get('#menu')
  menu.replaceChildren()
  menu.style.setProperty('--size',size)
  const genres = questionSets[state.setId].categories.slice(0,size)
  const axis = document.createElement('small')
  axis.textContent = 'レベル'
  menu.append(axis)
  for (const genre of genres) {
    const title = document.createElement('b')
    title.textContent = genre.name
    if (genre.name.length > 5) title.classList.add('long-title')
    menu.append(title)
  }
  for (let level=0;level<size;level++) {
    const rank = document.createElement('span')
    rank.textContent = '★'.repeat(level+1)
    menu.append(rank)
    genres.forEach((genre,column) => {
      const id = level*size+column
      const tile = document.createElement('button')
      tile.disabled = asked.includes(id)
      tile.textContent = tile.disabled ? '✓' : id+1
      tile.setAttribute('aria-label',(id+1)+'番 '+genre.name+' レベル'+(level+1)+(tile.disabled?' 出題済み':''))
      tile.onclick = () => {
        state = selectQuestion(state,id)
        playCue()
        render()
      }
      menu.append(tile)
    })
  }
}

const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('ja',{granularity:'grapheme'}) : null
const letterInterval = 500
let flagAnimation
let revealedCount = 0
let questionTimer
let paused = false

get('#stop').onclick = () => {
  clearInterval(questionTimer)
  flagAnimation?.pause()
  paused = true
  updateControls(false)
}
function resumeQuestion() {
  paused = false
  showSolution = false
  render()
}
get('#resume').onclick = resumeQuestion

function updateControls(typing) {
  get('#stop').hidden = !typing
  get('#resume').hidden = !paused
  get('#show-solution').hidden = typing || (paused && state.size !== 5)
  get('.judgement').hidden = typing
  for (const [id,mark,label] of [['#correct','○','正解'],['#incorrect','×','不正解']]) {
    const button = get(id)
    button.textContent = paused ? label : mark
    button.setAttribute('aria-label',paused ? label : mark+' '+label)
  }
}

const flagWipes = [
  ['inset(0 100% 0 0)','inset(0 0 0 0)'],
  ['inset(0 0 0 100%)','inset(0 0 0 0)'],
  // 同じ頂点数のまま対角線を左上から右下へ動かす。
  ['polygon(0 0,0 0,0 0,0 0,0 0)',
   'polygon(0 0,100% 0,100% 0,0 100%,0 100%)',
   'polygon(0 0,100% 0,100% 100%,100% 100%,0 100%)'],
  ['polygon(100% 100%,100% 100%,100% 100%,100% 100%,100% 100%)',
   'polygon(100% 100%,0 100%,0 100%,100% 0,100% 0)',
   'polygon(100% 100%,0 100%,0 0,0 0,100% 0)']
]

function revealQuestion(question,slidingFlag,wipe) {
  const line = get('#question')
  const letters = segmenter ? Array.from(segmenter.segment(question),part => part.segment) : Array.from(question)
  function drawText() {
    line.textContent = letters.slice(0,revealedCount).join('')
    // 未表示の部分も場所を確保して、改行時に文字とボタンが動かないようにする。
    line.dataset.rest = letters.slice(revealedCount).join('')
    if (!slidingFlag) return
    if (revealedCount >= letters.length) {
      flagAnimation?.finish()
      slidingFlag.style.clipPath = ''
    } else if (revealedCount < 3) {
      slidingFlag.style.clipPath = wipe[0]
    } else if (!flagAnimation) {
      // 3文字目から最終文字まで、文字送りの間も連続して開く。
      flagAnimation = slidingFlag.animate(wipe.map(clipPath=>({clipPath})),(letters.length-3)*letterInterval)
    }
  }
  drawText()
  const typing = !paused && revealedCount < letters.length
  updateControls(typing)
  if (!typing || !chanceBanner.hidden) return
  if (slidingFlag && flagAnimation?.playState === 'paused') flagAnimation.play()
  questionTimer = setInterval(() => {
    revealedCount++
    drawText()
    if (revealedCount >= letters.length) {
      clearInterval(questionTimer)
      updateControls(false)
    }
  },letterInterval)
}

function startRandom() {
  state = selectQuestion(state,state.asked.length)
  playCue()
  render()
}
get('#start-random').onclick = startRandom

function renderQuiz() {
  const {size,asked,current,used} = state
  const selecting = current === null
  const attack = current === 'attack'
  const number = asked.length + Number(used) + 1
  get('#progress').textContent = 'セット'+state.setId+'　第'+number+'問 / 全'+(size*size+1)+'問'
  get('#step').textContent = selecting ? '問題を選択' : attack ? 'アタックチャンス' : '問題'
  get('#start-random').hidden = !selecting || !state.deck
  get('#menu').hidden = !selecting || !!state.deck
  if (state.deck && selecting) get('#step').textContent = '出題待ち'
  get('#prompt').hidden = selecting
  get('#back-step').hidden = selecting || attack || !!state.deck
  get('#quiz-undo').disabled = !history.length
  if (selecting) {
    if (!state.deck) renderMenu(size,asked)
    return
  }
  const level = Math.floor(current / size)
  const {categories,attackQuestion} = questionSets[state.setId]
  const genre = categories[current % size]
  const [question,answer,flag] = state.deck ? state.deck[attack ? 25 : current] : attack ? attackQuestion : genre.items[level]
  const flagView = get('#flag')
  flagView.hidden = !flag
  flagView.className = flag ? 'flag '+flag : ''
  flagView.setAttribute('aria-label',flag ? '問題の国旗' : '')
  get('#category').textContent = attack ? '特別問題' : state.deck ? 'ランダム出題' : genre.name+'　'+'★'.repeat(level+1)
  if (!flag || !flagWipes[level]) flagView.style.clipPath = ''
  revealQuestion(question,flag && flagWipes[level] ? flagView : null,flagWipes[level])
  get('#solution').hidden = !showSolution
  get('#solution').textContent = showSolution ? '答え　'+answer : ''
  get('#show-solution').textContent = showSolution ? '答えを隠す' : '答えを見る'
}

function render() {
  stopFinalMusic()
  clearInterval(questionTimer)
  const readOnly = previewing || reviewing
  const quiz = !readOnly && !choosingPlayer && !state.color && state.phase === 'take'
  get('#quiz').hidden = !quiz
  get('main').hidden = quiz
  const toolbar = get(quiz ? '#quiz header' : 'main header')
  if (screenButton.parentElement !== toolbar) toolbar.append(screenButton)
  if (quiz) return renderQuiz()
  const { size, color, phase, used } = state
  const remaining = count(state,0)
  const removing = phase === 'remove'
  const finished = phase === 'end'
  const chance = removing || (!used && remaining === size)
  const options = readOnly ? [] : moves(state)
  get('#phase').textContent = finished ? '最終結果' : chance ? 'アタックチャンス' : 'パネル選択'
  get('#left').textContent = '残り ' + remaining + ' 枚'
  const heading = get('main h2')
  const leaders = finished ? winners(state) : []
  get('#final-judge').hidden = true
  finalButton.hidden = !finished
  answerButton.hidden = true
  finalButton.textContent = revealing ? '最終盤面に戻る' : '最終問題'
  get('#edit').hidden = revealing
  if (revealing) {
    get('#phase').textContent = '最終問題'
    heading.textContent = state.setId === 'C' ? locationPrompt : '何の画像でしょう？'
  } else if (finished) heading.textContent = leaders.map(player).join('・') + ' 優勝！'
  else if (removing) heading.textContent = state.board.every(c => !c || c===color) ?
    '全て同じ色です。自分のパネルを1枚空けてください' : '空けるパネルを選択'
  else if (reviewing) {
    get('#phase').textContent = '盤面確認'
    heading.textContent = history[history.length-1].phase === 'remove' ? '1枚空けた後の盤面' : '取得後の盤面'
  }
  else if (color) heading.textContent = player(color) + ' が取れるパネル'
  else heading.textContent = previewing ? '現在の盤面' : '正解者を選択'
  nextQuestion.textContent = state.deck ? '次の問題を開始' : '次の問題へ'
  nextQuestion.hidden = !reviewing
  get('#previous').hidden = reviewing || removing || finished
  get('#previous').textContent = previewing ? '出題画面に戻る' : '問題に戻る'
  get('#undo').disabled = !history.length

  board.style.setProperty('--size',size)
  board.replaceChildren()
  board.classList.toggle('zoom-start',revealing)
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
    flipPanels(board,size,index => leaders.includes(state.board[index]),() => {
      startImageTour(board,() => { answerButton.hidden = false })
    })
  }

  teams.replaceChildren()
  for (const c of colors) {
    const button = document.createElement('button')
    button.className = styles[c]
    button.disabled = phase !== 'take' || readOnly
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

const simulation = get('#simulation')
const simBoard = get('#sim-board')
const simSize = get('#sim-size')
const simAnswer = get('#sim-answer')

const simCaption = get('#sim-caption')
const simJudge = get('#sim-judge')
setupFinalJudge(simJudge,simBoard)
function simulateFinal() {
  stopFinalMusic()
  prepareFinalMusic()
  const size = Number(simSize.value)
  const locationQuiz = size === 4 && (bankSet.value || get('input[name="question-set"]:checked').value) === 'C'
  simCaption.hidden = !locationQuiz
  simCaption.textContent = locationQuiz ? locationPrompt : ''
  simJudge.hidden = true
  simAnswer.hidden = false
  simAnswer.disabled = true
  simBoard.replaceChildren()
  simBoard.style.setProperty('--size',size)
  simBoard.classList.add('zoom-start')
  const positions = Array.from({length:size*size},(_,index)=>index)
  for (const index of positions) {
    const tile = document.createElement('button')
    tile.disabled = true
    tile.textContent = index+1
    tile.className = styles[1+index%4]
    simBoard.append(tile)
  }
  const open = new Set()
  while (open.size < 7) {
    const index = Math.floor(Math.random()*positions.length)
    open.add(positions.splice(index,1)[0])
  }
  flipPanels(simBoard,size,index=>open.has(index),()=>{
    startImageTour(simBoard,()=>{simAnswer.disabled = false})
  })
}

get('#simulate').onclick = () => {
  simSize.value = bankSize.value
  simulation.showModal()
  simulateFinal()
}
simSize.onchange = get('#sim-again').onclick = simulateFinal
simAnswer.onclick = () => {
  simAnswer.disabled = true
  showFullImage(simBoard,Number(simSize.value),()=>{
    if (simCaption.hidden) return
    simCaption.textContent = locationAnswer
    simAnswer.hidden = true
    simJudge.hidden = false
  })
}
get('#sim-close').onclick = () => simulation.close()
simulation.onclose = () => {
  stopFinalMusic()
  simBoard.replaceChildren()
}
