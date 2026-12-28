import { Search } from "lucide-react";

/** A search box at the top of a menu. */
export function MenuSearch({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <div className="mb-1 flex items-center gap-2 rounded-lg bg-muted px-2.5 text-muted-foreground">
      <Search className="size-4 shrink-0" />
      <input
        aria-label={label}
        className="h-8 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        onChange={(event) => onChange(event.target.value)}
        // Menus use letter keys to jump to an item.
        onKeyDown={(event) => event.key !== "Escape" && event.stopPropagation()}
        placeholder={label}
        value={value}
      />
    </div>
  );
}
