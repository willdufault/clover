const SIZE_CLASSES = {
  large: 'size-6 text-xl',
  medium: 'size-5 text-[1.0625rem]',
  small: 'size-4.5 text-md',
}

export type EmojiSize = keyof typeof SIZE_CLASSES

export const Emoji = ({
  symbol,
  size = 'medium',
  label,
}: {
  symbol: string | undefined
  size?: EmojiSize
  label?: string
}) => (
  <span
    role={label ? 'img' : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : true}
    title={label}
    className={'flex shrink-0 items-center justify-center leading-none ' + SIZE_CLASSES[size]}
  >
    {symbol}
  </span>
)
