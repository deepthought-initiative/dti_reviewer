import type { ReactNode } from "react"
import { DownloadSimple, Minus, Plus, X } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { SavedSearch } from "@/hooks/use-api"
import { PaperList } from "./reviewers/AuthorPapers"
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

export function Person({ author, active, onClick, meta, children }: {
  author: Author
  active?: boolean
  onClick?: () => void
  meta?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="person" data-active={active}>
      <button type="button" className="person-main" onClick={onClick} aria-pressed={onClick ? active : undefined}>
        <span className="person-avatar" aria-hidden="true">{initials(author.author)}</span>
        <span className="person-text">
          <strong>{author.author}</strong>
          <span>{author.affiliation || "Affiliation not listed"}</span>
          {meta}
        </span>
      </button>
      {children}
    </div>
  )
}

export function SeatBoard({ title, authors, seats, backups, activeSeat, onSeat, onClear, onResize, hint, placing }: {
  title: string
  authors: Author[]
  seats: (number | null)[]
  backups?: number[][]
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
              aria-label={author ? `Seat ${seat + 1}: ${author.author}${backups?.[seat].length ? `, ${backups[seat].length} backups` : ""}` : `Seat ${seat + 1}, empty`}>
              <span className="person-avatar" aria-hidden="true">{author ? initials(author.author) : <Plus size={16} />}
                {author && Boolean(backups?.[seat].length) && <span className="seat-backups">{backups![seat].length}</span>}</span>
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

// Count matched papers both people wrote, by bibcode. A shared paper means the two people are coauthors.
export function sharedPapers(a: Author, b: Author) {
  const bibcodes = new Set(b.papers.map((paper) => paper.bibcode).filter(Boolean))
  return a.papers.filter((paper) => paper.bibcode && bibcodes.has(paper.bibcode)).length
}

export function Metrics({ author }: { author: Author }) {
  return (
    <dl className="metrics">
      <div><dt>Matched papers</dt><dd>{author.n_papers.toLocaleString()}</dd></div>
      <div><dt>Top similarity</dt><dd>{author.top_similarity.toFixed(3)}</dd></div>
      <div><dt>Average similarity</dt><dd>{author.average_similarity.toFixed(3)}</dd></div>
    </dl>
  )
}

export function Profile({ author, children }: { author: Author; children?: ReactNode }) {
  const years = author.papers.map((paper) => paper.year)
  return (
    <article className="profile" aria-label={`Profile of ${author.author}`}>
      <header>
        <span className="person-avatar" aria-hidden="true">{initials(author.author)}</span>
        <div>
          <h3>{author.author}</h3>
          <p>{author.affiliation || "Affiliation not listed"}</p>
          {author.orcid ? <a className="orcid-link" href={`https://orcid.org/${author.orcid}`} target="_blank" rel="noopener noreferrer">
            ORCID {author.orcid}</a> : <span>No ORCID recorded</span>}
        </div>
      </header>
      {children}
      <dl className="metrics">
        <div><dt>Matched papers</dt><dd>{author.n_papers.toLocaleString()}</dd></div>
        <div><dt>Top similarity</dt><dd>{author.top_similarity.toFixed(3)}</dd></div>
        <div><dt>Average similarity</dt><dd>{author.average_similarity.toFixed(3)}</dd></div>
        <div><dt>Combined rank</dt><dd>{author.combined_rank}</dd></div>
        <div><dt>Similarity rank</dt><dd>{author.similarity_rank}</dd></div>
        <div><dt>Author position rank</dt><dd>{author.position_rank}</dd></div>
        {years.length > 0 && <div><dt>Matched papers from</dt><dd>{Math.min(...years)} to {Math.max(...years)}</dd></div>}
      </dl>
      <p className="profile-note">Similarity, from 0 to 1, shows how closely a paper's text matches the panel search.<br />A lower rank is a closer match.</p>
      <h4>Matched papers</h4>
      <PaperList author={author} />
    </article>
  )
}

export function ProfileSheet({ author, onClose, children }: { author?: Author; onClose: () => void; children?: ReactNode }) {
  return (
    <Sheet open={Boolean(author)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="profile-sheet">
        {author && <>
          <SheetTitle className="sr-only">{author.author}</SheetTitle>
          <SheetDescription className="sr-only">Matched papers and scores for {author.author}</SheetDescription>
          <Profile author={author}>{children}</Profile>
        </>}
      </SheetContent>
    </Sheet>
  )
}

export function PanelDetails({ authors, selection, search }: { authors: Author[]; selection: Selection; search?: SavedSearch | null }) {
  const seated = selection.seats.flatMap((index) => index === null ? [] : [authors[index]])
  const covered = selection.seats.filter((index, seat) => index !== null && selection.alternates[seat].length).length
  return (
    <section className="panel-details" aria-label="Panel details">
      <h2>Panel details</h2>
      <dl className="metrics">
        <div><dt>Seats filled</dt><dd>{seated.length} of {selection.seats.length}</dd></div>
        <div><dt>Seats with backups</dt><dd>{covered} of {seated.length}</dd></div>
        <div><dt>Backups assigned</dt><dd>{selection.alternates.flat().length}</dd></div>
        <div><dt>Distinct affiliations</dt><dd>{new Set(seated.map((author) => author.affiliation).filter(Boolean)).size}</dd></div>
        <div><dt>ORCID recorded</dt><dd>{seated.filter((author) => author.orcid).length} of {seated.length}</dd></div>
        {search?.results && <div><dt>Papers searched</dt><dd>{search.results.year_start} to {search.results.year_end}</dd></div>}
      </dl>
      {search && <><h3>Search keywords</h3><p>{search.abstract}</p></>}
    </section>
  )
}

export function ExportButtons({ title, authors, selection }: { title: string; authors: Author[]; selection: Selection }) {
  function download(format: "csv" | "json") {
    const person = (index: number) => {
      const author = authors[index]
      return { name: author.author, affiliation: author.affiliation, orcid: author.orcid, matched_papers: author.n_papers,
        top_similarity: author.top_similarity, average_similarity: author.average_similarity }
    }
    const seats = selection.seats.map((index, seat) => ({
      seat: seat + 1, panelist: index === null ? null : person(index), backups: selection.alternates[seat].map(person),
    }))
    const rows = seats.flatMap(({ seat, panelist, backups }) => [
      ...panelist ? [{ seat, role: "Panelist", ...panelist }] : [],
      ...backups.map((backup, order) => ({ seat, role: `Backup ${order + 1}`, ...backup })),
    ])
    const header = ["seat", "role", "name", "affiliation", "orcid", "matched_papers", "top_similarity", "average_similarity"] as const
    const text = format === "json" ? JSON.stringify({ title, seats }, null, 2)
      : [header, ...rows.map((row) => header.map((key) => row[key]))]
        .map((cells) => cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n")
    const link = document.createElement("a")
    link.href = URL.createObjectURL(new Blob([text], { type: format === "json" ? "application/json" : "text/csv" }))
    link.download = `${title}.${format}`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href))
  }
  return <>
    <Button variant="outline" onClick={() => download("csv")}><DownloadSimple size={17} aria-hidden="true" />Export CSV</Button>
    <Button variant="outline" onClick={() => download("json")}><DownloadSimple size={17} aria-hidden="true" />Export JSON</Button>
  </>
}
