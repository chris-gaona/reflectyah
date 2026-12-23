import { File } from 'expo-file-system'

import type { TestimonyDb } from './testimony-types'

// Device files for testimony photos. A file is only deleted once no testimony_media row points at it,
// so a file that another row still uses is never removed. Call these after the row has been removed.

// Every local file the testimony's photo rows point at. Rows still waiting for a download have no file yet.
export async function localPhotoUrisFor(
  db: TestimonyDb,
  testimonyId: string,
): Promise<string[]> {
  const rows = await db.getAllAsync<{ local_uri: string }>(
    "SELECT local_uri FROM testimony_media WHERE testimony_id = ? AND local_uri <> ''",
    [testimonyId],
  )

  return rows.map(row => row.local_uri)
}

// Deletes each file that no row references any more. Missing files are ignored, and a failed delete
// leaves a harmless file behind rather than failing the caller.
export async function deleteUnreferencedPhotoFiles(
  db: TestimonyDb,
  localUris: string[],
): Promise<void> {
  const unique = [...new Set(localUris)].filter(uri => uri !== '')

  for (const uri of unique) {
    const referenced = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM testimony_media WHERE local_uri = ? LIMIT 1',
      [uri],
    )

    if (referenced === null) {
      deleteFileIfPresent(uri)
    }
  }
}

function deleteFileIfPresent(uri: string): void {
  try {
    const file = new File(uri)

    if (file.exists) {
      file.delete()
    }
  } catch {
    // A leftover file in the document directory is harmless. Don't fail the sync or save over it.
  }
}
