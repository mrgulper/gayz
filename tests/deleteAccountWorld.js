// A small world for Delete My Account: one player who is everywhere, and a
// friend whose things must not change. Used twice: on a pretend Firestore in
// tests/delete-account.spec.js, and on Google's own emulator with the real
// server code in scripts/check-delete-account.mjs.
export const ME = 'discord777000111'
export const FRIEND = 'FriendAccount0000000000000001'
export const ELDER = 'ElderAccount00000000000000001'
export const MY_PID = 'MYID77'
export const FRIEND_PID = 'FRND01'
export const MY_NAME = 'GoneSoon'

const mail = (from, name) => ({ fromUid: from, fromNickname: name, text: 'hi', sentAt: 1 })

// 'collection/doc...' -> its fields. What the player has online.
export function mineBefore() {
  const d = {
    [`saves/${ME}`]: { updatedAt: 5 },
    [`saves/${ME}/builds/buildmode-1`]: { hash: 'x' },
    [`saves/${ME}/builds/_index`]: { hash: 'x' },
    [`saveCopies/${ME}_5`]: { uid: ME, made: 5 },
    [`saveCopies/${ME}_6`]: { uid: ME, made: 6 },
    [`dayCopies/a_b_10`]: { uid: ME, kind: 'gallery', path: 'gallery/mine', name: 'My picture' },
    [`playerIds/${MY_PID}`]: { uid: ME, at: 1 },
    'discordLinks/999': { playerId: MY_PID, name: MY_NAME },
    [`leaderboard/${ME}`]: { playerId: MY_PID, nickname: MY_NAME, bestNight: 9 },
    [`postcards/${ME}/inbox/a`]: mail(FRIEND, 'Fred'),
    [`friendMail/${ME}/inbox/a`]: mail(FRIEND, 'Fred'),
    [`friendRequests/${ME}/incoming/${FRIEND}`]: { nickname: 'Fred' },
    [`friendRequests/${ME}/accepted/${FRIEND}`]: { at: 1 },
    [`guestbook/${ME}/entries/a`]: mail(FRIEND, 'Fred'),
    [`guestbook/${ME}/entries/a/reports/${ELDER}`]: { reportedAt: 1 },
    [`clanInvites/${ME}/incoming/c9`]: { clanName: 'Nine' },
    [`chatMutes/${ME}`]: { until: 5, at: 1 }, // long over
    'gallery/mine': { creatorUid: ME, creatorNickname: MY_NAME, title: 'My picture' },
    'gallery/mine/comments/c1': { uid: FRIEND, nickname: 'Fred', text: 'nice' },
    [`gallery/mine/comments/c1/reports/${FRIEND}`]: { reportedAt: 1 },
    [`gallery/mine/likes/${FRIEND}`]: { at: 1 },
    [`gallery/theirs/likes/${ME}`]: { at: 1 },
    [`gallery/theirs/dislikes/${ME}`]: { at: 1 },
    [`gallery/theirs/reports/${ME}`]: { reportedAt: 1 },
    [`gallery/theirs/comments/c1/reports/${ME}`]: { reportedAt: 1 },
    'gallery/theirs/comments/c2': { uid: ME, nickname: MY_NAME, text: 'my words' },
    'gallery/theirs/comments/c2/reports/zz': { reportedAt: 1 },
    'sharedMaps/MINE01': { creatorUid: ME, creatorNickname: MY_NAME, name: 'My map' },
    [`sharedMaps/MINE01/likes/${FRIEND}`]: { at: 1 },
    [`sharedMaps/THEIRS/likes/${ME}`]: { at: 1 },
    [`sharedMaps/THEIRS/reports/${ME}`]: { reportedAt: 1 },
    'communityBuilds/mine': { creatorUid: ME, creatorNickname: MY_NAME },
    'tvClips/mine': { creatorUid: ME, creatorNickname: MY_NAME },
    'tvGifs/mine': { creatorUid: ME, gif: 'x' },
    [`bottles/${ME}_1_1`]: mail(ME, MY_NAME),
    [`bottles/${ME}_1_1/reports/${FRIEND}`]: { reportedAt: 1 },
    [`gauntletTeams/${ME}_1`]: { nickname: MY_NAME },
    [`gauntletTeams/${ME}_12`]: { nickname: MY_NAME },
    'buildRooms/room1': { hostUid: ME, hostName: MY_NAME },
    'buildRooms/room1/edits/e1': { uid: FRIEND, name: 'Fred' },
    'buildRooms/room2/edits/e1': { uid: ME, name: MY_NAME },
    [`buildRooms/room2/players/${ME}`]: { name: MY_NAME },
    'petDuels/d1': { from: ME, fromName: MY_NAME, to: FRIEND },
    'petDuels/d2': { from: FRIEND, fromName: 'Fred', to: ME },
    'marketListings/sold': { sellerUid: ME, sellerName: MY_NAME, status: 'sold', buyerUid: FRIEND },
    'marketListings/open': { sellerUid: ME, sellerName: MY_NAME, status: 'active' },
    'auctions/nobids': { sellerUid: ME, sellerName: MY_NAME, bids: 0, bidderUid: '', bidderName: '', status: 'open' },
    [`auctionHolds/theirs_${ME}`]: { uid: ME, amount: 5 },
    'clans/alone': { leaderId: ME, leaderNickname: MY_NAME, name: 'Alone' },
    [`clans/alone/members/${ME}`]: { nickname: MY_NAME, role: 'owner', joinedAt: 1 },
    'clans/alone/messages/m1': { uid: ME, nickname: MY_NAME, text: 'just me' },
    'clanHq/alone': { editedBy: MY_NAME, editedByUid: ME },
    [`clans/team/members/${ME}`]: { nickname: MY_NAME, role: 'owner', joinedAt: 1 },
    [`clans/other/joinRequests/${ME}`]: { nickname: MY_NAME },
    [`friendRequests/${FRIEND}/incoming/${ME}`]: { nickname: MY_NAME },
    [`friendRequests/${FRIEND}/accepted/${ME}`]: { at: 1 },
    [`postcards/${FRIEND}/inbox/m`]: mail(ME, MY_NAME),
    [`friendMail/${FRIEND}/inbox/m`]: mail(ME, MY_NAME),
    [`guestbook/${FRIEND}/entries/m`]: mail(ME, MY_NAME),
    [`guestbook/${FRIEND}/entries/m/reports/${ELDER}`]: { reportedAt: 1 },
    [`guestbook/${FRIEND}/entries/e/reports/${ME}`]: { reportedAt: 1 },
    [`weeklyLeaderboard/2026-W50/entries/${ME}`]: { nickname: MY_NAME },
    [`weeklyLeaderboard/2026-W51/entries/${ME}`]: { nickname: MY_NAME },
    [`petTrophyWeeks/2026-W51/entries/${ME}`]: { nickname: MY_NAME },
    [`polls/p1/votes/${ME}`]: { option: 1 },
  }
  for (const c of ['ghostTeams', 'petTrophies', 'dmArenas', 'camps', 'songs', 'tvDaily']) d[`${c}/${ME}`] = { nickname: MY_NAME }
  for (const room of ['global', 'server', 'clan']) d[`chatClock/${ME}_${room}`] = { msg: 'x' }
  for (const kind of ['gallery', 'comment', 'friend', 'tv']) d[`postDays/${ME}_${kind}`] = { kind, n: 1 }
  // More than one page of messages.
  for (let i = 0; i < 230; i++) d[`globalChat/m${i}`] = { uid: ME, nickname: MY_NAME, text: `line ${i}` }
  for (let i = 0; i < 120; i++) d[`clans/team/messages/m${i}`] = { uid: ME, nickname: MY_NAME, text: `line ${i}` }
  d['serverChat/m1'] = { uid: ME, nickname: MY_NAME, text: 'hello' }
  return d
}

