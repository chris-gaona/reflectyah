import { FontAwesome6 } from '@expo/vector-icons'
import { type ComponentProps, useState } from 'react'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'

import { StoreBadges } from './web-site-footer'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { PassageCredit } from './passage-credit'

// Web-only text around the start screen's search. Native doesn't render any of it.

// Heading above the search field. Says what the page is for, so a first visit makes sense.
export function WebSearchHeading() {
  const colors = useThemeColors()

  return (
    <View style={styles.heading}>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.text }]}
      >
        Find Scripture by question or topic
      </Text>
      <Text style={[styles.lead, { color: colors.textMuted }]}>
        Ask what is on your heart, or pick a suggestion below, and read the
        passages that speak to it. Take your time. The right verse often finds
        you when you least expect it.
      </Text>
    </View>
  )
}

type WebSignInCardProps = {
  onPress: () => void
}

// For visitors without an account. Explains what signing in adds, without pushing it.
export function WebSignInCard({ onPress }: WebSignInCardProps) {
  const colors = useThemeColors()

  return (
    <View
      style={[
        styles.signInCard,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Text
        accessibilityRole="header"
        style={[styles.signInTitle, { color: colors.text }]}
      >
        Keep your testimonies
      </Text>
      <Text style={[styles.signInBody, { color: colors.textMuted }]}>
        Sign in to save testimonies to your account. They sync to your phone and
        show up here on the web.
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Sign in"
        accessibilityHint="Opens the sign-in screen"
        onPress={onPress}
        style={({ pressed }) => [
          styles.signInButton,
          { backgroundColor: colors.accent, opacity: pressed ? 0.7 : 1 },
        ]}
      >
        <Text
          style={[
            styles.signInButtonText,
            { color: colors.onAccent, fontFamily: fontFamily.title },
          ]}
        >
          Sign in
        </Text>
      </Pressable>
    </View>
  )
}

// Sits above the suggestion chips, so people know they can tap one.
export function WebSuggestionsLabel() {
  const colors = useThemeColors()

  return (
    <Text style={[styles.suggestionsLabel, { color: colors.textMuted }]}>
      Try one of these
    </Text>
  )
}

// What a tap on a step does. Steps without an action are plain text.
type StepAction = 'ask' | 'testimonies'
type IconName = ComponentProps<typeof FontAwesome6>['name']

const STEPS = [
  {
    icon: 'magnifying-glass',
    title: 'Ask a question or pick a topic',
    body: 'Type what you are facing, or tap a suggestion to start.',
    action: 'ask',
    hint: 'Goes back to the search field',
  },
  {
    icon: 'book-bible',
    title: 'Read the passages',
    body: 'Get the verses that speak to your question, with their references.',
    action: null,
    hint: null,
  },
  {
    icon: 'flag',
    title: 'Keep what God has done',
    body: 'Write testimonies in the ReflectYah app on your phone. Testimonies saved to your account can be read here.',
    action: 'testimonies',
    hint: 'Opens your testimonies',
  },
] as const satisfies readonly {
  icon: IconName
  title: string
  body: string
  action: StepAction | null
  hint: string | null
}[]

type WebSearchDetailsProps = {
  onAskPress: () => void
  onTestimoniesPress: () => void
}

// Below the start screen's search: how the app works, in order, and where testimonies live.
export function WebSearchDetails({
  onAskPress,
  onTestimoniesPress,
}: WebSearchDetailsProps) {
  const colors = useThemeColors()

  function actionFor(action: StepAction | null) {
    if (action === 'ask') {
      return onAskPress
    }
    if (action === 'testimonies') {
      return onTestimoniesPress
    }
    return undefined
  }

  return (
    <View style={styles.details}>
      <View style={styles.sectionHeader}>
        <Text
          accessibilityRole="header"
          style={[styles.sectionTitle, { color: colors.text }]}
        >
          How it works
        </Text>
        {/* Sun colour as a bar, not as text. Sun on cream is too low contrast for words. */}
        <View style={[styles.accentBar, { backgroundColor: colors.accent }]} />
      </View>
      <View>
        {STEPS.map((step, index) => (
          <View key={step.title}>
            {index > 0 ? (
              <View
                style={[styles.connector, { backgroundColor: colors.border }]}
              />
            ) : null}
            <StepCard
              icon={step.icon}
              title={step.title}
              body={step.body}
              hint={step.hint}
              onPress={actionFor(step.action)}
            />
          </View>
        ))}
      </View>
    </View>
  )
}

type StepCardProps = {
  icon: IconName
  title: string
  body: string
  hint: string | null
  onPress: (() => void) | undefined
}

// One step. Tappable steps get a hover border on web so they read as links.
function StepCard({ icon, title, body, hint, onPress }: StepCardProps) {
  const colors = useThemeColors()
  const [hovered, setHovered] = useState(false)

  const content = (
    <>
      {/* Decorative. The step's title says the same thing. */}
      <View
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={[styles.iconCircle, { backgroundColor: colors.accent }]}
      >
        <FontAwesome6 name={icon} solid size={18} color={colors.onAccent} />
      </View>
      <View style={styles.stepText}>
        <Text
          style={[
            styles.stepTitle,
            { color: colors.text, fontFamily: fontFamily.title },
          ]}
        >
          {title}
        </Text>
        <Text
          style={[
            styles.stepBody,
            { color: colors.textMuted, fontFamily: fontFamily.body },
          ]}
        >
          {body}
        </Text>
      </View>
    </>
  )

  if (onPress === undefined) {
    return (
      <View
        accessible
        style={[
          styles.step,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        {content}
      </View>
    )
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint ?? undefined}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        styles.step,
        {
          backgroundColor: colors.surface,
          borderColor: hovered ? colors.accent : colors.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      {content}
    </Pressable>
  )
}

// Required credit for the NLT verse, from Tyndale House. Shown behind PassageCredit's toggle.
const NLT_CREDIT =
  'Scripture quotations marked NLT are taken from the Holy Bible, New Living Translation, copyright © 1996, 2004, 2015 by Tyndale House Foundation. Used by permission of Tyndale House Publishers, Inc., Carol Stream, Illinois 60188. All rights reserved.'

// Closing block: a verse and a plain note about where testimonies are kept.
export function WebSearchFooter() {
  const colors = useThemeColors()

  return (
    <View style={styles.footer}>
      <View style={styles.verse}>
        <Text
          style={[
            styles.verseText,
            { color: colors.text, fontFamily: fontFamily.title },
          ]}
        >
          &ldquo;Your word is a lamp to guide my feet and a light for my
          path.&rdquo;
        </Text>
        <Text style={[styles.verseRef, { color: colors.textMuted }]}>
          Psalm 119:105 (NLT)
        </Text>
      </View>
      <PassageCredit credit={NLT_CREDIT} />
    </View>
  )
}

// Full-width sunrise illustration between the suggestions and the app prompt. It is decorative,
// so screen readers skip it.
export function WebSunriseCard() {
  const colors = useThemeColors()

  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.sunriseCard,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Image
        accessible={false}
        source={require('../../assets/book-sunrise-reflection-wide.jpg')}
        style={styles.sunriseImage}
        resizeMode="cover"
      />
    </View>
  )
}

// Main-content prompt to install the phone app. Its own card with the sun bar, so it stands apart from the sections around it.
export function WebAppDownload() {
  const colors = useThemeColors()

  return (
    <View
      style={[
        styles.appDownload,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View
        style={[styles.appDownloadBar, { backgroundColor: colors.accent }]}
      />
      <SunBurst color={colors.accent} />
      <Text
        accessibilityRole="header"
        style={[styles.appDownloadLabel, { color: colors.text }]}
      >
        Get the ReflectYah app for your phone
      </Text>
      <StoreBadges />
    </View>
  )
}

const SUN_SIZE = 220
const SUN_RAY_COUNT = 12

// Decorative sunburst on the card's right edge. It sits behind the badges, since it is rendered
// before them, and it is cut off by the card's rounded edge. Hidden from screen readers.
function SunBurst({ color }: { color: string }) {
  const rays = Array.from({ length: SUN_RAY_COUNT }, (_, index) => index)

  return (
    <View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.sunBurst}
    >
      {rays.map(index => (
        <View
          key={index}
          style={[
            styles.sunRayTurn,
            { transform: [{ rotate: `${(360 / SUN_RAY_COUNT) * index}deg` }] },
          ]}
        >
          <View style={[styles.sunRay, { backgroundColor: color }]} />
        </View>
      ))}
      <View style={[styles.sunRing, { borderColor: color }]} />
      <View style={[styles.sunRingOuter, { borderColor: color }]} />
      <View style={[styles.sunDisc, { backgroundColor: color }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  appDownload: {
    width: '100%',
    alignItems: 'center',
    gap: 16,
    marginTop: 40,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 24,
    borderWidth: 1,
    borderRadius: 20,
    overflow: 'hidden',
  },
  sunriseCard: {
    width: '100%',
    marginTop: 40,
    borderWidth: 1,
    borderRadius: 20,
    overflow: 'hidden',
  },
  sunriseImage: {
    width: '100%',
    aspectRatio: 864 / 360,
  },
  appDownloadBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 4,
  },
  // Sits on the right edge, vertically centred, so about a third of it is cut off by the card.
  // Low opacity keeps the badges and label readable on top of it.
  sunBurst: {
    position: 'absolute',
    width: SUN_SIZE,
    height: SUN_SIZE,
    right: -SUN_SIZE * 0.35,
    top: '50%',
    marginTop: -SUN_SIZE / 2,
    opacity: 0.2,
  },
  sunRayTurn: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: SUN_SIZE,
    height: SUN_SIZE,
  },
  sunRay: {
    position: 'absolute',
    top: 6,
    left: SUN_SIZE / 2 - 3,
    width: 6,
    height: 30,
    borderRadius: 3,
  },
  sunRing: {
    position: 'absolute',
    top: (SUN_SIZE - 250) / 2,
    left: (SUN_SIZE - 250) / 2,
    width: 250,
    height: 250,
    borderRadius: 125,
    borderWidth: 7,
  },
  // Outside the first ring, with a 24 gap between them.
  sunRingOuter: {
    position: 'absolute',
    top: (SUN_SIZE - 298) / 2,
    left: (SUN_SIZE - 298) / 2,
    width: 298,
    height: 298,
    borderRadius: 149,
    borderWidth: 4,
  },
  sunDisc: {
    position: 'absolute',
    top: (SUN_SIZE - 130) / 2,
    left: (SUN_SIZE - 130) / 2,
    width: 130,
    height: 130,
    borderRadius: 65,
  },
  appDownloadLabel: {
    fontFamily: fontFamily.title,
    fontSize: 20,
    textAlign: 'center',
  },
  heading: {
    alignItems: 'center',
    gap: 8,
  },
  signInCard: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    gap: 10,
    marginTop: 40,
  },
  signInTitle: {
    fontFamily: fontFamily.title,
    fontSize: 18,
  },
  signInBody: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 22,
  },
  // 48 pt tall, so it's easy to hit.
  signInButton: {
    alignSelf: 'flex-start',
    minHeight: 48,
    paddingHorizontal: 24,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  signInButtonText: {
    fontSize: 16,
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 28,
    lineHeight: 36,
    textAlign: 'center',
  },
  lead: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
  },
  suggestionsLabel: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    textAlign: 'center',
  },
  details: {
    width: '100%',
    gap: 16,
    marginTop: 40,
  },
  sectionHeader: {
    gap: 6,
  },
  sectionTitle: {
    fontFamily: fontFamily.title,
    fontSize: 20,
  },
  accentBar: {
    width: 48,
    height: 4,
    borderRadius: 2,
  },
  // Lines up with the centre of the icon circle: card padding 16 plus half the 40 circle, less half the 2 line.
  connector: {
    width: 2,
    height: 12,
    marginLeft: 35,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    flex: 1,
    gap: 4,
  },
  stepTitle: {
    fontSize: 17,
  },
  stepBody: {
    fontSize: 15,
    lineHeight: 22,
  },
  footer: {
    width: '100%',
    gap: 20,
    marginTop: 8,
  },
  verse: {
    paddingVertical: 20,
    gap: 6,
    alignItems: 'center',
  },
  verseText: {
    fontSize: 18,
    lineHeight: 26,
    textAlign: 'center',
  },
  verseRef: {
    fontFamily: fontFamily.body,
    fontSize: 14,
  },
})
