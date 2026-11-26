import { expect, test } from "vitest"
import type { Row } from "@tanstack/react-table"
import { filterReviewer } from "./ReviewerFilters"
import type { Author } from "./reviewerColumns"

const row = (value: unknown) => ({ getValue: () => value }) as unknown as Row<Author>

test.each([
  [" MIT ", { operator: "contains", text: "mit" }, true],
  ["", { operator: "missing", text: "" }, true],
  [5, { min: "3", max: "" }, true],
  [2, { min: "3", max: "" }, false],
  ["Caltech", { values: new Set(["MIT"]), exclude: false }, false],
])("filterReviewer(%j, %j) is %s", (value, filter, expected) => {
  expect(filterReviewer(row(value), "column", filter as never, () => {})).toBe(expected)
})
