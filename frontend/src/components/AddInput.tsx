import { useState } from 'react'
import { Emoji, type EmojiSize } from './Emoji'

export function AddInput({
  placeholder,
  maxLength,
  onAdd,
  emojiSize = 'large',
  className,
}: {
  placeholder: string
  maxLength: number
  onAdd: (text: string) => void
  emojiSize?: EmojiSize
  className: string
}) {
  const [text, setText] = useState('')

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        const trimmed = text.trim()
        if (!trimmed) return
        onAdd(trimmed)
        setText('')
      }}
      className={'flex shrink-0 items-center rounded-md text-muted transition hover:bg-highlight ' + className}
    >
      <Emoji symbol="➕" size={emojiSize} />
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        maxLength={maxLength}
        className="min-w-0 flex-1 cursor-text bg-transparent text-base text-ink outline-none placeholder:text-muted pointer-fine:text-[length:inherit]"
      />
    </form>
  )
}
