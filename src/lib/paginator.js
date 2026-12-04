import { parseBookMentions } from './mentions'

const DEFAULT_METRICS = {
  charsPerLine: 68,
  firstPageLines: 13,
  continuationLines: 15,
  imageLines: 7,
}

export function computePageMetrics(leafWidth = 560, leafHeight = 520, isMobile = false) {
  const horizontalPadding = isMobile ? 36 : 56
  const usableWidth = Math.max(220, leafWidth - horizontalPadding)
  const avgCharPx = isMobile ? 6.8 : 6.95
  const charsPerLine = Math.max(30, Math.floor(usableWidth / avgCharPx))

  const lineHeightPx = isMobile ? 24.5 : 26
  const verticalPaddingAndFooter = isMobile ? 86 : 100
  const chapterHeaderHeight = isMobile ? 92 : 98
  const runningHeaderHeight = isMobile ? 36 : 40

  const bodyHeightFirst = Math.max(140, leafHeight - verticalPaddingAndFooter - chapterHeaderHeight)
  const bodyHeightCont = Math.max(165, leafHeight - verticalPaddingAndFooter - runningHeaderHeight)

  const firstPageLines = Math.max(6, Math.floor((bodyHeightFirst - 22) / lineHeightPx))
  const continuationLines = Math.max(8, Math.floor((bodyHeightCont - 22) / lineHeightPx))
  const imageLines = isMobile ? 7 : 8

  return {
    charsPerLine,
    firstPageLines,
    continuationLines,
    imageLines,
    usableWidth,
    bodyHeightFirst,
    bodyHeightCont,
    isMobile,
  }
}

export function getPageBudgetsForViewport(width = 1440, height = 900) {
  const isMobile = width < 768
  if (isMobile) {
    return computePageMetrics(Math.max(280, width - 48), Math.max(430, Math.min(540, height - 220)), true)
  }
  const bookWidth = Math.min(width - 140, 1140)
  const leafWidth = Math.floor(bookWidth / 2)
  const leafHeight = Math.max(390, Math.min(620, height - 245))
  return computePageMetrics(leafWidth, leafHeight, false)
}

function toRoman(num) {
  const map = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ]
  let n = Math.max(1, Number(num) || 1)
  let out = ''
  for (const [val, sym] of map) {
    while (n >= val) {
      out += sym
      n -= val
    }
  }
  return out
}

function wrapParagraphIntoLines(text, charsPerLine, firstLineIndentChars = 0) {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []

  const lines = []
  let currentLine = ''
  let lineLimit = Math.max(18, charsPerLine - firstLineIndentChars)

  for (const word of words) {
    if (!currentLine) {
      currentLine = word
    } else if (currentLine.length + 1 + word.length <= lineLimit) {
      currentLine += ` ${word}`
    } else {
      lines.push(currentLine)
      currentLine = word
      lineLimit = charsPerLine
    }
  }
  if (currentLine) lines.push(currentLine)
  return lines
}

const DAY_HEADING_RE = /^(?:d[ií]a|jornada)\s+\d+(?:\s*[:—–-]\s*.+)?$/i

/**
 * Detecta si un párrafo representa un subtítulo de Día / sección dentro del capítulo.
 * - Soporta prefijo explícito `## Subtítulo` en cualquier libro.
 * - En formato `diario` (o si es un renglón corto `Día N: ...`), lo estiliza automáticamente como subtítulo.
 */
export function parseDaySubheading(paragraph = '', bookFormat = 'directo') {
  const raw = String(paragraph || '').trim()
  if (!raw) return { isSubheading: false, text: '' }

  if (raw.startsWith('## ')) {
    const clean = raw.slice(3).trim()
    if (clean) return { isSubheading: true, text: clean }
  }

  if (raw.length <= 120 && !raw.includes('\n') && DAY_HEADING_RE.test(raw)) {
    // Evitar confundir un párrafo narrativo largo que empieza con "Día 1: ..."
    const dotCount = (raw.match(/[.!?](?:\s|$)/g) || []).length
    if (bookFormat === 'diario' || dotCount <= 1) {
      return { isSubheading: true, text: raw }
    }
  }

  return { isSubheading: false, text: raw }
}

/**
 * Divide un párrafo en tokens indivisibles manteniendo íntegras las menciones
 * compuestas (`@Comandante Luzestelar`) junto con su puntuación pegada.
 */
