import type { AddedMedia, DocSaved } from './api'
import type { DraftFile } from './drafts'

// Uploads the added files and then saves; a failed upload saves nothing.
export async function saveWithFiles(
  upload: (name: string, blob: Blob) => Promise<AddedMedia>,
  files: DraftFile[],
  save: (media?: AddedMedia[]) => Promise<DocSaved>,
): Promise<DocSaved> {
  const media: AddedMedia[] = []

  // one at a time, so that a slow line holds one large file in the air
  for (const { name, blob } of files) {
    media.push(await upload(name, blob))
  }

  return save(media.length > 0 ? media : undefined)
}
