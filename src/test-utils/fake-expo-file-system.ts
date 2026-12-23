// Jest stand-in for the parts of expo-file-system the testimony code uses.
// Tests pull it in with jest.mock('expo-file-system', () => require(...)). It tracks which files exist and
// which were deleted, and builds paths the same way the real classes do: a directory's uri plus the file name.

export const fakeFiles = new Set<string>()
export const deletedFiles: string[] = []

export function resetFakeFiles(): void {
  fakeFiles.clear()
  deletedFiles.length = 0
}

export const Paths = {
  document: { uri: 'file:///docs' },
}

export class Directory {
  uri: string

  constructor(parent: { uri: string }, name: string) {
    this.uri = `${parent.uri}/${name}`
  }
}

export class File {
  uri: string

  constructor(parentOrUri: { uri: string } | string, name?: string) {
    this.uri =
      typeof parentOrUri === 'string'
        ? parentOrUri
        : `${parentOrUri.uri}/${name ?? ''}`
  }

  get exists(): boolean {
    return fakeFiles.has(this.uri)
  }

  delete(): void {
    fakeFiles.delete(this.uri)
    deletedFiles.push(this.uri)
  }
}