function tokenizeParagraph(text, mentionIndex) {
  const source = String(text || '').trim()
  if (!source) return []
  if (!mentionIndex || !source.includes('@')) {
    return source.split(/\s+/).filter(Boolean)
  }

  const segments = parseBookMentions(source, mentionIndex)
  const tokens = []

  for (const seg of segments) {
    if (seg.type === 'mention') {
      tokens.push(seg.raw)
    } else {
      const parts = seg.text.split(/(\s+)/)
      for (let i = 0; i < parts.length; i += 1) {
        const part = parts[i]
        if (!part || /^\s+$/.test(part)) continue
        // Si la puntuación va pegada sin espacio justo después de una mención, se une a ella
        if (i === 0 && !/^\s/.test(seg.text) && tokens.length > 0) {
          tokens[tokens.length - 1] += part
        } else {
          tokens.push(part)
        }
      }
    }
  }

  return tokens
}

function appendMentionAwareText(container, text, mentionIndex) {
  if (!mentionIndex || !text.includes('@')) {
    container.appendChild(document.createTextNode(text))
    return
  }

  const segments = parseBookMentions(text, mentionIndex)
  for (const seg of segments) {
    if (seg.type === 'mention') {
      const pill = document.createElement('span')
      pill.style.display = 'inline-flex'
      pill.style.alignItems = 'center'
      pill.style.gap = '4px'
      pill.style.padding = '0 4px'
      pill.style.fontWeight = '600'
      pill.style.lineHeight = '1.35'
      pill.style.whiteSpace = 'nowrap'
      if (seg.target?.avatar_url) {
        const av = document.createElement('span')
        av.style.display = 'inline-block'
        av.style.width = '14px'
        av.style.height = '14px'
        av.style.flexShrink = '0'
        pill.appendChild(av)
      }
      pill.appendChild(document.createTextNode(seg.raw))
      container.appendChild(pill)
    } else {
      container.appendChild(document.createTextNode(seg.text))
    }
  }
}

function createDomMeasurer(usableWidth, isMobile, mentionIndex = null, bookFormat = 'directo') {
  if (typeof document === 'undefined' || !document.body) return null
  const el = document.createElement('div')
  el.setAttribute('aria-hidden', 'true')
  el.style.position = 'fixed'
  el.style.left = '-99999px'
  el.style.top = '0'
  el.style.visibility = 'hidden'
  el.style.pointerEvents = 'none'
  el.style.boxSizing = 'border-box'
  el.style.width = `${Math.max(200, Math.floor(usableWidth))}px`
  el.style.fontFamily = "'Crimson Pro', Georgia, 'Book Antiqua', serif"
  el.style.fontSize = isMobile ? '15px' : '16px'
  el.style.lineHeight = '1.58'
  el.style.margin = '0'
  el.style.padding = '0'
  el.style.display = 'flex'
  el.style.flexDirection = 'column'
  el.style.gap = '10px'
  document.body.appendChild(el)

  // Verifica que el entorno tenga layout real (jsdom devuelve 0)
  const probe = document.createElement('p')
  probe.style.margin = '0'
  probe.textContent = 'Prueba de altura'
  el.appendChild(probe)
  const probeHeight = el.scrollHeight
  el.innerHTML = ''
  if (!probeHeight || probeHeight < 10) {
    document.body.removeChild(el)
    return null
  }

  return {
    measureHeight(paragraphs, hasDropCap, hasImage) {
      el.innerHTML = ''
      let dropCapUsed = false
      paragraphs.forEach((text, idx) => {
        const sub = parseDaySubheading(text, bookFormat)
        if (sub.isSubheading) {
          const h = document.createElement('div')
          h.style.margin = idx > 0 ? '4px 0 0 0' : '0'
          h.style.paddingBottom = '4px'
          h.style.borderBottom = '1px solid transparent'
          h.style.fontFamily = "'Cinzel', Georgia, serif"
          h.style.fontSize = isMobile ? '12px' : '13px'
          h.style.fontWeight = '700'
          h.style.lineHeight = '1.35'
          h.textContent = `✦ ${sub.text}`
          el.appendChild(h)
          return
        }

        const p = document.createElement('p')
        p.style.margin = '0'
        const startsWithMention =
          hasDropCap &&
          !dropCapUsed &&
          text.startsWith('@') &&
          Boolean(mentionIndex) &&
          parseBookMentions(text, mentionIndex)[0]?.type === 'mention'

        if (hasDropCap && !dropCapUsed && text.length > 0 && !startsWithMention) {
          dropCapUsed = true
          const drop = document.createElement('span')
          drop.style.float = 'left'
          drop.style.paddingRight = '8px'
          drop.style.fontFamily = "'Cinzel', Georgia, serif"
          drop.style.fontSize = isMobile ? '30px' : '36px'
          drop.style.lineHeight = '1'
          drop.style.fontWeight = '700'
          drop.textContent = text.charAt(0)
          p.appendChild(drop)
          appendMentionAwareText(p, text.slice(1), mentionIndex)
        } else {
          if (hasDropCap && !dropCapUsed) dropCapUsed = true
          appendMentionAwareText(p, text, mentionIndex)
        }
        el.appendChild(p)
      })
      if (hasImage) {
        const fig = document.createElement('div')
        fig.style.height = isMobile ? '184px' : '202px'
        fig.style.flexShrink = '0'
        el.appendChild(fig)
      }
      return el.scrollHeight
    },
    destroy() {
      if (el.parentNode) el.parentNode.removeChild(el)
    },
  }
}

