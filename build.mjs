// Chromeでファイルを直接開けるよう、JSとCSSを1枚のHTMLにまとめる。
import { readFileSync, writeFileSync } from 'node:fs'
const read = file => readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n')
const html = read('template.html')
  .replace('/* STYLE */', () => read('style.css'))
  .replace('// GAME', () => read('game.mjs').replace(/^export /gm,''))
  .replace('// APP', () => read('app.mjs').replace(/^import .* from '.\/game.mjs'$/m,''))
const standalone = html.replace('/* SAMPLE */', () => read('sample.base64').trim())
writeFileSync(new URL('index.html',import.meta.url),standalone)
