import * as React from "react"
import { Switch as SwitchPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "inline-flex h-5.5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-muted-foreground/60 p-0.5 transition-colors duration-150 ease-out data-checked:bg-primary disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-4.5 rounded-full bg-background shadow-sm transition-transform duration-150 ease-out data-checked:translate-x-3.5" />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
