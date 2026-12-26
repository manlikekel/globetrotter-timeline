import { Check, ChevronsUpDown } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { searchable } from "@/lib/places";

const MOST = 80;
export type PlaceOption = {
  /** Smaller text after the name, to tell namesakes apart. */
  hint?: string;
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
  const [search, setSearch] = useState("");
  // Countries can have thousands of cities, so match here and only draw the best few.
  const shown = useMemo(() => {
    const q = searchable(search.trim());
    if (!open) return [];
    if (!q) return options.slice(0, MOST);
    const ranked: PlaceOption[][] = [[], [], [], []];
    for (const o of options) {
      const name = searchable(o.name);
      const at = name === q ? 0 : name.startsWith(q) ? 1 : name.includes(` ${q}`) ? 2 : 3;
      if (at < 3 || name.includes(q)) ranked[at]!.push(o);
    }
    return ranked.flat().slice(0, MOST);
  }, [options, search, open]);
  const picked = options.find((o) => o.code === value);
  const choose = (code: string) => {
    onChange(code);
    setOpen(false);
    setSearch("");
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
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={`Search ${label.toLowerCase()}`}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            <CommandEmpty>No match</CommandEmpty>
            {clearLabel && value && !search && (
              <CommandItem
                value={clearLabel}
                onSelect={() => choose("")}
                className="text-muted-foreground"
              >
                {clearLabel}
              </CommandItem>
            )}
            {shown.map((o) => (
              <CommandItem key={o.code} value={o.code} onSelect={() => choose(o.code)}>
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
                <span className="flex-1 truncate">
                  {o.name}
                  {o.hint && <span className="ml-1.5 text-xs text-muted-foreground">{o.hint}</span>}
                </span>
                {o.code === value && <Check className="h-4 w-4 text-primary" />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
