import { Fragment, useState, type ReactNode } from 'react'

interface CodeBlock {
  type: 'code'
  lang: string
  content: string
}
interface TextBlock {
  type: 'text'
  content: string
}
type Block = CodeBlock | TextBlock

function parseBlocks(text: string): Block[] {
  const blocks: Block[] = []
  const fence = /```([\w+-]*)\n([\s\S]*?)(?:```|$)/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = fence.exec(text)) !== null) {
    if (m.index > last) blocks.push({ type: 'text', content: text.slice(last, m.index) })
    blocks.push({ type: 'code', lang: m[1] || 'text', content: m[2].replace(/\n$/, '') })
    last = fence.lastIndex
  }
  if (last < text.length) blocks.push({ type: 'text', content: text.slice(last) })
  return blocks
}

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\([^)\s]+\))/g

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let m: RegExpExecArray | null
  INLINE.lastIndex = 0
  while ((m = INLINE.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const token = m[0]
    const key = `${keyPrefix}-${m.index}`
    if (token.startsWith('`')) out.push(<code key={key}>{token.slice(1, -1)}</code>)
    else if (token.startsWith('**')) out.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    else if (token.startsWith('*')) out.push(<em key={key}>{token.slice(1, -1)}</em>)
    else {
      const lm = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)
      if (lm) {
        out.push(
          <a
            key={key}
            href={lm[2]}
            onClick={(e) => {
              e.preventDefault()
              if (/^https?:/i.test(lm[2])) void window.radar.app.openExternal(lm[2])
            }}
          >
            {lm[1]}
          </a>
        )
      } else out.push(token)
    }
    last = INLINE.lastIndex
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function CodeBlockView({ block }: { block: CodeBlock }): ReactNode {
  const [copied, setCopied] = useState(false)
  return (
    <div className="code-block">
      <div className="code-head">
        <span>{block.lang}</span>
        <button
          className="ghost tiny"
          onClick={() => {
            void navigator.clipboard.writeText(block.content)
            setCopied(true)
            setTimeout(() => setCopied(false), 1200)
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>
        <code>{block.content}</code>
      </pre>
    </div>
  )
}

function TextBlockView({ text }: { text: string }): ReactNode {
  const lines = text.split('\n')
  const nodes: ReactNode[] = []
  let para: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null

  const flushPara = (): void => {
    if (para.length === 0) return
    const joined = para.join(' ')
    nodes.push(<p key={`p-${nodes.length}`}>{renderInline(joined, `p${nodes.length}`)}</p>)
    para = []
  }
  const flushList = (): void => {
    if (!list) return
    const Tag = list.ordered ? 'ol' : 'ul'
    nodes.push(
      <Tag key={`l-${nodes.length}`}>
        {list.items.map((item, i) => (
          <li key={i}>{renderInline(item, `li${nodes.length}-${i}`)}</li>
        ))}
      </Tag>
    )
    list = null
  }

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '')
    if (!line.trim()) {
      flushPara()
      flushList()
      continue
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      flushPara()
      flushList()
      const level = heading[1].length
      const Tag = (`h${Math.min(level + 1, 6)}`) as 'h2'
      nodes.push(<Tag key={`h-${nodes.length}`}>{renderInline(heading[2], `h${nodes.length}`)}</Tag>)
      continue
    }
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line)
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (ul || ol) {
      flushPara()
      const ordered = !!ol
      const item = (ul ?? ol)![1]
      if (!list || list.ordered !== ordered) {
        flushList()
        list = { ordered, items: [] }
      }
      list.items.push(item)
      continue
    }
    const quote = /^>\s?(.*)$/.exec(line)
    if (quote) {
      flushPara()
      flushList()
      nodes.push(<blockquote key={`q-${nodes.length}`}>{renderInline(quote[1], `q${nodes.length}`)}</blockquote>)
      continue
    }
    if (list) {
      // continuation of the previous list item
      list.items[list.items.length - 1] += ` ${line.trim()}`
      continue
    }
    para.push(line)
  }
  flushPara()
  flushList()
  return <>{nodes}</>
}

export default function Markdown({ text }: { text: string }): ReactNode {
  const blocks = parseBlocks(text)
  return (
    <div className="md">
      {blocks.map((b, i) =>
        b.type === 'code' ? (
          <CodeBlockView key={i} block={b} />
        ) : (
          <Fragment key={i}>
            <TextBlockView text={b.content} />
          </Fragment>
        )
      )}
    </div>
  )
}
