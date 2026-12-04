import type { ReactNode } from "react"
import { Minus, Plus, X } from "@phosphor-icons/react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { Author } from "./reviewers/reviewerColumns"

// People are indexes into the search's authors list. alternates[i] holds the ordered backups for seat i.
export type Selection = { reviewers: number[]; backups: number[]; seats: (number | null)[]; alternates: number[][] }

export const emptySelection = (count: number): Selection => resize({ reviewers: [], backups: [], seats: [], alternates: [] }, count)

export const resize = (selection: Selection, count: number): Selection => ({
  ...selection,
  seats: Array.from({ length: count }, (_, seat) => selection.seats[seat] ?? null),
  alternates: Array.from({ length: count }, (_, seat) => selection.alternates[seat] ?? []),
})

/** Unseat people who are no longer reviewers, and drop backups who left the pool or took a seat. */
export function prune(selection: Selection): Selection {
  const seats = selection.seats.map((index) => index !== null && selection.reviewers.includes(index) ? index : null)
  const pool = new Set([...selection.reviewers, ...selection.backups])
  return {
    ...selection, seats,
    alternates: selection.alternates.map((list, seat) => seats[seat] === null ? []
      : list.filter((index) => pool.has(index) && !seats.includes(index))),
  }
}

export function Hint({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip delayDuration={600}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent sideOffset={4}>{label}</TooltipContent>
    </Tooltip>
  )
}

export function SeatStepper({ count, onChange }: { count: number; onChange: (count: number) => void }) {
  return (
    <div className="seat-count">
      <button type="button" aria-label="Remove a seat" disabled={count <= 1} onClick={() => onChange(count - 1)}>
        <Minus size={12} weight="bold" aria-hidden="true" />
      </button>
      <input type="number" min={1} max={20} aria-label="Number of seats" key={count} defaultValue={count}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        onBlur={(event) => {
          const value = Math.min(20, Math.max(1, Math.round(Number(event.target.value)) || count))
          event.target.value = String(count)
          if (value !== count) onChange(value)
        }} />
      <button type="button" aria-label="Add a seat" disabled={count >= 20} onClick={() => onChange(count + 1)}>
        <Plus size={12} weight="bold" aria-hidden="true" />
      </button>
    </div>
  )
}

const initials = (name: string) => name.split(/[\s,]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase()

export function Person({ author, active, onClick, children }: {
  author: Author
  active?: boolean
  onClick?: () => void
  children?: ReactNode
}) {
  return (
    <div className="person" data-active={active}>
      <button type="button" className="person-main" onClick={onClick} aria-pressed={onClick ? active : undefined}>
        <span className="person-avatar" aria-hidden="true">{initials(author.author)}</span>
        <span className="person-text">
          <strong>{author.author}</strong>
          <span>{author.affiliation || "Affiliation not listed"}</span>
        </span>
      </button>
      {children}
    </div>
  )
}

export function SeatBoard({ title, authors, seats, activeSeat, onSeat, onClear, onResize, hint, placing }: {
  title: string
  authors: Author[]
  seats: (number | null)[]
  activeSeat: number | null
  onSeat: (seat: number) => void
  onClear?: (seat: number) => void
  onResize?: (count: number) => void
  hint?: string
  placing?: boolean
}) {
  return (
    <div className="seat-board" data-placing={placing}>
      <div className="seat-ring" aria-hidden="true" />
      <div className="seat-table">
        <strong>{title}</strong>
        {onResize && <SeatStepper count={seats.length} onChange={onResize} />}
        <span>{seats.filter((index) => index !== null).length} of {seats.length} seats filled</span>
        {hint && <p role="status">{hint}</p>}
      </div>
      {seats.map((index, seat) => {
        const angle = (seat / seats.length - 0.25) * 2 * Math.PI
        const author = index === null ? null : authors[index]
        return (
          <div key={seat} className="seat" data-empty={!author} data-active={activeSeat === seat}
            style={{ left: `${50 + 40 * Math.cos(angle)}%`, top: `${50 + 40 * Math.sin(angle)}%` }}>
            <button type="button" onClick={() => onSeat(seat)}
              aria-label={author ? `Seat ${seat + 1}: ${author.author}` : `Seat ${seat + 1}, empty`}>
              <span className="person-avatar" aria-hidden="true">{author ? initials(author.author) : <Plus size={16} />}</span>
              <span className="seat-name">{author ? author.author : `Seat ${seat + 1}`}</span>
            </button>
            {author && onClear && <Hint label="Remove from seat">
              <button type="button" className="seat-clear" onClick={() => onClear(seat)}
                aria-label={`Remove ${author.author} from seat ${seat + 1}`}>
                <X size={11} weight="bold" aria-hidden="true" />
              </button>
            </Hint>}
          </div>
        )
      })}
    </div>
  )
}
