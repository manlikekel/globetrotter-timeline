import { Check, ChevronsUpDown } from "lucide-react";
import { useState } from "react";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { searchable } from "@/lib/places";

export type PlaceOption = {
  code: string;
  name: string; /** Address of the flag picture. */
  flag?: string;
};

/** Dropdown with type-to-search. */
export function PlacePicker({
  label,
  placeholder,
  options,
  value,
  onChange,
  disabled,
  clearLabel,
}: {
  label: string;
  placeholder: string;
  options: PlaceOption[];
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  /** When set, adds a first row that clears the choice. */
  clearLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const picked = options.find((o) => o.code === value);
  const choose = (code: string) => {
    onChange(code);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={label}
          disabled={disabled}
          className="field flex items-center justify-between gap-2 text-left"
        >
          <span className={`truncate ${picked ? "" : "text-muted-foreground"}`}>
            {picked?.flag && (
              <img
                src={picked.flag}
                alt=""
                className="mr-2 inline-block h-3.5 w-auto rounded-[2px] align-[-2px]"
              />
            )}
            {picked?.name ?? placeholder}
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-64 p-0" align="start">
        <Command
          filter={(row, search) => {
            const name = searchable(row);
            const q = searchable(search.trim());
            return name.startsWith(q)
              ? 1
              : name.includes(` ${q}`)
                ? 0.7
                : name.includes(q)
                  ? 0.4
                  : 0;
          }}
        >
          <CommandInput placeholder={`Search ${label.toLowerCase()}`} />
          <CommandList>
            <CommandEmpty>No match</CommandEmpty>
            {clearLabel && value && (
              <CommandItem
                value={clearLabel}
                onSelect={() => choose("")}
                className="text-muted-foreground"
              >
                {clearLabel}
              </CommandItem>
            )}
            {options.map((o) => (
              <CommandItem
                key={o.code}
                value={`${o.name} ${o.code}`}
                onSelect={() => choose(o.code)}
              >
                {o.flag && (
                  <img
                    src={o.flag}
                    alt=""
                    loading="lazy"
                    width={20}
                    height={15}
                    className="rounded-[2px]"
                  />
                )}
                <span className="flex-1 truncate">{o.name}</span>
                {o.code === value && <Check className="h-4 w-4 text-primary" />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
