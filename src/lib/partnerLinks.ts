const inviteLifetimeMs = 7 * 24 * 60 * 60 * 1000

export function getPartnerInviteExpiresAt(createdAt: string): Date {
  return new Date(Date.parse(createdAt) + inviteLifetimeMs)
}

export function isPartnerInviteExpired(createdAt: string, now: Date = new Date()): boolean {
  return getPartnerInviteExpiresAt(createdAt).getTime() <= now.getTime()
}

export function createPartnerInviteUrl(origin: string, code: string): string {
  const url = new URL('/partner', origin)
  url.searchParams.set('code', code)
  return url.toString()
}
