import type { KeyboardEvent } from "react"
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Tab in an empty field fills in its placeholder as an example value.
export function fillExampleOnTab(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>, setValue: (value: string) => void) {
  if (event.key === "Tab" && !event.shiftKey && !event.altKey && !event.ctrlKey
    && !event.metaKey && !event.currentTarget.value) {
    setValue(event.currentTarget.placeholder)
  }
}
