import {
  ChevronDown,
  Pause,
  Pencil,
  Play,
  Plus,
  Square,
  Trash2,
  Workflow,
} from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  accessOptions,
  dayNames,
  describeSchedule,
  formatMoment,
  isRunActive,
  memoryRisks,
  runStatusLabels,
} from "@/lib/automations";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { cn } from "@/lib/utils";
import type {
  Automation,
  AutomationAccess,
  AutomationInput,
  AutomationRun,
  AutomationRunTarget,
  AutomationSchedule,
  ChatSettings,
  Skill,
  WorkspaceContext,
} from "@/types";

const LOCAL_FOLDER = "local";
const NO_SKILL = "none";

function reportError(error: unknown) {
  toast.error(ipcErrorMessage(error));
}

export function AutomationsDialog({
  modelSettings,
  onOpenChange,
  onOpenRun,
  open,
  workspaceContext,
}: {
  modelSettings: ChatSettings;
  onOpenChange: (open: boolean) => void;
  onOpenRun: (target: AutomationRunTarget) => void;
  open: boolean;
  workspaceContext: WorkspaceContext;
}) {
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [editing, setEditing] = useState<Automation | "new" | null>(null);

  useEffect(() => {
    void window.glass.listAutomations().then(setAutomations, reportError);
    return window.glass.onAutomationsChanged(setAutomations);
  }, []);

  useEffect(() => {
    if (!open) {
      setEditing(null);
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-xl">
        {editing ? (
          <AutomationForm
            automation={editing === "new" ? null : editing}
            modelSettings={modelSettings}
            onDone={() => setEditing(null)}
            workspaceContext={workspaceContext}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Automations</DialogTitle>
              <DialogDescription>
                Run a prompt on a schedule, on this computer. Runs happen while
                Glass is open. A missed run starts once when you open it again.
              </DialogDescription>
            </DialogHeader>
            {automations.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <Workflow className="size-10 text-muted-foreground" strokeWidth={1.25} />
                <p className="max-w-sm text-sm text-muted-foreground">
                  No automations yet. For example, get a summary of what changed
                  in a project every weekday morning.
                </p>
                <Button onClick={() => setEditing("new")}>
                  <Plus /> New automation
                </Button>
              </div>
            ) : (
              <>
                <ul className="space-y-2">
                  {automations.map((automation) => (
                    <AutomationRow
                      automation={automation}
                      key={automation.id}
                      onEdit={() => setEditing(automation)}
                      onOpenRun={onOpenRun}
                    />
                  ))}
                </ul>
                <Button
                  className="justify-self-start"
                  onClick={() => setEditing("new")}
                  variant="outline"
                >
                  <Plus /> New automation
                </Button>
              </>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AutomationRow({
  automation,
  onEdit,
  onOpenRun,
}: {
  automation: Automation;
  onEdit: () => void;
  onOpenRun: (target: AutomationRunTarget) => void;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const lastRun = automation.runs[0];
  const active = isRunActive(lastRun);

  const act = (action: Promise<unknown>) => {
    action.catch(reportError);
  };

  return (
    <li className="rounded-xl border p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="truncate font-medium">{automation.name}</p>
            {!automation.enabled && <Badge variant="secondary">Paused</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {describeSchedule(automation.schedule)}
            {automation.nextRunAt !== null &&
              ` · Next run ${formatMoment(automation.nextRunAt)}`}
          </p>
        </div>
        <div className="flex shrink-0 gap-0.5">
          {active ? (
            <IconButton
              label={`Stop ${automation.name}`}
              onClick={() => act(window.glass.stopAutomation(automation.id))}
            >
              <Square />
            </IconButton>
          ) : (
            <IconButton
              label={`Run ${automation.name} now`}
              onClick={() => act(window.glass.runAutomation(automation.id))}
            >
              <Play />
            </IconButton>
          )}
          <IconButton label={`Edit ${automation.name}`} onClick={onEdit}>
            <Pencil />
          </IconButton>
          <IconButton
            label={`Delete ${automation.name}`}
            onClick={() => setConfirmingDelete(true)}
          >
            <Trash2 />
          </IconButton>
        </div>
      </div>

      {confirmingDelete && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-muted/50 p-2 pl-3">
          <p>Delete this automation? Its past chats stay.</p>
          <div className="flex shrink-0 gap-2">
            <Button
              onClick={() => setConfirmingDelete(false)}
              size="sm"
              variant="outline"
            >
              Cancel
            </Button>
            <Button
              onClick={() => act(window.glass.deleteAutomation(automation.id))}
              size="sm"
              variant="destructive"
            >
              Delete
            </Button>
          </div>
        </div>
      )}

      <div className="mt-2 flex items-center justify-between gap-3">
        {lastRun ? (
          <Button
            aria-expanded={historyOpen}
            className="-ml-2.5 text-muted-foreground"
            onClick={() => setHistoryOpen((current) => !current)}
            size="sm"
            variant="ghost"
          >
            {active && <Spinner />}
            {active
              ? runStatusLabels[lastRun.status]
              : `${runStatusLabels[lastRun.status]} ${formatMoment(lastRun.finishedAt ?? lastRun.queuedAt)}`}
            <ChevronDown
              className={cn("transition-transform", !historyOpen && "-rotate-90")}
            />
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">Not run yet</p>
        )}
        <Button
          onClick={() =>
            act(
              window.glass.setAutomationEnabled({
                id: automation.id,
                enabled: !automation.enabled,
              })
            )
          }
          size="sm"
          variant="ghost"
        >
          {automation.enabled ? <Pause /> : <Play />}
          {automation.enabled ? "Pause schedule" : "Resume schedule"}
        </Button>
      </div>

      {historyOpen && (
        <ul className="mt-2 divide-y border-t">
          {automation.runs.map((run) => (
            <RunRow
              key={run.id}
              onOpen={
                run.sessionID
                  ? () =>
                      onOpenRun({
                        sessionID: run.sessionID!,
                        workspacePath: automation.workspacePath,
                      })
                  : undefined
              }
              run={run}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function RunRow({ onOpen, run }: { onOpen?: () => void; run: AutomationRun }) {
  const detail = run.error ?? run.summary;
  const failed = run.status === "failed" || run.status === "timed-out";

  return (
    <li className="flex items-start justify-between gap-3 py-2 text-xs">
      <div className="min-w-0">
        <p className={cn("font-medium", failed && "text-destructive")}>
          {runStatusLabels[run.status]} · {formatMoment(run.startedAt ?? run.queuedAt)}
          {run.trigger === "manual" && " · Started by you"}
          {run.trigger === "catch-up" && " · Missed earlier"}
        </p>
        {detail && (
          <p className="mt-0.5 line-clamp-3 break-words text-muted-foreground">
            {detail}
          </p>
        )}
      </div>
      {onOpen && (
        <Button onClick={onOpen} size="xs" variant="outline">
          Open chat
        </Button>
      )}
    </li>
  );
}

function IconButton({
  children,
  label,
  onClick,
}: {
  children: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      aria-label={label}
      onClick={onClick}
      size="icon-sm"
      title={label}
      variant="ghost"
    >
      {children}
    </Button>
  );
}

function AutomationForm({
  automation,
  modelSettings,
  onDone,
  workspaceContext,
}: {
  automation: Automation | null;
  modelSettings: ChatSettings;
  onDone: () => void;
  workspaceContext: WorkspaceContext;
}) {
  const currentModel = {
    provider: modelSettings.provider,
    model: modelSettings.model,
    baseUrl: modelSettings.baseUrl,
  };
  const [values, setValues] = useState<AutomationInput>(() =>
    automation
      ? {
          id: automation.id,
          name: automation.name,
          prompt: automation.prompt,
          schedule: automation.schedule,
          access: automation.access,
          workspacePath: automation.workspacePath,
          skillPath: automation.skillPath,
          useMemory: automation.useMemory ?? false,
          model: automation.model,
        }
      : {
          name: "",
          prompt: "",
          schedule: { type: "weekly", days: [1, 2, 3, 4, 5], time: "09:00" },
          access: "read-only",
          workspacePath: workspaceContext.path || null,
          skillPath: null,
          useMemory: true,
          model: currentModel,
        }
  );
  const [saving, setSaving] = useState(false);
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [memoryEnabled, setMemoryEnabled] = useState(true);

  useEffect(() => {
    void window.glass.listSkills().then(setSkills, reportError);
    void window.glass
      .getMemory(null)
      .then((memory) => setMemoryEnabled(memory.enabled), reportError);
  }, []);

  // The list covers the open folder, whose own skills only work in that folder.
  const availableSkills = (skills ?? []).filter(
    (skill) =>
      !skill.error &&
      (skill.scope !== "workspace" || values.workspacePath === workspaceContext.path)
  );
  const skillIsListed = availableSkills.some((skill) => skill.path === values.skillPath);

  const update = (change: Partial<AutomationInput>) =>
    setValues((current) => ({ ...current, ...change }));

  const folders = new Map(
    workspaceContext.recentWorkspaces.map((workspace) => [workspace.path, workspace.name])
  );
  if (values.workspacePath && !folders.has(values.workspacePath)) {
    folders.set(
      values.workspacePath,
      values.workspacePath.split(/[\\/]/).at(-1) || values.workspacePath
    );
  }

  const usesCurrentModel =
    values.model.provider === currentModel.provider &&
    values.model.model === currentModel.model &&
    values.model.baseUrl === currentModel.baseUrl;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);

    try {
      await window.glass.saveAutomation(values);
      onDone();
    } catch (error) {
      reportError(error);
      setSaving(false);
    }
  };

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{automation ? "Edit automation" : "New automation"}</DialogTitle>
        <DialogDescription>
          Each run starts a new chat with this prompt.
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="automation-name">Name</Label>
          <Input
            autoFocus
            id="automation-name"
            onChange={(event) => update({ name: event.target.value })}
            placeholder="Morning project summary"
            required
            value={values.name}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="automation-skill">Skill (optional)</Label>
          <Select
            onValueChange={(value) => update({ skillPath: value === NO_SKILL ? null : value })}
            value={values.skillPath ?? NO_SKILL}
          >
            <SelectTrigger className="w-full" id="automation-skill">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_SKILL}>No skill</SelectItem>
              {availableSkills.map((skill) => (
                <SelectItem key={skill.path} title={skill.description} value={skill.path}>
                  {skill.name}
                </SelectItem>
              ))}
              {values.skillPath && !skillIsListed && (
                <SelectItem value={values.skillPath}>
                  {skills ? "Not available in this folder" : "Loading skills"}
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="automation-prompt">What should it do?</Label>
        <Textarea
          className="max-h-40 min-h-20"
          id="automation-prompt"
          onChange={(event) => update({ prompt: event.target.value })}
          placeholder="Summarize the notes added to this folder since yesterday and list anything that needs a reply."
          required
          value={values.prompt}
        />
      </div>

      <ScheduleFields
        onChange={(schedule) => update({ schedule })}
        schedule={values.schedule}
      />

      <div className="grid gap-2">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="automation-folder">Folder</Label>
            <Select
              onValueChange={(value) =>
                update({ workspacePath: value === LOCAL_FOLDER ? null : value })
              }
              value={values.workspacePath ?? LOCAL_FOLDER}
            >
              <SelectTrigger className="w-full" id="automation-folder">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={LOCAL_FOLDER}>Home folder</SelectItem>
                {[...folders].map(([folderPath, name]) => (
                  <SelectItem key={folderPath} title={folderPath} value={folderPath}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="automation-access">Allowed without asking</Label>
            <Select
              onValueChange={(access: AutomationAccess) => update({ access })}
              value={values.access}
            >
              <SelectTrigger className="w-full" id="automation-access">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(accessOptions).map(([access, option]) => (
                  <SelectItem key={access} value={access}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <p
          className={cn(
            "text-xs text-muted-foreground",
            values.access === "full-access" && "text-destructive"
          )}
        >
          {accessOptions[values.access].description}
        </p>
      </div>

      <div className="flex items-start justify-between gap-6">
        <div className="grid gap-2">
          <Label htmlFor="automation-memory">Use memory</Label>
          <p className="text-xs text-muted-foreground" id="automation-memory-description">
            {!memoryEnabled
              ? "Memory is off for all of Glass, so runs don't use it. You can turn it on in the Memory window."
              : values.useMemory
                ? `Each run is given what Glass remembers about you${values.workspacePath ? " and this folder" : ""}. ${memoryRisks[values.access]}`
                : `Runs aren't given what Glass remembers about you${values.workspacePath ? " or this folder" : ""}.`}
          </p>
        </div>
        <Switch
          aria-describedby="automation-memory-description"
          checked={memoryEnabled && Boolean(values.useMemory)}
          disabled={!memoryEnabled}
          id="automation-memory"
          onCheckedChange={(useMemory) => update({ useMemory })}
        />
      </div>

      <div className="flex min-h-7 items-center justify-between gap-3 text-xs text-muted-foreground">
        <p className="min-w-0 truncate">Model: {values.model.model}</p>
        {!usesCurrentModel && (
          <Button
            onClick={() => update({ model: currentModel })}
            size="sm"
            type="button"
            variant="outline"
          >
            Switch to {currentModel.model}
          </Button>
        )}
      </div>

      <DialogFooter>
        <Button onClick={onDone} type="button" variant="outline">
          Cancel
        </Button>
        <Button disabled={saving} type="submit">
          {automation ? "Save changes" : "Create automation"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ScheduleFields({
  onChange,
  schedule,
}: {
  onChange: (schedule: AutomationSchedule) => void;
  schedule: AutomationSchedule;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor="automation-schedule">When</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          onValueChange={(type) =>
            onChange(
              type === "interval"
                ? { type: "interval", hours: 1 }
                : { type: "weekly", days: [1, 2, 3, 4, 5], time: "09:00" }
            )
          }
          value={schedule.type}
        >
          <SelectTrigger className="w-40" id="automation-schedule">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="weekly">On set days</SelectItem>
            <SelectItem value="interval">Every few hours</SelectItem>
          </SelectContent>
        </Select>
        {schedule.type === "interval" ? (
          <>
            <Input
              aria-label="Hours between runs"
              className="w-20"
              max={24}
              min={1}
              onChange={(event) =>
                onChange({ type: "interval", hours: event.target.valueAsNumber })
              }
              required
              type="number"
              value={Number.isNaN(schedule.hours) ? "" : schedule.hours}
            />
            <span className="text-muted-foreground">
              {schedule.hours === 1 ? "hour apart" : "hours apart"}
            </span>
          </>
        ) : (
          <Input
            aria-label="Time"
            className="w-32"
            onChange={(event) => onChange({ ...schedule, time: event.target.value })}
            required
            type="time"
            value={schedule.time}
          />
        )}
      </div>
      {schedule.type === "weekly" && (
        <div aria-label="Days" className="flex flex-wrap gap-1" role="group">
          {dayNames.map((name, day) => {
            const selected = schedule.days.includes(day);

            return (
              <Button
                aria-pressed={selected}
                key={name}
                onClick={() =>
                  onChange({
                    ...schedule,
                    days: selected
                      ? schedule.days.filter((candidate) => candidate !== day)
                      : [...schedule.days, day].sort((a, b) => a - b),
                  })
                }
                size="sm"
                type="button"
                variant={selected ? "default" : "outline"}
              >
                {name}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}
