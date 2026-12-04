import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"

export const defaultSearchOptions = {
  min_similarity: 0,
  max_papers: 10000,
  min_papers: 1,
  orcid: "any",
  affiliation_mode: "any",
  affiliation_text: "",
}
export type SearchOptionsValue = typeof defaultSearchOptions

export function searchOptionLabels(value: SearchOptionsValue) {
  const labels: { key: keyof SearchOptionsValue; text: string }[] = []
  if (value.min_similarity !== 0) labels.push({ key: "min_similarity", text: `Paper similarity ≥ ${value.min_similarity}` })
  if (value.max_papers !== 10000) labels.push({ key: "max_papers", text: `Up to ${value.max_papers.toLocaleString()} papers` })
  if (value.min_papers !== 1) labels.push({ key: "min_papers", text: `At least ${value.min_papers} papers per reviewer` })
  if (value.orcid !== "any") labels.push({ key: "orcid", text: `ORCID ${value.orcid}` })
  if (value.affiliation_mode !== "any") labels.push({ key: "affiliation_mode", text: `Affiliation ${value.affiliation_mode}${["contains", "excludes"].includes(value.affiliation_mode) ? ` “${value.affiliation_text}”` : ""}` })
  return labels
}

export default function SearchOptions({ value, onChange, disabled }: {
  value: SearchOptionsValue
  onChange: (value: SearchOptionsValue) => void
  disabled: boolean
}) {
  const update = (key: keyof SearchOptionsValue, next: string | number) => onChange({ ...value, [key]: next })
  const labels = searchOptionLabels(value)
  return <details className="search-options" onInvalid={event => { event.currentTarget.open = true }}>
    <summary>Search options <span>{labels.length ? `${labels.length} active` : "Default settings"}</span></summary>
    <fieldset disabled={disabled} className="search-options-body">
      <legend className="sr-only">Search options</legend>
      <div className="search-options-heading">
        <h2>Matching papers</h2>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ ...defaultSearchOptions })}>Reset options</Button>
      </div>
      <p>These limits determine which papers contribute to reviewer scores. Publication years above also apply.</p>
      <div className="proposal-fields">
        <label><span>Minimum paper similarity</span>
          <Input type="number" min={0} max={0.919} step={0.001} required value={Number.isNaN(value.min_similarity) ? "" : value.min_similarity}
            onChange={event => update("min_similarity", event.target.value === "" ? NaN : Number(event.target.value))} />
        </label>
        <label><span>Maximum matched papers</span>
          <Input type="number" min={1} max={10000} step={1} required value={Number.isNaN(value.max_papers) ? "" : value.max_papers}
            onChange={event => update("max_papers", event.target.value === "" ? NaN : Number(event.target.value))} />
        </label>
      </div>
      <p>Similarity measures vocabulary overlap. The existing search excludes scores of 0.92 and above.</p>
      <h2>Reviewers to return</h2>
      <p>All conditions must match. These filters preserve the scores and ranks calculated from matching papers.</p>
      <div className="proposal-fields">
        <label><span>Minimum matched papers per reviewer</span>
          <Input type="number" min={1} max={value.max_papers} step={1} required value={Number.isNaN(value.min_papers) ? "" : value.min_papers}
            onChange={event => update("min_papers", event.target.value === "" ? NaN : Number(event.target.value))} />
        </label>
        <div><label className="mb-2">ORCID</label>
          <Select label="ORCID filter" value={value.orcid} onValueChange={next => update("orcid", next)} options={[
            { value: "any", label: "Any" }, { value: "present", label: "Present" }, { value: "missing", label: "Missing" },
          ]} />
        </div>
        <div><label className="mb-2">Recorded affiliation</label>
          <Select label="Recorded affiliation filter" value={value.affiliation_mode} onValueChange={next => onChange({ ...value, affiliation_mode: next, affiliation_text: "" })} options={[
            { value: "any", label: "Any" }, { value: "contains", label: "Contains" }, { value: "excludes", label: "Excludes" },
            { value: "present", label: "Present" }, { value: "missing", label: "Missing" },
          ]} />
        </div>
        {["contains", "excludes"].includes(value.affiliation_mode) && <label><span>Affiliation text</span>
          <Input required maxLength={300} value={value.affiliation_text} placeholder="e.g. Arizona"
            onChange={event => update("affiliation_text", event.target.value)} />
        </label>}
      </div>
      <p>Matches the affiliation shown in results, ignoring case. This may not be current employment. “Excludes” also includes missing affiliations.</p>
      {labels.length > 0 && <div className="search-option-chips" aria-label="Active search options">
        {labels.map(({ key, text }) => <Button key={key} type="button" variant="outline" size="sm"
          aria-label={`Remove ${text}`} onClick={() => onChange({ ...value, [key]: defaultSearchOptions[key], ...(key === "affiliation_mode" ? { affiliation_text: "" } : {}) })}>
          {text} ×
        </Button>)}
      </div>}
    </fieldset>
  </details>
}
