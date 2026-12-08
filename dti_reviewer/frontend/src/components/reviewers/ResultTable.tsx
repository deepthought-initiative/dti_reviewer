import * as ScrollArea from "@radix-ui/react-scroll-area"
import { Fragment, useMemo, useState, type ReactNode } from "react"
import { ArrowDown, ArrowUp, CaretLeft, CaretRight, MagnifyingGlass, Info, X } from "@phosphor-icons/react"
import {
  flexRender, getCoreRowModel, getFilteredRowModel, getPaginationRowModel,
  getSortedRowModel, getFacetedRowModel, getFacetedUniqueValues, useReactTable, type ColumnDef, type SortingState, type ColumnFiltersState, type VisibilityState,
} from "@tanstack/react-table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { reviewerColumns, type Author, type SearchResults } from "./reviewerColumns"
import { ColumnFilter, filterReviewer, pickLabels } from "./ReviewerFilters"
import { Select } from "@/components/ui/select"
import { ReviewerControls, ReviewerView } from "./ReviewerView"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

import { AuthorPapers } from "./AuthorPapers"

export type { SearchResults } from "./reviewerColumns"

export function ResultTable({ results, searchId, pick, pickState, tools }: {
  results: SearchResults
  searchId: string
  pick?: (index: number) => ReactNode
  pickState?: (index: number) => string | undefined
  tools?: ReactNode
}) {
  const [sorting, setSorting] = useState<SortingState>([{ id: "average_similarity", desc: true }])
  const [filter, setFilter] = useState("")
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({ top_k_similarity: false, combined_rank: false })
  const [k, setK] = useState(3)
  const authors = useMemo(() => results.authors.map((author) => {
    const topPapers = author.papers.slice(0, k)
    const total = topPapers.reduce((sum, paper) => sum + paper.similarity, 0)
    const average = topPapers.length ? total / topPapers.length : 0
    return { ...author, top_k_similarity: average }
  }), [results.authors, k])
  const columns = useMemo<ColumnDef<Author>[]>(() => [...(pick ? [{
    id: "pick", header: "Panel", size: 214, minSize: 214,
    accessorFn: (_, index) => pickState?.(index) ?? "none",
    enableColumnFilter: false, enableSorting: false, enableGlobalFilter: false,
    filterFn: (row, _, value: { role: string }) => (pickState?.(row.index) ?? "none") === value.role,
    cell: ({ row }) => pick(row.index),
  } satisfies ColumnDef<Author>] : []), ...reviewerColumns, {
    accessorKey: "top_k_similarity", header: `Top ${k} average`, size: 190, minSize: 180,
    enableGlobalFilter: false,
    cell: ({ getValue }) => <span className="total-score">{getValue<number>().toFixed(3)}</span>,
  }, {
    accessorKey: "combined_rank", header: "Combined rank", size: 190, minSize: 180,
    enableGlobalFilter: false,
    sortDescFirst: false,
    // Explicit secondary sorts take precedence over the default combined-rank tie order.
    sortingFn: (a, b) => a.original.combined_rank - b.original.combined_rank
      || (sorting.length > 1 ? 0 : b.original.average_similarity - a.original.average_similarity
        || a.original.orcid.localeCompare(b.original.orcid)
        || a.original.author.localeCompare(b.original.author)),
    cell: ({ row }) => <Tooltip>
      <TooltipTrigger asChild><span tabIndex={0} className="total-score">{row.original.combined_rank}</span></TooltipTrigger>
      <TooltipContent>Similarity rank {row.original.similarity_rank} + position rank {row.original.position_rank}</TooltipContent>
    </Tooltip>,
  }], [k, sorting.length, pick, pickState])
  const table = useReactTable({
    data: authors,
    columns,
    defaultColumn: { filterFn: filterReviewer },
    state: { sorting, globalFilter: filter, columnFilters, columnVisibility },
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onSortingChange: setSorting,
    onGlobalFilterChange: setFilter,
    globalFilterFn: "includesString",
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    getPaginationRowModel: getPaginationRowModel(),
    getRowCanExpand: () => true,
    columnResizeMode: "onChange",
    enableSortingRemoval: false,
    initialState: { pagination: { pageSize: 25 } },
  })
  const count = table.getFilteredRowModel().rows.length
  const { pageIndex, pageSize } = table.getState().pagination
  const first = count ? pageIndex * pageSize + 1 : 0
  const last = Math.min((pageIndex + 1) * pageSize, count)

  return (
    <div className="reviewer-results">
      {!pick && <div className="results-summary">
        <div><h2>Suggested reviewers</h2>
          <p>From {results.counts.papers.toLocaleString()} matched papers ({results.year_start} to {results.year_end}) <Tooltip>
            <TooltipTrigger asChild><button type="button" aria-label="About similarity"><Info aria-hidden="true" /></button></TooltipTrigger>
            <TooltipContent className="max-w-xs">Similarity measures shared vocabulary between your search text and a paper using TF-IDF cosine similarity, from 0 to 1. Higher scores mean closer text matches, not a probability of expertise. Top similarity is the highest paper score; average similarity is the mean of all matched papers. The search leaves out papers that score 0.92 or higher, because they may be copies or close variants. Every listed author of a paper counts. Authors without ORCIDs are grouped by name, ignoring case and extra spaces. Different people with the same name may be combined, while name variants may appear separately.</TooltipContent>
          </Tooltip></p></div>
        <details className="search-counts"><summary>Search breakdown</summary>
          <dl><div><dt>Author entries</dt><dd>{results.counts.author_rows.toLocaleString()}</dd></div>
            <div><dt>Entries with ORCID</dt><dd>{results.counts.with_orcid.toLocaleString()}</dd></div></dl>
        </details>
      </div>}
      <div className="results-toolbar">
        <div className="results-search">
        <div className="reviewer-filter">
          <MagnifyingGlass size={18} aria-hidden="true" />
          <Input aria-label="Filter reviewers" placeholder="Filter by name, affiliation or ORCID"
            value={filter} onChange={(event) => setFilter(event.target.value)} />
          {filter && <Button variant="ghost" size="icon" aria-label="Clear filter" onClick={() => setFilter("")}><X /></Button>}
        </div>
        {pick && <div className="pick-filter"><Select label="Show people" placeholder="Show everyone"
          value={(table.getColumn("pick")?.getFilterValue() as { role: string } | undefined)?.role ?? "all"}
          onValueChange={(role) => table.getColumn("pick")?.setFilterValue(role === "all" ? undefined : { role })}
          options={[{ value: "all", label: "Show everyone" },
            ...Object.entries(pickLabels).map(([value, label]) => ({ value, label: `Show ${label}` }))]} /></div>}
        </div>
        <div className="results-tools">
          <ReviewerControls table={table} searchId={searchId} k={k} onKChange={(value) => { setK(value); table.setPageIndex(0) }} />
          {tools}
        </div>
      </div>
      <ReviewerView table={table} clear={() => { setFilter(""); setColumnFilters([]) }} />
      <ScrollArea.Root className="reviewer-table-scroll" type="scroll" scrollHideDelay={800}>
        <ScrollArea.Viewport className="reviewer-table-viewport" role="region" aria-label="Reviewer results" tabIndex={0}>
        <Table className="reviewer-table" data-picking={Boolean(pick)} style={{ width: table.getTotalSize(), minWidth: "100%", tableLayout: "fixed" }}>
          <TableHeader>{table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>{group.headers.map((header) => {
              const sort = header.column.getIsSorted()
              const label = String(header.column.columnDef.header)
              return (
                <TableHead key={header.id} style={{ width: header.getSize() }}
                  aria-sort={sort === "asc" ? "ascending" : sort === "desc" ? "descending" : "none"}>
                  <div className="column-heading"><button className="column-sort" onClick={header.column.getToggleSortingHandler()}>
                    {flexRender(header.column.columnDef.header, header.getContext())}
                    {sort === "asc" ? <ArrowUp weight="bold" /> : sort === "desc" ? <ArrowDown weight="bold" /> : null}
                  </button>
                  {header.column.getCanFilter() && <ColumnFilter column={header.column} />}</div>
                  <div role="separator" aria-label={`Resize ${label} column`} aria-orientation="vertical"
                    aria-valuenow={header.getSize()} aria-valuemin={header.column.columnDef.minSize}
                    tabIndex={0} className="column-resizer" data-resizing={header.column.getIsResizing()}
                    onMouseDown={header.getResizeHandler()} onTouchStart={header.getResizeHandler()}
                    onDoubleClick={() => header.column.resetSize()}
                    onKeyDown={(event) => {
                      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                        event.preventDefault()
                        const change = event.key === "ArrowRight" ? 20 : -20
                        table.setColumnSizing((sizes) => ({ ...sizes, [header.column.id]: Math.max(header.column.columnDef.minSize ?? 75, header.getSize() + change) }))
                      }
                    }} />
                </TableHead>
              )
            })}</TableRow>
          ))}</TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <Fragment key={row.id}>
                <TableRow data-expanded={row.getIsExpanded()} data-pick={pickState?.(row.index)}>
                  {row.getVisibleCells().map((cell) => <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>)}
                </TableRow>
                {row.getIsExpanded() && <TableRow className="expanded-paper-row"><TableCell colSpan={table.getVisibleLeafColumns().length}>
                  <AuthorPapers author={row.original} id={`papers-${row.id}`} />
                </TableCell></TableRow>}
              </Fragment>
            ))}
            {count === 0 && <TableRow><TableCell colSpan={table.getVisibleLeafColumns().length}>
              <div className="empty-filter">No reviewers match these filters.<Button variant="link" onClick={() => {
                setFilter("")
                setColumnFilters([])
                table.setPageIndex(0)
              }}>Clear filters</Button></div>
            </TableCell></TableRow>}
          </TableBody>
        </Table>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar className="reviewer-scrollbar" orientation="vertical"><ScrollArea.Thumb className="reviewer-scrollbar-thumb" /></ScrollArea.Scrollbar>
        <ScrollArea.Scrollbar className="reviewer-scrollbar" orientation="horizontal"><ScrollArea.Thumb className="reviewer-scrollbar-thumb" /></ScrollArea.Scrollbar>
        <ScrollArea.Corner />
      </ScrollArea.Root>
      <div className="table-pagination">
        <span role="status">{first.toLocaleString()}–{last.toLocaleString()} of {count.toLocaleString()} reviewers</span>
        <div className="pagination-controls">
          <label>Rows <select aria-label="Rows per page" value={pageSize} onChange={(event) => table.setPageSize(Number(event.target.value))}>
            <option value={25}>25</option><option value={50}>50</option>
          </select></label>
          <Button variant="outline" size="icon" aria-label="Previous page" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}><CaretLeft /></Button>
          <span>{pageIndex + 1} / {Math.max(1, table.getPageCount())}</span>
          <Button variant="outline" size="icon" aria-label="Next page" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}><CaretRight /></Button>
        </div>
      </div>
    </div>
  )
}
