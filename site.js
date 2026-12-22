import { initChapters } from './chapters.js'
import { createCinema } from './cinema.js?v=qhd1'

const $ = (selector) => document.querySelector(selector)
const $$ = (selector) => [...document.querySelectorAll(selector)]
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const github = 'https://github.com/BEYOND-sola/'
const details = {
  astro: {
    repo: 'BEYOND-sola.github.io',
    visit: 'https://beyond-sola.github.io/',
    action: ['体验星图', 'Explore the sky'],
    copy: [
      '这是为重庆邮电大学天文爱好者协会设计的交互网站。移动光标扫描旋臂，信号越强，离太阳就越近。进入太阳系后，可以拖动视角、锁定行星，或到协会页查看重庆今晚能见到的行星与月相。',
      'An interactive sky map for the Astronomy Club at Chongqing University of Posts and Telecommunications. Scan the spiral arms for the Sun, orbit the solar system, and zoom in on a planet. The club page also calculates the evening sky and Moon phase for Chongqing.',
    ],
  },
  wallpaper: {
    repo: 'codex-wallpaper-engine',
    visit: github + 'codex-wallpaper-engine/releases',
    action: ['下载与版本说明', 'Releases'],
    copy: [
      '在 Windows 版 Codex 里打开壁纸库，就能浏览本机的 Wallpaper Engine 作品。可以先预览动图，再选一张作为背景，或者勾选多张，每五分钟轮换一次。启动时的银河粒子与拖尾由 Direct3D 11 绘制。',
      'A wallpaper library for Codex on Windows. Preview your local Steam Wallpaper Engine collection, choose a background, or select several to rotate every five minutes. Direct3D 11 draws the galaxy and particle trails during startup.',
    ],
  },
  love: {
    repo: 'All-for-love',
    copy: [
      '「致热爱星空的你」是这个仓库的题记。这次实验基于个人主页模板，背景中的星轨由 Canvas 绘制，前景依次展示个人介绍、技能和常用链接。仓库里可以查看页面结构和动效脚本。',
      '“To those who love the stars.” This web experiment is based on a personal homepage template. Canvas draws a moving field of star trails behind a short introduction, skills, and a directory of links. The repository contains the layout and animation scripts.',
    ],
  },
}
const en = {
  home: 'Home',
  projects: 'Projects',
  about: 'About',
  audio: 'Music',
  maps: 'Planet textures',
  dev: 'Developer',
  astro: 'Astronomy enthusiast',
  explore: 'View projects',
  profile: 'GitHub profile',
  scroll: 'Scroll down',
  chosen: 'Selected projects',
  all: 'All repositories',
  astroTitle: 'CQUPT Astronomy',
  astroDesc:
    'Find the Sun in a spiral arm, fly into the solar system, and pick a planet to explore up close.',
  wallDesc: 'Preview, switch, and rotate Steam Wallpaper Engine backgrounds in Codex for Windows.',
  loveDesc:
    'A personal homepage experiment with flowing Canvas star trails behind a profile, skills, and links.',
  bio1: 'I love astronomy and writing code. When I built the CQUPT astronomy site, I wanted you to start with a whole galaxy and end up close enough to see the line between day and night on a single planet.',
  bio2: 'I use JavaScript and WebGL for interactive sites and C# for Windows tools. One recent project lets me play my favorite animated wallpapers in the same window where I write code.',
  top: 'Back to top',
  code: 'Source code',
  nav: 'Main navigation',
  scenes: 'Background scenes',
  quality: 'Quality',
  qhd: '2K · 1440p',
  high: 'High',
  auto: 'Auto',
  sound: 'Play music',
  close: 'Close',
}
const textNodes = $$('[data-i]')
const labelNodes = $$('[data-label]')
const zh = {}
for (const node of textNodes) zh[node.dataset.i] = node.textContent
for (const node of labelNodes) zh[node.dataset.label] = node.getAttribute('aria-label')
const language = $('.language')
const sound = $('#sound')
const scenes = [
  ['冰原曙光', 'Glacial dawn'],
  ['轨道之上', 'In orbit'],
  ['赤色荒原', 'Red frontier'],
]
const motion = $('#motion')
const picker = $('.quality')
const qualityButton = $('#quality')
const menu = $('#quality-menu')
const options = $$('[data-quality]')
let quality = 'high'
let qhdFallback = false
let buffering = false
let playing = !reduced.matches
const ticks = $$('.meter b')
let scene = 0
let english = false
const local = (pair) => pair[english ? 1 : 0]

function describeScene() {
  $('.scene-title').textContent = local(scenes[scene])
  ticks.forEach((tick, index) => tick.classList.toggle('chosen', scene === index))
}

