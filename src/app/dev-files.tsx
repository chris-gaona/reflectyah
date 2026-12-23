import { Image } from 'expo-image'
import { Directory, File, Paths } from 'expo-file-system'
import { Stack } from 'expo-router'
import { useMemo, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native'

import { SettingsRow } from '../components/settings-group'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Development-only browser for the app's sandbox. Read-only: it lists folders and shows text previews, and never deletes or writes.
const PREVIEW_LIMIT_BYTES = 100 * 1024

type Root = { label: string; uri: string }

function getRoots(): Root[] {
  return [
    { label: 'Documents', uri: Paths.document.uri },
    { label: 'Cache', uri: Paths.cache.uri },
  ]
}

// Either text or an image is previewed. Images are shown from their file URI, so they are not read into memory as text.
type Preview = { name: string; text?: string; imageUri?: string }

const IMAGE_FILE_PATTERN = /\.(jpe?g|png|gif|webp|heic)$/i

function formatBytes(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`
  }

  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unitIndex = 0

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  return `${value.toFixed(1)} ${units[unitIndex]}`
}

// Folders first, then files, each group sorted by name.
function sortEntries(items: (File | Directory)[]) {
  return [...items].sort((a, b) => {
    const aRank = a instanceof Directory ? 0 : 1
    const bRank = b instanceof Directory ? 0 : 1

    if (aRank !== bRank) {
      return aRank - bRank
    }

    return a.name.localeCompare(b.name)
  })
}

function FileBrowser() {
  const colors = useThemeColors()
  const roots = useMemo(() => getRoots(), [])
  const [rootIndex, setRootIndex] = useState(0)
  // Holding a new Directory object is what re-runs the listing below, so refresh just replaces it.
  const [current, setCurrent] = useState(() => new Directory(roots[0].uri))
  const [preview, setPreview] = useState<Preview | null>(null)

  const atRoot = current.uri === roots[rootIndex].uri

  const { entries, error } = useMemo(() => {
    try {
      if (!current.exists) {
        return { entries: [], error: 'This folder does not exist.' }
      }

      return { entries: sortEntries(current.list()), error: null }
    } catch (caught) {
      return {
        entries: [] as (File | Directory)[],
        error:
          caught instanceof Error
            ? caught.message
            : 'Could not read this folder.',
      }
    }
  }, [current])

  function selectRoot(index: number) {
    setRootIndex(index)
    setCurrent(new Directory(roots[index].uri))
    setPreview(null)
  }

  function openFolder(uri: string) {
    setCurrent(new Directory(uri))
    setPreview(null)
  }

  function goUp() {
    if (atRoot) {
      return
    }

    openFolder(current.parentDirectory.uri)
  }

  async function openFile(file: File) {
    if (IMAGE_FILE_PATTERN.test(file.name)) {
      setPreview({ name: file.name, imageUri: file.uri })
      return
    }

    if (file.size > PREVIEW_LIMIT_BYTES) {
      setPreview({
        name: file.name,
        text: `Too large to preview (${formatBytes(file.size)}). Previews are limited to ${formatBytes(PREVIEW_LIMIT_BYTES)}.`,
      })
      return
    }

    try {
      const text = await file.text()
      setPreview({ name: file.name, text: text || '(empty file)' })
    } catch {
      setPreview({ name: file.name, text: 'Could not read this file.' })
    }
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.chipRow}>
        {roots.map((root, index) => {
          const selected = index === rootIndex

          return (
            <Pressable
              key={root.label}
              accessibilityRole="button"
              accessibilityLabel={root.label}
              accessibilityState={{ selected }}
              onPress={() => selectRoot(index)}
              style={({ pressed }) => [
                styles.chip,
                {
                  borderColor: colors.border,
                  backgroundColor: selected ? colors.text : colors.surface,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: selected ? colors.surface : colors.text },
                ]}
              >
                {root.label}
              </Text>
            </Pressable>
          )
        })}
      </View>

      <Text
        selectable
        accessibilityRole="text"
        style={[styles.path, { color: colors.textMuted }]}
      >
        {current.uri}
      </Text>

      <SettingsRow
        title="Up one folder"
        icon="arrow-up-outline"
        onPress={goUp}
        disabled={atRoot}
        accessibilityHint="Goes to the parent folder"
      />
      <SettingsRow
        title="Refresh"
        icon="refresh-outline"
        onPress={() => setCurrent(new Directory(current.uri))}
        accessibilityHint="Reloads this folder"
      />

      {error !== null ? (
        <Text
          accessibilityRole="alert"
          style={[styles.message, { color: colors.dangerText }]}
        >
          {error}
        </Text>
      ) : null}

      {preview !== null ? (
        <View
          style={[
            styles.previewCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.previewName, { color: colors.text }]}>
            {preview.name}
          </Text>
          {preview.imageUri !== undefined ? (
            <Image
              source={{ uri: preview.imageUri }}
              contentFit="contain"
              accessibilityRole="image"
              accessibilityLabel={`Image ${preview.name}`}
              style={[
                styles.previewImage,
                { backgroundColor: colors.background },
              ]}
            />
          ) : (
            <Text
              selectable
              style={[styles.previewText, { color: colors.text }]}
            >
              {preview.text}
            </Text>
          )}
          <SettingsRow
            title="Close preview"
            icon="close-outline"
            onPress={() => setPreview(null)}
          />
        </View>
      ) : null}
    </View>
  )

  return (
    <>
      <Stack.Screen options={{ title: 'App files' }} />
      <FlatList
        data={entries}
        keyExtractor={item => item.uri}
        ListHeaderComponent={header}
        ListEmptyComponent={
          error === null ? (
            <Text style={[styles.message, { color: colors.textMuted }]}>
              This folder is empty.
            </Text>
          ) : undefined
        }
        renderItem={({ item }) =>
          item instanceof Directory ? (
            <SettingsRow
              title={item.name}
              icon="folder-outline"
              onPress={() => openFolder(item.uri)}
              accessibilityHint="Opens this folder"
            />
          ) : (
            <SettingsRow
              title={item.name}
              icon="document-outline"
              value={formatBytes(item.size)}
              onPress={() => openFile(item)}
              accessibilityHint="Shows the start of this file as text"
            />
          )
        }
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
      />
    </>
  )
}

// Rendered only in development builds. Production builds return nothing from this route.
export default function DevFilesScreen() {
  if (!__DEV__) {
    return null
  }

  return <FileBrowser />
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    gap: 4,
  },
  header: {
    gap: 8,
    paddingBottom: 8,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  chipText: {
    fontFamily: fontFamily.title,
    fontSize: 15,
    textAlign: 'center',
  },
  path: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 4,
  },
  message: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 20,
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  previewCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    overflow: 'hidden',
    marginTop: 8,
  },
  previewName: {
    fontFamily: fontFamily.title,
    fontSize: 15,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  previewImage: {
    width: '100%',
    height: 320,
  },
  previewText: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
})
