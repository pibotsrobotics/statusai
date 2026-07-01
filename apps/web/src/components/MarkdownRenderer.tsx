/**
 * Lightweight markdown renderer — no external library.
 * Supports: headings (# ## ###), bold (**), italic (*),
 * inline code (`), code blocks (```), bullet/numbered lists, blockquotes, horizontal rules, links.
 * Used by MeetingDetailPage and ReportDetailPage.
 */

interface MarkdownRendererProps {
  content: string
  className?: string
}

export function MarkdownRenderer({ content, className = '' }: MarkdownRendererProps) {
  const html = markdownToHtml(content)
  return (
    <div
      className={`prose-machine ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
      style={{ color: 'var(--text-primary)' }}
    />
  )
}

function escape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function inlineMarkdown(text: string): string {
  // Bold
  text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  // Italic
  text = text.replace(/\*(.+?)\*/g, '<em>$1</em>')
  // Inline code
  text = text.replace(/`([^`]+)`/g, '<code style="font-family:monospace;font-size:0.875em;padding:0.1em 0.3em;border-radius:4px;background:var(--bg-surface-hover)">$1</code>')
  // Links
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener" style="color:var(--text-primary);text-decoration:underline">$1</a>')
  // Highlight (from search snippets)
  text = text.replace(/<mark>/g, '<mark style="background:#fef08a;color:#713f12">')
  return text
}

function markdownToHtml(md: string): string {
  const lines = md.split('\n')
  const out: string[] = []
  let i = 0
  let inCodeBlock = false
  let codeLines: string[] = []
  let inList = false
  let listType = ''

  const flushList = () => {
    if (inList) {
      out.push(`</${listType}>`)
      inList = false
      listType = ''
    }
  }

  while (i < lines.length) {
    const line = lines[i]

    // Code block start/end
    if (line.startsWith('```')) {
      if (inCodeBlock) {
        out.push(`<pre style="background:var(--bg-surface-hover);border:1px solid var(--border-default);border-radius:8px;padding:12px 16px;overflow-x:auto;margin:12px 0"><code style="font-family:monospace;font-size:0.875em">${escape(codeLines.join('\n'))}</code></pre>`)
        codeLines = []
        inCodeBlock = false
      } else {
        flushList()
        inCodeBlock = true
      }
      i++
      continue
    }

    if (inCodeBlock) {
      codeLines.push(line)
      i++
      continue
    }

    // Headings
    const h3 = line.match(/^### (.+)/)
    const h2 = line.match(/^## (.+)/)
    const h1 = line.match(/^# (.+)/)
    if (h1) { flushList(); out.push(`<h1 style="font-size:1.25em;font-weight:700;margin:16px 0 8px">${inlineMarkdown(escape(h1[1]))}</h1>`); i++; continue }
    if (h2) { flushList(); out.push(`<h2 style="font-size:1.1em;font-weight:600;margin:14px 0 6px">${inlineMarkdown(escape(h2[1]))}</h2>`); i++; continue }
    if (h3) { flushList(); out.push(`<h3 style="font-size:1em;font-weight:600;margin:12px 0 4px">${inlineMarkdown(escape(h3[1]))}</h3>`); i++; continue }

    // HR
    if (/^---+$/.test(line.trim())) {
      flushList()
      out.push(`<hr style="border:none;border-top:1px solid var(--border-default);margin:16px 0" />`)
      i++; continue
    }

    // Blockquote
    if (line.startsWith('> ')) {
      flushList()
      out.push(`<blockquote style="border-left:3px solid var(--border-default);padding-left:12px;margin:8px 0;color:var(--text-secondary)">${inlineMarkdown(escape(line.slice(2)))}</blockquote>`)
      i++; continue
    }

    // Bullet list
    const bullet = line.match(/^[-*] (.+)/)
    if (bullet) {
      if (!inList || listType !== 'ul') {
        flushList()
        out.push('<ul style="list-style:disc;padding-left:20px;margin:8px 0">')
        inList = true; listType = 'ul'
      }
      out.push(`<li style="margin:2px 0">${inlineMarkdown(escape(bullet[1]))}</li>`)
      i++; continue
    }

    // Numbered list
    const numbered = line.match(/^\d+\. (.+)/)
    if (numbered) {
      if (!inList || listType !== 'ol') {
        flushList()
        out.push('<ol style="list-style:decimal;padding-left:20px;margin:8px 0">')
        inList = true; listType = 'ol'
      }
      out.push(`<li style="margin:2px 0">${inlineMarkdown(escape(numbered[1]))}</li>`)
      i++; continue
    }

    // Empty line
    if (line.trim() === '') {
      flushList()
      out.push('<br />')
      i++; continue
    }

    // Paragraph
    flushList()
    out.push(`<p style="margin:4px 0;line-height:1.6">${inlineMarkdown(escape(line))}</p>`)
    i++
  }

  flushList()
  return out.join('')
}
