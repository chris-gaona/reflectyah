import type { TestimonyDb } from './testimony-types'

// Local (device) schema for testimonies. Bump TESTIMONY_SCHEMA_VERSION and add a new block
// to MIGRATIONS for every change. Never edit a block that has shipped.
//
// The tables don't use REFERENCES. expo-sqlite's native connections don't turn on foreign keys
// by default, so the repository deletes child rows itself, inside a transaction.

const MIGRATIONS: { version: number; sql: string }[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE testimonies (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        title TEXT,
        body TEXT NOT NULL,
        occurred_year INTEGER,
        occurred_month INTEGER,
        storage TEXT NOT NULL CHECK (storage IN ('synced', 'device_only')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        server_updated_at TEXT,
        server_remove_pending INTEGER NOT NULL DEFAULT 0,
        dirty INTEGER NOT NULL DEFAULT 1
      );

      CREATE INDEX testimonies_user_created_idx ON testimonies (user_id, created_at DESC);

      CREATE TABLE testimony_media (
        id TEXT PRIMARY KEY NOT NULL,
        testimony_id TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        local_uri TEXT NOT NULL,
        storage_path TEXT,
        width INTEGER,
        height INTEGER,
        dirty INTEGER NOT NULL DEFAULT 1
      );

      CREATE INDEX testimony_media_testimony_idx ON testimony_media (testimony_id, position);

      -- Server photo paths that were replaced or removed locally. Sync deletes them from storage, then removes the row.
      CREATE TABLE testimony_media_removals (
        storage_path TEXT PRIMARY KEY NOT NULL,
        removed_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    sql: `
      -- Set when the server no longer has a synced testimony and no tombstone explains why
      -- (the device was offline past the tombstone retention). The row is device-only until the user reviews it.
      ALTER TABLE testimonies ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0;

      -- Sync cursors, keyed by user: "<user id>:tombstone_seq" and "<user id>:last_sync_at".
      CREATE TABLE testimony_sync_state (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `,
  },
  {
    version: 3,
    sql: `
      -- Blurhash placeholder for a photo, shown while the image is downloaded or loads. Null when hashing failed.
      ALTER TABLE testimony_media ADD COLUMN blurhash TEXT;
    `,
  },
  {
    version: 4,
    sql: `
      -- Why sync could not finish this testimony's data, shown to the user. Null when nothing needs attention.
      -- 'photo_missing': the photo's file was gone from the device, so sync skipped the photo.
      ALTER TABLE testimonies ADD COLUMN sync_error TEXT;
    `,
  },
  {
    version: 5,
    sql: `
      -- Store the file name, not the full path. The app's folder can change between releases, which left
      -- saved full paths pointing at nothing. The full path is built from the name when it's needed.
      ALTER TABLE testimony_media RENAME COLUMN local_uri TO local_file_name;

      -- Keep only the text after the last '/'. An empty value (not downloaded yet) stays empty.
      UPDATE testimony_media
         SET local_file_name = substr(local_file_name, length(rtrim(local_file_name, replace(local_file_name, '/', ''))) + 1);
    `,
  },
  {
    version: 6,
    sql: `
      -- Sync runs in a row that failed to save this testimony or its photo. Kept across app restarts.
      -- At the limit, sync_error becomes 'push_failed'. A successful save resets it to 0.
      ALTER TABLE testimonies ADD COLUMN push_failures INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    version: 7,
    sql: `
      -- Unsaved text from the testimony form, kept so a crash or interruption doesn't lose it. Never synced.
      -- draft_key is 'new' for a new testimony, or the testimony id for an edit.
      -- base_updated_at is the testimony's updated_at when the edit started (null for new). A changed row drops the draft.
      CREATE TABLE testimony_drafts (
        user_id TEXT NOT NULL,
        draft_key TEXT NOT NULL,
        base_updated_at TEXT,
        title TEXT,
        body TEXT NOT NULL,
        occurred_year INTEGER,
        occurred_month INTEGER,
        storage TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, draft_key)
      );
    `,
  },
  {
    version: 8,
    sql: `
      -- Where the 16:9 list crop sits in the photo, from 0 (left or top edge) to 1 (right or bottom edge).
      -- 0.5 is centered, which is what every photo had before. Local only until the server stores it.
      ALTER TABLE testimony_media ADD COLUMN focus_x REAL NOT NULL DEFAULT 0.5;
      ALTER TABLE testimony_media ADD COLUMN focus_y REAL NOT NULL DEFAULT 0.5;
    `,
  },
  {
    version: 9,
    sql: `
      -- Set when the crop changed locally and the server doesn't have it yet. Sync sends the crop, then clears this.
      -- Separate from dirty, which means the photo file itself still needs uploading.
      ALTER TABLE testimony_media ADD COLUMN focus_dirty INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    version: 10,
    sql: `
      -- Search index for title and body (offline keyword search). A standalone FTS5 table, not external content:
      -- testimonies has a text primary key, so its rowid isn't stable, and external content would drift.
      -- 'porter' stems words ("prayers" finds "prayer"); remove_diacritics makes "cafe" find "café".
      CREATE VIRTUAL TABLE testimonies_fts USING fts5(
        id UNINDEXED,
        title,
        body,
        tokenize = 'porter unicode61 remove_diacritics 2'
      );

      -- Index every existing testimony, including soft-deleted ones. Search queries filter those out.
      INSERT INTO testimonies_fts (id, title, body)
        SELECT id, title, body FROM testimonies;

      CREATE TRIGGER testimonies_fts_insert AFTER INSERT ON testimonies BEGIN
        INSERT INTO testimonies_fts (id, title, body) VALUES (new.id, new.title, new.body);
      END;

      -- Only title and body are indexed, so changes to other columns (sync flags, deleted_at) skip the index.
      CREATE TRIGGER testimonies_fts_update AFTER UPDATE OF title, body ON testimonies BEGIN
        DELETE FROM testimonies_fts WHERE id = old.id;
        INSERT INTO testimonies_fts (id, title, body) VALUES (new.id, new.title, new.body);
      END;

      CREATE TRIGGER testimonies_fts_delete AFTER DELETE ON testimonies BEGIN
        DELETE FROM testimonies_fts WHERE id = old.id;
      END;

      -- Default list order: by happened date (newest first), undated rows last, then created date.
      CREATE INDEX testimonies_occurred_idx
        ON testimonies (user_id, occurred_year DESC, occurred_month DESC, created_at DESC);
    `,
  },
  {
    version: 11,
    sql: `
      -- Search matches prefixes of each word as the user types. With 'porter', "pray*" missed "Prayer" while "prayer*"
      -- matched it, so typing more letters could show more results. Rebuild the index with plain unicode61 instead,
      -- where a longer prefix always matches a subset. Trade-off: "lose" no longer finds "losing". Diacritics still fold.
      DROP TRIGGER testimonies_fts_insert;
      DROP TRIGGER testimonies_fts_update;
      DROP TRIGGER testimonies_fts_delete;
      DROP TABLE testimonies_fts;

      CREATE VIRTUAL TABLE testimonies_fts USING fts5(
        id UNINDEXED,
        title,
        body,
        tokenize = 'unicode61 remove_diacritics 2'
      );

      INSERT INTO testimonies_fts (id, title, body)
        SELECT id, title, body FROM testimonies;

      CREATE TRIGGER testimonies_fts_insert AFTER INSERT ON testimonies BEGIN
        INSERT INTO testimonies_fts (id, title, body) VALUES (new.id, new.title, new.body);
      END;

      CREATE TRIGGER testimonies_fts_update AFTER UPDATE OF title, body ON testimonies BEGIN
        DELETE FROM testimonies_fts WHERE id = old.id;
        INSERT INTO testimonies_fts (id, title, body) VALUES (new.id, new.title, new.body);
      END;

      CREATE TRIGGER testimonies_fts_delete AFTER DELETE ON testimonies BEGIN
        DELETE FROM testimonies_fts WHERE id = old.id;
      END;
    `,
  },
]

export const TESTIMONY_SCHEMA_VERSION =
  MIGRATIONS[MIGRATIONS.length - 1].version

// Runs every migration newer than the database's user_version, in order.
// `upTo` stops early. Tests use it to build an older database and check upgrades.
export async function migrateTestimonyDatabase(
  db: TestimonyDb,
  { upTo = TESTIMONY_SCHEMA_VERSION }: { upTo?: number } = {},
): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version',
    [],
  )
  const current = row?.user_version ?? 0

  for (const migration of MIGRATIONS) {
    if (migration.version <= current || migration.version > upTo) {
      continue
    }

    await db.withExclusiveTransactionAsync(async txn => {
      await txn.execAsync(migration.sql)
      // PRAGMA can't take bound parameters, but the version is a constant from this file.
      await txn.execAsync(`PRAGMA user_version = ${migration.version}`)
    })
  }
}
