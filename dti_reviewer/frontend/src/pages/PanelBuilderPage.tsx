import { useEffect, useState, type ReactNode } from "react"
import { Link, useBlocker, useNavigate, useParams } from "react-router-dom"
import * as Dialog from "@radix-ui/react-dialog"
import { ArrowLeft, ArrowRight, ArrowUp, Check, FloppyDisk, MagnifyingGlass, Plus, SidebarSimple, X } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import PanelFields from "@/components/PanelFields"
import { defaultSearchOptions } from "@/components/SearchOptions"
import { ResultTable } from "@/components/reviewers/ResultTable"
import { ReviewerProgress } from "@/components/reviewers/ReviewerProgress"
import { Select } from "@/components/ui/select"
import {
  emptySelection, ExportButtons, Hint, PanelDetails, Person, Profile, ProfileSheet, prune, resize, SeatBoard, SeatStepper,
  Metrics, sharedPapers, type Selection,
} from "@/components/PanelBoard"
import type { Author } from "@/components/reviewers/reviewerColumns"
import { isRunning, useApi, useSearch } from "@/hooks/use-api"
import { fillExampleOnTab } from "@/lib/utils"
import "../reviewer.css"

const STEPS = ["Define the panel", "Choose candidates", "Seat the panel", "Assign backups"]
const YEARS = Array.from({ length: 21 }, (_, index) => 2004 + index)
const SORTS = { search: "Search order", n_papers: "Most matched papers", top_similarity: "Highest top similarity",
  average_similarity: "Highest average similarity" }

// The next free name: "Panel" becomes "Panel (2)" when a saved panel already has that name.
function uniqueTitle(title: string, taken: string[]) {
  if (!taken.includes(title)) return title
  const base = title.replace(/ \(\d+\)$/, "")
  let number = 2
  while (taken.includes(`${base} (${number})`)) number++
  return `${base} (${number})`
}

