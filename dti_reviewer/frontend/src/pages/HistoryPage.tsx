import { useEffect, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { Button } from "../components/ui/button"
import { useApi } from "@/hooks/use-api"
import type { Panel } from "./PanelPage"
import "../reviewer.css"

type Entry = { id: string; title: string; objective: string; created_at: string; state: string }
type History = { searches: Entry[]; next_cursor: string | null }
const labels: Record<string, string> = { PENDING: "Queued", PROGRESS: "Running", SUCCESS: "Completed", FAILURE: "Failed" }

export default function HistoryPage() {
  const [params] = useSearchParams()
  const before = params.get("before") || ""
  const navigate = useNavigate()
  const [history, setHistory] = useState<History | null>(null)
  const [panels, setPanels] = useState<Panel[] | null>(null)
  const api = useApi()
  const [error, setError] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    setHistory(null)
    setError("")
    async function load() {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}api/history${before ? `?before=${encodeURIComponent(before)}` : ""}`, { signal: controller.signal })
        if (response.status === 401) return navigate("/login", { replace: true })
        if (!response.ok) throw new Error("Could not load search history. Please refresh.")
        const data: History = await response.json()
        if (controller.signal.aborted) return
        setHistory(data)
        if (data.searches.some(search => ["PENDING", "PROGRESS"].includes(search.state))) timer = setTimeout(load, 5000)
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not load history.")
      }
    }
    void load()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [before, navigate])

  useEffect(() => {
    api("api/panels").then((data) => setPanels(data.panels)).catch((error: Error) => setError(error.message))
  }, [api])
  // A search saved in a panel is listed with its panel, not again on its own.
  const inPanels = new Set(panels?.map((panel) => panel.search_id))
  const searches = history?.searches.filter((search) => !inPanels.has(search.id)) ?? []

  return (
    <main className="reviewer-page">
      <header className="reviewer-heading"><h1>History</h1><p>Your panels and searches.</p></header>
      {error ? <p role="alert" className="search-error">{error}</p>
        : !history || !panels ? <p role="status">Loading history…</p>
        : !panels.length && !searches.length ? <p className="reviewer-empty">No panels or searches yet.</p>
        : <>
        {!before && panels.length > 0 && <section aria-label="Panels"><h2 className="history-section">Panels</h2>
          <ul className="panel-list">{panels.map((panel) => (
            <li key={panel.id}><Link to={`/panels/${panel.id}/edit`}>
              <strong>{panel.title}</strong>
              {panel.description && <span>{panel.description}</span>}
              <small>{panel.selection.seats.filter((index) => index !== null).length} of {panel.selection.seats.length} seats filled.
                Updated {new Date(panel.updated_at).toLocaleDateString()}.</small>
            </Link></li>
          ))}</ul></section>}
        {searches.length > 0 && <section aria-label="Searches"><h2 className="history-section">Searches</h2>
        <ul className="search-history">{searches.map(search => (
          <li key={search.id}><Link to={`/chat/${search.id}`}>
            <div><h2>{search.title}</h2><p>{search.objective}</p><time dateTime={search.created_at}>{new Date(search.created_at).toLocaleString()}</time></div>
            <span className="history-state" data-state={search.state}>{labels[search.state] || search.state}</span>
          </Link></li>
        ))}</ul></section>}
        </>}
      <div className="form-actions">
        <Button asChild><Link to="/panels/new">New panel</Link></Button>
        <Button asChild variant="outline"><Link to="/advanced-search">New search</Link></Button>
        {before && <Button asChild variant="outline"><Link to="/history">Latest searches</Link></Button>}
        {history?.next_cursor && <Button asChild variant="outline"><Link to={`/history?before=${encodeURIComponent(history.next_cursor)}`}>Older searches</Link></Button>}
      </div>
    </main>
  )
}
