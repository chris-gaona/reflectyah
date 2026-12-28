import {
  listUsEnglishVoices,
  resolveSpeechVoice,
  voiceAvailabilityLabel,
  voiceDisplayName,
  voiceQualityLabel,
  type SpeechVoiceOption,
} from '../read-aloud'

const basic = {
  identifier: 'en-us-x-basic',
  language: 'en-US',
  quality: 'Default',
}
const enhanced = {
  identifier: 'en-us-x-enhanced',
  language: 'en-US',
  quality: 'Enhanced',
}
const iosPremium = {
  identifier: 'com.apple.voice.premium.en-US.Samantha',
  language: 'en-US',
  quality: 'Default',
  name: 'Samantha',
}
const british = {
  identifier: 'en-gb-x-enhanced',
  language: 'en-GB',
  quality: 'Enhanced',
}

describe('resolveSpeechVoice', () => {
  it('uses the saved choice while it is installed, on either platform', () => {
    const voices = [basic, enhanced]
    expect(resolveSpeechVoice(voices, 'en-us-x-basic', true)).toBe(
      'en-us-x-basic',
    )
    expect(resolveSpeechVoice(voices, 'en-us-x-basic', false)).toBe(
      'en-us-x-basic',
    )
  })

  it('falls back when the saved voice is no longer installed', () => {
    expect(resolveSpeechVoice([basic, enhanced], 'gone', false)).toBeUndefined()
    expect(resolveSpeechVoice([basic, iosPremium], 'gone', true)).toBe(
      iosPremium.identifier,
    )
  })

  it('leaves the default to system settings on Android', () => {
    expect(resolveSpeechVoice([basic, enhanced], null, false)).toBeUndefined()
  })

  it('uses the best installed voice on iOS when nothing is saved', () => {
    expect(resolveSpeechVoice([basic, iosPremium], null, true)).toBe(
      iosPremium.identifier,
    )
    expect(resolveSpeechVoice([basic], null, true)).toBeUndefined()
  })
})

describe('listUsEnglishVoices', () => {
  it('keeps only US English and puts the most natural voices first', () => {
    const list: SpeechVoiceOption[] = [basic, british, enhanced, iosPremium]
    const result = listUsEnglishVoices(list).map(voice => voice.identifier)
    expect(result).toEqual([
      iosPremium.identifier,
      enhanced.identifier,
      basic.identifier,
    ])
  })

  it('sorts voices of the same tier by identifier', () => {
    const zed = {
      identifier: 'en-us-z-local',
      language: 'en-US',
      quality: 'Default',
    }
    const amy = {
      identifier: 'en-us-a-local',
      language: 'en-US',
      quality: 'Default',
    }
    expect(
      listUsEnglishVoices([zed, amy]).map(voice => voice.identifier),
    ).toEqual(['en-us-a-local', 'en-us-z-local'])
  })
})

describe('voiceAvailabilityLabel', () => {
  it('labels local and network Android voices', () => {
    expect(
      voiceAvailabilityLabel({
        identifier: 'en-us-x-iog-local',
        language: 'en-US',
        quality: 'Enhanced',
      }),
    ).toBe('Works offline')
    expect(
      voiceAvailabilityLabel({
        identifier: 'en-us-x-tpc-network',
        language: 'en-US',
        quality: 'Enhanced',
      }),
    ).toBe('Needs internet')
  })

  it('gives no label when the name does not say', () => {
    expect(voiceAvailabilityLabel(basic)).toBeNull()
    expect(voiceAvailabilityLabel(iosPremium)).toBeNull()
  })
})

describe('voiceQualityLabel', () => {
  it('labels Premium, Enhanced, and Standard voices', () => {
    expect(voiceQualityLabel(iosPremium)).toBe('Premium')
    expect(voiceQualityLabel(enhanced)).toBe('Enhanced')
    expect(voiceQualityLabel(basic)).toBe('Standard')
  })
})

describe('voiceDisplayName', () => {
  it('uses the readable iOS name when there is one', () => {
    expect(voiceDisplayName(iosPremium)).toBe('Samantha')
  })

  it('falls back to the identifier when there is no name', () => {
    expect(voiceDisplayName(enhanced)).toBe('en-us-x-enhanced')
  })
})
