import { useState } from 'react'
import { hasModifier } from '../selection'
import { ignoreRowEvents } from './ignoreRowEvents'

export function EditableText({
  tag: Tag,
  text,
  maxLength,
  isEditable = true,
  ref,
  className,
  inputClassName,
  onCommit,
}: {
  tag: 'h1' | 'h2' | 'span'
  text: string
  maxLength: number
  isEditable?: boolean
  ref?: React.Ref<HTMLHeadingElement>
  className: string
  inputClassName: string
  onCommit: (text: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)

  if (draft !== null) {
    const cancel = () => setDraft(null)

    return (
      <textarea
        rows={1}
        autoFocus
        onFocus={(event) => event.target.select()}
        value={draft}
        maxLength={maxLength}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            const trimmed = draft.trim()
            setDraft(null)
            if (trimmed && trimmed !== text) onCommit(trimmed)
          }
          if (event.key === 'Escape') cancel()
        }}
        onBlur={cancel}
        onContextMenu={cancel}
        {...ignoreRowEvents}
        className={`${inputClassName} resize-none overflow-hidden break-words`}
      />
    )
  }

  return (
    <Tag
      ref={ref}
      data-title
      onClick={(event) => {
        if (!isEditable || hasModifier(event)) return
        event.stopPropagation()
        setDraft(text)
      }}
      className={className + (isEditable ? ' cursor-text' : '')}
    >
      {text}
    </Tag>
  )
}
