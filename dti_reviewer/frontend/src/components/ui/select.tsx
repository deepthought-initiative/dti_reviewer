import * as SelectPrimitive from "@radix-ui/react-select"
import { CaretDown, CaretUp, Check } from "@phosphor-icons/react"

type Option = { value: string; label: string }
type Group = { label: string; options: Option[] }

const item = (option: Option) => <SelectPrimitive.Item className="reviewer-select-option" key={option.value} value={option.value}>
  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
  <SelectPrimitive.ItemIndicator><Check aria-hidden="true" /></SelectPrimitive.ItemIndicator>
</SelectPrimitive.Item>

export function Select({ label, value, onValueChange, options, placeholder, autoFocus }: {
  label: string
  value: string
  onValueChange: (value: string) => void
  options: (Option | Group)[]
  placeholder?: string
  autoFocus?: boolean
}) {
  return <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
    <SelectPrimitive.Trigger className="reviewer-select-trigger" aria-label={label} disabled={options.length === 0} autoFocus={autoFocus}>
      <SelectPrimitive.Value placeholder={placeholder} />
      <SelectPrimitive.Icon asChild><CaretDown aria-hidden="true" /></SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content className="reviewer-select-menu" position="popper" sideOffset={4} collisionPadding={16}>
        <SelectPrimitive.ScrollUpButton className="reviewer-select-scroll"><CaretUp /></SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport>
          {options.map((option) => "options" in option
            ? <SelectPrimitive.Group key={option.label} className="reviewer-select-group">
              <SelectPrimitive.Label className="reviewer-select-label">{option.label}</SelectPrimitive.Label>
              {option.options.map(item)}
            </SelectPrimitive.Group>
            : item(option))}
        </SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="reviewer-select-scroll"><CaretDown /></SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  </SelectPrimitive.Root>
}
