import {
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Globe,
  Presentation,
} from "lucide-react";

import type { FileKind } from "@/types";

const icons: Record<FileKind, typeof FileText> = {
  markdown: FileText,
  table: FileSpreadsheet,
  image: FileImage,
  pdf: FileText,
  html: Globe,
  audio: FileAudio,
  video: FileVideo,
  spreadsheet: FileSpreadsheet,
  document: FileText,
  slides: Presentation,
  text: FileCode,
};

export function FileIcon({ kind, className }: { kind: FileKind; className?: string }) {
  const Icon = icons[kind];
  return <Icon className={className} />;
}