// What belongs to others and stays exactly as it is.
export function othersBefore() {
  const d = {
    [`saves/${FRIEND}`]: { updatedAt: 5 },
    [`saves/${FRIEND}/builds/buildmode-1`]: { hash: 'y' },
    [`saveCopies/${FRIEND}_5`]: { uid: FRIEND, made: 5 },
    [`dayCopies/c_d_10`]: { uid: FRIEND, kind: 'gallery', path: 'gallery/theirs', name: 'Their picture' },
    [`playerIds/${FRIEND_PID}`]: { uid: FRIEND, at: 1 },
    'discordLinks/888': { playerId: FRIEND_PID, name: 'Fred' },
    [`leaderboard/${FRIEND}`]: { playerId: FRIEND_PID, nickname: 'Fred', bestNight: 3 },
    'gallery/theirs': { creatorUid: FRIEND, creatorNickname: 'Fred', title: 'Their picture' },
    'gallery/theirs/comments/c1': { uid: FRIEND, nickname: 'Fred', text: 'mine' },
    [`gallery/theirs/likes/${ELDER}`]: { at: 1 },
    'sharedMaps/THEIRS': { creatorUid: FRIEND, creatorNickname: 'Fred', name: 'Their map' },
    'globalChat/other': { uid: FRIEND, nickname: 'Fred', text: 'hey' },
    'clans/team/messages/other': { uid: FRIEND, nickname: 'Fred', text: 'hey' },
    'clans/other': { leaderId: FRIEND, leaderNickname: 'Fred', name: 'Other' },
    [`clans/team/members/${FRIEND}`]: { nickname: 'Fred', role: 'member', joinedAt: 2 },
    'buildRooms/room2': { hostUid: FRIEND, hostName: 'Fred' },
    [`gauntletTeams/${FRIEND}_1`]: { nickname: 'Fred' },
    [`friendMail/${FRIEND}/inbox/e`]: mail(ELDER, 'Elle'),
    [`guestbook/${FRIEND}/entries/e`]: mail(ELDER, 'Elle'),
    [`weeklyLeaderboard/2026-W51/entries/${FRIEND}`]: { nickname: 'Fred' },
    [`polls/p1/votes/${FRIEND}`]: { option: 2 },
  }
  // More parents than one page holds.
  for (let i = 0; i < 95; i++) {
    d[`gallery/more${String(i).padStart(3, '0')}`] = { creatorUid: FRIEND, creatorNickname: 'Fred', title: `p${i}` }
    d[`guestbook/Somebody${String(i).padStart(3, '0')}/entries/x`] = mail(FRIEND, 'Fred')
  }
  return d
}

