import { Link, useParams } from "react-router-dom"
import { ClockCounterClockwise } from "@phosphor-icons/react"
import { ResultTable } from "../components/reviewers/ResultTable"
import { ReviewerProgress } from "../components/reviewers/ReviewerProgress"
import { Button } from "../components/ui/button"
import { searchOptionLabels } from "../components/SearchOptions"
import { isRunning, useSearch } from "@/hooks/use-api"
import "../reviewer.css"

export default function SearchPage() {
  const { id } = useParams()
  const { search, error } = useSearch(id)

  return (
    <main className="reviewer-page">
      <header className="reviewer-heading">
        <div className="chat-heading-row">
          <h1>{search?.title || "Your search"}</h1>
          <Button asChild variant="outline">
            <Link to="/history"><ClockCounterClockwise size={18} aria-hidden="true" />All history</Link>
          </Button>
        </div>
        {search && <p>{search.objective}</p>}
      </header>
      {search && <details className="saved-abstract"><summary>View search text</summary><p>{search.abstract}</p></details>}
      {search?.options && <div className="search-option-chips" aria-label="Saved search options">
        {searchOptionLabels(search.options).map(({ key, text }) => <span key={key}>{text}</span>)}
      </div>}
      {error ? <p role="alert" className="search-error">{error}</p>
        : !search ? <p role="status">Loading search…</p>
        : isRunning(search) ? <ReviewerProgress progress={search.state === "PROGRESS" ? search : null} />
        : search.state === "FAILURE" ? <p role="alert" className="search-error">{search.message}</p>
        : search.results && (search.results.authors.length
          ? <ResultTable results={search.results} searchId={search.id} />
          : <p className="reviewer-empty">No matching people found. Try a different search, year range, or search options.</p>)}
      <div className="form-actions"><Button asChild variant="outline"><Link to="/advanced-search">New search</Link></Button></div>
    </main>
  )
}