function reflectMotion() {
  const label = playing
    ? local(['暂停背景动画', 'Pause animation'])
    : local(['播放背景动画', 'Play animation'])
  motion.classList.toggle('paused', !playing)
  motion.setAttribute('aria-label', label)
  motion.title = label
}

function reflectSound() {
  const playing = sound.getAttribute('aria-pressed') === 'true'
  const label = playing ? local(['暂停音乐', 'Pause music']) : local([zh.sound, en.sound])
  sound.title = label + ' · 阿鲲《开启新征程》'
  sound.setAttribute('aria-label', sound.title)
}

function reflectQuality() {
  const names = english ? en : zh
  const label = names.quality + ' · ' + names[quality]
  qualityButton.querySelector('span').textContent = quality === 'qhd' ? '2K' : names[quality]
  const status = qhdFallback ? local([' · 2K 暂不可用', ' · 2K unavailable']) : ''
  qualityButton.title = label + status + (buffering ? local([' · 正在缓冲', ' · Buffering']) : '')
  qualityButton.setAttribute('aria-label', qualityButton.title)
  qualityButton.setAttribute('aria-busy', String(buffering))
  for (const button of options)
    button.setAttribute('aria-checked', String(button.dataset.quality === quality))
}

function setLanguage(useEnglish) {
  english = useEnglish
  const t = useEnglish ? en : zh
  document.documentElement.lang = local(['zh-CN', 'en'])
  document.title = local(['BEYOND · 个人主页', 'BEYOND · Portfolio'])
  textNodes.forEach((node) => (node.textContent = t[node.dataset.i]))
  labelNodes.forEach((node) => node.setAttribute('aria-label', t[node.dataset.label]))
  language.textContent = local(['EN', '中'])
  language.lang = local(['en', 'zh-CN'])
  language.setAttribute('aria-label', local(['Switch to English', '切换到中文']))
  describeScene()
  reflectSound()
  reflectMotion()
  reflectQuality()
}
try {
  const saved = localStorage.getItem('beyond-quality')
  if (options.some((button) => button.dataset.quality === saved)) quality = saved
  english = localStorage.getItem('beyond-language') === 'en'
} catch {}
setLanguage(english)
language.addEventListener('click', () => {
  setLanguage(!english)
  try {
    localStorage.setItem('beyond-language', english ? 'en' : 'zh')
  } catch {}
})

const cinema = createCinema(
  $('#cinema'),
  $$('.frame'),
  playing,
  (index) => {
    scene = index
    describeScene()
  },
  quality,
  (waiting) => {
    buffering = waiting
    reflectQuality()
  },
  () => {
    // Keep the saved preference so a temporary network failure is retried next visit.
    quality = 'high'
    qhdFallback = true
    reflectQuality()
  },
)

function showQuality(open) {
  menu.hidden = !open
  qualityButton.setAttribute('aria-expanded', String(open))
  if (open) menu.querySelector('[aria-checked="true"]').focus({ preventScroll: true })
}
qualityButton.addEventListener('click', () => showQuality(menu.hidden))
for (const button of options) {
  button.addEventListener('click', () => {
    qhdFallback = false
    quality = button.dataset.quality
    try {
      localStorage.setItem('beyond-quality', quality)
    } catch {}
    reflectQuality()
    cinema.setQuality(quality)
    showQuality(false)
    qualityButton.focus({ preventScroll: true })
  })
}
picker.addEventListener('keydown', (event) => {
  const key = event.key
  if (key === 'Escape' && !menu.hidden) {
    showQuality(false)
    qualityButton.focus({ preventScroll: true })
  } else if (key === 'ArrowUp' || key === 'ArrowDown') {
    if (menu.hidden) showQuality(true)
    else {
      const step = key === 'ArrowDown' ? 1 : -1
      options[(options.indexOf(event.target) + step + options.length) % options.length].focus()
    }
  } else if (!menu.hidden && (key === 'Home' || key === 'End')) {
    options.at(key === 'Home' ? 0 : -1).focus()
  } else return
  event.preventDefault()
})
document.addEventListener('pointerdown', (event) => {
  if (!menu.hidden && !picker.contains(event.target)) showQuality(false)
})
document.addEventListener('focusin', (event) => {
  if (!menu.hidden && !picker.contains(event.target)) showQuality(false)
})

function setMotion(value) {
  playing = value
  reflectMotion()
  cinema.setPlaying(playing)
}
motion.addEventListener('click', () => setMotion(!playing))
reduced.addEventListener('change', () => setMotion(!reduced.matches))

