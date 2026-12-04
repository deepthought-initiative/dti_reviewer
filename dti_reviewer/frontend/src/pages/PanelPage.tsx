import { useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { PencilSimple, Plus, Trash, UsersThree } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { AuthorPapers } from "@/components/reviewers/AuthorPapers"
import { Person, SeatBoard, type Selection } from "@/components/PanelBoard"
import { useApi, useSearch } from "@/hooks/use-api"
import "../reviewer.css"

type Panel = { id: number; search_id: string; title: string; description: string; selection: Selection; updated_at: string }

export function PanelsPage() {
  const api = useApi()
  const [panels, setPanels] = useState<Panel[] | null>(null)
  const [error, setError] = useState("")
  useEffect(() => {
    api("api/panels").then((data) => setPanels(data.panels)).catch((error: Error) => setError(error.message))
  }, [api])

  return (
    <main className="reviewer-page">
      <header className="reviewer-heading">
        <div className="chat-heading-row">
          <h1>Panel Builder</h1>
          <Button asChild><Link to="/panels/new"><Plus size={17} aria-hidden="true" />New panel</Link></Button>
        </div>
        <p>Build a review panel: find candidates, seat reviewers, and line up backups.</p>
      </header>
      {error ? <p role="alert" className="search-error">{error}</p>
        : !panels ? <p role="status">Loading panels…</p>
        : !panels.length ? <div className="reviewer-empty">
          <UsersThree size={32} aria-hidden="true" />
          <h2>No panels yet</h2>
          <p>Choose New panel to start your first one.</p>
        </div>
        : <ul className="panel-list">{panels.map((panel) => (
          <li key={panel.id}><Link to={`/panels/${panel.id}`}>
            <strong>{panel.title}</strong>
            {panel.description && <span>{panel.description}</span>}
            <small>{panel.selection.seats.filter((index) => index !== null).length} of {panel.selection.seats.length} seats filled.
              Updated {new Date(panel.updated_at).toLocaleDateString()}.</small>
          </Link></li>
        ))}</ul>}
    </main>
  )
}

export default function PanelPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const api = useApi()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const [error, setError] = useState("")
  const { search, error: searchError } = useSearch(panel?.search_id)
  const authors = search?.results?.authors

  useEffect(() => {
    api(`api/panels/${id}`).then((data) => setPanel(data.panel)).catch((error: Error) => setError(error.message))
  }, [id, api])

  async function remove() {
    if (!panel || !window.confirm(`Delete "${panel.title}"? The search results stay in your chats.`)) return
    try {
      await api(`api/panels/${panel.id}`, "DELETE")
      navigate("/panels")
    } catch (error) {
      setError(error instanceof Error ? error.message : "Panel could not be deleted.")
    }
  }

  if (error || searchError) return <main className="reviewer-page"><p role="alert" className="search-error">{error || searchError}</p></main>
  if (!panel || !authors) return <main className="reviewer-page"><p role="status">Loading panel…</p></main>
  const { seats, alternates } = panel.selection
  const activeSeat = active === null ? null : seats.indexOf(active)

  return (
    <main className="reviewer-page">
      <header className="reviewer-heading">
        <div className="chat-heading-row">
          <h1>{panel.title}</h1>
          <Button variant="outline" onClick={() => void remove()}><Trash size={17} aria-hidden="true" />Delete</Button>
          <Button asChild><Link to={`/panels/${panel.id}/edit`}><PencilSimple size={17} aria-hidden="true" />Edit panel</Link></Button>
        </div>
        {panel.description && <p>{panel.description}</p>}
      </header>
      <div className="panel-layout">
        <section className="panel-roster" aria-label="Panel members">
          <h2>Panel</h2>
          {seats.map((index, seat) => index !== null && (
            <div key={seat}>
              <Person author={authors[index]} active={active === index} onClick={() => setActive(index)}>
                <span className="person-tag">Seat {seat + 1}</span>
              </Person>
              {alternates[seat].length > 0 && <ol className="backup-names" aria-label={`Backups for seat ${seat + 1}, in order`}>
                {alternates[seat].map((backup) => <li key={backup}>
                  <button type="button" onClick={() => setActive(backup)}>{authors[backup].author}</button>
                </li>)}
              </ol>}
            </div>
          ))}
        </section>
        <SeatBoard title={panel.title} authors={authors} seats={seats} activeSeat={activeSeat}
          onSeat={(seat) => setActive(seats[seat])} />
        <section className="panel-detail" aria-label="Details">
          {active === null ? <p className="panel-empty">Choose a person to see their matched papers.</p>
            : <AuthorPapers author={authors[active]} id="panel-person" />}
        </section>
      </div>
    </main>
  )
}
