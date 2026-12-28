import {
  CalendarDays,
  ChevronLeft,
  ExternalLink,
  Folder,
  Loader2,
  Mail,
  MessageSquare,
  Plug,
  Plus,
  Trash2,
} from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { connectionStatusLabels } from "@/lib/connections";
import { ipcErrorMessage } from "@/lib/ipc-error";
import type { RunConnectionAction } from "@/lib/use-connections";
import { cn } from "@/lib/utils";
import type { Connection } from "@/types";

const categoryIcons: Record<Connection["category"], typeof Plug> = {
  email: Mail,
  calendar: CalendarDays,
  files: Folder,
  messaging: MessageSquare,
  other: Plug,
  custom: Plug,
};

/** "list", "custom" (the add form) or the id of one connection. */
export type ConnectionsView = string;

export function ConnectionsDialog({
  connections,
  onViewChange,
  run,
  view,
}: {
  connections: Connection[];
  onViewChange: (view: ConnectionsView | null) => void;
  run: RunConnectionAction;
  view: ConnectionsView | null;
}) {
  const selected = connections.find((connection) => connection.id === view);

  return (
    <Dialog onOpenChange={(open) => !open && onViewChange(null)} open={view !== null}>
      <DialogContent className="max-h-[min(40rem,85vh)] overflow-y-auto sm:max-w-xl">
        {selected ? (
          <ConnectionDetail
            connection={selected}
            key={selected.id}
            onBack={() => onViewChange("list")}
            run={run}
          />
        ) : view === "custom" ? (
          <CustomConnectionForm
            onAdded={() => onViewChange("list")}
            onBack={() => onViewChange("list")}
            run={run}
          />
        ) : (
          <ConnectionList connections={connections} onViewChange={onViewChange} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BackHeader({
  children,
  onBack,
  title,
}: {
  children: ReactNode;
  onBack: () => void;
  title: string;
}) {
  return (
    <DialogHeader>
      <div className="flex items-center gap-1">
        <Button
          aria-label="Back to all plugins"
          className="-ml-2"
          onClick={onBack}
          size="icon-sm"
          variant="ghost"
        >
          <ChevronLeft className="size-4" />
        </Button>
        <DialogTitle>{title}</DialogTitle>
      </div>
      <DialogDescription>{children}</DialogDescription>
    </DialogHeader>
  );
}

function StatusLabel({ connection }: { connection: Connection }) {
  if (!connection.added) return null;
  const busy = connection.status === "connecting" || connection.status === "signing-in";

  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground",
        connection.status === "failed" && "text-red-700 dark:text-red-400",
        connection.status === "needs-sign-in" && "text-amber-700 dark:text-amber-400"
      )}
    >
      {busy ? (
        <Loader2 className="size-3 animate-spin" />
      ) : (
        <span
          className={cn(
            "size-1.5 rounded-full bg-current",
            connection.status === "connected" && "bg-emerald-500"
          )}
        />
      )}
      {connectionStatusLabels[connection.status]}
    </span>
  );
}

function ConnectionList({
  connections,
  onViewChange,
}: {
  connections: Connection[];
  onViewChange: (view: ConnectionsView) => void;
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Plugins</DialogTitle>
        <DialogDescription>
          Let Glass use your email, calendar and other tools. Sign-ins are kept on this
          computer.
        </DialogDescription>
      </DialogHeader>
      <ul className="-mx-2 min-w-0">
        {connections.map((connection) => {
          const Icon = categoryIcons[connection.category];
          return (
            <li key={connection.id}>
              <button
                className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => onViewChange(connection.id)}
                type="button"
              >
                <Icon className="size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{connection.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {connection.description}
                  </span>
                </span>
                {connection.added ? (
                  <StatusLabel connection={connection} />
                ) : (
                  <span className="shrink-0 text-xs font-medium">Connect</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <Button className="justify-self-start" onClick={() => onViewChange("custom")} variant="outline">
        <Plus className="size-4" />
        Add another MCP server
      </Button>
    </>
  );
}

function ConnectionDetail({
  connection,
  onBack,
  run,
}: {
  connection: Connection;
  onBack: () => void;
  run: RunConnectionAction;
}) {
  const { app, id } = connection;
  const [editingApp, setEditingApp] = useState(false);
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const [busy, setBusy] = useState(false);
  const signingIn = connection.status === "signing-in";
  const working = busy || connection.status === "connecting";

  async function attempt(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      const message = ipcErrorMessage(error);
      // The person pressed Cancel, so they already know.
      if (message !== "Sign-in was cancelled.") toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  const signIn = () =>
    attempt(async () => {
      if (!connection.added) await run("addFromCatalog", { id });
      await run("signIn", { id });
    });

  if (app && (!app.ready || editingApp)) {
    return (
      <>
        <BackHeader
          onBack={app.ready ? () => setEditingApp(false) : onBack}
          title={`Set up ${app.name}`}
        >
          {app.name} only lets registered apps connect, so you create one for yourself
          once.
          {app.id === "google" && " Gmail, Calendar and Drive all share it."}
        </BackHeader>
        <AppForm
          app={app}
          onSaved={() => setEditingApp(false)}
          run={run}
        />
      </>
    );
  }

  return (
    <>
      <BackHeader onBack={onBack} title={connection.name}>
        {connection.description}
      </BackHeader>

      {connection.added && (
        <div className="space-y-2 rounded-lg border p-3">
          <StatusLabel connection={connection} />
          {connection.error && (
            <p className="text-sm break-words text-muted-foreground">{connection.error}</p>
          )}
          {signingIn && (
            <p className="text-sm text-muted-foreground">
              Finish signing in to {connection.name} in your browser.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {signingIn ? (
          <Button
            onClick={() => void run("cancelSignIn", { id })}
            variant="outline"
          >
            Cancel sign-in
          </Button>
        ) : (
          <>
            {(!connection.added ||
              (connection.canSignIn && connection.status !== "connected")) && (
              <Button disabled={working} onClick={() => void signIn()}>
                {connection.added ? "Sign in" : `Connect ${connection.name}`}
              </Button>
            )}
            {connection.added && connection.enabled && connection.status !== "needs-sign-in" && (
              <Button
                disabled={working}
                onClick={() =>
                  void attempt(async () => {
                    const next = await run("test", { id });
                    const tested = next.find((item) => item.id === id);
                    if (tested?.status === "connected") {
                      toast.success(`${tested.name} is working`);
                    }
                  })
                }
                variant="outline"
              >
                Test connection
              </Button>
            )}
            {connection.added && (
              <Button
                disabled={working}
                onClick={() =>
                  void attempt(() =>
                    run("setEnabled", { id, enabled: !connection.enabled })
                  )
                }
                variant="outline"
              >
                {connection.enabled ? "Turn off" : "Turn on"}
              </Button>
            )}
            {app && (
              <Button onClick={() => setEditingApp(true)} variant="ghost">
                Change {app.name} app
              </Button>
            )}
          </>
        )}
      </div>

      {connection.tools.length > 0 && <ToolList connection={connection} />}

      {connection.added && !signingIn && (
        <div className="flex items-center gap-2 border-t pt-3">
          {confirmingRemoval ? (
            <>
              <p className="flex-1 text-sm">
                Remove {connection.name} and its saved sign-in from this computer?
              </p>
              <Button onClick={() => setConfirmingRemoval(false)} variant="outline">
                Keep
              </Button>
              <Button
                onClick={() =>
                  void attempt(async () => {
                    if (connection.custom) onBack();
                    await run("remove", { id });
                    setConfirmingRemoval(false);
                  })
                }
                variant="destructive"
              >
                Remove
              </Button>
            </>
          ) : (
            <Button onClick={() => setConfirmingRemoval(true)} variant="ghost">
              <Trash2 className="size-4" />
              Remove
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function ToolList({ connection }: { connection: Connection }) {
  const groups = [
    { label: "Can use without asking", tools: connection.tools.filter((tool) => tool.readOnly) },
    { label: "Asks you first", tools: connection.tools.filter((tool) => !tool.readOnly) },
  ];

  return (
    <div className="space-y-3">
      {groups.map(
        ({ label, tools }) =>
          tools.length > 0 && (
            <div key={label}>
              <h3 className="mb-1 text-sm font-medium">{label}</h3>
              <p className="text-sm text-muted-foreground">
                {tools.map((tool) => tool.title.replace(/\.$/, "")).join(", ")}
              </p>
            </div>
          )
      )}
      <p className="text-xs text-muted-foreground">
        With Full access on, Glass never asks.
      </p>
    </div>
  );
}

function AppForm({
  app,
  onSaved,
  run,
}: {
  app: NonNullable<Connection["app"]>;
  onSaved: () => void;
  run: RunConnectionAction;
}) {
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await run("saveApp", { appId: app.id, clientId, clientSecret });
      onSaved();
    } catch (failure) {
      setError(ipcErrorMessage(failure));
    }
  }

  return (
    <form className="space-y-4" onSubmit={(event) => void submit(event)}>
      <ol className="list-decimal space-y-3 pl-5">
        {app.steps.map((step, index) => (
          <li key={step.label}>
            <p>{step.text}</p>
            <Button
              className="h-auto px-0"
              onClick={() =>
                void run("openSetupLink", { appId: app.id, step: index }).catch(
                  (failure) => setError(ipcErrorMessage(failure))
                )
              }
              type="button"
              variant="link"
            >
              {step.label}
              <ExternalLink className="size-3" />
            </Button>
          </li>
        ))}
      </ol>
      <div className="space-y-2">
        <Label htmlFor="connection-client-id">Client ID</Label>
        <Input
          autoComplete="off"
          id="connection-client-id"
          onChange={(event) => setClientId(event.target.value)}
          required
          value={clientId}
        />
      </div>
      {app.needsSecret && (
        <div className="space-y-2">
          <Label htmlFor="connection-client-secret">Client secret</Label>
          <Input
            autoComplete="off"
            id="connection-client-secret"
            onChange={(event) => setClientSecret(event.target.value)}
            required
            type="password"
            value={clientSecret}
          />
        </div>
      )}
      <FormError message={error} />
      <Button type="submit">Save and continue</Button>
    </form>
  );
}

function CustomConnectionForm({
  onAdded,
  onBack,
  run,
}: {
  onAdded: () => void;
  onBack: () => void;
  run: RunConnectionAction;
}) {
  const [type, setType] = useState<"url" | "command">("url");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [command, setCommand] = useState("");
  const [environment, setEnvironment] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => setError(""), [type]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await run(
        "addCustom",
        type === "url"
          ? { type, name, url, token }
          : { type, name, command, environment }
      );
      onAdded();
    } catch (failure) {
      setError(ipcErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <BackHeader onBack={onBack} title="Add an MCP server">
        Only add servers you trust. They receive whatever Glass sends them, and a server
        that runs on this computer can read your files.
      </BackHeader>
      <form className="space-y-4" onSubmit={(event) => void submit(event)}>
        <div aria-label="Where the server runs" className="flex gap-2" role="group">
          {(["url", "command"] as const).map((option) => (
            <Button
              aria-pressed={type === option}
              key={option}
              onClick={() => setType(option)}
              type="button"
              variant={type === option ? "secondary" : "ghost"}
            >
              {option === "url" ? "On the web" : "On this computer"}
            </Button>
          ))}
        </div>
        <div className="space-y-2">
          <Label htmlFor="connection-name">Name</Label>
          <Input
            id="connection-name"
            maxLength={40}
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
        </div>
        {type === "url" ? (
          <>
            <div className="space-y-2">
              <Label htmlFor="connection-url">Address</Label>
              <Input
                id="connection-url"
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://example.com/mcp"
                required
                value={url}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="connection-token">Access token (optional)</Label>
              <Input
                autoComplete="off"
                id="connection-token"
                onChange={(event) => setToken(event.target.value)}
                type="password"
                value={token}
              />
              <p className="text-xs text-muted-foreground">
                Leave this empty if the service asks you to sign in with a browser.
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-2">
              <Label htmlFor="connection-command">Command</Label>
              <Input
                className="font-mono"
                id="connection-command"
                onChange={(event) => setCommand(event.target.value)}
                placeholder="npx -y @modelcontextprotocol/server-memory"
                required
                value={command}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="connection-environment">
                Environment variables (optional)
              </Label>
              <Textarea
                className="font-mono"
                id="connection-environment"
                onChange={(event) => setEnvironment(event.target.value)}
                placeholder="NAME=value"
                value={environment}
              />
            </div>
          </>
        )}
        <FormError message={error} />
        <Button disabled={busy} type="submit">
          {busy && <Loader2 className="size-4 animate-spin" />}
          Add server
        </Button>
      </form>
    </>
  );
}

function FormError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p className="text-sm text-red-700 dark:text-red-400" role="alert">
      {message}
    </p>
  );
}