// Keep one continuous score across chapters and camera loops. Browsers
// only fetch the track after the listener has requested playback.
const score = $('#score')
let musicOn = false
let fadeFrame = 0
score.volume = 0
function fadeMusic(target, duration) {
  cancelAnimationFrame(fadeFrame)
  const start = performance.now()
  const from = score.volume
  function step(now) {
    const p = Math.max(0, Math.min(1, (now - start) / duration))
    score.volume = from + (target - from) * p * p * (3 - 2 * p)
    if (p < 1) fadeFrame = requestAnimationFrame(step)
    else if (!target) score.pause()
  }
  fadeFrame = requestAnimationFrame(step)
}
async function playMusic() {
  cancelAnimationFrame(fadeFrame)
  try {
    if (score.error) score.load()
    await score.play()
    if (musicOn && !document.hidden) fadeMusic(0.46, 1400)
  } catch (error) {
    if (error.name === 'AbortError' || document.hidden) return
    musicOn = false
    sound.setAttribute('aria-pressed', 'false')
    reflectSound()
    sound.title = local(['加载音乐失败，点击重试', 'Could not load music. Click to retry.'])
  }
}
sound.addEventListener('click', () => {
  musicOn = !musicOn
  sound.setAttribute('aria-pressed', String(musicOn))
  reflectSound()
  if (musicOn) playMusic()
  else fadeMusic(0, 450)
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cancelAnimationFrame(fadeFrame)
    score.pause()
    score.volume = 0
  } else if (musicOn) playMusic()
})

const modal = $('#project')
const preview = $('.detail-image')
$$('.open').forEach((button) =>
  button.addEventListener('click', () => {
    const project = details[button.dataset.project]
    const article = button.closest('article')
    const artwork = article.querySelector('.visual').cloneNode(true)
    const thumbnail = artwork.querySelector('canvas')
    if (thumbnail) {
      thumbnail.removeAttribute('id')
      thumbnail.getContext('2d').drawImage($('#trails'), 0, 0)
    }
    preview.replaceChildren(artwork)
    $('.detail-copy .tech').replaceChildren(...article.querySelector('.tech').cloneNode(true).childNodes)
    $('#detailTitle').textContent = button.innerText
    $('.detail-text').textContent = local(project.copy)
    $('.repo').href = github + project.repo
    const visit = $('.visit')
    visit.hidden = !project.visit
    if (project.visit) {
      visit.href = project.visit
      visit.textContent = local(project.action)
    }
    modal.showModal()
    modal.scrollTop = 0
  }),
)
$('.dismiss').addEventListener('click', () => modal.close())
modal.addEventListener('click', (event) => {
  if (event.target !== modal) return
  const rect = modal.getBoundingClientRect()
  if (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
    modal.close()
})

initChapters()

// A long exposure around the pole for the Canvas project cover.
function drawTrails() {
  const canvas = $('#trails')
  canvas.width = 1280
  canvas.height = 768
  const ctx = canvas.getContext('2d')
  const sky = ctx.createLinearGradient(0, 0, 0, 768)
  sky.addColorStop(0, '#090e20')
  sky.addColorStop(0.58, '#1c294d')
  sky.addColorStop(0.9, '#a35f5f')
  sky.addColorStop(1, '#fca66f')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 1280, 768)
  ctx.translate(770, 272)
  const palette = ['#b6d5ff', '#ffe6d3', '#7186d3', '#a1c4ff', '#c8d6ff']
  for (let i = 0; i < 2700; i++) {
    const radius = 5 + Math.random() ** 0.73 * 930
    const angle = Math.random() * Math.PI * 2
    const length = 0.17 + Math.random() * 0.62
    ctx.strokeStyle = palette[i % palette.length]
    ctx.lineWidth = Math.random() ** 4 * 1.6 + 0.55
    ctx.globalAlpha = 0.13 + Math.random() ** 3 * 0.74
    ctx.beginPath()
    ctx.arc(0, 0, radius, angle, angle + length)
    ctx.stroke()
  }
  ctx.resetTransform()
  ctx.globalAlpha = 1
  for (let layer = 0; layer < 3; layer++) {
    ctx.fillStyle = ['#39344a', '#1b1c2c', '#090e19'][layer]
    ctx.beginPath()
    ctx.moveTo(0, 768)
    for (let x = 0; x <= 1284; x += 3) {
      const ridge =
        601 + layer * 50 + Math.sin(x / 139 + layer * 1.4) * 56 + Math.sin(x / 33 + layer * 18) * 11
      ctx.lineTo(x, ridge + Math.random() * 10)
    }
    ctx.lineTo(1284, 768)
    ctx.fill()
  }
}
drawTrails()
