import { FontAwesome6 } from '@expo/vector-icons'
import * as Sentry from '@sentry/react-native'
import { FlashList, type FlashListRef } from '@shopify/flash-list'
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native'
import { KeyboardToolbar } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAppToast } from '../../components/app-toast-provider'
import { tabBarHeight } from '../../theme/tab-bar'
import { AuthButton } from '../../components/auth-form'
import { AvatarImage } from '../../components/avatar-image'
import { AnniversaryCard } from '../../components/anniversary-card'
import { Callout } from '../../components/callout'
import {
  TestimonyListFilters,
  type TestimonyYearFilter,
} from '../../components/testimony-list-filters'
import { TestimonyCard } from '../../components/testimony-card'
import { TestimonyScrubber } from '../../components/testimony-scrubber'
import { WebSiteFooter } from '../../components/web-site-footer'
import { useAuth } from '../../hooks/use-auth'
import { useAvatar } from '../../hooks/use-avatar'
import { useReduceMotion } from '../../hooks/use-reduce-motion'
import { useTestimonyDb } from '../../hooks/use-testimony-db'
import {
  subscribeToTestimonySync,
  syncTestimoniesNow,
} from '../../hooks/use-testimony-sync'
import {
  dismissAnniversaryCard,
  findAnniversaryMatches,
  isAnniversaryCardDismissed,
} from '../../lib/anniversary-prompts'
import {
  enableAnniversaryNotifications,
  getAnniversaryNotificationsEnabled,
  syncAnniversaryNotifications,
} from '../../lib/anniversary-notifications'
import { createLatestOnly } from '../../lib/latest-only'
import { listRemoteTestimonies } from '../../lib/testimony-remote-read'
import { takeNewTestimonySaved } from '../../lib/testimony-saved-signal'
import {
  buildTestimonyListLayout,
  groupTestimoniesIntoSections,
  NO_DATE_TITLE,
  rowSectionIndices,
  sectionHeaderIndexFor,
  topSectionIndex,
  type TestimonyListRow,
} from '../../lib/testimony-sections'
import {
  countTestimoniesByDate,
  listTestimonies,
  searchHighlights,
  type TestimonyDateCount,
  type TestimonyHighlights,
} from '../../lib/testimony-repository'
import type { Testimony } from '../../lib/testimony-types'
import { fontFamily } from '../../theme/typography'
import { useThemeColors } from '../../theme/use-theme-colors'

export default function TestimoniesScreen() {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const { isReady, user, isAnonymous } = useAuth()
  // Only signed-in accounts have a photo. Anonymous and signed-out users get the default icon.
  const avatar = useAvatar(isReady && !isAnonymous ? (user?.id ?? null) : null)

  // Testimonies need a real account. Signed-out and anonymous visitors, including anyone who opens this URL directly, go to the search page.
  // Replace rather than push, so Back doesn't return to this screen.
  useEffect(() => {
    if (isReady && (user === null || isAnonymous)) {
      router.replace('/')
    }
  }, [isReady, user, isAnonymous])

  let body
  if (!isReady) {
    body = (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    )
  } else if (user !== null && !isAnonymous) {
    // Signed-out users never reach this screen. The tab press opens the sign-in sheet instead (see the tab layout).
    // Web has no local database, so it reads the server copies and can't add or edit.
    body =
      Platform.OS === 'web' ? (
        <WebTestimonyList userId={user.id} />
      ) : (
        <TestimonyList userId={user.id} />
      )
  }

  // Only the device list can add testimonies. Web and signed-out users get no add button.
  const canAdd =
    isReady && user !== null && !isAnonymous && Platform.OS !== 'web'

  // The header shows in every state, so the account button is always one tap away, as on the search screen.
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      {/* Native only. On web, the site header already has the account button, so this bar would show twice. */}
      {Platform.OS === 'web' ? null : (
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.text }]}
          >
            Testimonies
          </Text>
          <View style={styles.headerActions}>
            {canAdd ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="New testimony"
                accessibilityHint="Opens a form to write a testimony"
                onPress={() => router.push('/testimony-form')}
                style={({ pressed }) => [
                  styles.headerButton,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <FontAwesome6
                  name="plus"
                  size={22}
                  color={colors.text}
                  importantForAccessibility="no"
                  accessibilityElementsHidden
                />
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                avatar.url !== null
                  ? 'Account, profile photo'
                  : 'Account and sign in'
              }
              onPress={() => router.push('/account')}
              style={({ pressed }) => [
                styles.accountButton,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <AvatarImage
                avatar={avatar}
                onError={avatar.refresh}
                size={32}
                color={colors.text}
              />
            </Pressable>
          </View>
        </View>
      )}
      {body}
    </View>
  )
}

