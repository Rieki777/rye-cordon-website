import { Readable } from "node:stream";
import type { DriveClient, DriveFile } from "../../stations/01-capture/drive.ts";

export class FakeDrive implements DriveClient {
  readonly files: DriveFile[] = [];
  readonly contents = new Map<string, () => Readable>();
  readonly docs = new Map<string, string>();
  /** Set to make checkFolder fail, as an unshared folder would. */
  folderError: Error | null = null;

  add(file: Partial<DriveFile> & { id: string }, content: () => Readable = () => Readable.from([Buffer.from("video")])): DriveFile {
    const now = new Date().toISOString();
    const full: DriveFile = {
      name: `${file.id}.mp4`,
      mimeType: "video/mp4",
      size: 5,
      md5Checksum: `md5-${file.id}`,
      createdTime: now,
      modifiedTime: now,
      ...file,
    };
    this.files.push(full);
    this.contents.set(full.id, content);
    return full;
  }

  async checkFolder(_folderId: string): Promise<void> {
    if (this.folderError) throw this.folderError;
  }

  async listFolder(_folderId: string, createdAfter: Date): Promise<DriveFile[]> {
    return this.files.filter((f) => new Date(f.createdTime) > createdAfter);
  }

  async download(fileId: string): Promise<Readable> {
    const make = this.contents.get(fileId);
    if (!make) throw new Error(`FakeDrive: no file ${fileId}`);
    return make();
  }

  async exportText(fileId: string): Promise<string> {
    const text = this.docs.get(fileId);
    if (text === undefined) throw new Error(`FakeDrive: no doc ${fileId}`);
    return text;
  }
}
