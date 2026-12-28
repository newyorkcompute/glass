import {
  AlertTriangle,
  Copy,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { SkillEditor, type SkillDraft } from "@/components/skills/skill-editor";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ipcErrorMessage } from "@/lib/ipc-error";
import type { Skill, SkillScope } from "@/types";

const sections: Array<{ scope: SkillScope; title: string }> = [
  { scope: "personal", title: "Yours" },
  { scope: "workspace", title: "In this workspace" },
  { scope: "builtin", title: "Included with Glass" },
];

// A skill being written from a chat. It opens in the editor when it is ready.
export type ChatDraft = { draft: SkillDraft | null };

function freeName(name: string, skills: Skill[]) {
  const taken = new Set(skills.map((skill) => skill.name));
  let candidate = name;

  for (let count = 2; taken.has(candidate); count += 1) {
    candidate = `${name}-${count}`;
  }

  return candidate;
}

export function SkillsDialog({
  chatDraft,
  hasWorkspace,
  onChatDraftClose,
  onOpenChange,
  onUse,
  open,
  refresh,
  skills,
}: {
  chatDraft: ChatDraft | null;
  hasWorkspace: boolean;
  onChatDraftClose: () => void;
  onOpenChange: (open: boolean) => void;
  onUse: (skill: Skill) => void;
  open: boolean;
  refresh: () => Promise<void>;
  skills: Skill[];
}) {
  const [draft, setDraft] = useState<SkillDraft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [deletingPath, setDeletingPath] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (open) {
      setSearch("");
      setDeletingPath(null);
      void refresh();
    }
  }, [open, refresh]);

  const openEditor = (nextDraft: SkillDraft) => {
    setDirty(false);
    setConfirmingDiscard(false);
    setDraft(nextDraft);
  };

  useEffect(() => {
    if (chatDraft?.draft) {
      const { draft: written } = chatDraft;
      openEditor({ ...written, name: written.name && freeName(written.name, skills) });
      // Closing now would lose what the model wrote, so ask first.
      setDirty(true);
      onChatDraftClose();
    }
  }, [chatDraft, onChatDraftClose, skills]);

  const closeEditor = () => {
    setDirty(false);
    setConfirmingDiscard(false);
    setDraft(null);
  };

  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen && draft && dirty) {
      setConfirmingDiscard(true);
      return;
    }

    closeEditor();
    onChatDraftClose();
    onOpenChange(nextOpen);
  };

  const importSkill = async (kind: "folder" | "file") => {
    try {
      const skill = await window.glass.importSkill(kind);

      if (skill) {
        await refresh();
        toast.success(`Imported ${skill.name}`);
      }
    } catch (error) {
      toast.error(ipcErrorMessage(error));
    }
  };

  const deleteSkill = async (skill: Skill) => {
    try {
      await window.glass.deleteSkill(skill.path);
      toast.success(`Moved ${skill.name} to the trash`);
    } catch (error) {
      toast.error(ipcErrorMessage(error));
    }

    setDeletingPath(null);
    await refresh();
  };

  const query = search.trim().toLowerCase();
  const visibleSkills = skills.filter((skill) =>
    `${skill.name} ${skill.description}`.toLowerCase().includes(query)
  );

  return (
    <Dialog onOpenChange={changeOpen} open={open}>
      <DialogContent className="flex max-h-[82vh] flex-col gap-4 p-5 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {chatDraft
              ? "Save chat as a skill"
              : draft
                ? draft.path
                  ? `Edit ${draft.name}`
                  : "New skill"
                : "Skills"}
          </DialogTitle>
          <DialogDescription>
            {chatDraft
              ? "You can check and change everything before it is saved."
              : draft
              ? "Write the steps the way you would explain them to a new colleague."
              : "Saved ways of doing a task. Type / in a message to use one, or let the agent pick it when it fits."}
          </DialogDescription>
        </DialogHeader>

        {chatDraft ? (
          <div className="flex flex-col items-center gap-4 py-14" role="status">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Reading this chat and writing down the steps…
            </p>
            <Button onClick={() => changeOpen(false)} variant="outline">
              Cancel
            </Button>
          </div>
        ) : draft ? (
          <SkillEditor
            confirmingDiscard={confirmingDiscard}
            draft={draft}
            hasWorkspace={hasWorkspace}
            onCancel={() => (dirty ? setConfirmingDiscard(true) : closeEditor())}
            onDirtyChange={setDirty}
            onDiscard={closeEditor}
            onKeepEditing={() => setConfirmingDiscard(false)}
            onSaved={async (skill) => {
              closeEditor();
              await refresh();
              toast.success(`Saved ${skill.name}`);
            }}
          />
        ) : (
          <>
            <div className="flex items-center gap-2">
              <Input
                aria-label="Search skills"
                className="h-9 flex-1"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search skills"
                value={search}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button className="h-9" variant="outline">
                    <Upload className="size-4" />
                    Import
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onSelect={() => void importSkill("folder")}>
                    <Folder className="size-4" />
                    Skill folder
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void importSkill("file")}>
                    <FileText className="size-4" />
                    SKILL.md file
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                className="h-9"
                onClick={() =>
                  openEditor({
                    name: "",
                    description: "",
                    instructions: "",
                    scope: "personal",
                  })
                }
              >
                <Plus className="size-4" />
                New skill
              </Button>
            </div>

            <div className="-mx-2 min-h-0 flex-1 space-y-5 overflow-y-auto px-2">
              {sections.map(({ scope, title }) => {
                const sectionSkills = visibleSkills.filter(
                  (skill) => skill.scope === scope
                );

                if (sectionSkills.length === 0) {
                  return null;
                }

                return (
                  <section key={scope}>
                    <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">
                      {title}
                    </h3>
                    <div className="divide-y rounded-xl border">
                      {sectionSkills.map((skill) => (
                        <div className="flex items-center gap-3 p-3" key={skill.path}>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{skill.name}</p>
                            {skill.error ? (
                              <p className="mt-0.5 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="mt-px size-3.5 shrink-0" />
                                {skill.error}
                              </p>
                            ) : (
                              <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                                {skill.description}
                              </p>
                            )}
                          </div>
                          {deletingPath === skill.path ? (
                            <div className="flex shrink-0 items-center gap-2">
                              <Button
                                onClick={() => setDeletingPath(null)}
                                size="sm"
                                variant="outline"
                              >
                                Keep
                              </Button>
                              <Button
                                autoFocus
                                onClick={() => void deleteSkill(skill)}
                                size="sm"
                                variant="destructive"
                              >
                                Move to trash
                              </Button>
                            </div>
                          ) : (
                            <div className="flex shrink-0 items-center gap-1">
                              <Button onClick={() => onUse(skill)} size="sm" variant="outline">
                                Use
                              </Button>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    aria-label={`More for ${skill.name}`}
                                    size="icon-sm"
                                    variant="ghost"
                                  >
                                    <MoreHorizontal className="size-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-44">
                                  {skill.editable && (
                                    <DropdownMenuItem
                                      onSelect={() =>
                                        openEditor({ ...skill, scope: "personal" })
                                      }
                                    >
                                      <Pencil className="size-4" />
                                      Edit
                                    </DropdownMenuItem>
                                  )}
                                  <DropdownMenuItem
                                    onSelect={() =>
                                      openEditor({
                                        name: freeName(`my-${skill.name}`, skills),
                                        description: skill.description,
                                        instructions: skill.instructions,
                                        scope: "personal",
                                      })
                                    }
                                  >
                                    <Copy className="size-4" />
                                    Make a copy
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onSelect={() => void window.glass.showSkill(skill.path)}
                                  >
                                    <FolderOpen className="size-4" />
                                    Show file
                                  </DropdownMenuItem>
                                  {skill.editable && (
                                    <DropdownMenuItem
                                      onSelect={() => setDeletingPath(skill.path)}
                                      variant="destructive"
                                    >
                                      <Trash2 className="size-4" />
                                      Delete
                                    </DropdownMenuItem>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
              {visibleSkills.length === 0 && (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {query ? "No skills match your search." : "No skills yet."}
                </p>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
