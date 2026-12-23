import { Directory, File, Paths } from 'expo-file-system'

import type { TestimonyDb } from './testimony-types'

// Device files for testimony photos.
//
// The database stores only a photo's file name (such as "<media id>.jpg"), never the full path. The app's
// folder can change between releases, so a saved full path can point at nothing. The full path is built
// from the name each time it is needed, with photoFileUri.
//
// A file is only deleted once no testimony_media row names it, so a file another row still uses is kept.

const PHOTO_FOLDER = 'testimony-media'

// The name a photo's file is saved under, from its media id.
export function photoFileName(mediaId: string): string {
  return `${mediaId}.jpg`
}

// The file name at the end of a full path, for saving a prepared photo's path as its name.
export function fileNameOf(uri: string): string {
  return uri.slice(uri.lastIndexOf('/') + 1)
}

// The full path of a saved photo's file. Empty when the photo hasn't been downloaded yet.
export function photoFileUri(fileName: string): string {
  if (fileName === '') {
    return ''
  }

  return new File(new Directory(Paths.document, PHOTO_FOLDER), fileName).uri
}

// Every file name the testimony's photo rows name. Rows still waiting for a download have none yet.
export async function localPhotoFileNamesFor(
  db: TestimonyDb,
  testimonyId: string,
): Promise<string[]> {
  const rows = await db.getAllAsync<{ local_file_name: string }>(
    "SELECT local_file_name FROM testimony_media WHERE testimony_id = ? AND local_file_name <> ''",
    [testimonyId],
  )

  return rows.map(row => row.local_file_name)
}

// Deletes each file that no row names any more. Missing files are ignored, and a failed delete
// leaves a harmless file behind rather than failing the caller.
export async function deleteUnreferencedPhotoFiles(
  db: TestimonyDb,
  fileNames: string[],
): Promise<void> {
  const unique = [...new Set(fileNames)].filter(name => name !== '')

  for (const name of unique) {
    const referenced = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM testimony_media WHERE local_file_name = ? LIMIT 1',
      [name],
    )

    if (referenced === null) {
      deleteFileIfPresent(photoFileUri(name))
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
