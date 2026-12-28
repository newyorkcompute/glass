import { Loader2 } from "lucide-react";
import type { FormEvent } from "react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ipcErrorMessage } from "@/lib/ipc-error";
import type { NewSkill, Skill } from "@/types";

// A draft with a path edits that skill. One without a path makes a new skill.
export type SkillDraft = NewSkill & { path?: string };

function toSkillName(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, 64);
}

export function SkillEditor({
  confirmingDiscard,
  draft,
  hasWorkspace,
  onCancel,
  onDirtyChange,
  onDiscard,
  onKeepEditing,
  onSaved,
}: {
  confirmingDiscard: boolean;
  draft: SkillDraft;
  hasWorkspace: boolean;
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onDiscard: () => void;
  onKeepEditing: () => void;
  onSaved: (skill: Skill) => Promise<void>;
}) {
  const [fields, setFields] = useState(draft);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const change = (update: Partial<SkillDraft>) => {
    setFields((current) => ({ ...current, ...update }));
    setError(null);
    onDirtyChange(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);

    try {
      const { description, instructions, name, path, scope } = fields;
      const skill = path
        ? await window.glass.updateSkill({ path, description, instructions })
        : await window.glass.createSkill({
            name: name.replace(/-$/, ""),
            description,
            instructions,
            scope,
          });
      await onSaved(skill);
    } catch (saveError) {
      setError(ipcErrorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <form className="flex min-h-0 flex-1 flex-col gap-4" onSubmit={(event) => void save(event)}>
      <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-1">
        {!draft.path && (
          <div className="grid grid-cols-[1fr_13rem] gap-3">
            <div className="space-y-2">
              <Label htmlFor="skill-name">Name</Label>
              <Input
                autoFocus
                id="skill-name"
                onChange={(event) => change({ name: toSkillName(event.target.value) })}
                placeholder="weekly-update"
                value={fields.name}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="skill-scope">Available in</Label>
              <Select
                onValueChange={(value) => change({ scope: value as NewSkill["scope"] })}
                value={fields.scope}
              >
                <SelectTrigger className="w-full" id="skill-scope">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="personal">All my chats</SelectItem>
                  <SelectItem disabled={!hasWorkspace} value="workspace">
                    This workspace only
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="skill-description">When to use it</Label>
          <Textarea
            id="skill-description"
            maxLength={1024}
            onChange={(event) => change({ description: event.target.value })}
            placeholder="Write a weekly status update. Use when asked for a weekly update or status report."
            value={fields.description}
          />
          <p className="text-xs text-muted-foreground">
            The agent reads this to decide when the skill fits, so include words you would use.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="skill-instructions">Instructions</Label>
          <Textarea
            className="max-h-[36vh] min-h-48 font-mono text-[13px] leading-relaxed md:text-[13px]"
            id="skill-instructions"
            onChange={(event) => change({ instructions: event.target.value })}
            placeholder={"1. Read my notes from this week.\n2. Group them into done, in progress and blocked.\n3. Keep it under 200 words."}
            value={fields.instructions}
          />
        </div>
      </div>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {confirmingDiscard ? (
        // The keys stop React from turning "Keep editing" into the submit button
        // during its own click, which would save the skill.
        <div className="flex items-center justify-end gap-2" key="discard">
          <p className="mr-auto text-sm">Discard your changes?</p>
          <Button onClick={onKeepEditing} type="button" variant="outline">
            Keep editing
          </Button>
          <Button onClick={onDiscard} type="button" variant="destructive">
            Discard
          </Button>
        </div>
      ) : (
        <div className="flex justify-end gap-2" key="save">
          <Button onClick={onCancel} type="button" variant="outline">
            Cancel
          </Button>
          <Button disabled={saving} type="submit">
            {saving && <Loader2 className="size-4 animate-spin" />}
            Save skill
          </Button>
        </div>
      )}
    </form>
  );
}
