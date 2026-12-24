import { getStageLabel } from '../labels'
import { Emoji } from './Emoji'
import { ignoreRowEvents } from './ignoreRowEvents'

export function StageButton({ stage, onToggle }: { stage: string; onToggle: () => void }) {
  const stageLabel = getStageLabel(stage)

  return (
    <button
      {...ignoreRowEvents}
      aria-label={stage === 'done' ? 'Mark open' : 'Mark done'}
      title={stageLabel.text}
      onClick={(event) => {
        event.stopPropagation()
        onToggle()
      }}
      className="touch-hit flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md transition active:scale-90"
    >
      <Emoji symbol={stageLabel.emoji} size="large" />
    </button>
  )
}
