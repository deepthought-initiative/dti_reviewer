import { useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { PencilSimple, Trash } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { ExportButtons, PanelDetails, Person, Profile, SeatBoard, type Selection } from "@/components/PanelBoard"
import { isRunning, useApi, useSearch } from "@/hooks/use-api"
import { ReviewerProgress } from "@/components/reviewers/ReviewerProgress"
import "../reviewer.css"

export type Panel = { id: number; search_id: string; title: string; description: string; selection: Selection; updated_at: string }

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
    if (!panel || !window.confirm(`Delete "${panel.title}"? The search results stay in History.`)) return
    try {
      await api(`api/panels/${panel.id}`, "DELETE")
      navigate("/history")
    } catch (error) {
      setError(error instanceof Error ? error.message : "Panel could not be deleted.")
    }
  }

  if (error || searchError) return <main className="reviewer-page"><p role="alert" className="search-error">{error || searchError}</p></main>
  // A panel can be saved while its search still runs, so show the run's progress or failure until results arrive.
  if (search && isRunning(search)) return <main className="reviewer-page"><ReviewerProgress progress={search.state === "PROGRESS" ? search : null} /></main>
  if (search?.state === "FAILURE") return <main className="reviewer-page"><p role="alert" className="search-error">{search.message}</p></main>
  if (!panel || !authors) return <main className="reviewer-page"><p role="status">Loading panel…</p></main>
  const { seats, alternates } = panel.selection
  const activeSeat = active === null ? null : seats.indexOf(active)

  return (
    <main className="reviewer-page">
      <header className="reviewer-heading">
        <div className="chat-heading-row">
          <h1>{panel.title}</h1>
          <ExportButtons title={panel.title} authors={authors} selection={panel.selection} />
          <Button variant="outline" className="cancel-button" onClick={() => void remove()}><Trash size={17} aria-hidden="true" />Delete</Button>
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
        <SeatBoard title={panel.title} authors={authors} seats={seats} backups={alternates} activeSeat={activeSeat}
          onSeat={(seat) => setActive(seats[seat])} />
        <section className="panel-detail" aria-label="Details">
          {active === null ? <PanelDetails authors={authors} selection={panel.selection} search={search} />
            : <Profile author={authors[active]} />}
        </section>
      </div>
    </main>
  )
}
