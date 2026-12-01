/** The folder the desktop app saved the last export copy in (null: web and phone, which show no folder). */
let folder: string | null = null;

export function setExportFolder(file: string | null): void {
  folder = file === null ? null : file.replace(/[\\/][^\\/]*$/, '');
}

export function lastExportFolder(): string | null {
  return folder;
}
