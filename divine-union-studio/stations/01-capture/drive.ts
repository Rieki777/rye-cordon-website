// The Drive ear: poll the folder, hand new files to ingest().
import { auth, drive as driveApi, type drive_v3 } from "@googleapis/drive";
import { eq } from "drizzle-orm";
import type { Readable } from "node:stream";
import { driveSeen } from "../../shared/db/schema.ts";
import { errorText, type Alerter } from "../../shared/notify.ts";
import { ingest, type IngestDeps } from "./ingest.ts";

export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  md5Checksum: string | null;
  createdTime: string;
  modifiedTime: string;
};

export interface DriveClient {
  /** Throws, with a message Rye can act on, if the folder can't be read. */
  checkFolder(folderId: string): Promise<void>;
  listFolder(folderId: string, createdAfter: Date): Promise<DriveFile[]>;
  download(fileId: string): Promise<Readable>;
  exportText(fileId: string): Promise<string>;
}

export const GOOGLE_DOC = "application/vnd.google-apps.document";
const FOLDER = "application/vnd.google-apps.folder";
const LOOKBACK_MS = 7 * 24 * 3600 * 1000;
/** A Google Doc may still be mid-edit. It waits until it sits untouched this long. */
export const DOC_SETTLE_MS = 10 * 60_000;

export function driveKind(mime: string): "media" | "idea" | null {
  if (mime.startsWith("video/") || mime.startsWith("audio/")) return "media";
  if (mime.startsWith("text/") || mime === GOOGLE_DOC) return "idea";
  return null;
}

async function streamToString(stream: Readable): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

export type DrivePollDeps = IngestDeps & { drive: DriveClient; folderId: string; alerter: Pick<Alerter, "alert"> };

/** Returns true if the file became a new upload. */
async function take(deps: DrivePollDeps, f: DriveFile): Promise<boolean> {
  const kind = driveKind(f.mimeType);
  if (!kind) {
    await deps.messenger.send(`Skipped ${f.name} in the Drive folder: not video, audio, or text.`);
    return false;
  }
  const text =
    kind === "idea"
      ? f.mimeType === GOOGLE_DOC
        ? await deps.drive.exportText(f.id)
        : await streamToString(await deps.drive.download(f.id))
      : undefined;
  const res = await ingest(deps, {
    origin: "drive",
    originRef: f.id,
    contentHash: f.md5Checksum ? `md5:${f.md5Checksum}` : null,
    kind,
    filename: f.name,
    mime: kind === "idea" ? "text/plain" : f.mimeType,
    bytes: f.size ?? 0,
    note: null,
    text,
  });
  return res.created;
}

/** Returns how many new uploads it created. */
export async function pollDrive(deps: DrivePollDeps, now = new Date()): Promise<number> {
  const files = await deps.drive.listFolder(deps.folderId, new Date(now.getTime() - LOOKBACK_MS));
  let created = 0;
  for (const f of files) {
    const [seen] = await deps.db.select().from(driveSeen).where(eq(driveSeen.fileId, f.id));
    if (seen) continue;
    if (f.mimeType === GOOGLE_DOC && now.getTime() - Date.parse(f.modifiedTime) < DOC_SETTLE_MS) continue;
    try {
      if (await take(deps, f)) created++;
      await deps.db.insert(driveSeen).values({ fileId: f.id });
    } catch (err) {
      // Not marked seen, so the next poll tries it again. One bad file never blocks the rest.
      await deps.alerter.alert(
        `drive-file:${f.id}`,
        `Couldn't take ${f.name} from the Drive folder: ${errorText(err)}. Trying again at the next poll.`,
      );
    }
  }
  return created;
}

export class GoogleDriveClient implements DriveClient {
  private readonly api: drive_v3.Drive;
  private readonly account: string;

  constructor(api: drive_v3.Drive, account: string) {
    this.api = api;
    this.account = account;
  }

  /** GOOGLE_SERVICE_ACCOUNT_JSON is the service account key file, base64-encoded. */
  static fromServiceAccount(base64Json: string): GoogleDriveClient {
    const credentials = JSON.parse(Buffer.from(base64Json, "base64").toString("utf8"));
    const client = new auth.GoogleAuth({ credentials, scopes: ["https://www.googleapis.com/auth/drive.readonly"] });
    return new GoogleDriveClient(driveApi({ version: "v3", auth: client }), String(credentials.client_email));
  }

  async checkFolder(folderId: string): Promise<void> {
    let mimeType: string | null | undefined;
    try {
      ({ mimeType } = (await this.api.files.get({ fileId: folderId, fields: "id, mimeType", supportsAllDrives: true })).data);
    } catch (err) {
      // A folder that isn't shared with the service account reads as not found.
      throw new Error(`${errorText(err)} Share the folder with ${this.account} as Viewer.`);
    }
    if (mimeType !== FOLDER) throw new Error(`${folderId} is a ${mimeType}, not a folder. Check DIVINE_UNION_DRIVE_FOLDER_ID.`);
  }

  async listFolder(folderId: string, createdAfter: Date): Promise<DriveFile[]> {
    const out: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const res = await this.api.files.list({
        q: `'${folderId}' in parents and trashed = false and createdTime > '${createdAfter.toISOString()}'`,
        fields: "nextPageToken, files(id, name, mimeType, size, md5Checksum, createdTime, modifiedTime)",
        orderBy: "createdTime",
        pageSize: 200,
        pageToken,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });
      for (const f of res.data.files ?? []) {
        if (!f.id) continue;
        out.push({
          id: f.id,
          name: f.name ?? f.id,
          mimeType: f.mimeType ?? "",
          size: f.size ? Number(f.size) : null,
          md5Checksum: f.md5Checksum ?? null,
          createdTime: f.createdTime ?? "",
          modifiedTime: f.modifiedTime ?? f.createdTime ?? "",
        });
      }
      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);
    return out;
  }

  async download(fileId: string): Promise<Readable> {
    const res = await this.api.files.get({ fileId, alt: "media", supportsAllDrives: true }, { responseType: "stream" });
    return res.data as unknown as Readable;
  }

  async exportText(fileId: string): Promise<string> {
    const res = await this.api.files.export({ fileId, mimeType: "text/plain" }, { responseType: "text" });
    return String(res.data);
  }
}
