import type { ModelOption } from "@/types";

/** The models to show for a search, with the chosen one always first in an empty search. */
export function visibleModels(
  options: ModelOption[],
  currentModel: string,
  search: string,
  limit = 60
): ModelOption[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);

  if (words.length > 0) {
    return options
      .filter((option) => {
        const text = `${option.label} ${option.value}`.toLowerCase();
        return words.every((word) => text.includes(word));
      })
      .slice(0, limit);
  }

  if (!currentModel) {
    return options.slice(0, limit);
  }

  const current = options.find((option) => option.value === currentModel) ?? {
    label: currentModel,
    value: currentModel,
  };

  return [current, ...options.filter((option) => option.value !== currentModel)].slice(0, limit);
}