// Shared things that stay without the player's name: [before, after].
export function changed() {
  const gone = 'Deleted Player'
  return {
    [`clans/team/members/${ELDER}`]: [{ nickname: 'Elle', role: 'elder', joinedAt: 9 }, { nickname: 'Elle', role: 'owner', joinedAt: 9 }],
    'clans/team': [{ leaderId: ME, leaderNickname: MY_NAME, name: 'Team' }, { leaderId: ELDER, leaderNickname: 'Elle', name: 'Team' }],
    'clanHq/team': [{ editedBy: MY_NAME, editedByUid: ME, name: 'Base' }, { editedBy: gone, editedByUid: '', name: 'Base' }],
    'marketListings/bought': [{ sellerUid: FRIEND, sellerName: 'Fred', status: 'sold', buyerUid: ME }, { sellerUid: FRIEND, sellerName: 'Fred', status: 'sold', buyerUid: 'deleted' }],
    'auctions/bids': [{ sellerUid: ME, sellerName: MY_NAME, bids: 2, bidderUid: FRIEND, bidderName: 'Fred', status: 'open' }, { sellerUid: 'deleted', sellerName: gone, bids: 2, bidderUid: FRIEND, bidderName: 'Fred', status: 'open' }],
    'auctions/theirs': [{ sellerUid: FRIEND, sellerName: 'Fred', bids: 1, bidderUid: ME, bidderName: MY_NAME, status: 'open' }, { sellerUid: FRIEND, sellerName: 'Fred', bids: 1, bidderUid: 'deleted', bidderName: gone, status: 'open' }],
    'skinTrades/11111': [{ fromUid: ME, fromName: MY_NAME, status: 'accepted', acceptorUid: FRIEND, acceptorName: 'Fred', acceptedAt: 5 }, { fromUid: 'deleted', fromName: gone, status: 'cancelled', acceptorUid: FRIEND, acceptorName: 'Fred', acceptedAt: 5 }],
    'skinTrades/22222': [{ fromUid: FRIEND, fromName: 'Fred', status: 'accepted', acceptorUid: ME, acceptorName: MY_NAME, acceptedAt: 5 }, { fromUid: FRIEND, fromName: 'Fred', status: 'open', acceptorUid: '', acceptorName: '', acceptedAt: 0 }],
    'skinTrades/33333': [{ fromUid: FRIEND, fromName: 'Fred', status: 'done', acceptorUid: ME, acceptorName: MY_NAME, acceptedAt: 5 }, { fromUid: FRIEND, fromName: 'Fred', status: 'done', acceptorUid: 'deleted', acceptorName: gone, acceptedAt: 5 }],
  }
}