/**
 * Pagina el libro usando medición real del DOM en el navegador (dejando ~20px de aire
 * sobre la línea "HOJA N") con fallback determinista para entornos sin layout (tests).
 */
export function buildBookPages(character, chapters = [], metrics = DEFAULT_METRICS) {
  const cfg = { ...DEFAULT_METRICS, ...(metrics || {}) }
  const pages = []
  const toc = []

  pages.push({
    pageNumber: 1,
    type: 'cover',
    character,
  })

  if (!chapters || chapters.length === 0) {
    pages.push({
      pageNumber: 2,
      type: 'empty',
      character,
    })
    return { pages, toc }
  }

  const bookFormat = character?.book_format === 'diario' ? 'diario' : 'directo'
  const measurer =
    cfg.usableWidth && cfg.bodyHeightFirst && cfg.bodyHeightCont
      ? createDomMeasurer(cfg.usableWidth, Boolean(cfg.isMobile), cfg.mentionIndex || null, bookFormat)
      : null

  try {
    chapters.forEach((chapter, chapterIndex) => {
      const startPageNumber = pages.length + 1
      const chapterNumeral = toRoman(chapterIndex + 1)

      toc.push({
        chapterId: chapter.id,
        chapterIndex,
        numeral: chapterNumeral,
        title: chapter.title,
        subtitle: chapter.subtitle || '',
        pageNumber: startPageNumber,
        published: chapter.published,
      })

      const rawParagraphs = String(chapter.content || '')
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean)

      let currentParagraphs = []
      let isFirstPageOfChapter = true

      const flushPage = (image = null) => {
        pages.push({
          pageNumber: pages.length + 1,
          type: 'chapter',
          chapter,
          chapterId: chapter.id,
          chapterIndex,
          chapterNumeral,
          isChapterStart: isFirstPageOfChapter,
          paragraphs: currentParagraphs,
          imageUrl: image?.url || '',
          imageCaption: image?.caption || '',
        })
        currentParagraphs = []
        isFirstPageOfChapter = false
      }

      if (measurer) {
        // MODO PRECISIÓN DOM: llena cada hoja dejando aire limpio sobre el pie (sin scrollbar)
        const BOTTOM_BREATHING_PX = 24
        const titleStr = String(chapter.title || '')
        const subtitleStr = String(chapter.subtitle || '').trim()
        const subtitleExtraPx = subtitleStr ? (subtitleStr.length > 44 ? 42 : 24) : 0
        const extraFirstHeaderPx =
          (titleStr.length > 34 ? 26 : 0) + subtitleExtraPx + (chapter.published === 0 ? 22 : 0)
        const getMaxHeight = () =>
          Math.max(
            120,
            (isFirstPageOfChapter
              ? cfg.bodyHeightFirst - extraFirstHeaderPx
              : cfg.bodyHeightCont) - BOTTOM_BREATHING_PX,
          )

        for (let pIdx = 0; pIdx < rawParagraphs.length; pIdx++) {
          const paraRaw = rawParagraphs[pIdx]
          const subMeta = parseDaySubheading(paraRaw, bookFormat)

          // Un subtítulo de Día nunca se parte ni queda huérfano al final de una hoja
          if (subMeta.isSubheading) {
            const maxH = getMaxHeight()
            const hasDropCap = isFirstPageOfChapter
            const subHeight = measurer.measureHeight([...currentParagraphs, paraRaw], hasDropCap, false)
            const hasNextPara = pIdx + 1 < rawParagraphs.length
            const minFollowUpPx = hasNextPara ? 56 : 0
            if (currentParagraphs.length > 0 && subHeight + minFollowUpPx > maxH) {
              flushPage()
            }
            currentParagraphs.push(paraRaw)
            continue
          }

          let remainingWords = tokenizeParagraph(paraRaw, cfg.mentionIndex || null)

          while (remainingWords.length > 0) {
            const maxH = getMaxHeight()
            const hasDropCap = isFirstPageOfChapter
            const fullCandidate = remainingWords.join(' ')
            const testFull = [...currentParagraphs, fullCandidate]

            if (measurer.measureHeight(testFull, hasDropCap, false) <= maxH) {
              currentParagraphs.push(fullCandidate)
              break
            }

            // Búsqueda binaria de la cantidad exacta máxima de palabras que caben en esta hoja
            let low = 1
            let high = remainingWords.length - 1
            let bestFit = 0

            while (low <= high) {
              const mid = Math.floor((low + high) / 2)
              const candidate = remainingWords.slice(0, mid).join(' ')
              const h = measurer.measureHeight([...currentParagraphs, candidate], hasDropCap, false)
              if (h <= maxH) {
                bestFit = mid
                low = mid + 1
              } else {
                high = mid - 1
              }
            }

            if (bestFit === 0) {
              if (currentParagraphs.length > 0) {
                flushPage()
                continue
              }
              // Seguridad: al menos 1 palabra si la hoja estaba vacía
              bestFit = 1
            }

            currentParagraphs.push(remainingWords.slice(0, bestFit).join(' '))
            remainingWords = remainingWords.slice(bestFit)
            if (remainingWords.length > 0) {
              flushPage()
            }
          }
        }

        const hasImage = Boolean(chapter.image_url)
        if (hasImage) {
          const maxH = getMaxHeight()
          const fitsWithText =
            currentParagraphs.length === 0 ||
            measurer.measureHeight(currentParagraphs, isFirstPageOfChapter, true) <= maxH
          if (fitsWithText) {
            flushPage({ url: chapter.image_url, caption: chapter.image_caption || '' })
          } else {
            flushPage()
            flushPage({ url: chapter.image_url, caption: chapter.image_caption || '' })
          }
        } else if (currentParagraphs.length > 0 || isFirstPageOfChapter) {
          flushPage()
        }
      } else {
        // Fallback determinista para tests unitarios (sin DOM layout engine)
        let usedLines = 0
        const PARAGRAPH_GAP_LINES = 0.5
        const getCapacity = () => (isFirstPageOfChapter ? cfg.firstPageLines : cfg.continuationLines)

        const flushFallback = (image = null) => {
          flushPage(image)
          usedLines = 0
        }

        for (let pIdx = 0; pIdx < rawParagraphs.length; pIdx++) {
          let remainingText = rawParagraphs[pIdx]
          while (remainingText) {
            const capacity = getCapacity()
            const gapNeeded = currentParagraphs.length > 0 ? PARAGRAPH_GAP_LINES : 0
            const availableLines = Math.floor(capacity - usedLines - gapNeeded)

            if (availableLines < 1 && currentParagraphs.length > 0) {
              flushFallback()
              continue
            }

            const isDropCapParagraph = isFirstPageOfChapter && currentParagraphs.length === 0 && pIdx === 0
            const lines = wrapParagraphIntoLines(
              remainingText,
              cfg.charsPerLine,
              isDropCapParagraph ? 4 : 0,
            )

            if (lines.length <= availableLines) {
              currentParagraphs.push(lines.join(' '))
              usedLines += gapNeeded + lines.length
              remainingText = ''
            } else {
              const takeCount = Math.max(1, availableLines)
              currentParagraphs.push(lines.slice(0, takeCount).join(' '))
              flushFallback()
              remainingText = lines.slice(takeCount).join(' ')
            }
          }
        }

        const hasImage = Boolean(chapter.image_url)
        if (hasImage) {
          const capacity = getCapacity()
          const neededForImage = (currentParagraphs.length > 0 ? 0.8 : 0) + cfg.imageLines
          if (currentParagraphs.length === 0 || usedLines + neededForImage <= capacity) {
            flushFallback({ url: chapter.image_url, caption: chapter.image_caption || '' })
          } else {
            flushFallback()
            flushFallback({ url: chapter.image_url, caption: chapter.image_caption || '' })
          }
        } else if (currentParagraphs.length > 0 || isFirstPageOfChapter) {
          flushFallback()
        }
      }
    })
  } finally {
    if (measurer) measurer.destroy()
  }

  return { pages, toc }
}