function Confirm({ open, title, children, actions, onCancel }: {
  open: boolean; title: string; children: ReactNode; actions: ReactNode; onCancel: () => void
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onCancel()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-background p-6 shadow-lg">
          <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
          <Dialog.Description className="my-3 text-sm">{children}</Dialog.Description>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={onCancel}>Cancel</Button>
            {actions}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Compare({ author, seated }: { author: Author; seated: Author }) {
  const shared = sharedPapers(author, seated)
  return (
    <span className="person-meta">
      <span>{author.n_papers} papers</span>
      <span>top {author.top_similarity.toFixed(3)}</span>
      <span>average {author.average_similarity.toFixed(3)}</span>
      {shared > 0 && <span data-shared>Coauthor with {seated.author} on {shared} {shared === 1 ? "paper" : "papers"}</span>}
    </span>
  )
}

export default function PanelBuilderPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const api = useApi()
  const [step, setStep] = useState(0)
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [draft, setDraft] = useState<{ name: string; keywords: string } | null>(null)
  const [searchId, setSearchId] = useState<string | null>(null)
  // The panel row the next save writes to. A new run is a new panel, so it starts with none.
  const [panelId, setPanelId] = useState(id)
  const [saved, setSaved] = useState<string | null>(null)
  const [titles, setTitles] = useState<string[]>([])
  const [confirmRun, setConfirmRun] = useState(false)
  const [selection, setSelection] = useState<Selection>(() => emptySelection(8))
  const [active, setActive] = useState<number | null>(null)
  const [backupSeat, setBackupSeat] = useState(0)
  const [yearDraft, setYears] = useState<number[] | null>(null)
  const [profile, setProfile] = useState<number | null>(null)
  const [shortlistOpen, setShortlistOpen] = useState(true)
  const [poolSort, setPoolSort] = useState<keyof typeof SORTS>("search")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const { search, error: searchError } = useSearch(searchId)
  const authors = search?.results?.authors ?? []
  // Step 1 shows the current search until the user edits it; any edit means Next runs a new search.
  const presetName = draft?.name ?? ""
  const keywords = draft?.keywords ?? search?.abstract ?? ""
  const searchYears = search?.results && [search.results.year_start, search.results.year_end]
  const years = yearDraft ?? searchYears ?? [2004, 2024]
  const changed = Boolean(search) && (keywords.trim() !== search!.abstract.trim()
    || Boolean(searchYears) && (years[0] !== searchYears![0] || years[1] !== searchYears![1]))
  const rerun = !searchId || changed
  const snapshot = JSON.stringify({ title, description, searchId, selection })
  const dirty = Boolean(searchId) && snapshot !== saved
  const runTitle = uniqueTitle(title.trim(), titles)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty
    && !(nextLocation.state as { saved?: boolean } | null)?.saved && currentLocation.pathname !== nextLocation.pathname)

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  useEffect(() => {
    api("api/panels").then((data) => setTitles(data.panels.map((panel: { title: string }) => panel.title)))
      .catch((error: Error) => setError(error.message))
  }, [api])

  useEffect(() => {
    if (!id) return
    api(`api/panels/${id}`).then(({ panel }) => {
      setTitle(panel.title)
      setDescription(panel.description)
      setSearchId(panel.search_id)
      setSelection(panel.selection)
      setSaved(JSON.stringify({ title: panel.title, description: panel.description, searchId: panel.search_id, selection: panel.selection }))
    }).catch((error: Error) => setError(error.message))
  }, [id, api])

  const update = (change: (selection: Selection) => Selection) => setSelection((current) => prune(change(current)))
  const toggle = (key: "reviewers" | "backups", index: number) => update((current) => {
    const other = key === "reviewers" ? "backups" : "reviewers"
    return {
      ...current,
      [other]: current[other].filter((item) => item !== index),
      [key]: current[key].includes(index) ? current[key].filter((item) => item !== index) : [...current[key], index],
    }
  })
  const pick = (index: number) => (
    <div className="pick-buttons">
      {(["reviewers", "backups"] as const).map((key) => (
        <button key={key} type="button" data-role={key} aria-pressed={selection[key].includes(index)} onClick={() => toggle(key, index)}>
          {selection[key].includes(index) ? <Check size={12} weight="bold" aria-hidden="true" /> : <Plus size={12} aria-hidden="true" />}
          {key === "reviewers" ? "Reviewer" : "Backup"}
        </button>
      ))}
    </div>
  )

  async function findCandidates(confirmed = false, taken = titles) {
    if (!title.trim()) return setError("Enter a panel name.")
    if (!keywords.trim()) return setError("Choose a research field or enter keywords.")
    if (!rerun) return setStep(1)
    if (searchId && !confirmed) return setConfirmRun(true)
    setConfirmRun(false)
    const name = searchId ? uniqueTitle(title.trim(), taken) : title
    setBusy(true)
    setError("")
    try {
      const { vector_id } = await api("vectorize", "POST", { abstract: keywords })
      const { task_id } = await api("search", "POST", {
        vector_id, abstract: keywords, objective: presetName || name, title: `Panel builder: ${name}`,
        options: defaultSearchOptions, year_start: years[0], year_end: years[1],
      })
      setSearchId(task_id)
      setTitle(name)
      if (searchId) setPanelId(undefined)
      setSaved(null)
      setSelection((current) => emptySelection(current.seats.length))
      setDraft(null)
      setYears(null)
      setStep(1)
    } catch (error) {
      setError(error instanceof Error ? error.message : "Search could not start.")
    } finally {
      setBusy(false)
    }
  }

  async function save(stay = false) {
    setBusy(true)
    setError("")
    try {
      const { panel } = await api(panelId ? `api/panels/${panelId}` : "api/panels", panelId ? "PUT" : "POST",
        { title, description, search_id: searchId, selection })
      setSaved(snapshot)
      setPanelId(String(panel.id))
      setTitles((list) => [...list, panel.title])
      if (!stay) navigate(`/panels/${panel.id}`, { state: { saved: true } })
      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : "Panel could not be saved.")
      return false
    } finally {
      setBusy(false)
    }
  }

  function chooseSeat(seat: number) {
    const unseated = active !== null && !selection.seats.includes(active)
    if (unseated) update((current) => ({ ...current, seats: current.seats.map((index, i) => i === seat ? active : index) }))
    else setActive(selection.seats[seat] === active ? null : selection.seats[seat])
  }

  const seatOf = (index: number) => selection.seats.indexOf(index)
  const assigned = new Set(selection.alternates.flat())
  const unseated = selection.reviewers.filter((index) => seatOf(index) < 0)
  const sortPool = (list: number[]) => (poolSort === "search" ? list : [...list].sort((a, b) => authors[b][poolSort] - authors[a][poolSort]))
  const pools = [
    { label: "Reviewers without a seat", people: sortPool(unseated.filter((index) => !assigned.has(index))) },
    { label: "Backups from step 2", people: sortPool(selection.backups.filter((index) => !assigned.has(index))) },
  ]
  const seated = selection.seats.flatMap((index, seat) => index === null ? [] : [seat])
  const currentSeat = seated.includes(backupSeat) ? backupSeat : seated[0]
  const setAlternates = (change: (list: number[]) => number[]) => update((current) => ({
    ...current, alternates: current.alternates.map((list, seat) => seat === currentSeat ? change(list) : list),
  }))
  const ready = Boolean(search?.results)
  const canSave = !busy && Boolean(title.trim()) && Boolean(searchId)
  const resizeSeats = (count: number) => {
    const removed = selection.seats.slice(count).flatMap((index) => index === null ? [] : [authors[index]?.author ?? "A seated reviewer"])
    if (removed.length && !window.confirm(`Reduce the panel to ${count} ${count === 1 ? "seat" : "seats"}? ${removed.join("; ")
    } ${removed.length === 1 ? "goes" : "go"} back to the reviewer list. Backups for the removed seats go back to the backup pool.`)) return
    update((current) => resize(current, count))
  }
  const placeActive = (target: number) => update((current) => ({
    ...current, seats: current.seats.map((index, seat) => seat === target ? active : index === active ? null : index),
  }))
  const covered = seated.filter((seat) => selection.alternates[seat].length).length
  const unseat = (seat: number) => update((current) => ({ ...current, seats: current.seats.map((index, i) => i === seat ? null : index) }))

  return (
    <main className="reviewer-page panel-builder">
      <header className="reviewer-heading">
        <div className="chat-heading-row">
          <h1>{title || "New panel"}</h1>
          <Button variant="outline" className="cancel-button" asChild><Link to={id ? `/panels/${id}` : "/history"}>Cancel</Link></Button>
          {step < 3 && <Button variant="outline" onClick={() => void save()} disabled={!canSave}>
            <FloppyDisk size={17} aria-hidden="true" />Save panel
          </Button>}
        </div>
        <nav className="panel-steps" aria-label="Panel steps">
          {STEPS.map((label, index) => (
            <button key={label} type="button" aria-current={step === index ? "step" : undefined} data-done={index < step}
              disabled={index > 0 && !ready} onClick={() => setStep(index)}>
              <span className="step-number">{index < step ? <Check size={12} weight="bold" aria-label="Done" /> : index + 1}</span>
              <span className="step-label">{label}</span>
            </button>
          ))}
        </nav>
        <dl className="panel-strip" aria-label="Current panel">
          <div><dt>Papers searched</dt><dd>{search?.results ? `${search.results.year_start} to ${search.results.year_end}` : `${years[0]} to ${years[1]}`}</dd></div>
          {search?.results && <div><dt>Matched papers</dt><dd>{search.results.counts.papers.toLocaleString()}</dd></div>}
          <div><dt>Shortlist</dt><dd>{selection.reviewers.length + selection.backups.length}</dd></div>
          <div><dt>Seats filled</dt><dd>{seated.length} of {selection.seats.length}</dd></div>
          {step < 3 ? <div><dt>Reviewers without a seat</dt><dd>{unseated.length}</dd></div> : <>
            <div><dt>Backups assigned</dt><dd>{assigned.size}</dd></div>
            <div><dt>Seats with backups</dt><dd>{covered} of {seated.length}</dd></div>
          </>}
        </dl>
      </header>

      {error && <p role="alert" className="search-error">{error}</p>}

      <div className="builder-body">

      {step === 0 && (
        <div className="reviewer-form panel-form">
          {searchId && changed && <p role="status" className="search-changed">Find candidates starts a new run{runTitle !== title.trim() && `, named ${runTitle}`}.
            {dirty ? " The current run has unsaved changes." : " Your saved panel stays as it is."}</p>}
          <div className="proposal-fields">
            <label><span>Panel name</span>
              <Input value={title} maxLength={120} placeholder="High redshift astronomy"
                onKeyDown={(event) => fillExampleOnTab(event, setTitle)} onChange={(event) => setTitle(event.target.value)} /></label>
            <div className="seats-field"><span>Seats</span>
              <SeatStepper count={selection.seats.length} onChange={resizeSeats} /></div>
          </div>
          <label><span>Description</span>
            <Textarea value={description} maxLength={2000}
              placeholder="Reviews proposals on the earliest galaxies, cosmic reionization and observations of the early universe."
              onKeyDown={(event) => fillExampleOnTab(event, setDescription)} onChange={(event) => setDescription(event.target.value)} /></label>
          <div className="year-fields">
            <div><span>Papers published from</span>
              <Select label="First year" value={String(years[0])} onValueChange={(value) => setYears([Number(value), years[1]])}
                options={YEARS.filter((year) => year <= years[1]).map((year) => ({ value: String(year), label: String(year) }))} /></div>
            <div><span>to</span>
              <Select label="Last year" value={String(years[1])} onValueChange={(value) => setYears([years[0], Number(value)])}
                options={YEARS.filter((year) => year >= years[0]).map((year) => ({ value: String(year), label: String(year) }))} /></div>
            <Button variant="link" disabled={years[0] === 2004 && years[1] === 2024} onClick={() => setYears([2004, 2024])}>All years</Button>
          </div>
          <PanelFields name={presetName} keywords={keywords} disabled={busy} onSavingChange={setBusy}
            onChange={(name, words) => setDraft({ name, keywords: words })} />
        </div>
      )}

      {step === 1 && (searchError ? <p role="alert" className="search-error">{searchError}</p>
        : !search || isRunning(search) ? <ReviewerProgress progress={search?.state === "PROGRESS" ? search : null} />
        : search.state === "FAILURE" ? <p role="alert" className="search-error">{search.message}</p>
        : <div className="shortlist-layout">
          <ResultTable results={search.results!} searchId={search.id} pick={pick}
            pickState={(index) => selection.reviewers.includes(index) ? "reviewers" : selection.backups.includes(index) ? "backups" : undefined}
            tools={<Button variant="outline" className="shortlist-toggle" aria-expanded={shortlistOpen} aria-controls="shortlist"
              onClick={() => setShortlistOpen(!shortlistOpen)}>
              <SidebarSimple size={17} aria-hidden="true" />{shortlistOpen ? "Hide shortlist" : "Show shortlist"}
              <span data-role="reviewers">{selection.reviewers.length}</span>
              <span data-role="backups">{selection.backups.length}</span>
            </Button>} />
          {shortlistOpen && <aside id="shortlist" className="panel-roster" aria-label="Shortlist">
            <h2>Shortlist
              {selection.reviewers.length + selection.backups.length > 0 && <Button variant="ghost" size="sm" className="shortlist-clear"
                onClick={() => window.confirm("Clear the shortlist? This also clears the seats and backup lists.")
                  && update((current) => emptySelection(current.seats.length))}>Clear</Button>}
            </h2>
            <div className="shortlist-body">
            {(["reviewers", "backups"] as const).map((key) => <div key={key} className="shortlist-group" data-role={key}>
              <h3>{key === "reviewers" ? "Reviewers" : "Backups"} <span>{selection[key].length}</span></h3>
              {selection[key].length ? selection[key].map((index) => (
                <Person key={index} author={authors[index]} onClick={() => setProfile(index)}>
                  <Hint label={`Remove from ${key}`}>
                    <Button variant="ghost" size="icon" className="remove-button" aria-label={`Remove ${authors[index].author}`}
                      onClick={() => toggle(key, index)}><X /></Button>
                  </Hint>
                </Person>
              )) : <p className="panel-hint">{key === "reviewers" ? "Mark people as reviewers in the table." : "Mark people as backups in the table."}</p>}
            </div>)}
            </div>
          </aside>}
        </div>)}

      {step === 2 && (
        <div className="panel-layout">
          <section className="panel-roster" aria-label="Reviewers">
            <h2>Reviewers</h2>
            {selection.reviewers.length ? selection.reviewers.map((index) => (
              <Person key={index} author={authors[index]} active={active === index} onClick={() => setActive(active === index ? null : index)}>
                {seatOf(index) >= 0 && <span className="person-tag">Seat {seatOf(index) + 1}</span>}
              </Person>
            )) : <p className="panel-hint">Mark people as reviewers in step 2.</p>}
            <Button variant="link" className="find-more" onClick={() => setStep(1)}><MagnifyingGlass size={15} aria-hidden="true" />Find more candidates</Button>
          </section>
          <SeatBoard title={title} authors={authors} seats={selection.seats} backups={selection.alternates} onSeat={chooseSeat} onClear={unseat} onResize={resizeSeats}
            activeSeat={active === null ? null : seatOf(active)} placing={active !== null && seatOf(active) < 0}
            hint={active === null ? "Choose a reviewer, then a seat"
              : seatOf(active) < 0 ? `Choose a seat for ${authors[active].author}`
              : `${authors[active].author} is in seat ${seatOf(active) + 1}`} />
          <section className="panel-detail" aria-label="Details">
            {active === null ? <PanelDetails authors={authors} selection={selection} search={search} />
              : <Profile author={authors[active]}>
                <div className="seat-select"><span>Seat</span>
                  <Select label={`Seat for ${authors[active].author}`} value={String(seatOf(active))} onValueChange={(value) => placeActive(Number(value))}
                    options={[{ value: "-1", label: "No seat" }, ...selection.seats.map((index, seat) => ({
                      value: String(seat), label: index === null ? `Seat ${seat + 1}, empty` : `Seat ${seat + 1}: ${authors[index].author}`,
                    }))]} />
                </div>
              </Profile>}
          </section>
        </div>
      )}

      {step === 3 && (
        <div className="backup-layout">
          <section className="panel-roster" aria-label="Seated reviewers">
            <h2>Seats</h2>
            {seated.length ? seated.map((seat) => (
              <Person key={seat} author={authors[selection.seats[seat]!]} active={seat === currentSeat} onClick={() => setBackupSeat(seat)}>
                <span className="person-tag"><b>{selection.alternates[seat].length}</b> {selection.alternates[seat].length === 1 ? "backup" : "backups"}</span>
              </Person>
            )) : <p className="panel-hint">Seat reviewers in step 3.</p>}
          </section>
          {currentSeat !== undefined && <section className="panel-roster" aria-label="Backups">
            <h2>Backups for <strong>{authors[selection.seats[currentSeat]!].author}</strong></h2>
            <div className="compare-card">
              <Person author={authors[selection.seats[currentSeat]!]} onClick={() => setProfile(selection.seats[currentSeat])}
                meta={<span className="person-meta"><span>Seat {currentSeat + 1}</span></span>} />
              <Metrics author={authors[selection.seats[currentSeat]!]} />
            </div>
            {!selection.alternates[currentSeat].length && <p className="panel-hint">Add people from the backup pool.</p>}
            {selection.alternates[currentSeat].map((index, order) => (
              <Person key={index} author={authors[index]} onClick={() => setProfile(index)}
                meta={<Compare author={authors[index]} seated={authors[selection.seats[currentSeat]!]} />}>
                <Hint label="Ask before the person above">
                  <Button variant="ghost" size="icon" className="move-button" aria-label="Move up" disabled={!order} onClick={(event) => {
                    setAlternates((list) => list.map((item, i) => i === order - 1 ? index : i === order ? list[order - 1] : item))
                    event.currentTarget.closest(".person")?.animate([{ backgroundColor: "#fbefc0" }, { backgroundColor: "transparent" }],
                      { duration: 1600, easing: "ease-in" })
                  }}><ArrowUp /></Button>
                </Hint>
                <Hint label="Remove from backups">
                  <Button variant="ghost" size="icon" className="remove-button" aria-label="Remove backup" onClick={() => setAlternates((list) =>
                    list.filter((item) => item !== index))}><X /></Button>
                </Hint>
              </Person>
            ))}
          </section>}
          {currentSeat !== undefined && <section className="panel-roster" aria-label="Backup pool">
            <h2>Backup pool</h2>
            <div className="pool-sort"><Select label="Sort the backup pool" value={poolSort} onValueChange={(value) => setPoolSort(value as keyof typeof SORTS)}
              options={Object.entries(SORTS).map(([value, label]) => ({ value, label }))} /></div>
            {pools.map(({ label, people }) => <div key={label} className="shortlist-group">
              <h3>{label} <span>{people.length}</span></h3>
              {people.length ? people.map((index) => (
                <Person key={index} author={authors[index]} onClick={() => setProfile(index)}
                  meta={<Compare author={authors[index]} seated={authors[selection.seats[currentSeat]!]} />}>
                  <Button variant="outline" size="sm" className="add-button" onClick={() => setAlternates((list) => [...list, index])}>
                    <Plus size={14} aria-hidden="true" />Add
                  </Button>
                </Person>
              )) : <p className="panel-hint">No one left in this group.</p>}
            </div>)}
          </section>}
        </div>
      )}

      </div>

      {step === 2 && <p className="footer-note">Reviewers you do not seat can still be backups in step 4.</p>}
      <footer className="builder-actions">
        <Button variant="outline" disabled={!step} onClick={() => setStep(step - 1)}><ArrowLeft size={17} aria-hidden="true" />Back</Button>
        {step === 3 ? <div className="builder-export"><ExportButtons title={title} authors={authors} selection={selection} /></div>
          : <span>Step {step + 1} of {STEPS.length}</span>}
        {step === 0 ? <Button disabled={busy} onClick={() => void findCandidates()}>
          {rerun ? <><MagnifyingGlass size={17} aria-hidden="true" />Find candidates</> : <>Next<ArrowRight size={17} aria-hidden="true" /></>}
        </Button>
          : step < 3 ? <Button disabled={!ready} onClick={() => setStep(step + 1)}>Next<ArrowRight size={17} aria-hidden="true" /></Button>
          : <Button disabled={!canSave} onClick={() => void save()}><FloppyDisk size={17} aria-hidden="true" />Save panel</Button>}
      </footer>
      <Confirm open={confirmRun} title="Start a new run?" onCancel={() => setConfirmRun(false)}
        actions={dirty ? <>
          <Button variant="outline" disabled={busy} onClick={() => void findCandidates(true)}>Start without saving</Button>
          <Button disabled={!canSave} onClick={async () => {
            if (await save(true)) void findCandidates(true, [...titles, title.trim()])
          }}>Save and start</Button>
        </> : <Button disabled={busy} onClick={() => void findCandidates(true)}>Start new run</Button>}>
        {dirty ? "The current run has unsaved changes. Save it to keep it, or start the new run without saving."
          : `The new run is named ${runTitle}. Your saved panel stays as it is.`}
      </Confirm>
      <Confirm open={blocker.state === "blocked"} title="Save this panel before you leave?" onCancel={() => blocker.reset?.()}
        actions={<>
          <Button variant="outline" onClick={() => blocker.proceed?.()}>Leave without saving</Button>
          <Button disabled={!canSave} onClick={async () => { if (await save(true)) blocker.proceed?.() }}>Save</Button>
        </>}>
        Your changes to this panel are not saved.
      </Confirm>
      <ProfileSheet author={profile === null ? undefined : authors[profile]} onClose={() => setProfile(null)}>
        {step === 1 && profile !== null && pick(profile)}
      </ProfileSheet>
    </main>
  )
}