// Web list: view-only. It reads the server copies, so "Only on this device" testimonies never appear.
// There is no add button, since web can't create testimonies.
// Two cards side by side from this window width. Narrower windows keep one column.
const WEB_GRID_MIN_WIDTH = 900
// Widest the web list gets. Matches the site header, so the grid lines up with the nav.
const WEB_LIST_MAX_WIDTH = 1040

function WebTestimonyList({ userId }: { userId: string }) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const columns = width >= WEB_GRID_MIN_WIDTH ? 2 : 1
  const [testimonies, setTestimonies] = useState<Testimony[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      const rows = await listRemoteTestimonies(userId)
      setTestimonies(rows)
      setLoadFailed(false)
    } catch (error: unknown) {
      Sentry.captureException(error, {
        tags: { feature: 'testimony-list-web' },
      })
      setLoadFailed(true)
    }
  }, [userId])

  // Reloads when the tab comes back into focus, like the device list.
  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load]),
  )

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }, [load])

  const notice = (
    <Callout
      style={styles.notice}
      text="Only testimonies saved to your account are shown here. To add or edit one, use the ReflectYah app on your phone."
    />
  )

  let content
  if (loadFailed) {
    content = (
      <View style={styles.centered}>
        <Text
          accessibilityRole="alert"
          style={[styles.message, { color: colors.textMuted }]}
        >
          {"We couldn't load your testimonies. Try again."}
        </Text>
        <View style={styles.action}>
          <AuthButton
            label="Try again"
            variant="secondary"
            onPress={() => {
              void load()
            }}
          />
        </View>
      </View>
    )
  } else if (testimonies === null) {
    content = (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    )
  } else if (testimonies.length === 0) {
    content = (
      <View style={styles.centered}>
        <Text style={[styles.message, { color: colors.textMuted }]}>
          No testimonies saved to your account yet.
        </Text>
      </View>
    )
  } else {
    content = (
      <FlashList
        key={`web-columns-${columns}`}
        data={testimonies}
        numColumns={columns}
        ListFooterComponent={<WebSiteFooter variant="compact" />}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <View style={styles.gridCell}>
            <TestimonyCard
              compact={columns > 1}
              testimony={item}
              onPress={id => {
                router.push({ pathname: '/testimony/[id]', params: { id } })
              }}
            />
          </View>
        )}
        contentContainerStyle={[
          styles.webListContent,
          { paddingBottom: 24 + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void onRefresh()
            }}
            tintColor={colors.textMuted}
            colors={[colors.textMuted]}
          />
        }
      />
    )
  }

  return (
    <View style={styles.fill}>
      <View style={styles.webInner}>
        <Text
          accessibilityRole="header"
          style={[styles.webTitle, { color: colors.text }]}
        >
          Testimonies
        </Text>
        {notice}
      </View>
      {content}
    </View>
  )
}

// After a save, a scroll further than this many month sections from the top of the list skips the animation.
const LONG_JUMP_SECTIONS = 2