export function worldBefore() {
  return { ...othersBefore(), ...mineBefore(), ...Object.fromEntries(Object.entries(changed()).map(([p, [was]]) => [p, was])) }
}
export function worldAfter() {
  return { ...othersBefore(), ...Object.fromEntries(Object.entries(changed()).map(([p, [, now]]) => [p, now])) }
}

// The game server's own notes (Realtime Database): [before, after].
export function serverBefore(now) {
  return {
    accountDeletes: { [ME]: { at: now - 15 * 86400000, due: now - 86400000 } },
    dayCopies: { items: { a: { p: 'gallery/mine', u: ME, id: 'a_b_10' }, b: { p: `clans/other/members/${ME}`, u: '', id: 'x' }, c: { p: 'gallery/theirs', u: FRIEND, id: 'c_d_10' } }, bytes: 20 },
    cheatSeen: { [ME]: 'a', [FRIEND]: 'b' },
    galleryReportDay: { [ME]: { n: 1 } },
    roleUids: { [ME]: MY_PID, [FRIEND]: FRIEND_PID },
    roles: { [MY_PID]: { r: { vip: true }, uids: { [ME]: true }, nick: MY_NAME }, [FRIEND_PID]: { r: { vip: true }, uids: { [FRIEND]: true }, nick: 'Fred' } },
    pidIps: { [MY_PID]: { abc: 1 }, [FRIEND_PID]: { def: 1 } },
    warnings: { [MY_PID]: { w: { text: 'x' } } },
    playerNotes: { [MY_PID]: { text: 'x' }, [FRIEND_PID]: { text: 'y' } },
    playerGifts: { [MY_PID]: { g: { coins: 5 } }, [FRIEND_PID]: { g: { coins: 5 } } },
    feedback: { f1: { pid: MY_PID, nick: MY_NAME, text: 'hi' }, f2: { pid: FRIEND_PID, nick: 'Fred', text: 'yo' } },
    feedbackPics: { f1: { p0: 'x' }, f2: { p0: 'y' } },
    playerReports: { r1: { target: MY_PID, targetName: MY_NAME, by: FRIEND_PID, byName: 'Fred' }, r2: { target: FRIEND_PID, targetName: 'Fred', by: MY_PID, byName: MY_NAME, who: `u_${ME}`, text: 'rude' }, r3: { target: FRIEND_PID, targetName: 'Fred', by: 'OLDID1', byName: 'x', who: `u_${ME}` } },
    idOwners: { [MY_PID]: ME, [FRIEND_PID]: FRIEND },
    codeTries: { [`u_${ME}`]: { n: 1 }, [`u_${FRIEND}`]: { n: 1 } },
    feedbackLimits: { [`u_${ME}`]: { n: 1 }, [`u_${FRIEND}`]: { n: 1 } },
    reportLimits: { [`u_${ME}`]: { n: 1 }, [`u_${FRIEND}`]: { n: 1 } },
    // By Player ID from before 2026-12-26, by account since.
    giftCodesUsed: { CODE: { [MY_PID]: 1, [FRIEND_PID]: 1 }, NEWER: { [ME]: 1, [FRIEND]: 1 } },
    pollVotes: { p: { [MY_PID]: 0, [FRIEND_PID]: 1 }, q: { [ME]: 0, [FRIEND]: 1 } },
    hallOfFame: { h1: { pid: MY_PID, name: MY_NAME }, h2: { pid: FRIEND_PID, name: 'Fred' } },
    liveConfig: { mapWeek: { code: 'MINE01', title: 'My map', by: MY_NAME }, hidden: { players: { [ME]: { name: MY_NAME, pid: MY_PID } } }, motd: { start: 1 } },
  }
}
