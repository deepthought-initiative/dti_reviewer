import { useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { ArrowLeft, ArrowRight, ArrowUp, Check, FloppyDisk, MagnifyingGlass, Plus, X } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import PanelFields from "@/components/PanelFields"
import { defaultSearchOptions } from "@/components/SearchOptions"
import { ResultTable } from "@/components/reviewers/ResultTable"
import { ReviewerProgress } from "@/components/reviewers/ReviewerProgress"
import { AuthorPapers } from "@/components/reviewers/AuthorPapers"
import { emptySelection, Hint, Person, prune, resize, SeatBoard, SeatStepper, type Selection } from "@/components/PanelBoard"
import { isRunning, useApi, useSearch } from "@/hooks/use-api"
import { fillExampleOnTab } from "@/lib/utils"
import "../reviewer.css"

const STEPS = ["Define the panel", "Choose candidates", "Seat the panel", "Assign backups"]

export default function PanelBuilderPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const api = useApi()
  const [step, setStep] = useState(0)
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [presetName, setPresetName] = useState("")
  const [keywords, setKeywords] = useState("")
  const [searchId, setSearchId] = useState<string | null>(null)
  const [selection, setSelection] = useState<Selection>(() => emptySelection(8))
  const [active, setActive] = useState<number | null>(null)
  const [backupSeat, setBackupSeat] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const { search, error: searchError } = useSearch(searchId)
  const authors = search?.results?.authors ?? []

  useEffect(() => {
    if (!id) return
    api(`api/panels/${id}`).then(({ panel }) => {
      setTitle(panel.title)
      setDescription(panel.description)
      setSearchId(panel.search_id)
      setSelection(panel.selection)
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

  async function findCandidates() {
    if (!title.trim()) return setError("Enter a panel name.")
    if (!keywords.trim()) return searchId ? setStep(1) : setError("Choose a research field or enter keywords.")
    if (selection.reviewers.length + selection.backups.length
      && !window.confirm("A new search clears the people you picked. Continue?")) return
    setBusy(true)
    setError("")
    try {
      const { vector_id } = await api("vectorize", "POST", { abstract: keywords })
      const { task_id } = await api("search", "POST", {
        vector_id, abstract: keywords, objective: presetName || title, title: `Panel builder: ${title}`,
        options: defaultSearchOptions, year_start: 2004, year_end: 2024,
      })
      setSearchId(task_id)
      setSelection((current) => emptySelection(current.seats.length))
      setPresetName("")
      setKeywords("")
      setStep(1)
    } catch (error) {
      setError(error instanceof Error ? error.message : "Search could not start.")
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    setBusy(true)
    setError("")
    try {
      const { panel } = await api(id ? `api/panels/${id}` : "api/panels", id ? "PUT" : "POST",
        { title, description, search_id: searchId, selection })
      navigate(`/panels/${panel.id}`)
    } catch (error) {
      setError(error instanceof Error ? error.message : "Panel could not be saved.")
      setBusy(false)
    }
  }

  function chooseSeat(seat: number) {
    const unseated = active !== null && !selection.seats.includes(active)
    if (unseated) update((current) => ({ ...current, seats: current.seats.map((index, i) => i === seat ? active : index) }))
    else setActive(selection.seats[seat])
  }

  const seatOf = (index: number) => selection.seats.indexOf(index)
  const assigned = new Set(selection.alternates.flat())
  const pool = [...selection.backups, ...selection.reviewers.filter((index) => seatOf(index) < 0)]
    .filter((index) => !assigned.has(index))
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
  const unseat = (seat: number) => update((current) => ({ ...current, seats: current.seats.map((index, i) => i === seat ? null : index) }))

  return (
    <main className="reviewer-page panel-builder">
      <header className="reviewer-heading">
        <div className="chat-heading-row">
          <h1>{title || "New panel"}</h1>
          <Button variant="outline" className="cancel-button" asChild><Link to={id ? `/panels/${id}` : "/panels"}>Cancel</Link></Button>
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
      </header>

      {error && <p role="alert" className="search-error">{error}</p>}

      <div className="builder-body">

      {step === 0 && (
        <div className="reviewer-form panel-form">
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
          {search && <p className="text-sm text-muted-foreground">Current search: {search.objective}. Choose a field below only to run a new search.</p>}
          <PanelFields name={presetName} keywords={keywords} disabled={busy} onSavingChange={setBusy}
            onChange={(name, words) => { setPresetName(name); setKeywords(words) }} />
        </div>
      )}

      {step === 1 && (searchError ? <p role="alert" className="search-error">{searchError}</p>
        : !search || isRunning(search) ? <ReviewerProgress progress={search?.state === "PROGRESS" ? search : null} />
        : search.state === "FAILURE" ? <p role="alert" className="search-error">{search.message}</p>
        : <>
          <div className="pick-summary">
            <span data-role="reviewers">{selection.reviewers.length} {selection.reviewers.length === 1 ? "reviewer" : "reviewers"}</span>
            <span data-role="backups">{selection.backups.length} {selection.backups.length === 1 ? "backup" : "backups"}</span>
          </div>
          <ResultTable results={search.results!} searchId={search.id} pick={pick}
            pickState={(index) => selection.reviewers.includes(index) ? "reviewers" : selection.backups.includes(index) ? "backups" : undefined} />
        </>)}

      {step === 2 && (
        <div className="panel-layout">
          <section className="panel-roster" aria-label="Reviewers">
            <h2>Reviewers</h2>
            {selection.reviewers.length ? selection.reviewers.map((index) => (
              <Person key={index} author={authors[index]} active={active === index} onClick={() => setActive(index)}>
                {seatOf(index) >= 0 && <span className="person-tag">Seat {seatOf(index) + 1}</span>}
              </Person>
            )) : <p className="panel-hint">Mark people as reviewers in step 2.</p>}
          </section>
          <SeatBoard title={title} authors={authors} seats={selection.seats} onSeat={chooseSeat} onClear={unseat} onResize={resizeSeats}
            activeSeat={active === null ? null : seatOf(active)} placing={active !== null && seatOf(active) < 0}
            hint={active === null ? "Choose a reviewer, then a seat"
              : seatOf(active) < 0 ? `Choose a seat for ${authors[active].author}`
              : `${authors[active].author} is in seat ${seatOf(active) + 1}`} />
          <section className="panel-detail" aria-label="Details">
            {active === null ? <p className="panel-empty">Choose a person to see their matched papers.</p>
              : <AuthorPapers author={authors[active]} id="panel-person" />}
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
            {!selection.alternates[currentSeat].length && <p className="panel-hint">Add people from the backup pool.</p>}
            {selection.alternates[currentSeat].map((index, order) => (
              <Person key={index} author={authors[index]}>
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
            {pool.length ? pool.map((index) => (
              <Person key={index} author={authors[index]}>
                <Button variant="outline" size="sm" className="add-button" onClick={() => setAlternates((list) => [...list, index])}>
                  <Plus size={14} aria-hidden="true" />Add
                </Button>
              </Person>
            )) : <p className="panel-hint">No one left in the backup pool. Mark more backups in step 2.</p>}
          </section>}
        </div>
      )}

      </div>

      <footer className="builder-actions">
        <Button variant="outline" disabled={!step} onClick={() => setStep(step - 1)}><ArrowLeft size={17} aria-hidden="true" />Back</Button>
        <span>Step {step + 1} of {STEPS.length}</span>
        {step === 0 ? <Button disabled={busy} onClick={() => void findCandidates()}>
          {keywords.trim() ? <><MagnifyingGlass size={17} aria-hidden="true" />Find candidates</> : <>Next<ArrowRight size={17} aria-hidden="true" /></>}
        </Button>
          : step < 3 ? <Button disabled={!ready} onClick={() => setStep(step + 1)}>Next<ArrowRight size={17} aria-hidden="true" /></Button>
          : <Button disabled={!canSave} onClick={() => void save()}><FloppyDisk size={17} aria-hidden="true" />Save panel</Button>}
      </footer>
    </main>
  )
}