// The list for a signed-in user. Reloads every time the tab comes back into focus, so edits show up.
// Year and search are held here. The list is always sorted by date happened. A change to either reloads it.
function TestimonyList({ userId }: { userId: string }) {
  const colors = useThemeColors()
  const { db, error: dbError, retry } = useTestimonyDb()
  const showAppToast = useAppToast()
  const insets = useSafeAreaInsets()
  const [testimonies, setTestimonies] = useState<Testimony[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [year, setYear] = useState<TestimonyYearFilter>(undefined)
  const [search, setSearch] = useState('')
  // Counts ignore the filters above, so the year chips always show the full picture.
  const [dateCounts, setDateCounts] = useState<TestimonyDateCount[]>([])
  // The matched parts of each result's title and body, shown on the cards while a search is on.
  const [highlights, setHighlights] = useState<
    Map<string, TestimonyHighlights>
  >(() => new Map())
  // Which search and year the rows on screen belong to. The list is keyed by it, so new results get a fresh list
  // that starts at the top. Scrolling the old list instead can leave it blank until the user touches it.
  const [resultsKey, setResultsKey] = useState('')
  // Whether the rows on screen were loaded with a search or year. The anniversary card follows these rows, not the
  // filters the user just picked, so it stays put until the list under it changes.
  const [resultsFiltered, setResultsFiltered] = useState(false)
  // The year the rows on screen were loaded with. The month row follows it, so the months change with the list.
  const [rowsYear, setRowsYear] = useState<TestimonyYearFilter>(undefined)
  // Search runs on every keystroke, so a slow earlier query must not overwrite a newer result.
  const latestLoad = useRef(0)
  const listRef = useRef<FlashListRef<TestimonyListRow>>(null)
  const reduceMotion = useReduceMotion()
  // This month in past years. Built from every testimony, so the filters above don't change it.
  const [anniversary, setAnniversary] = useState<{
    matches: Testimony[]
    allRows: Testimony[]
    now: Date
    dismissed: boolean
  }>(() => ({ matches: [], allRows: [], now: new Date(), dismissed: false }))
  // This device's monthly reminder setting. Turned on from the card or the account screen.
  const [remindersOn, setRemindersOn] = useState(() =>
    getAnniversaryNotificationsEnabled(),
  )

  const load = useCallback(() => {
    if (db === null) {
      return
    }

    latestLoad.current += 1
    const thisLoad = latestLoad.current

    Promise.all([
      listTestimonies(db, userId, { year, search }),
      countTestimoniesByDate(db, userId),
      searchHighlights(db, userId, search),
      listTestimonies(db, userId),
    ])
      .then(([rows, counts, matches, allRows]) => {
        if (thisLoad !== latestLoad.current) {
          return
        }

        const now = new Date()

        setTestimonies(rows)
        setDateCounts(counts)
        setHighlights(matches)
        setAnniversary({
          matches: findAnniversaryMatches(allRows, now),
          allRows,
          now,
          dismissed: isAnniversaryCardDismissed(now),
        })

        // Keeps the scheduled monthly reminders in line with the testimonies. A save or a sync reloads this list.
        syncAnniversaryNotifications(allRows, now).catch((error: unknown) => {
          Sentry.captureException(error, {
            tags: { feature: 'anniversary-notifications' },
          })
        })
        setResultsKey(JSON.stringify([year ?? null, search.trim()]))
        setResultsFiltered(search.trim() !== '' || year !== undefined)
        setRowsYear(year)
        setLoadError(false)
      })
      .catch((error: unknown) => {
        if (thisLoad !== latestLoad.current) {
          return
        }

        Sentry.captureException(error, { tags: { feature: 'testimony-list' } })
        setLoadError(true)
      })
  }, [db, userId, year, search])

  // The testimony a save just created, waiting to be scrolled to once the list has reloaded.
  const revealIdRef = useRef<string | null>(null)

  useFocusEffect(
    useCallback(() => {
      // Taken here, on focus, so a save made in the form shows up after the form closes.
      const savedId = takeNewTestimonySaved()

      if (savedId !== null) {
        revealIdRef.current = savedId
      }

      load()
    }, [load]),
  )

  // A sync can pull in or remove testimonies while the tab is open.
  useEffect(() => subscribeToTestimonySync(load), [load])

  const [refreshing, setRefreshing] = useState(false)

  // Pull to refresh: sync with the server, then reload the list from the device.
  const onRefresh = useCallback(async () => {
    setRefreshing(true)

    try {
      await syncTestimoniesNow()
    } finally {
      load()
      setRefreshing(false)
    }
  }, [load])

  // A tapped monthly reminder opens this list with a new "anniversary" param. Clear the filters and the dismissal so the
  // card shows, and start at the top, where the card is.
  const { anniversary: openedFromReminder } = useLocalSearchParams<{
    anniversary?: string
  }>()
  const [handledOpenToken, setHandledOpenToken] = useState<string | undefined>()

  // Adjusts state while rendering when a new reminder tap arrives. React allows this for the component's own state,
  // and it avoids setting state inside an effect.
  if (openedFromReminder !== handledOpenToken) {
    setHandledOpenToken(openedFromReminder)

    if (openedFromReminder) {
      setYear(undefined)
      setSearch('')
      setAnniversary(current => ({ ...current, dismissed: false }))
    }
  }

  useEffect(() => {
    if (openedFromReminder) {
      listRef.current?.scrollToOffset({ offset: 0, animated: false })
    }
  }, [openedFromReminder])

  const failed = dbError || loadError
  const filtersActive = search.trim() !== '' || year !== undefined

  // The dates of the rows on screen, so the month row counts what the list shows, search included.
  const rowDates = useMemo(
    () =>
      (testimonies ?? []).map(testimony => ({
        year: testimony.occurredYear,
        month: testimony.occurredMonth,
        count: 1,
      })),
    [testimonies],
  )

  // Hidden while a search or year filter is on, so the list stays focused on what the user asked for.
  // Uses the filters the rows were loaded with, so the card and the rows change together.
  const showAnniversary =
    !failed &&
    !resultsFiltered &&
    !anniversary.dismissed &&
    anniversary.matches.length > 0

  // Month and year headers, built from the loaded list in the order it arrived.
  const listLayout = useMemo(
    () =>
      buildTestimonyListLayout(
        groupTestimoniesIntoSections(testimonies ?? [], 'happened'),
      ),
    [testimonies],
  )

  // The month headers the list is showing, for the scrubber. Built from the same layout, so they always match.
  const scrubberSections = useMemo(
    () =>
      listLayout.rows.flatMap(row =>
        row.kind === 'header'
          ? [{ sectionKey: row.sectionKey, title: row.title }]
          : [],
      ),
    [listLayout],
  )

  // The month the top of the list is in, so the scrubber thumb follows normal scrolling.
  const [topSection, setTopSection] = useState(0)
  const [topSectionKey, setTopSectionKey] = useState(resultsKey)

  // A fresh list starts at the top, so the thumb does too.
  if (topSectionKey !== resultsKey) {
    setTopSectionKey(resultsKey)
    setTopSection(0)
  }

  // Which month each row belongs to, so the top visible row can be turned into a month.
  const rowSectionIndex = useMemo(
    () => rowSectionIndices(listLayout.rows),
    [listLayout],
  )

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { index: number | null }[] }) => {
      const section = topSectionIndex(
        viewableItems.map(token => token.index),
        rowSectionIndex,
      )

      if (section !== null) {
        setTopSection(section)
      }
    },
    [rowSectionIndex],
  )

  // FlashList's props type leaves out stickyHeaderIndices, but its sticky headers read it at runtime.
  const stickyProps = { stickyHeaderIndices: listLayout.stickyHeaderIndices }

  // FlashList's scrollToIndex works in several async steps and can't be cancelled. A drag asks for many in a row,
  // and an older one could finish last and leave the list on an earlier month. So they run one at a time.
  const [scheduleScroll] = useState(createLatestOnly)

  // FlashList only re-pins its sticky headers on a native scroll event, and a scrollToIndex can finish without one that
  // updates them. A 1 pt nudge gives it that event, so the pinned header matches the month the scrubber shows.
  const repinStickyHeaders = useCallback(() => {
    const list = listRef.current

    if (list === null) {
      return
    }

    list.scrollToOffset({
      offset: list.getAbsoluteLastScrollOffset() + 1,
      animated: false,
    })
  }, [])

  // Scrolls so the month's header sits at the top. Does nothing if that month isn't in the list.
  const jumpTo = useCallback(
    (sectionKey: string, animated = true) => {
      const index = listLayout.rows.findIndex(
        row => row.kind === 'header' && row.sectionKey === sectionKey,
      )

      if (index >= 0) {
        // Move the thumb now. Otherwise it snaps back to the old month until the list reports its new rows.
        const sectionIndex = scrubberSections.findIndex(
          section => section.sectionKey === sectionKey,
        )

        if (sectionIndex >= 0) {
          setTopSection(sectionIndex)
        }

        scheduleScroll(async () => {
          await listRef.current?.scrollToIndex({
            index,
            animated: animated && !reduceMotion,
            viewPosition: 0,
          })
          repinStickyHeaders()
        })
      }
    },
    [
      listLayout,
      scrubberSections,
      reduceMotion,
      scheduleScroll,
      repinStickyHeaders,
    ],
  )

  // After a save, brings the new testimony into view and confirms it with a toast. Runs only when a reload
  // delivers rows, and only once per save.
  useEffect(() => {
    const savedId = revealIdRef.current

    if (savedId === null || testimonies === null) {
      return
    }

    revealIdRef.current = null

    const index = listLayout.rows.findIndex(
      row => row.kind === 'testimony' && row.testimony.id === savedId,
    )

    if (index < 0) {
      // A filter or search is hiding it, so there is nothing to scroll to.
      showAppToast('Testimony saved. Your filters hide it.', 'success')
      return
    }

    // Scrolls to the month header above it, so the header stays pinned at the top with the card just below.
    const headerIndex = sectionHeaderIndexFor(listLayout.rows, index)
    const header = listLayout.rows[headerIndex]
    const sectionTitle = header.kind === 'header' ? header.title : ''
    // Only a header row has a section key. A card row matches no section.
    const headerSectionKey = header.kind === 'header' ? header.sectionKey : null
    const sectionIndex = scrubberSections.findIndex(
      section => section.sectionKey === headerSectionKey,
    )
    // A long animated scroll flicks past many months, so a far target jumps straight there.
    const longJump =
      sectionIndex < 0 ||
      Math.abs(sectionIndex - topSection) > LONG_JUMP_SECTIONS

    scheduleScroll(async () => {
      await listRef.current?.scrollToIndex({
        index: headerIndex,
        animated: !reduceMotion && !longJump,
        viewPosition: 0,
      })
      repinStickyHeaders()
    })

    showAppToast(
      sectionTitle === NO_DATE_TITLE
        ? 'Testimony saved with no date'
        : `Testimony saved under ${sectionTitle}`,
      'success',
    )
  }, [
    testimonies,
    listLayout,
    scrubberSections,
    topSection,
    reduceMotion,
    scheduleScroll,
    showAppToast,
    repinStickyHeaders,
  ])

  // The filters show once the user has any testimonies, or while a filter is on, so they can always clear it.
  const showFilters = dateCounts.length > 0 || filtersActive

  // Asked from the card, with its reason in view. Refusal leaves the setting off and says how to turn it on later.
  async function remindEachMonth() {
    try {
      const on = await enableAnniversaryNotifications(anniversary.allRows)
      setRemindersOn(on)

      if (!on) {
        showAppToast(
          'Notifications are off for ReflectYah. Turn them on in your phone settings to get reminders.',
          'neutral',
        )
      }
    } catch {
      showAppToast("We couldn't turn on reminders. Try again.", 'danger')
    }
  }

  // The card is the list's header, so it scrolls away with the list and isn't part of the rows the scrubber uses.
  const listHeader = showAnniversary ? (
    <AnniversaryCard
      matches={anniversary.matches}
      now={anniversary.now}
      onOpen={id => {
        router.push({ pathname: '/testimony/[id]', params: { id } })
      }}
      onDismiss={() => {
        dismissAnniversaryCard(new Date())
        setAnniversary(current => ({ ...current, dismissed: true }))
      }}
      onRemind={
        remindersOn
          ? undefined
          : () => {
              void remindEachMonth()
            }
      }
    />
  ) : null

  let content
  if (failed) {
    content = (
      <View style={styles.centered}>
        <Text
          accessibilityRole="alert"
          style={[styles.message, { color: colors.textMuted }]}
        >
          {"We couldn't open your testimonies. Try again."}
        </Text>
        <View style={styles.action}>
          <AuthButton
            label="Try again"
            variant="secondary"
            onPress={() => {
              if (dbError) {
                retry()
              } else {
                load()
              }
            }}
          />
        </View>
      </View>
    )
  } else if (testimonies === null) {
    content = (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    )
  } else if (testimonies.length === 0 && filtersActive) {
    content = (
      <View style={styles.centered}>
        <Text
          accessibilityRole="text"
          style={[styles.message, { color: colors.textMuted }]}
        >
          No testimonies match. Try another search, or choose a different year.
        </Text>
      </View>
    )
  } else if (testimonies.length === 0) {
    content = (
      <View style={styles.centered}>
        <Text style={[styles.message, { color: colors.textMuted }]}>
          Your testimonies will appear here. Write one to remember what God has
          done.
        </Text>
        <View style={styles.action}>
          <AuthButton
            label="Write your first testimony"
            onPress={() => router.push('/testimony-form')}
          />
        </View>
      </View>
    )
  } else {
    content = (
      <FlashList
        key={resultsKey}
        {...stickyProps}
        ref={listRef}
        showsVerticalScrollIndicator={false}
        onViewableItemsChanged={onViewableItemsChanged}
        data={listLayout.rows}
        extraData={highlights}
        keyExtractor={row => row.key}
        getItemType={row => row.kind}
        ListHeaderComponent={listHeader}
        renderItem={({ item }) => {
          if (item.kind === 'header') {
            return (
              <View
                style={[
                  styles.sectionHeader,
                  { backgroundColor: colors.background },
                ]}
              >
                <Text
                  accessibilityRole="header"
                  style={[styles.sectionTitle, { color: colors.text }]}
                >
                  {item.title}
                </Text>
              </View>
            )
          }

          return (
            <View style={styles.cardRow}>
              <TestimonyCard
                testimony={item.testimony}
                highlights={highlights.get(item.testimony.id)}
                onPress={id => {
                  router.push({ pathname: '/testimony/[id]', params: { id } })
                }}
              />
            </View>
          )
        }}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: 40 + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void onRefresh()
            }}
            tintColor={colors.textMuted}
            colors={[colors.textMuted]}
            // Android clips the spinner's top half at the list's top edge, which sits below the filter row. Move it into view.
            progressViewOffset={Platform.OS === 'android' ? 24 : undefined}
          />
        }
      />
    )
  }

  return (
    <View style={styles.fill}>
      {showFilters ? (
        <TestimonyListFilters
          year={year}
          onYearChange={setYear}
          rowsYear={rowsYear}
          onMonthPress={jumpTo}
          search={search}
          onSearchChange={setSearch}
          dateCounts={dateCounts}
          rowDates={rowDates}
          resultCount={testimonies?.length}
        />
      ) : null}
      <View style={styles.listArea}>
        {content}
        {testimonies !== null && testimonies.length > 0 && !failed ? (
          // Sits over the list's right edge, centred on the full list height.
          <View style={styles.scrubberSlot} pointerEvents="box-none">
            <TestimonyScrubber
              sections={scrubberSections}
              position={topSection}
              onScrub={jumpTo}
            />
          </View>
        ) : null}
      </View>
      {/* Done bar above the keyboard for the search field, which has no key that closes it. It is anchored to this view's bottom edge, which sits above the tab bar, so the offset drops it by the tab bar's height to land on the keyboard. */}
      <KeyboardToolbar offset={{ opened: tabBarHeight(insets.bottom) }}>
        <KeyboardToolbar.Done text="Done" />
      </KeyboardToolbar>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  fill: {
    flex: 1,
  },
  // Web: the heading and notice sit in a centered column. The list itself spans the window,
  // so the wheel scrolls it from anywhere, and only its contents are capped.
  webInner: {
    width: '100%',
    maxWidth: WEB_LIST_MAX_WIDTH,
    alignSelf: 'center',
  },
  webTitle: {
    fontFamily: fontFamily.title,
    fontSize: 28,
    lineHeight: 36,
    textAlign: 'center',
    paddingTop: 24,
    paddingBottom: 16,
  },
  // Each cell's padding is the gap between cards. The list's own inset matches it, so the outer edges line up with the notice.
  gridCell: {
    flex: 1,
    padding: 8,
  },
  webListContent: {
    paddingHorizontal: 8,
    width: '100%',
    maxWidth: WEB_LIST_MAX_WIDTH,
    alignSelf: 'center',
  },
  notice: {
    marginHorizontal: 16,
    marginBottom: 12,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 26,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
  action: {
    alignSelf: 'stretch',
  },
  listContent: {
    // The horizontal inset lives on each row, not here. FlashList's pinned section headers sit outside this padding.
  },
  // Opaque background (set inline) so cards scroll under the pinned header without showing through.
  // The list area holds the list and the scrubber, which sits over its right edge.
  listArea: {
    flex: 1,
  },
  // Covers the list's full height, so the scrubber is centred on the list.
  scrubberSlot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  sectionHeader: {
    // Leaves room on the right for the scrubber.
    paddingLeft: 20,
    paddingRight: 44,
    paddingTop: 12,
    paddingBottom: 8,
  },
  sectionTitle: {
    fontFamily: fontFamily.title,
    fontSize: 18,
  },
  cardRow: {
    paddingLeft: 20,
    paddingRight: 44,
    paddingBottom: 12,
  },
})
