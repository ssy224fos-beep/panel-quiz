// Chromeでファイルを直接開けるよう、JSとCSSを1枚のHTMLにまとめる。
import { readFileSync, writeFileSync } from 'node:fs'
const read = file => readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n')
const html = read('template.html')
  .replace('/* STYLE */', () => read('style.css'))
  .replace('// GAME', () => read('game.mjs').replace(/^export /gm,''))
  .replace('// QUESTIONS', () => read('questions.mjs').replace(/^export /gm,''))
  .replace('// APP', () => read('app.mjs').replace(/^import .* from '.\/(game|questions)\.mjs'$/gm,''))
const standalone = html
  .replace('/* SUCCESS */', () => read('success.base64').trim())
  .replace('/* FAILURE */', () => read('failure.base64').trim())
  .replace('/* TITLE */', () => read('title.base64').trim())
  .replace('/* FINAL_BGM */', () => read('final.base64').trim())
  .replace('/* CUE */', () => read('question.base64').trim())
  .replace('/* CORRECT */', () => read('correct.base64').trim())
  .replace('/* INCORRECT */', () => read('incorrect.base64').trim())
  .replace('/* SAMPLE */', () => read('sample.base64').trim())
writeFileSync(new URL('index.html',import.meta.url),standalone)
