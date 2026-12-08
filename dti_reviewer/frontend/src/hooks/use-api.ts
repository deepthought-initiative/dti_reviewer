import { useCallback, useEffect, useState } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import type { SearchResults } from "@/components/reviewers/ResultTable"
import type { SearchProgress } from "@/components/reviewers/ReviewerProgress"
import type { SearchOptionsValue } from "@/components/SearchOptions"
import type { Session } from "@/pages/LoginPage"

export type SavedSearch = SearchProgress & {
  id: string
  title: string
  objective: string
  abstract: string
  state: "PENDING" | "PROGRESS" | "SUCCESS" | "FAILURE"
  options?: SearchOptionsValue
  results?: SearchResults
  message?: string
}

export const isRunning = (search: SavedSearch | null) => search?.state === "PENDING" || search?.state === "PROGRESS"

/** Load a search, polling every 1.5 seconds until it finishes. */
export function useSearch(id: string | null | undefined) {
  const navigate = useNavigate()
  const [search, setSearch] = useState<SavedSearch | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    setSearch(null)
    setError("")
    if (!id) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}status/${id}`, { signal: controller.signal })
        if (response.status === 401) return navigate("/login", { replace: true })
        if (!response.ok) throw new Error(response.status === 404
          ? "Search not found." : "Could not load this search. Refresh to reconnect.")
        const data: SavedSearch = await response.json()
        if (controller.signal.aborted) return
        setSearch(data)
        if (isRunning(data)) timer = setTimeout(poll, 1500)
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not load search.")
      }
    }
    void poll()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [id, navigate])

  return { search, error }
}

/** Return a JSON request function that sends the CSRF token and sends a logged-out user to the login page. */
export function useApi() {
  const navigate = useNavigate()
  const { csrf_token } = useOutletContext<Session>()
  return useCallback(async (path: string, method = "GET", body?: unknown) => {
    const response = await fetch(`${import.meta.env.BASE_URL}${path}`, {
      method,
      headers: { "Content-Type": "application/json", "X-CSRFToken": csrf_token },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (response.status === 401) {
      navigate("/login", { replace: true })
      throw new Error("Log in again to continue.")
    }
    const data = response.headers.get("content-type")?.includes("application/json") ? await response.json() : null
    if (!response.ok) throw new Error(data?.message || `Request failed with HTTP ${response.status}.`)
    return data
  }, [navigate, csrf_token])
}
