// Navigation never changes the playhead. Each section occupies the same
// viewport, with native scrolling inside it if its text needs more room.
export function initChapters() {
  const sections = [...document.querySelectorAll('main > section')]
  const [home, projects, about] = sections
  const cards = [...projects.querySelectorAll('article')]
  const steps = [...projects.querySelectorAll('.project-steps button')]
  const links = [...document.querySelectorAll('.mast nav a')]
  const modal = document.querySelector('#project')
  const narrow = matchMedia('(max-width: 820px)')
  const order = () => (narrow.matches ? [home, ...cards, about] : sections)
  let page = home
  let section = home
  let project = 0

  function show(next, historyMode = 'replaceState') {
    if (!next) return
    if (next === projects && narrow.matches) next = cards[0]
    const focus = document.activeElement
    section = next.closest('section')
    document.body.dataset.page = section.id
    page = next
    if (cards.includes(page)) project = cards.indexOf(page)

    for (const item of sections) item.inert = item !== section
    for (const link of links) {
      if (link.hash === '#' + section.id) link.setAttribute('aria-current', 'location')
      else link.removeAttribute('aria-current')
    }
    cards.forEach((card, index) => {
      card.inert = narrow.matches && index !== project
      steps[index].setAttribute('aria-current', String(index === project))
    })
    if (focus.closest('[inert]')) section.focus({ preventScroll: true })
    section.scrollTop = 0
    if (historyMode && location.hash !== '#' + section.id) {
      history[historyMode](null, '', '#' + section.id)
    }
  }

  function move(direction) {
    const pages = order()
    show(pages[pages.indexOf(page) + direction])
  }

  function restore() {
    show(sections.find((item) => '#' + item.id === location.hash) || home, null)
  }
  restore()
  window.addEventListener('hashchange', restore)
  narrow.addEventListener('change', () => {
    if (section === projects) show(narrow.matches ? cards[project] : projects, null)
    else show(section, null)
  })
  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      show(document.getElementById(link.hash.slice(1)), 'pushState')
    })
  })
  steps.forEach((step, index) => step.addEventListener('click', () => show(cards[index])))
  document.querySelector('.scroll').addEventListener('click', () => {
    if (section === about) show(home, 'pushState')
    else move(1)
  })

  function room(direction) {
    return direction > 0
      ? section.scrollHeight - section.scrollTop - section.clientHeight > 1
      : section.scrollTop > 1
  }

  // A single trackpad flick can send wheel events for over a second.
  // Let its inertia settle before accepting another chapter change.
  let lastEvent = -Infinity,
    distance = 0,
    consumed = false,
    gesturePage
  window.addEventListener(
    'wheel',
    (event) => {
      if (modal.open || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
      const pixels = event.deltaY * [1, 16, section.clientHeight][event.deltaMode]
      const direction = Math.sign(pixels)
      if (event.timeStamp - lastEvent > 160 || (distance * pixels < 0 && Math.abs(pixels) > 12)) {
        distance = 0
        consumed = false
        gesturePage = page
      }
      lastEvent = event.timeStamp
      if (gesturePage !== page) {
        event.preventDefault()
        return
      }
      if (room(direction)) {
        consumed = true
        if (!section.contains(event.target)) {
          event.preventDefault()
          section.scrollBy(0, pixels)
        }
        return
      }
      event.preventDefault()
      if (consumed) return
      distance += pixels
      if (Math.abs(distance) >= 32) {
        consumed = true
        move(direction)
      }
    },
    { passive: false },
  )

  // Only a gesture that started at an edge can leave an overflowing page.
  let touch
  window.addEventListener(
    'touchstart',
    (event) => {
      touch = null
      if (modal.open || event.touches.length !== 1 || window.visualViewport?.scale > 1) return
      const { clientX, clientY } = event.touches[0]
      touch = { x: clientX, y: clientY, page, top: !room(-1), bottom: !room(1) }
    },
    { passive: true },
  )
  window.addEventListener(
    'touchend',
    (event) => {
      if (!touch || touch.page !== page || modal.open) return
      const end = event.changedTouches[0]
      const dy = touch.y - end.clientY
      if (
        Math.abs(dy) > Math.max(45, Math.abs(touch.x - end.clientX) * 1.4) &&
        (dy > 0 ? touch.bottom : touch.top)
      )
        move(Math.sign(dy))
      touch = null
    },
    { passive: true },
  )

  window.addEventListener('keydown', (event) => {
    if (modal.open || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return
    if (event.key === ' ' && event.target.closest('button, a')) return
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      show(event.key === 'Home' ? home : about)
      if (event.key === 'End') section.scrollTop = section.scrollHeight
      return
    }
    const direction = { ArrowDown: 1, ArrowUp: -1, PageDown: 1, PageUp: -1, ' ': event.shiftKey ? -1 : 1 }[
      event.key
    ]
    if (!direction) return
    event.preventDefault()
    if (room(direction))
      section.scrollBy(0, direction * (event.key.startsWith('Arrow') ? 52 : section.clientHeight * 0.88))
    else if (!event.repeat) move(direction)
  })
}
