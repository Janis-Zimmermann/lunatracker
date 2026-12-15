import { describe, expect, it } from 'vitest'
import { createPartnerInviteUrl, getPartnerInviteExpiresAt, isPartnerInviteExpired } from './partnerLinks'

describe('partner invite links', () => {
  const createdAt = '2026-12-01T10:00:00.000Z'

  it('expires exactly seven days after creation', () => {
    expect(getPartnerInviteExpiresAt(createdAt).toISOString()).toBe('2026-12-08T10:00:00.000Z')
    expect(isPartnerInviteExpired(createdAt, new Date('2026-12-08T09:59:59.999Z'))).toBe(false)
    expect(isPartnerInviteExpired(createdAt, new Date('2026-12-08T10:00:00.000Z'))).toBe(true)
  })

  it('creates an absolute partner route and URL-encodes the invite code', () => {
    expect(createPartnerInviteUrl('https://zyklustracker.example', 'a/b c'))
      .toBe('https://zyklustracker.example/partner?code=a%2Fb+c')
  })
})
