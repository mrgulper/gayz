// Cloud Save - Firebase Authentication (Google and other sign-ins, see
// signIn) + Firestore.
//
// Firebase's free "Spark" plan needs no credit card and no billing account
// at all - Authentication and Firestore both have generous free quotas
// well beyond what a hobby game's save-sync needs. This replaced an
// earlier Google-Identity-Services-plus-Drive-appDataFolder design after
// hitting Google Cloud Console's separate "$300 free trial" onboarding
// wall (a different product, gated behind phone/card verification) -
// Firebase Console (console.firebase.google.com) doesn't have that wall.
//
// SETUP (one-time, done by the project owner, not by players):
// 1. https://console.firebase.google.com/ -> "Create a project" -> name it
//    (e.g. "gayz") -> you can decline Google Analytics, it's not needed.
// 2. Left sidebar -> "Build" -> "Authentication" -> "Get started" ->
//    "Sign-in method" tab -> enable "Google" -> pick a support email -> Save.
//    Firebase configures the underlying OAuth client for you - no manual
//    consent-screen setup needed.
// 3. Left sidebar -> "Build" -> "Firestore Database" -> "Create database" ->
//    pick any region close to your players -> start in **production mode**
//    (not test mode - production mode denies all access by default, which
//    is the safe starting point; see FIRESTORE_SECURITY_RULES below for the
//    exact rules this project needs, paste them into the "Rules" tab).
// 4. Project Settings (gear icon, top left) -> "General" tab -> scroll to
//    "Your apps" -> click the Web icon (</>) -> register an app (any
//    nickname) -> Firebase shows a `firebaseConfig` object. Copy every
//    field into FIREBASE_CONFIG below.
// 5. None of these values are secrets - Firebase's web config only says
//    "which project is this," not "who's allowed in." Real security comes
//    from the Firestore Security Rules (step 3), which is why those matter
//    much more than keeping this object private.
// switchedOff: the Console's feature off-switches (LiveConfig.js).
import { isHidden, liveCall, switchedOff, switchedOffError } from './LiveConfig.js'
// Leaderboard functions live in Leaderboard.js; re-exported so CloudSync.xxx still works.
import { fetchLeaderboardEntryByPlayerId } from './Leaderboard.js'
import { startAppCheck } from './AppCheck.js'
import { postCounted } from './PostCounted.js'
export * from './Leaderboard.js'
// Clan functions live in Clans.js; re-exported the same way.
export * from './Clans.js'
// Pet trophies, battles, cheers and trades live in PetsOnline.js; same again.
export * from './PetsOnline.js'

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCCA9e3NAWk6MQJS-pnl-Lzq1Yn3nCZwVY',
  authDomain: 'gayz-aa69c.firebaseapp.com',
  projectId: 'gayz-aa69c',
  storageBucket: 'gayz-aa69c.firebasestorage.app',
  messagingSenderId: '539710194511',
  appId: '1:539710194511:web:51a5db83526e9445843b3a',
}

// Paste this exactly into Firebase Console -> Firestore Database -> Rules
// (replaces the earlier saves-only version - this is additive, saves/
// still works the same way). Online Features batch: global leaderboard,
// weekly-challenge leaderboard, a single incrementing global kill
// counter, and one-vote-per-account community poll voting.
//
// - leaderboard/{uid} and weeklyLeaderboard/{week}/entries/{uid}: public
//   read (that's the point of a leaderboard), but only the account that
//   owns a doc can write it, and only with plausible values - a client-
//   side edit could still lie about its own single entry, but can't
//   touch anyone else's or write absurd numbers. leaderboard/{uid} also
//   carries playerId now (Add Friend by ID's lookup field, see
//   fetchLeaderboardEntryByPlayerId) and lastActiveAt/doNotDisturb (friend
//   presence heartbeat, see updateLastActive/fetchPresence) - this rule
//   doesn't hasOnly-restrict fields at all, so the client was already free
//   to write any of these under the OLD deployed rules too; the format
//   checks added here are just optional hardening, not required for the
//   features to work - re-pasting this ruleset isn't a blocking step.
// - stats/global: public read, signed-in write, but ONLY as a small
//   incremental bump to totalKills (never a full overwrite) - the
//   pre-existing value must be a number, the new value must be strictly
//   higher, and the jump per write is capped so one call can't fake a
//   huge spike. This doc must be created once by hand (Firestore Console
//   -> Start collection -> "stats" -> doc ID "global" -> field
//   totalKills, type number, value 0) since `allow create: if false`
//   deliberately blocks clients from creating it themselves.
// - polls/{pollId}/votes/{uid}: a vote is a doc whose ID IS the voter's
//   uid, and `allow create` (never update/delete) is what actually
//   enforces one-vote-per-account - once that doc exists, the same rule
//   that let them create it now blocks them from creating it again.
//   Results are read via a COUNT aggregation query (see
//   fetchPollResults), never by downloading every vote, so read access
//   can stay public without leaking who voted for what beyond "a doc
//   with their uid exists."
// - storyVotes/{week} (WeeklyStory.js, { a, b }), outbreak/{YYYY-MM}
//   (WorldOutbreak.js, { c<i>: kills }) and worldGoal/{week} (WorldGoal.js,
//   { count }): public read, no writes. Players add to them through the
//   game's server, which limits each connection (api/_lib/worldAdd.js).
// - chatClock/{uid}_{room}: when that account last sent a message in that
//   chat, so chat can't be flooded (chatPaced).
// - stats/telemetry: same increment-only shape as stats/global, but
//   deliberately does NOT require request.auth != null - unlike the kill
//   counter, this is meant to capture usage from every visitor, not just
//   signed-in ones. hasOnly(TELEMETRY_FIELDS) caps which fields a write
//   can touch (keep this list and incrementTelemetry's TELEMETRY_FIELDS
//   in sync by hand), each field must independently be strictly
//   increasing and capped per write, same reasoning as totalKills. This
//   doc also must be created once by hand (Firestore Console -> Start
//   collection -> "stats" -> doc ID "telemetry" -> 5 number fields,
//   settingsOpened/mutatorUsed/challengeStarted/shareUsed/crtEnabled,
//   each set to 0) since `allow create: if false` blocks clients here too.
// - friendRequests/{toUid}/incoming/{fromUid}: a real incoming-friend-
//   request inbox. No manual Console setup needed here (unlike stats/
//   above) - subcollections don't need to pre-exist, the first real
//   sendFriendRequest() call creates one on the fly. Only the recipient
//   can read their own inbox (not public like leaderboard/polls); the
//   doc ID being the sender's own uid caps them to one outstanding
//   request per recipient at a time, same trick polls/{pollId}/votes
//   uses for one-vote-per-account.
export const FIRESTORE_SECURITY_RULES = `rules_version = '2';
service cloud.firestore {
  // Shared by stats/telemetry below - one field changed per write (see
  // incrementTelemetry, always a single-field updateDoc call), each field
  // independently must be a strictly-increasing int, capped per write so
  // one call can't fake a huge spike. Small cap (5, vs totalKills' 500) -
  // these are coarse UI-action counters, not per-run kill totals.
  function validTelemetryBump(field) {
    return resource.data[field] is int
      && request.resource.data[field] is int
      && request.resource.data[field] > resource.data[field]
      && request.resource.data[field] <= resource.data[field] + 5;
  }

  match /databases/{database}/documents {
    // Chat mute from the Console (2026-11-12, api/_lib/admin.js
    // mutePlayer): chatMutes/{uid} is written only by the game's server
    // (service account, skips these rules). While its until is 0 (forever)
    // or still ahead, that account's chat messages are refused.
    function chatMuted() {
      return exists(/databases/$(database)/documents/chatMutes/$(request.auth.uid))
        && (get(/databases/$(database)/documents/chatMutes/$(request.auth.uid)).data.until == 0
          || get(/databases/$(database)/documents/chatMutes/$(request.auth.uid)).data.until > request.time.toMillis());
    }

    match /chatMutes/{uid} {
      allow read: if request.auth != null && request.auth.uid == uid;
      allow write: if false;
    }

    // Private info (2026-12-25, PrivateInfo.js): no email, link or phone
    // number in what players write to each other. The game already stops
    // these and says why; this is for a changed copy of the game. It has to
    // stay looser than PrivateInfo.js (which also knows home addresses), or
    // a message would fail without a reason. own() takes the game's own
    // address and Discord out first: those are fine to share.
    function own(text) {
      return text.replace('(?i)(https?://)?gayz(-test)?[.]vercel[.]app(/([?]join=[a-z0-9]{1,12}|#sc=[a-z0-9_%.-]+)?)?([^a-z0-9_.?/#@-]|[.]?$|[.][^a-z0-9_])', ' ')
        .replace('(?i)(https?://)?discord[.]gg/kukR72Euj6([^a-z0-9_?/#@-]|$)', ' ');
    }
    function noPrivate(text) {
      let t = own(text);
      return !t.matches('(?is).*(https?://|(^|[^a-z0-9_.])www[.][a-z0-9_]|discord[.]gg).*')
        && !t.matches('(?is)(.*[^a-z0-9_@.-])?[a-z0-9_-]+([.][a-z0-9_-]+)*[.](com|net|org|xyz|ru)([^a-z0-9_].*)?')
        && !t.matches('(?is).*[a-z0-9_.+-]+@[a-z0-9_-]+([.][a-z0-9_-]+)*[.][a-z]{2,}.*')
        && !t.matches('(?s)(.*[^0-9#-])?([0-9]{9,14}[1-9]|[0-9]{8,13}[1-9]0|[0-9]{7,12}[1-9]00|[0-9]{6,11}[1-9]000|[0-9]{5,10}[1-9]0000)([^0-9-].*)?')
        && !t.matches('(?s)(.*[^0-9#-])?[(]?[0-9]{3}[)]?[ .-]{1,3}[0-9]{3}[ .-]{1,3}[0-9]{3}[1-9]([^0-9-].*)?');
    }

    // Daily posting limits (2026-12-25, PostCounted.js; the same numbers as
    // PostLimits.js). A new post has to come in one batch with today's
    // count, postDays/{uid}_{kind}: set to now, one higher than before (1
    // on a new day), and naming that very post, so one batch can't carry
    // two of them.
    function postCap(kind) {
      return {'gallery': 10, 'comment': 50, 'map': 10, 'sell': 20, 'friend': 20, 'trade': 20, 'clan': 3, 'invite': 20, 'join': 10, 'card': 20, 'mail': 60, 'sign': 20, 'tv': 3}[kind];
    }
    function counted(kind, path) {
      let mine = getAfter(/databases/$(database)/documents/postDays/$(request.auth.uid + '_' + kind)).data;
      return mine.at == request.time && mine.last == path;
    }

    match /postDays/{id} {
      allow read: if request.auth != null && id.matches(request.auth.uid + '_[a-z]+');
      allow create, update: if request.auth != null
        && request.resource.data.keys().hasOnly(['kind', 'n', 'at', 'last'])
        && request.resource.data.kind is string
        && id == request.auth.uid + '_' + request.resource.data.kind
        && request.resource.data.at == request.time
        && request.resource.data.last is string && request.resource.data.last.size() <= 400
        && request.resource.data.n is int && request.resource.data.n <= postCap(request.resource.data.kind)
        && (resource != null && math.floor(resource.data.at.toMillis() / 86400000) == math.floor(request.time.toMillis() / 86400000)
          ? request.resource.data.n == resource.data.n + 1
          : request.resource.data.n == 1);
      allow delete: if false;
    }

    // Chat pacing (2026-12-24, postChat below): one message a second per
    // account in each chat. A message has to come in one batch with the
    // sender's clock, chatClock/{uid}_{room}, set to now and naming that
    // very message (so one batch can't carry two), and the clock refuses
    // to move twice in a second. createdAt is the sender's own clock, so a
    // message dated far ahead (it would sit at the bottom of the chat for
    // good) is refused.
    function chatPaced(room, messageId) {
      let clock = getAfter(/databases/$(database)/documents/chatClock/$(request.auth.uid + '_' + room)).data;
      return clock.at == request.time
        && clock.msg == messageId
        && request.resource.data.keys().hasOnly(['uid', 'nickname', 'text', 'createdAt', 'ns', 'fr'])
        && request.resource.data.get('ns', '') is string && request.resource.data.get('ns', '').size() <= 20
        && request.resource.data.get('fr', '') is string && request.resource.data.get('fr', '').size() <= 20
        && request.resource.data.createdAt < request.time.toMillis() + 86400000;
    }

    match /chatClock/{id} {
      allow read, delete: if false;
      allow create, update: if request.auth != null
        && id in [request.auth.uid + '_global', request.auth.uid + '_server', request.auth.uid + '_clan']
        && request.resource.data.keys().hasOnly(['at', 'msg'])
        && request.resource.data.at == request.time
        && request.resource.data.msg is string && request.resource.data.msg.size() <= 40
        && (resource == null || request.time > resource.data.at + duration.value(1, 's'));
    }

    match /saves/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }

    // Map Editor builds (CloudBuilds.js, 2026-11-20): one doc per build
    // key plus a small '_index' of every key's hash - only the owner.
    match /saves/{userId}/builds/{key} {
      allow read, write: if request.auth != null && request.auth.uid == userId
        && (key == '_index' || key.matches('buildmode-[a-z0-9-]+'));
    }

    // Custom Player IDs bought in the Shop (2026-11-15, ShopIdentity.js):
    // playerIds/{ID} says which account owns that ID. Only "create" is
    // allowed, never "update", so a taken ID can't be claimed by anyone
    // else - that is what makes custom IDs unique. The owner may delete
    // their old claim when they buy a new ID.
    match /playerIds/{id} {
      allow read: if true;
      allow create: if request.auth != null
        && id.matches('[A-Z0-9]{5,10}')
        && request.resource.data.keys().hasOnly(['uid', 'at'])
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.at is int;
      allow delete: if request.auth != null && resource.data.uid == request.auth.uid;
    }

    match /leaderboard/{userId} {
      allow read: if true;
      // The online heartbeat (updateLastActive, 2026-11-11): a write that
      // only touches lastActiveAt/doNotDisturb/manualIdle is allowed on its
      // own, even before the player's first finished game has created the
      // full doc with bestNight etc. Before this, a brand-new signed-in
      // player's heartbeat was rejected, so the homepage "players online"
      // counter skipped them. A presence-only doc has no bestNight, so the
      // leaderboard's orderBy queries never list it.
      allow write: if request.auth != null && request.auth.uid == userId
        && request.resource.data.diff(resource == null ? {} : resource.data).affectedKeys().hasOnly(['lastActiveAt', 'doNotDisturb', 'manualIdle'])
        && request.resource.data.lastActiveAt is int
        && (!('doNotDisturb' in request.resource.data) || request.resource.data.doNotDisturb is bool)
        && (!('manualIdle' in request.resource.data) || request.resource.data.manualIdle is bool);
      // Only the fields _pushOnlineStats (OnlineUI.js) sends: a new one there
      // needs a place in this list, with its own check.
      allow write: if request.auth != null && request.auth.uid == userId
        && request.resource.data.keys().hasOnly(['name', 'ns', 'playerId', 'region', 'bio', 'updatedAt', 'lastActiveAt', 'doNotDisturb', 'manualIdle', 'hideCoins', 'hideClan',
          'bestNight', 'bestKills', 'bestKillStreak', 'achievementCount', 'totalKills', 'totalDeaths', 'totalRuns', 'xp', 'lifetimePlaytimeSeconds', 'longestSurvivalMs',
          'clanId', 'clanTag', 'clanXp', 'clanXpClan', 'clanXpMonth', 'cwClan', 'cwW', 'cwPW', 'cwM', 'cwPM', 'cwWP', 'cwPWP', 'cwMP', 'cwPMP',
          'speedrunMs', 'parkourMs', 'duelRating', 'duelWins', 'favoriteClass', 'favoriteDifficulty', 'lastRunSurvived', 'lastRunNight', 'lastRunKills', 'lastRunCoins',
          'bestRunNight', 'bestRunKills', 'bestRunCoins', 'bestRunDifficulty', 'bestRunLoadout', 'firstPlayedDate', 'accountCreatedAt', 'todayKills', 'todayMinutes'])
        && (!('ns' in request.resource.data) || (request.resource.data.ns is string && request.resource.data.ns.size() <= 20))
        && (!('updatedAt' in request.resource.data) || request.resource.data.updatedAt is int)
        && (!('hideCoins' in request.resource.data) || request.resource.data.hideCoins is bool)
        && (!('hideClan' in request.resource.data) || request.resource.data.hideClan is bool)
        && (!('totalKills' in request.resource.data) || (request.resource.data.totalKills is int && request.resource.data.totalKills >= 0 && request.resource.data.totalKills < 1000000000))
        && request.resource.data.bestNight is int && request.resource.data.bestNight >= 0 && request.resource.data.bestNight < 1000
        && request.resource.data.bestKills is int && request.resource.data.bestKills >= 0 && request.resource.data.bestKills < 1000000
        && request.resource.data.bestKillStreak is int && request.resource.data.bestKillStreak >= 0 && request.resource.data.bestKillStreak < 100000
        && request.resource.data.achievementCount is int && request.resource.data.achievementCount >= 0 && request.resource.data.achievementCount <= 1000
        // The shown name (2026-11-19 Firebase check): was never checked, so
        // anyone could write a huge one. Nicknames are 16 at most.
        && (!('name' in request.resource.data) || (request.resource.data.name is string && request.resource.data.name.size() <= 24))
        && (!('region' in request.resource.data) || request.resource.data.region in ['na', 'eu', 'asia', 'sa', 'oceania', 'africa'])
        && (!('playerId' in request.resource.data) || (request.resource.data.playerId is string && request.resource.data.playerId.matches('[A-Z0-9]{5,10}')
          && (!exists(/databases/$(database)/documents/playerIds/$(request.resource.data.playerId))
            || get(/databases/$(database)/documents/playerIds/$(request.resource.data.playerId)).data.uid == request.auth.uid)))
        && (!('lastActiveAt' in request.resource.data) || request.resource.data.lastActiveAt is int)
        && (!('doNotDisturb' in request.resource.data) || request.resource.data.doNotDisturb is bool)
        && (!('manualIdle' in request.resource.data) || request.resource.data.manualIdle is bool)
        && (!('clanId' in request.resource.data) || (request.resource.data.clanId is string && request.resource.data.clanId.size() > 0 && request.resource.data.clanId.size() <= 40))
        && (!('clanTag' in request.resource.data) || (request.resource.data.clanTag is string && request.resource.data.clanTag.size() <= 4))
        // Speedrun mode's best time in ms (Speedrun.js, 2026-11-01).
        && (!('speedrunMs' in request.resource.data) || (request.resource.data.speedrunMs is int && request.resource.data.speedrunMs >= 1000 && request.resource.data.speedrunMs < 36000000))
        // The Duel Arena's rating and wins (PartyDuel.js, 2026-11-02).
        && (!('duelRating' in request.resource.data) || (request.resource.data.duelRating is int && request.resource.data.duelRating >= 0 && request.resource.data.duelRating < 100000))
        && (!('duelWins' in request.resource.data) || (request.resource.data.duelWins is int && request.resource.data.duelWins >= 0 && request.resource.data.duelWins < 100000))
        // The Obstacle Course's best time in ms (PartyParkour.js, 2026-11-02).
        && (!('parkourMs' in request.resource.data) || (request.resource.data.parkourMs is int && request.resource.data.parkourMs >= 1000 && request.resource.data.parkourMs < 36000000))
        // XP and this month's clan XP (Xp.js, 2026-10-23).
        && (!('xp' in request.resource.data) || (request.resource.data.xp is int && request.resource.data.xp >= 0 && request.resource.data.xp < 1000000000))
        && (!('clanXp' in request.resource.data) || (request.resource.data.clanXp is int && request.resource.data.clanXp >= 0 && request.resource.data.clanXp < 100000000))
        && (!('clanXpClan' in request.resource.data) || (request.resource.data.clanXpClan is string && request.resource.data.clanXpClan.size() > 0 && request.resource.data.clanXpClan.size() <= 40))
        && (!('clanXpMonth' in request.resource.data) || (request.resource.data.clanXpMonth is string && request.resource.data.clanXpMonth.size() == 7))
        // Clan War points in hundredths, this and last week / month (ClanWar.js, 2026-11-20).
        && (!('cwClan' in request.resource.data) || (request.resource.data.cwClan is string && request.resource.data.cwClan.size() > 0 && request.resource.data.cwClan.size() <= 40))
        && (!('cwW' in request.resource.data) || (request.resource.data.cwW is string && request.resource.data.cwW.size() == 10))
        && (!('cwPW' in request.resource.data) || (request.resource.data.cwPW is string && request.resource.data.cwPW.size() == 10))
        && (!('cwM' in request.resource.data) || (request.resource.data.cwM is string && request.resource.data.cwM.size() == 7))
        && (!('cwPM' in request.resource.data) || (request.resource.data.cwPM is string && request.resource.data.cwPM.size() == 7))
        && (!('cwWP' in request.resource.data) || (request.resource.data.cwWP is int && request.resource.data.cwWP >= 0 && request.resource.data.cwWP < 100000000))
        && (!('cwPWP' in request.resource.data) || (request.resource.data.cwPWP is int && request.resource.data.cwPWP >= 0 && request.resource.data.cwPWP < 100000000))
        && (!('cwMP' in request.resource.data) || (request.resource.data.cwMP is int && request.resource.data.cwMP >= 0 && request.resource.data.cwMP < 100000000))
        && (!('cwPMP' in request.resource.data) || (request.resource.data.cwPMP is int && request.resource.data.cwPMP >= 0 && request.resource.data.cwPMP < 100000000))
        // Bio/Motto/Your Stats (2026-09-22) - moved from a Hidden-only tab
        // to Shown to Public, so these are now real public fields, not
        // just a display-only tab label. bio/motto are the only genuinely
        // freeform fields on this whole doc - bounded to their input's own
        // 5000 (raised from 250, 2026-09-23 "no limit" request) - same
        // number Game.js already slices to client-side, enforced here too
        // since the client-side cap alone is not trustworthy. Motto's own
        // rule removed the same day - the feature itself is gone, so the
        // field is never sent anymore (an old already-synced doc keeping
        // a stale motto value doesn't need a rule to reject it, nothing
        // reads that field client-side anymore either).
        && (!('bio' in request.resource.data) || (request.resource.data.bio is string && request.resource.data.bio.size() <= 5000))
        && (!('totalDeaths' in request.resource.data) || (request.resource.data.totalDeaths is int && request.resource.data.totalDeaths >= 0 && request.resource.data.totalDeaths < 1000000))
        && (!('totalRuns' in request.resource.data) || (request.resource.data.totalRuns is int && request.resource.data.totalRuns >= 0 && request.resource.data.totalRuns < 1000000))
        && (!('lifetimePlaytimeSeconds' in request.resource.data) || (request.resource.data.lifetimePlaytimeSeconds is int && request.resource.data.lifetimePlaytimeSeconds >= 0 && request.resource.data.lifetimePlaytimeSeconds < 315360000))
        && (!('longestSurvivalMs' in request.resource.data) || (request.resource.data.longestSurvivalMs is int && request.resource.data.longestSurvivalMs >= 0 && request.resource.data.longestSurvivalMs < 999999999))
        && (!('favoriteClass' in request.resource.data) || request.resource.data.favoriteClass in ['balanced', 'runner', 'tank'])
        && (!('favoriteDifficulty' in request.resource.data) || request.resource.data.favoriteDifficulty in ['easy', 'normal', 'hard', 'nightmare', 'apex'])
        && (!('lastRunSurvived' in request.resource.data) || request.resource.data.lastRunSurvived is bool)
        && (!('lastRunNight' in request.resource.data) || (request.resource.data.lastRunNight is int && request.resource.data.lastRunNight >= 0 && request.resource.data.lastRunNight < 1000))
        && (!('lastRunKills' in request.resource.data) || (request.resource.data.lastRunKills is int && request.resource.data.lastRunKills >= 0 && request.resource.data.lastRunKills < 1000000))
        && (!('lastRunCoins' in request.resource.data) || (request.resource.data.lastRunCoins is int && request.resource.data.lastRunCoins >= 0 && request.resource.data.lastRunCoins < 100000000))
        && (!('bestRunNight' in request.resource.data) || (request.resource.data.bestRunNight is int && request.resource.data.bestRunNight >= 0 && request.resource.data.bestRunNight < 1000))
        && (!('bestRunKills' in request.resource.data) || (request.resource.data.bestRunKills is int && request.resource.data.bestRunKills >= 0 && request.resource.data.bestRunKills < 1000000))
        && (!('bestRunCoins' in request.resource.data) || (request.resource.data.bestRunCoins is int && request.resource.data.bestRunCoins >= 0 && request.resource.data.bestRunCoins < 100000000))
        && (!('bestRunDifficulty' in request.resource.data) || request.resource.data.bestRunDifficulty in ['easy', 'normal', 'hard', 'nightmare', 'apex'])
        && (!('bestRunLoadout' in request.resource.data) || request.resource.data.bestRunLoadout in ['balanced', 'runner', 'tank'])
        && (!('firstPlayedDate' in request.resource.data) || (request.resource.data.firstPlayedDate is string && request.resource.data.firstPlayedDate.size() <= 10))
        && (!('accountCreatedAt' in request.resource.data) || request.resource.data.accountCreatedAt is int)
        && (!('todayKills' in request.resource.data) || (request.resource.data.todayKills is int && request.resource.data.todayKills >= 0 && request.resource.data.todayKills < 1000000))
        && (!('todayMinutes' in request.resource.data) || (request.resource.data.todayMinutes is int && request.resource.data.todayMinutes >= 0 && request.resource.data.todayMinutes < 100000));
    }

    match /clans/{clanId} {
      allow read: if true;
      // name.matches() requires a FULL match (like Java's Pattern.matches,
      // not find) - [ -~] is the entire printable-ASCII range (space
      // through tilde: every letter, digit, and standard keyboard symbol),
      // so this blocks accented/Unicode lookalikes, emoji, and zalgo-style
      // combining marks without needing an explicit denylist. nameLower
      // must genuinely be the lowercase of name (not just any string) so
      // a client can't desync the two and dodge the case-insensitive
      // uniqueness check fetchClanByName relies on.
      allow create: if request.auth != null
        && counted('clan', 'clans/' + clanId)
        && request.resource.data.keys().hasOnly(['name', 'nameLower', 'tag', 'leaderId', 'leaderNickname', 'createdAt'])
        && request.resource.data.leaderId == request.auth.uid
        && request.resource.data.name is string && request.resource.data.name.size() > 0 && request.resource.data.name.size() <= 24
        && request.resource.data.name.matches('[ -~]+')
        && request.resource.data.nameLower is string && request.resource.data.nameLower == request.resource.data.name.lower()
        // tag is no longer collected at creation (dropped per request - it
        // was never actually shown anywhere) - kept optional rather than
        // removed outright so an old clan's already-stored tag field isn't
        // treated as invalid on some future update.
        && (!('tag' in request.resource.data) || (request.resource.data.tag is string && request.resource.data.tag.size() <= 4))
        && request.resource.data.leaderNickname is string && request.resource.data.leaderNickname.size() > 0 && request.resource.data.leaderNickname.size() <= 16
        && request.resource.data.createdAt is int;
      // leaderId is normally pinned to its existing value, but a hand-off
      // may change it - only onto a uid that ALREADY holds role 'owner' in
      // members/ (see transferClanLeadership: that write always lands
      // first, so this is really just confirming the hand-off already
      // happened rather than letting the client hand leadership to
      // someone arbitrary).
      allow update: if request.auth != null && request.auth.uid == resource.data.leaderId
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['name', 'nameLower', 'tag', 'leaderId', 'leaderNickname'])
        && (!('leaderNickname' in request.resource.data) || (request.resource.data.leaderNickname is string && request.resource.data.leaderNickname.size() <= 16))
        && (request.resource.data.leaderId == resource.data.leaderId
          || get(/databases/$(database)/documents/clans/$(clanId)/members/$(request.resource.data.leaderId)).data.role == 'owner')
        && request.resource.data.name is string && request.resource.data.name.size() > 0 && request.resource.data.name.size() <= 24
        && request.resource.data.name.matches('[ -~]+')
        && request.resource.data.nameLower is string && request.resource.data.nameLower == request.resource.data.name.lower()
        && (!('tag' in request.resource.data) || (request.resource.data.tag is string && request.resource.data.tag.size() <= 4));
      allow delete: if request.auth != null && request.auth.uid == resource.data.leaderId;
    }

    match /clans/{clanId}/members/{uid} {
      allow read: if true;
      allow create: if request.auth != null
        && request.resource.data.keys().hasOnly(['nickname', 'joinedAt', 'role'])
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 16
        && request.resource.data.joinedAt is int
        && request.resource.data.role in ['owner', 'elder', 'member']
        && (
          (request.auth.uid == uid && request.resource.data.role == 'owner'
            && request.auth.uid == get(/databases/$(database)/documents/clans/$(clanId)).data.leaderId)
          || (request.auth.uid == uid && request.resource.data.role == 'member'
            && exists(/databases/$(database)/documents/clanInvites/$(request.auth.uid)/incoming/$(clanId)))
          || (request.resource.data.role == 'member'
            && get(/databases/$(database)/documents/clans/$(clanId)/members/$(request.auth.uid)).data.role in ['owner', 'elder'])
        );
      // Owner can promote/demote to elder/member as before, plus hand off
      // 'owner' itself to someone else (never to themselves - that would
      // be a no-op that could otherwise dodge the "leave" flow's own
      // delete-your-own-doc path).
      allow update: if request.auth != null
        && get(/databases/$(database)/documents/clans/$(clanId)/members/$(request.auth.uid)).data.role == 'owner'
        && (request.resource.data.role in ['elder', 'member']
          || (request.resource.data.role == 'owner' && uid != request.auth.uid))
        && request.resource.data.keys().hasOnly(['nickname', 'joinedAt', 'role'])
        && request.resource.data.nickname == resource.data.nickname
        && request.resource.data.joinedAt == resource.data.joinedAt;
      allow delete: if request.auth != null
        && (request.auth.uid == uid
          || (resource.data.role != 'owner'
            && get(/databases/$(database)/documents/clans/$(clanId)/members/$(request.auth.uid)).data.role in ['owner', 'elder']));
    }

    match /clans/{clanId}/joinRequests/{uid} {
      allow read: if request.auth != null
        && (request.auth.uid == uid
          || get(/databases/$(database)/documents/clans/$(clanId)/members/$(request.auth.uid)).data.role in ['owner', 'elder']);
      allow create: if request.auth != null && request.auth.uid == uid
        && counted('join', 'clans/' + clanId + '/joinRequests/' + uid)
        && request.resource.data.keys().hasOnly(['nickname', 'requestedAt'])
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 16
        && request.resource.data.requestedAt is int;
      allow delete: if request.auth != null
        && (request.auth.uid == uid
          || get(/databases/$(database)/documents/clans/$(clanId)/members/$(request.auth.uid)).data.role in ['owner', 'elder']);
      allow update: if false;
    }

    // Clan chat - members only (read AND write), messages are create-only
    // once sent (no client-side edit/delete). No rate-limit enforced here
    // server-side - see CloudSync.js's own comment on this same trust
    // trade-off.
    match /clans/{clanId}/messages/{messageId} {
      allow read: if request.auth != null
        && exists(/databases/$(database)/documents/clans/$(clanId)/members/$(request.auth.uid));
      allow create: if request.auth != null
        && exists(/databases/$(database)/documents/clans/$(clanId)/members/$(request.auth.uid))
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 16
        && request.resource.data.text is string && request.resource.data.text.size() > 0 && request.resource.data.text.size() <= 300
        && noPrivate(request.resource.data.text)
        && request.resource.data.createdAt is int
        && chatPaced('clan', messageId)
        && !chatMuted();
      allow update, delete: if false;
    }

    // Global chat - anyone signed in can read (public, like the
    // leaderboard) or post. No word filtering by design (see the design
    // conversation) - just shape/length checks, and no private info.
    match /globalChat/{messageId} {
      allow read: if true;
      allow create: if request.auth != null
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 16
        && request.resource.data.text is string && request.resource.data.text.size() > 0 && request.resource.data.text.size() <= 300
        && noPrivate(request.resource.data.text)
        && request.resource.data.createdAt is int
        && chatPaced('global', messageId)
        && !chatMuted();
      allow update, delete: if false;
    }

    // Server chat (homepage "Global" panel) - a separate chat room from
    // globalChat above, same rules/shape (see sendServerChatMessage's
    // own comment for why this is a second collection, not the same one).
    match /serverChat/{messageId} {
      allow read: if true;
      allow create: if request.auth != null
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 16
        && request.resource.data.text is string && request.resource.data.text.size() > 0 && request.resource.data.text.size() <= 300
        && noPrivate(request.resource.data.text)
        && request.resource.data.createdAt is int
        && chatPaced('server', messageId)
        && !chatMuted();
      allow update, delete: if false;
    }

    // Clan HQ (ClanHq.js, 2026-12-03): one shared Map Editor build per
    // clan, its banner and the trophies it has earned. Members read and
    // save it; only the owner or an elder changes the banner; whoever
    // saves the build must sign it as themselves; the leader deletes it
    // when the clan closes.
    match /clanHq/{clanId} {
      function hqMember() {
        return request.auth != null
          && exists(/databases/$(database)/documents/clans/$(clanId)/members/$(request.auth.uid));
      }
      function hqManager() {
        return get(/databases/$(database)/documents/clans/$(clanId)/members/$(request.auth.uid)).data.role in ['owner', 'elder'];
      }
      function hqShape(d) {
        return d.keys().hasOnly(['name', 'data', 'blockCount', 'editedBy', 'editedByUid', 'updatedAt', 'banner', 'tr'])
          && (!('name' in d) || (d.name is string && d.name.size() > 0 && d.name.size() <= 30))
          && (!('data' in d) || (d.data is string && d.data.size() > 0 && d.data.size() <= 900000))
          && (!('blockCount' in d) || (d.blockCount is int && d.blockCount >= 0 && d.blockCount <= 200000))
          && (!('editedBy' in d) || (d.editedBy is string && d.editedBy.size() > 0 && d.editedBy.size() <= 24))
          && (!('editedByUid' in d) || d.editedByUid is string)
          && (!('updatedAt' in d) || d.updatedAt is int)
          && (!('tr' in d) || (d.tr is list && d.tr.size() <= 20))
          && (!('banner' in d) || (d.banner is map && d.banner.keys().hasOnly(['bg', 'p', 'e', 'ec'])
            && d.banner.bg is int && d.banner.bg >= 0 && d.banner.bg <= 9
            && d.banner.p is int && d.banner.p >= 0 && d.banner.p <= 5
            && d.banner.e is int && d.banner.e >= 0 && d.banner.e <= 5
            && d.banner.ec is int && d.banner.ec >= 0 && d.banner.ec <= 9));
      }
      allow read: if hqMember();
      allow delete: if request.auth != null
        && get(/databases/$(database)/documents/clans/$(clanId)).data.leaderId == request.auth.uid;
      allow create: if hqMember() && hqShape(request.resource.data)
        && (!('banner' in request.resource.data) || hqManager())
        && (!('data' in request.resource.data) || request.resource.data.get('editedByUid', '') == request.auth.uid);
      allow update: if hqMember() && hqShape(request.resource.data)
        && (request.resource.data.get('banner', null) == resource.data.get('banner', null) || hqManager())
        && (request.resource.data.get('data', '') == resource.data.get('data', '') || request.resource.data.get('editedByUid', '') == request.auth.uid);
    }

    match /clanInvites/{toUid}/incoming/{clanId} {
      allow read: if request.auth != null && request.auth.uid == toUid;
      allow create: if request.auth != null
        && get(/databases/$(database)/documents/clans/$(clanId)/members/$(request.auth.uid)).data.role in ['owner', 'elder']
        && counted('invite', 'clanInvites/' + toUid + '/incoming/' + clanId)
        && request.resource.data.keys().hasOnly(['clanName', 'invitedAt'])
        && request.resource.data.clanName is string && request.resource.data.clanName.size() > 0 && request.resource.data.clanName.size() <= 24
        && request.resource.data.invitedAt is int;
      allow delete: if request.auth != null
        && (request.auth.uid == toUid
          || get(/databases/$(database)/documents/clans/$(clanId)/members/$(request.auth.uid)).data.role in ['owner', 'elder']);
      allow update: if false;
    }

    // Old shared builds (sharedMaps took over): no new ones.
    match /communityBuilds/{buildId} {
      allow read: if true;
      allow create: if false;
      allow update: if request.auth != null && request.auth.uid == resource.data.creatorUid
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['name'])
        && request.resource.data.name is string && request.resource.data.name.size() > 0 && request.resource.data.name.size() <= 24;
      allow delete: if request.auth != null && request.auth.uid == resource.data.creatorUid;
    }

    // Player Market (2026-10-01) - players list their own skins; another
    // player buying flips status to 'sold', and the seller's client later
    // flips claimed to true when it collects the coins (see Game.js's
    // _claimMarketSales). Coins/skins themselves live in each player's own
    // save, same client-trust model as the rest of this game.
    match /marketListings/{listingId} {
      allow read: if true;
      allow create: if request.auth != null
        && counted('sell', 'marketListings/' + listingId)
        && request.resource.data.keys().hasOnly(['sellerUid', 'sellerName', 'skinId', 'price', 'createdAt', 'status', 'claimed'])
        && request.resource.data.sellerUid == request.auth.uid
        && request.resource.data.sellerName is string && request.resource.data.sellerName.size() > 0 && request.resource.data.sellerName.size() <= 24
        && request.resource.data.skinId is string && request.resource.data.skinId.size() > 0 && request.resource.data.skinId.size() <= 40
        && request.resource.data.price is int && request.resource.data.price >= 1 && request.resource.data.price <= 10000000
        && request.resource.data.createdAt is int
        && request.resource.data.status == 'active'
        && request.resource.data.claimed == false;
      allow update: if request.auth != null && (
        (resource.data.status == 'active' && request.auth.uid != resource.data.sellerUid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'buyerUid', 'soldAt'])
          && request.resource.data.status == 'sold'
          && request.resource.data.buyerUid == request.auth.uid
          && request.resource.data.soldAt is int)
        || (resource.data.status == 'active' && request.auth.uid == resource.data.sellerUid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status'])
          && request.resource.data.status == 'cancelled')
        || (resource.data.status == 'sold' && resource.data.claimed == false && request.auth.uid == resource.data.sellerUid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['claimed'])
          && request.resource.data.claimed == true));
      allow delete: if request.auth != null && request.auth.uid == resource.data.sellerUid && resource.data.status != 'active';
    }

    // Auction House (AuctionHouse.js, 2026-12-03). auctions/{id}: a
    // seller puts one skin up with a start price and an end time (server
    // clock). Moves: someone who isn't the seller and isn't already on top
    // bids higher before the end (a bid in the last minute pushes the end
    // up to ~1 minute later); the seller takes it back while nobody has
    // bid; after the end the seller collects once (sellerPaid). Each
    // bidder's coins are held in auctionHolds/{id}_{uid}, written in the
    // same batch as the bid (amount == the new top bid). A hold is
    // collected once (settled false -> true), and only when its owner is
    // no longer on top or the auction is over - so nobody gets their coins
    // back while still winning. Coins/skins live in each player's own save.
    match /auctions/{auctionId} {
      allow read: if true;
      allow create: if request.auth != null
        && counted('sell', 'auctions/' + auctionId)
        && request.resource.data.keys().hasOnly(['sellerUid', 'sellerName', 'skinId', 'startPrice', 'bid', 'bidderUid', 'bidderName', 'bids', 'createdAt', 'endsAt', 'status', 'sellerPaid'])
        && request.resource.data.keys().hasAll(['sellerUid', 'sellerName', 'skinId', 'startPrice', 'bid', 'bidderUid', 'bidderName', 'bids', 'createdAt', 'endsAt', 'status', 'sellerPaid'])
        && request.resource.data.sellerUid == request.auth.uid
        && request.resource.data.sellerName is string && request.resource.data.sellerName.size() > 0 && request.resource.data.sellerName.size() <= 24
        && request.resource.data.skinId is string && request.resource.data.skinId.size() > 0 && request.resource.data.skinId.size() <= 40
        && request.resource.data.startPrice is int && request.resource.data.startPrice >= 1 && request.resource.data.startPrice <= 10000000
        && request.resource.data.bid == 0 && request.resource.data.bids == 0
        && request.resource.data.bidderUid == '' && request.resource.data.bidderName == ''
        && request.resource.data.createdAt is int
        && request.resource.data.endsAt is int
        && request.resource.data.endsAt >= request.time.toMillis() + 1800000
        && request.resource.data.endsAt <= request.time.toMillis() + 87000000
        && request.resource.data.status == 'open'
        && request.resource.data.sellerPaid == false;
      allow update: if request.auth != null && (
        (resource.data.status == 'open'
          && request.time.toMillis() < resource.data.endsAt
          && request.auth.uid != resource.data.sellerUid
          && request.auth.uid != resource.data.bidderUid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['bid', 'bidderUid', 'bidderName', 'bids', 'endsAt'])
          && request.resource.data.bidderUid == request.auth.uid
          && request.resource.data.bidderName is string && request.resource.data.bidderName.size() > 0 && request.resource.data.bidderName.size() <= 24
          && request.resource.data.bid is int && request.resource.data.bid <= 10000000
          && request.resource.data.bid > resource.data.bid
          && request.resource.data.bid >= resource.data.startPrice
          && request.resource.data.bids == resource.data.bids + 1
          && request.resource.data.endsAt is int
          && request.resource.data.endsAt >= resource.data.endsAt
          && (request.resource.data.endsAt == resource.data.endsAt || request.resource.data.endsAt <= request.time.toMillis() + 120000)
          && getAfter(/databases/$(database)/documents/auctionHolds/$(auctionId + '_' + request.auth.uid)).data.amount == request.resource.data.bid
          && getAfter(/databases/$(database)/documents/auctionHolds/$(auctionId + '_' + request.auth.uid)).data.settled == false)
        || (resource.data.status == 'open' && request.auth.uid == resource.data.sellerUid
          && resource.data.bids == 0
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'sellerPaid'])
          && request.resource.data.status == 'cancelled' && request.resource.data.sellerPaid == true)
        || (resource.data.status == 'open' && request.auth.uid == resource.data.sellerUid
          && resource.data.sellerPaid == false
          && request.time.toMillis() >= resource.data.endsAt
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['sellerPaid'])
          && request.resource.data.sellerPaid == true));
      allow delete: if false;
    }

    match /auctionHolds/{holdId} {
      function holdAuction() {
        return /databases/$(database)/documents/auctions/$(resource.data.auctionId);
      }
      function holdShape(d) {
        return d.keys().hasOnly(['uid', 'auctionId', 'amount', 'settled', 'at'])
          && d.keys().hasAll(['uid', 'auctionId', 'amount', 'settled', 'at'])
          && d.uid == request.auth.uid
          && d.auctionId is string && holdId == d.auctionId + '_' + request.auth.uid
          && d.amount is int && d.amount >= 1 && d.amount <= 10000000
          && d.at is int
          && d.settled == false
          && getAfter(/databases/$(database)/documents/auctions/$(d.auctionId)).data.bidderUid == request.auth.uid
          && getAfter(/databases/$(database)/documents/auctions/$(d.auctionId)).data.bid == d.amount
          && getAfter(/databases/$(database)/documents/auctions/$(d.auctionId)).data.bids == get(/databases/$(database)/documents/auctions/$(d.auctionId)).data.bids + 1;
      }
      allow read: if request.auth != null && resource.data.uid == request.auth.uid;
      allow create: if request.auth != null && holdShape(request.resource.data);
      allow update: if request.auth != null && resource.data.uid == request.auth.uid && (
        holdShape(request.resource.data)
        || (resource.data.settled == false
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['settled'])
          && request.resource.data.settled == true
          && (get(holdAuction()).data.bidderUid != request.auth.uid
            || request.time.toMillis() >= get(holdAuction()).data.endsAt
            || get(holdAuction()).data.status != 'open')));
      allow delete: if false;
    }

    // Skin Trades (SkinTrade.js, 2026-11-23): Kirka-style /trade in Global
    // chat. The doc id is the 5-digit trade code. Anyone reads; the poster
    // creates it open. Then only these moves: someone else accepts (open ->
    // accepted, as themselves), the accepter backs out (accepted -> open),
    // the poster confirms (accepted -> done) or cancels (open/accepted ->
    // cancelled), and the accepter collects once (acceptorPaid false ->
    // true, after done or cancelled). Never deleted, so a code is never
    // reused. Skins themselves live in each player's own save.
    match /skinTrades/{code} {
      allow read: if true;
      allow create: if request.auth != null
        && code.matches('^[0-9]{5}$')
        && counted('trade', 'skinTrades/' + code)
        && request.resource.data.keys().hasOnly(['code', 'fromUid', 'fromName', 'give', 'want', 'status', 'createdAt', 'acceptorUid', 'acceptorName', 'acceptedAt', 'doneAt', 'acceptorPaid'])
        && request.resource.data.keys().hasAll(['code', 'fromUid', 'fromName', 'give', 'want', 'status', 'createdAt', 'acceptorUid', 'acceptorName', 'acceptedAt', 'doneAt', 'acceptorPaid'])
        && request.resource.data.code == code
        && request.resource.data.fromUid == request.auth.uid
        && request.resource.data.fromName is string && request.resource.data.fromName.size() > 0 && request.resource.data.fromName.size() <= 24
        && request.resource.data.give is string && request.resource.data.give.size() > 0 && request.resource.data.give.size() <= 40
        && request.resource.data.want is string && request.resource.data.want.size() > 0 && request.resource.data.want.size() <= 40
        && request.resource.data.give != request.resource.data.want
        && request.resource.data.status == 'open'
        && request.resource.data.createdAt is int
        && request.resource.data.acceptorUid == '' && request.resource.data.acceptorName == ''
        && request.resource.data.acceptedAt == 0 && request.resource.data.doneAt == 0
        && request.resource.data.acceptorPaid == false;
      allow update: if request.auth != null && (
        (resource.data.status == 'open' && request.auth.uid != resource.data.fromUid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'acceptorUid', 'acceptorName', 'acceptedAt'])
          && request.resource.data.status == 'accepted'
          && request.resource.data.acceptorUid == request.auth.uid
          && request.resource.data.acceptorName is string && request.resource.data.acceptorName.size() > 0 && request.resource.data.acceptorName.size() <= 24
          && request.resource.data.acceptedAt is int)
        || (resource.data.status == 'accepted' && request.auth.uid == resource.data.acceptorUid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'acceptorUid', 'acceptorName', 'acceptedAt'])
          && request.resource.data.status == 'open'
          && request.resource.data.acceptorUid == '' && request.resource.data.acceptorName == '' && request.resource.data.acceptedAt == 0)
        || (resource.data.status == 'accepted' && request.auth.uid == resource.data.fromUid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'doneAt'])
          && request.resource.data.status == 'done' && request.resource.data.doneAt is int)
        || (resource.data.status in ['open', 'accepted'] && request.auth.uid == resource.data.fromUid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status'])
          && request.resource.data.status == 'cancelled')
        || (resource.data.status in ['done', 'cancelled'] && request.auth.uid == resource.data.acceptorUid
          && resource.data.acceptorPaid == false
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['acceptorPaid'])
          && request.resource.data.acceptorPaid == true));
      allow delete: if false;
    }

    // Shared maps (2026-10-04): a Map Editor map anyone can open by its
    // 6-letter code (the doc id), or from the Community Maps list. Likes are
    // one doc per account (create only - that's what keeps it to one like
    // each), and the likes counter may only go up by one in the same write
    // that creates your like doc. Plays may go up by one at a time.
    match /sharedMaps/{code} {
      allow read: if true;
      allow create: if request.auth != null
        && code.matches('^[A-Z0-9]{6}$')
        && counted('map', 'sharedMaps/' + code)
        && request.resource.data.keys().hasOnly(['name', 'creatorUid', 'creatorNickname', 'base', 'data', 'blockCount', 'createdAt', 'likes', 'plays'])
        && request.resource.data.creatorUid == request.auth.uid
        && request.resource.data.name is string && request.resource.data.name.size() > 0 && request.resource.data.name.size() <= 30
        && request.resource.data.creatorNickname is string && request.resource.data.creatorNickname.size() > 0 && request.resource.data.creatorNickname.size() <= 24
        && request.resource.data.base in ['blank', 'map3']
        && request.resource.data.data is string && request.resource.data.data.size() <= 900000
        && request.resource.data.blockCount is int && request.resource.data.blockCount >= 0
        && request.resource.data.createdAt is int
        && request.resource.data.likes == 0 && request.resource.data.plays == 0;
      allow update: if (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['plays'])
          && request.resource.data.plays == resource.data.plays + 1)
        || (request.auth != null
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['likes'])
          && request.resource.data.likes == resource.data.likes + 1
          && !exists(/databases/$(database)/documents/sharedMaps/$(code)/likes/$(request.auth.uid))
          && existsAfter(/databases/$(database)/documents/sharedMaps/$(code)/likes/$(request.auth.uid)));
      allow delete: if request.auth != null && request.auth.uid == resource.data.creatorUid;
    }

    // Deathmatch Custom arenas (2026-11-28): a host's Map Editor build cut
    // to the Deathmatch arena, for the guests in their party. One doc per
    // account (its own uid), only its owner writes it; anyone reads it.
    match /dmArenas/{uid} {
      allow read: if true;
      allow create, update: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['data', 'hash', 'updatedAt'])
        && request.resource.data.data is string && request.resource.data.data.size() <= 900000
        && request.resource.data.hash is string && request.resource.data.hash.size() <= 40
        && request.resource.data.updatedAt is int;
      allow delete: if request.auth != null && request.auth.uid == uid;
    }

    match /sharedMaps/{code}/likes/{uid} {
      allow read: if true;
      allow create: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['likedAt'])
        && request.resource.data.likedAt is int;
      allow update, delete: if false;
    }

    match /sharedMaps/{code}/reports/{uid} {
      allow read: if request.auth != null && request.auth.uid == uid;
      allow create: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['reportedAt'])
        && request.resource.data.reportedAt is int;
      allow update, delete: if false;
    }

    // Ghost teams (2026-10-31, Creatures.js / TeamUI.js): each account's
    // battle team, saved when it starts a battle, for other players to
    // fight. Anyone reads them; only you write your own. The creatures in
    // it are checked again by whoever reads it (Creatures.unpackTeam).
    match /ghostTeams/{uid} {
      allow read: if true;
      allow create, update: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['nickname', 'team', 'power', 'wins', 'updatedAt'])
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 24
        && request.resource.data.team is list && request.resource.data.team.size() > 0 && request.resource.data.team.size() <= 10
        && request.resource.data.power is int && request.resource.data.power >= 0 && request.resource.data.power <= 100000
        && request.resource.data.wins is int && request.resource.data.wins >= 0
        && request.resource.data.updatedAt is int;
      allow delete: if request.auth != null && request.auth.uid == uid;
    }

    // Friend pet battles (FriendBattle.js, Batch G 2026-11-23): a live
    // battle invite. Only the two friends read it. The challenger makes it
    // ('ask', their team in a, b empty, seed 0); the friend says yes ('go',
    // their team in b and the dice seed) or no ('no'), once. Either one
    // deletes it (the challenger when it's done or given up, the friend
    // when it's old). The fight itself runs on both screens from a and b.
    match /petDuels/{duelId} {
      allow read: if request.auth != null && (resource.data.from == request.auth.uid || resource.data.to == request.auth.uid);
      allow create: if request.auth != null
        && request.resource.data.keys().hasOnly(['from', 'fromName', 'to', 'state', 'at', 'a', 'b', 'seed'])
        && request.resource.data.keys().hasAll(['from', 'fromName', 'to', 'state', 'at', 'a', 'b', 'seed'])
        && request.resource.data.from == request.auth.uid
        && request.resource.data.to is string && request.resource.data.to.size() > 0 && request.resource.data.to.size() <= 128
        && request.resource.data.to != request.auth.uid
        && request.resource.data.fromName is string && request.resource.data.fromName.size() > 0 && request.resource.data.fromName.size() <= 24
        && request.resource.data.state == 'ask'
        && request.resource.data.at is int
        && request.resource.data.a is list && request.resource.data.a.size() > 0 && request.resource.data.a.size() <= 10
        && request.resource.data.b is list && request.resource.data.b.size() == 0
        && request.resource.data.seed == 0;
      allow update: if request.auth != null
        && resource.data.state == 'ask' && request.auth.uid == resource.data.to
        && ((request.resource.data.diff(resource.data).affectedKeys().hasOnly(['state', 'b', 'seed'])
              && request.resource.data.state == 'go'
              && request.resource.data.b is list && request.resource.data.b.size() > 0 && request.resource.data.b.size() <= 10
              && request.resource.data.seed is int && request.resource.data.seed > 0)
          || (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['state'])
              && request.resource.data.state == 'no'));
      allow delete: if request.auth != null && (resource.data.from == request.auth.uid || resource.data.to == request.auth.uid);
    }

    // Co-op boss raids (PetRaid.js, Batch O 2026-11-24): the same as a
    // petDuels invite, plus boss (which week's boss, an int). Both friends'
    // teams fight one giant boss together.
    match /petRaids/{raidId} {
      allow read: if request.auth != null && (resource.data.from == request.auth.uid || resource.data.to == request.auth.uid);
      allow create: if request.auth != null
        && request.resource.data.keys().hasOnly(['from', 'fromName', 'to', 'state', 'at', 'a', 'b', 'seed', 'boss'])
        && request.resource.data.keys().hasAll(['from', 'fromName', 'to', 'state', 'at', 'a', 'b', 'seed', 'boss'])
        && request.resource.data.from == request.auth.uid
        && request.resource.data.to is string && request.resource.data.to.size() > 0 && request.resource.data.to.size() <= 128
        && request.resource.data.to != request.auth.uid
        && request.resource.data.fromName is string && request.resource.data.fromName.size() > 0 && request.resource.data.fromName.size() <= 24
        && request.resource.data.state == 'ask'
        && request.resource.data.at is int
        && request.resource.data.boss is int
        && request.resource.data.a is list && request.resource.data.a.size() > 0 && request.resource.data.a.size() <= 10
        && request.resource.data.b is list && request.resource.data.b.size() == 0
        && request.resource.data.seed == 0;
      allow update: if request.auth != null
        && resource.data.state == 'ask' && request.auth.uid == resource.data.to
        && ((request.resource.data.diff(resource.data).affectedKeys().hasOnly(['state', 'b', 'seed'])
              && request.resource.data.state == 'go'
              && request.resource.data.b is list && request.resource.data.b.size() > 0 && request.resource.data.b.size() <= 10
              && request.resource.data.seed is int && request.resource.data.seed > 0)
          || (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['state'])
              && request.resource.data.state == 'no'));
      allow delete: if request.auth != null && (resource.data.from == request.auth.uid || resource.data.to == request.auth.uid);
    }

    // Pet trading (PetTrade.js, Batch N 2026-11-24): a live trade window
    // between two friends. Only those two read it. The asker (side a)
    // makes it ('ask', nothing offered); the friend (side b) says yes
    // ('open') or no ('no'). While open, each side changes only its own
    // offer (up to 3 pets; every change bumps v, so old Ready / Confirm
    // stop counting), its own Ready (rX = v) and, once both are Ready, its
    // own Confirm (cX = v); the second Confirm makes it 'done'. Then each
    // side collects once (gX), and the last one to collect deletes it. A
    // done trade can't be deleted before the other side has collected.
    match /petTrades/{tradeId} {
      function tradeParty() {
        return request.auth != null && (resource.data.from == request.auth.uid || resource.data.to == request.auth.uid);
      }
      function mySide() {
        return resource.data.from == request.auth.uid ? 'a' : 'b';
      }
      function otherSide() {
        return resource.data.from == request.auth.uid ? 'b' : 'a';
      }
      function tradeChanged() {
        return request.resource.data.diff(resource.data).affectedKeys();
      }
      allow read: if tradeParty();
      allow create: if request.auth != null
        && request.resource.data.keys().hasOnly(['from', 'fromName', 'to', 'state', 'at', 'a', 'b', 'v', 'ra', 'rb', 'ca', 'cb', 'ga', 'gb'])
        && request.resource.data.keys().hasAll(['from', 'fromName', 'to', 'state', 'at', 'a', 'b', 'v', 'ra', 'rb', 'ca', 'cb', 'ga', 'gb'])
        && request.resource.data.from == request.auth.uid
        && request.resource.data.to is string && request.resource.data.to.size() > 0 && request.resource.data.to.size() <= 128
        && request.resource.data.to != request.auth.uid
        && request.resource.data.fromName is string && request.resource.data.fromName.size() > 0 && request.resource.data.fromName.size() <= 24
        && request.resource.data.state == 'ask'
        && request.resource.data.at is int
        && request.resource.data.a == [] && request.resource.data.b == []
        && request.resource.data.v == 0
        && request.resource.data.ra == -1 && request.resource.data.rb == -1
        && request.resource.data.ca == -1 && request.resource.data.cb == -1
        && request.resource.data.ga == false && request.resource.data.gb == false;
      allow update: if tradeParty() && (
        (resource.data.state == 'ask' && request.auth.uid == resource.data.to
          && tradeChanged().hasOnly(['state']) && request.resource.data.state in ['open', 'no'])
        || (resource.data.state == 'open'
          && tradeChanged().hasOnly([mySide(), 'v'])
          && request.resource.data[mySide()] is list && request.resource.data[mySide()].size() <= 3
          && request.resource.data.v == resource.data.v + 1)
        || (resource.data.state == 'open'
          && tradeChanged().hasOnly(['r' + mySide()])
          && request.resource.data['r' + mySide()] == resource.data.v)
        || (resource.data.state == 'open'
          && resource.data.ra == resource.data.v && resource.data.rb == resource.data.v
          && request.resource.data['c' + mySide()] == resource.data.v
          && (tradeChanged().hasOnly(['c' + mySide()])
            || (tradeChanged().hasOnly(['c' + mySide(), 'state']) && request.resource.data.state == 'done'
              && resource.data['c' + otherSide()] == resource.data.v)))
        || (resource.data.state == 'done'
          && tradeChanged().hasOnly(['g' + mySide()])
          && resource.data['g' + mySide()] == false && request.resource.data['g' + mySide()] == true));
      allow delete: if tradeParty() && (resource.data.state != 'done' || resource.data['g' + otherSide()] == true);
    }

    // Friend battle cheers (TeamBattle cheer, Batch H 2026-11-24): each
    // friend's cheers in one live battle, {duelId}_{uid}, a list of numbers
    // (step * 4 + which cheer). Only the two friends read it (a missing one
    // reads as empty, so the watch can start first); only you write and
    // delete your own.
    match /petCheers/{id} {
      allow read: if request.auth != null && (resource == null || resource.data.from == request.auth.uid || resource.data.to == request.auth.uid);
      allow create, update: if request.auth != null
        && request.resource.data.keys().hasOnly(['duel', 'from', 'to', 'c', 'at'])
        && request.resource.data.keys().hasAll(['duel', 'from', 'to', 'c', 'at'])
        && request.resource.data.from == request.auth.uid
        && request.resource.data.duel is string && request.resource.data.duel.size() > 0 && request.resource.data.duel.size() <= 64
        && id == request.resource.data.duel + '_' + request.auth.uid
        && request.resource.data.to is string && request.resource.data.to.size() > 0 && request.resource.data.to.size() <= 128
        && request.resource.data.to != request.auth.uid
        && request.resource.data.c is list && request.resource.data.c.size() <= 20
        && request.resource.data.at is int;
      allow delete: if request.auth != null && resource.data.from == request.auth.uid;
    }

    // Pet battle leaderboard (PetRank.js, Batch M 2026-11-24): each
    // account's trophies from the Pets tab Battle button, all-time here and
    // per week below. Anyone reads them; only you write your own. at is
    // the server's clock; trophies can only go up by at most 40 (one win)
    // per 5 seconds since the last write, and a new doc starts at 5000 or
    // less, so a hacked client can't jump straight to the top.
    match /petTrophies/{uid} {
      allow read: if true;
      allow create: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['nickname', 'tr', 'at'])
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 24
        && request.resource.data.tr is int && request.resource.data.tr >= 0 && request.resource.data.tr <= 5000
        && request.resource.data.at == request.time;
      allow update: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['nickname', 'tr', 'at'])
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 24
        && request.resource.data.tr is int && request.resource.data.tr >= 0 && request.resource.data.tr <= 1000000
        && request.resource.data.at == request.time
        && request.resource.data.tr <= resource.data.tr + 40 * (math.floor((request.time.toMillis() - resource.data.at.toMillis()) / 5000) + 1);
      allow delete: if request.auth != null && request.auth.uid == uid;
    }
    match /petTrophyWeeks/{week}/entries/{uid} {
      allow read: if true;
      allow create: if request.auth != null && request.auth.uid == uid && week.size() <= 8
        && request.resource.data.keys().hasOnly(['nickname', 'n', 'tr', 'at'])
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 24
        && request.resource.data.n is int && request.resource.data.n >= 0 && request.resource.data.n <= 5000
        && request.resource.data.tr is int && request.resource.data.tr >= 0 && request.resource.data.tr <= 1000000
        && request.resource.data.at == request.time;
      allow update: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['nickname', 'n', 'tr', 'at'])
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 24
        && request.resource.data.n is int && request.resource.data.n >= 0 && request.resource.data.n <= 1000000
        && request.resource.data.tr is int && request.resource.data.tr >= 0 && request.resource.data.tr <= 1000000
        && request.resource.data.at == request.time
        && request.resource.data.n <= resource.data.n + 40 * (math.floor((request.time.toMillis() - resource.data.at.toMillis()) / 5000) + 1);
      allow delete: if request.auth != null && request.auth.uid == uid;
    }

    // Gauntlet teams (2026-11-11, Gauntlet.js): your Gauntlet team at each
    // battle of a run (one doc per battle number, {uid}_{round}), for other
    // players to meet at the same battle. Anyone reads them; only you write
    // your own. Checked again by whoever reads it (Creatures.unpackTeam).
    match /gauntletTeams/{id} {
      allow read: if true;
      allow create, update: if request.auth != null
        && id == request.auth.uid + '_' + string(request.resource.data.round)
        && request.resource.data.keys().hasOnly(['nickname', 'team', 'round', 'wins', 'updatedAt'])
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 24
        && request.resource.data.team is list && request.resource.data.team.size() > 0 && request.resource.data.team.size() <= 7
        && request.resource.data.round is int && request.resource.data.round >= 1 && request.resource.data.round <= 12
        && request.resource.data.wins is int && request.resource.data.wins >= 0 && request.resource.data.wins <= 10
        && request.resource.data.updatedAt is int;
      allow delete: if false;
    }

    // Build Together rooms (2026-10-04): the host's map when the room
    // opened, then every change anyone in it makes (as small edit docs, a
    // JSON string of block changes), and where each builder is.
    match /buildRooms/{code} {
      allow read: if request.auth != null;
      allow create: if request.auth != null
        && code.matches('^[A-Z0-9]{6}$')
        && request.resource.data.keys().hasOnly(['hostUid', 'hostName', 'name', 'base', 'data', 'createdAt'])
        && request.resource.data.hostUid == request.auth.uid
        && request.resource.data.hostName is string && request.resource.data.hostName.size() <= 24
        && request.resource.data.name is string && request.resource.data.name.size() <= 30
        && request.resource.data.base in ['blank', 'map3']
        && request.resource.data.data is string && request.resource.data.data.size() <= 900000
        && request.resource.data.createdAt is int;
      allow update: if false;
      allow delete: if request.auth != null && request.auth.uid == resource.data.hostUid;
    }

    match /buildRooms/{code}/edits/{editId} {
      allow read: if request.auth != null;
      allow create: if request.auth != null
        && request.resource.data.keys().hasOnly(['uid', 'name', 'ops', 'at'])
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.name is string && request.resource.data.name.size() <= 24
        && request.resource.data.ops is string && request.resource.data.ops.size() <= 100000
        && request.resource.data.at is int;
      allow update, delete: if false;
    }

    match /buildRooms/{code}/players/{uid} {
      allow read: if request.auth != null;
      allow write: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['name', 'x', 'y', 'z', 'yaw', 'at'])
        && request.resource.data.name is string && request.resource.data.name.size() <= 24
        && request.resource.data.x is number && request.resource.data.y is number && request.resource.data.z is number
        && request.resource.data.yaw is number && request.resource.data.at is int;
      allow delete: if request.auth != null && request.auth.uid == uid;
    }

    match /communityBuilds/{buildId}/reports/{uid} {
      allow read: if request.auth != null && request.auth.uid == uid;
      allow create: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['reportedAt'])
        && request.resource.data.reportedAt is int;
      allow update, delete: if false;
    }

    match /weeklyLeaderboard/{week}/entries/{userId} {
      allow read: if true;
      // One row a week each, in real weeks around now ('2026-W52').
      allow write: if request.auth != null && request.auth.uid == userId
        && week.matches('^20[0-9]{2}-W[0-9]{1,2}$')
        && int(week.split('-')[0]) >= request.time.year() - 1 && int(week.split('-')[0]) <= request.time.year() + 1
        && request.resource.data.keys().hasOnly(['name', 'progress', 'updatedAt'])
        && request.resource.data.progress is int && request.resource.data.progress >= 0 && request.resource.data.progress < 1000000
        && (!('updatedAt' in request.resource.data) || request.resource.data.updatedAt is int)
        && (!('name' in request.resource.data) || (request.resource.data.name is string && request.resource.data.name.size() <= 24));
    }

    match /stats/global {
      allow read: if true;
      allow create: if false;
      allow update: if request.auth != null
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['totalKills'])
        && resource.data.totalKills is int
        && request.resource.data.totalKills is int
        && request.resource.data.totalKills > resource.data.totalKills
        && request.resource.data.totalKills <= resource.data.totalKills + 500;
    }

    // The world's shared numbers (2026-12-24): only the game's server adds
    // to them (api/_lib/worldAdd.js), it isn't held to these rules.
    match /worldGoal/{week} {
      allow read: if true;
      allow write: if false;
    }

    match /storyVotes/{week} {
      allow read: if true;
      allow write: if false;
    }

    match /outbreak/{season} {
      allow read: if true;
      allow write: if false;
    }

    match /stats/telemetry {
      allow read: if true;
      allow create: if false;
      allow update: if request.resource.data.diff(resource.data).affectedKeys().hasOnly(['settingsOpened', 'mutatorUsed', 'challengeStarted', 'shareUsed', 'crtEnabled'])
        && request.resource.data.diff(resource.data).affectedKeys().size() == 1
        && (!('settingsOpened' in request.resource.data.diff(resource.data).affectedKeys()) || validTelemetryBump('settingsOpened'))
        && (!('mutatorUsed' in request.resource.data.diff(resource.data).affectedKeys()) || validTelemetryBump('mutatorUsed'))
        && (!('challengeStarted' in request.resource.data.diff(resource.data).affectedKeys()) || validTelemetryBump('challengeStarted'))
        && (!('shareUsed' in request.resource.data.diff(resource.data).affectedKeys()) || validTelemetryBump('shareUsed'))
        && (!('crtEnabled' in request.resource.data.diff(resource.data).affectedKeys()) || validTelemetryBump('crtEnabled'));
    }

    match /polls/{pollId}/votes/{userId} {
      allow read: if true;
      // POLL_ID and POLL_OPTIONS (GameHelpers.js): next year's poll fits too.
      allow create: if request.auth != null && request.auth.uid == userId
        && pollId.matches('^next-feature-20[0-9]{2}$')
        && request.resource.data.keys().hasOnly(['option', 'votedAt'])
        && request.resource.data.option is string && request.resource.data.option.matches('^[a-z_]{1,30}$')
        && request.resource.data.votedAt is int;
      allow update, delete: if false;
    }

    match /friendRequests/{toUid}/incoming/{fromUid} {
      // Only the recipient can read their own inbox - a sent request isn't
      // public data (unlike the leaderboard), so no one else's requests
      // are visible.
      allow read: if request.auth != null && request.auth.uid == toUid;
      // Anyone signed in can create a doc in someone ELSE's inbox (that's
      // how "sending" a request works - you write to their subcollection,
      // you just can't read it back) as long as the doc ID matches your
      // own uid (mirrors polls' one-per-account pattern) and you're not
      // sending to yourself.
      allow create: if request.auth != null && request.auth.uid == fromUid && fromUid != toUid
        && counted('friend', 'friendRequests/' + toUid + '/incoming/' + fromUid)
        && request.resource.data.keys().hasOnly(['fromNickname', 'sentAt'])
        && request.resource.data.fromNickname is string && request.resource.data.fromNickname.size() > 0 && request.resource.data.fromNickname.size() <= 16
        && request.resource.data.sentAt is int;
      // Either side can clear it - the recipient accepting/declining, or
      // the sender canceling their own outstanding request.
      allow delete: if request.auth != null && (request.auth.uid == toUid || request.auth.uid == fromUid);
      allow update: if false;
    }

    // friendRequests/{uid}/accepted/{accepterUid}: the reverse notification
    // - when someone accepts YOUR sent request, they write a doc into
    // *your* accepted subcollection (mirrors incoming's "write into the
    // other person's space" trick) so you can tell without them needing to
    // be online. Cleared by you once seen (see _markFriendAcceptedSeen).
    match /friendRequests/{uid}/accepted/{accepterUid} {
      allow read: if request.auth != null && request.auth.uid == uid;
      allow create: if request.auth != null && request.auth.uid == accepterUid && accepterUid != uid
        && request.resource.data.keys().hasOnly(['acceptedAt'])
        && request.resource.data.acceptedAt is int;
      allow delete: if request.auth != null && request.auth.uid == uid;
      allow update: if false;
    }

    // Gallery (2026-10-13): skins from Design a Skin and maps from the Map
    // Editor that players post for everyone to see, like and comment on.
    // A post's picture is a data URL (a skin is its own texture, a map a
    // small screenshot plus its share code). Likes work like sharedMaps'
    // (one like doc per account, the counter only +1 with it); comments
    // can be removed by whoever wrote them or by the post's maker.
    match /gallery/{postId} {
      allow read: if true;
      allow create: if request.auth != null
        && counted('gallery', 'gallery/' + postId)
        && request.resource.data.keys().hasOnly(['kind', 'title', 'creatorUid', 'creatorNickname', 'image', 'mapCode', 'createdAt', 'likes'])
        && request.resource.data.creatorUid == request.auth.uid
        && request.resource.data.kind in ['character', 'map', 'photo']
        && request.resource.data.title is string && request.resource.data.title.size() > 0 && request.resource.data.title.size() <= 40
        && noPrivate(request.resource.data.title)
        && request.resource.data.creatorNickname is string && request.resource.data.creatorNickname.size() > 0 && request.resource.data.creatorNickname.size() <= 24
        && request.resource.data.image is string && request.resource.data.image.size() <= 400000
        && request.resource.data.image.matches('^data:image/(png|jpeg);base64,.*')
        && (!('mapCode' in request.resource.data) || request.resource.data.mapCode.matches('^[A-Z0-9]{6}$'))
        && request.resource.data.createdAt is int
        && request.resource.data.likes == 0;
      allow update: if request.auth != null && ((
          request.resource.data.diff(resource.data).affectedKeys().hasOnly(['likes'])
          && request.resource.data.likes == resource.data.likes + 1
          && !exists(/databases/$(database)/documents/gallery/$(postId)/likes/$(request.auth.uid))
          && existsAfter(/databases/$(database)/documents/gallery/$(postId)/likes/$(request.auth.uid))
        ) || (
          request.resource.data.diff(resource.data).affectedKeys().hasOnly(['dislikes'])
          && request.resource.data.dislikes == resource.data.get('dislikes', 0) + 1
          && !exists(/databases/$(database)/documents/gallery/$(postId)/dislikes/$(request.auth.uid))
          && existsAfter(/databases/$(database)/documents/gallery/$(postId)/dislikes/$(request.auth.uid))
        ));
      allow delete: if request.auth != null && request.auth.uid == resource.data.creatorUid;
    }

    match /gallery/{postId}/likes/{uid} {
      allow read: if true;
      allow create: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['likedAt'])
        && request.resource.data.likedAt is int
        && !exists(/databases/$(database)/documents/gallery/$(postId)/dislikes/$(uid));
      allow update, delete: if false;
    }

    // One vote per player per post: a like or a dislike, never both.
    match /gallery/{postId}/dislikes/{uid} {
      allow read: if true;
      allow create: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['dislikedAt'])
        && request.resource.data.dislikedAt is int
        && !exists(/databases/$(database)/documents/gallery/$(postId)/likes/$(uid));
      allow update, delete: if false;
    }

    match /gallery/{postId}/comments/{commentId} {
      allow read: if true;
      allow create: if request.auth != null
        && counted('comment', 'gallery/' + postId + '/comments/' + commentId)
        && request.resource.data.keys().hasOnly(['uid', 'nickname', 'text', 'createdAt'])
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 24
        && request.resource.data.text is string && request.resource.data.text.size() > 0 && request.resource.data.text.size() <= 200
        && noPrivate(request.resource.data.text)
        && request.resource.data.createdAt is int;
      allow delete: if request.auth != null && (request.auth.uid == resource.data.uid
        || request.auth.uid == get(/databases/$(database)/documents/gallery/$(postId)).data.creatorUid);
      allow update: if false;
    }

    // GayZ TV (GayzTV.js, 2026-11-19): YouTube links (video id only) and
    // small GIFs. tvClips = small list docs; tvGifs/{id} = a GIF's bytes;
    // tvBans/{uid} = { until (0 = forever) } players the owner stopped from
    // posting until then (set from the server side, which skips these rules). Reports: one per account,
    // counter only +1 with it; the game hides a clip at 10.
    match /tvBans/{uid} {
      allow read: if request.auth != null && request.auth.uid == uid;
      allow write: if false;
    }

    match /tvClips/{clipId} {
      allow read: if true;
      allow create: if request.auth != null
        && (!exists(/databases/$(database)/documents/tvBans/$(request.auth.uid))
          || (get(/databases/$(database)/documents/tvBans/$(request.auth.uid)).data.until != 0
            && get(/databases/$(database)/documents/tvBans/$(request.auth.uid)).data.until < request.time.toMillis()))
        && request.resource.data.creatorUid == request.auth.uid
        && counted('tv', 'tvClips/' + clipId)
        && request.resource.data.createdAt is int
        && request.resource.data.title is string && request.resource.data.title.size() > 0 && request.resource.data.title.size() <= 40
        && noPrivate(request.resource.data.title)
        && request.resource.data.creatorNickname is string && request.resource.data.creatorNickname.size() > 0 && request.resource.data.creatorNickname.size() <= 24
        && request.resource.data.reports == 0
        && ((request.resource.data.kind == 'youtube'
            && request.resource.data.keys().hasOnly(['kind', 'title', 'creatorUid', 'creatorNickname', 'createdAt', 'reports', 'youtubeId'])
            && request.resource.data.youtubeId is string && request.resource.data.youtubeId.matches('^[A-Za-z0-9_-]{11}$'))
          || (request.resource.data.kind == 'gif'
            && request.resource.data.keys().hasOnly(['kind', 'title', 'creatorUid', 'creatorNickname', 'createdAt', 'reports', 'thumb'])
            && request.resource.data.thumb is string && request.resource.data.thumb.size() <= 40000
            && request.resource.data.thumb.matches('^data:image/jpeg;base64,.*')
            && existsAfter(/databases/$(database)/documents/tvGifs/$(clipId))));
      allow update: if request.auth != null
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['reports'])
        && request.resource.data.reports == resource.data.reports + 1
        && !exists(/databases/$(database)/documents/tvClips/$(clipId)/reports/$(request.auth.uid))
        && existsAfter(/databases/$(database)/documents/tvClips/$(clipId)/reports/$(request.auth.uid));
      allow delete: if request.auth != null && request.auth.uid == resource.data.creatorUid;
    }

    match /tvGifs/{clipId} {
      allow read: if true;
      allow create: if request.auth != null
        && request.resource.data.keys().hasOnly(['creatorUid', 'gif'])
        && request.resource.data.creatorUid == request.auth.uid
        && request.resource.data.gif is string && request.resource.data.gif.size() <= 900000
        && request.resource.data.gif.matches('^data:image/gif;base64,.*')
        && getAfter(/databases/$(database)/documents/tvClips/$(clipId)).data.creatorUid == request.auth.uid
        && getAfter(/databases/$(database)/documents/tvClips/$(clipId)).data.kind == 'gif';
      allow update: if false;
      allow delete: if request.auth != null && request.auth.uid == resource.data.creatorUid;
    }

    match /tvClips/{clipId}/reports/{uid} {
      allow read: if request.auth != null && request.auth.uid == uid;
      allow create: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['reportedAt'])
        && request.resource.data.reportedAt is int;
      allow update, delete: if false;
    }

    // Photo Postcards (Postcards.js, 2026-11-06): a Gallery photo sent to a
    // friend. Like friend requests, anyone signed in can drop one in
    // someone else's box (never their own), only the receiver can read or
    // delete theirs, and nobody can change one. The picture must be one of
    // the sender's own Photo posts in the Gallery (already public), and the
    // card's id is sender_post, so each photo reaches each person once.
    match /postcards/{toUid}/inbox/{cardId} {
      allow read, delete: if request.auth != null && request.auth.uid == toUid;
      allow create: if request.auth != null && request.auth.uid != toUid
        && counted('card', 'postcards/' + toUid + '/inbox/' + cardId)
        && request.resource.data.keys().hasOnly(['fromUid', 'fromNickname', 'postId', 'image', 'note', 'title', 'sentAt'])
        && request.resource.data.fromUid == request.auth.uid
        && request.resource.data.postId is string && request.resource.data.postId.size() > 0 && request.resource.data.postId.size() <= 64
        && cardId == request.auth.uid + '_' + request.resource.data.postId
        && get(/databases/$(database)/documents/gallery/$(request.resource.data.postId)).data.kind == 'photo'
        && get(/databases/$(database)/documents/gallery/$(request.resource.data.postId)).data.creatorUid == request.auth.uid
        && get(/databases/$(database)/documents/gallery/$(request.resource.data.postId)).data.image == request.resource.data.image
        && request.resource.data.fromNickname is string && request.resource.data.fromNickname.size() > 0 && request.resource.data.fromNickname.size() <= 24
        && request.resource.data.note is string && request.resource.data.note.size() <= 80
        && noPrivate(request.resource.data.note)
        && request.resource.data.title is string && request.resource.data.title.size() <= 40
        && request.resource.data.sentAt is int;
      allow update: if false;
    }

    // Friend Mail (FriendMail.js, 2026-11-20): gifts (coins + ring items)
    // and challenges between friends, in one inbox so opening it is one
    // read. Like postcards: anyone signed in can drop one in someone
    // else's box (never their own), only the receiver reads or deletes,
    // nobody edits. The id is kind_sender_day, so each friend gets at most
    // one gift and one challenge from you per day. Every doc carries every
    // field (gifts send stat '' / target 0, challenges coins 0 / item '').
    match /friendMail/{toUid}/inbox/{mailId} {
      allow read, delete: if request.auth != null && request.auth.uid == toUid;
      allow create: if request.auth != null && request.auth.uid != toUid
        && counted('mail', 'friendMail/' + toUid + '/inbox/' + mailId)
        && request.resource.data.keys().hasOnly(['kind', 'fromUid', 'fromNickname', 'day', 'coins', 'item', 'itemCount', 'stat', 'target', 'note', 'sentAt'])
        && request.resource.data.keys().hasAll(['kind', 'fromUid', 'fromNickname', 'day', 'coins', 'item', 'itemCount', 'stat', 'target', 'note', 'sentAt'])
        && request.resource.data.fromUid == request.auth.uid
        && request.resource.data.day is string && request.resource.data.day.size() == 10
        && request.resource.data.kind in ['gift', 'challenge', 'raid']
        && mailId == request.resource.data.kind + '_' + request.auth.uid + '_' + request.resource.data.day
        && request.resource.data.fromNickname is string && request.resource.data.fromNickname.size() > 0 && request.resource.data.fromNickname.size() <= 24
        && request.resource.data.note is string && request.resource.data.note.size() <= 80
        && noPrivate(request.resource.data.note)
        && request.resource.data.sentAt is int
        && request.resource.data.coins is int && request.resource.data.coins >= 0 && request.resource.data.coins <= 500
        && request.resource.data.item is string && request.resource.data.item.size() <= 32
        && request.resource.data.itemCount is int && request.resource.data.itemCount >= 0 && request.resource.data.itemCount <= 5
        && request.resource.data.stat is string && request.resource.data.target is int
        && ((request.resource.data.kind == 'gift'
              && (request.resource.data.coins > 0 || (request.resource.data.itemCount > 0 && request.resource.data.item.size() > 0))
              && request.resource.data.stat == '' && request.resource.data.target == 0)
          || (request.resource.data.kind == 'challenge'
              && request.resource.data.coins == 0 && request.resource.data.item == '' && request.resource.data.itemCount == 0
              && request.resource.data.stat in ['waves', 'kills']
              && request.resource.data.target >= 1 && request.resource.data.target <= 100000)
          || (request.resource.data.kind == 'raid'
              && exists(/databases/$(database)/documents/camps/$(toUid))
              && request.resource.data.item == '' && request.resource.data.itemCount == 0 && request.resource.data.target == 0
              && ((request.resource.data.stat == 'held' && request.resource.data.coins == 100)
                || (request.resource.data.stat == 'won' && request.resource.data.coins == 0))));
      allow update: if false;
    }

    // My Camp (CampRaid.js, 2026-11-30): your camp build, which friends
    // raid while you're away. Anyone signed in can read one (like shared
    // maps); only you write or delete yours. A raid's result goes to your
    // Friend Mail as kind 'raid' (rules above).
    match /camps/{uid} {
      allow read: if request.auth != null;
      allow delete: if request.auth != null && request.auth.uid == uid;
      allow create, update: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['uid', 'nickname', 'name', 'data', 'blockCount', 'updatedAt'])
        && request.resource.data.keys().hasAll(['uid', 'nickname', 'name', 'data', 'blockCount', 'updatedAt'])
        && request.resource.data.uid == uid
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 24
        && request.resource.data.name is string && request.resource.data.name.size() > 0 && request.resource.data.name.size() <= 30
        && request.resource.data.data is string && request.resource.data.data.size() > 0 && request.resource.data.data.size() <= 900000
        && request.resource.data.blockCount is int && request.resource.data.blockCount >= 0 && request.resource.data.blockCount <= 200000
        && request.resource.data.updatedAt is int;
    }

    // Shared songs (CampJukebox.js, 2026-11-30): one Song Maker song per
    // player that friends can hear (profile Hear Song, camp raids). Anyone
    // signed in can read one; only you write or delete yours. g is the
    // beat grid packed as 52 hex letters.
    match /songs/{uid} {
      allow read: if request.auth != null;
      allow delete: if request.auth != null && request.auth.uid == uid;
      allow create, update: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['uid', 'nickname', 'name', 'bpm', 'inst', 'g', 'updatedAt'])
        && request.resource.data.keys().hasAll(['uid', 'nickname', 'name', 'bpm', 'inst', 'g', 'updatedAt'])
        && request.resource.data.uid == uid
        && request.resource.data.nickname is string && request.resource.data.nickname.size() > 0 && request.resource.data.nickname.size() <= 24
        && request.resource.data.name is string && request.resource.data.name.size() > 0 && request.resource.data.name.size() <= 24
        && request.resource.data.bpm is int && request.resource.data.bpm >= 60 && request.resource.data.bpm <= 180
        && request.resource.data.inst in ['piano', 'synth', 'bells']
        && request.resource.data.g is string && request.resource.data.g.matches('^[0-9a-f]{52}$')
        && request.resource.data.updatedAt is int;
    }

    // Profile Guestbook (SocialNotes.js, 2026-11-20): anyone signed in can
    // read a guestbook and sign someone else's (never their own). The id is
    // writer_day (UTC days since 1970, checked against the server clock),
    // so one line a day per guestbook. Text is 1-100 letters. Reports go
    // through the game's server (api/_lib/galleryReports.js), which writes
    // reports and hidden; reported is an old field that stays false.
    // The owner or the writer can delete it.
    match /guestbook/{ownerUid}/entries/{entryId} {
      allow read: if request.auth != null;
      allow create: if request.auth != null && request.auth.uid != ownerUid
        && counted('sign', 'guestbook/' + ownerUid + '/entries/' + entryId)
        && request.resource.data.keys().hasOnly(['fromUid', 'fromNickname', 'text', 'day', 'sentAt', 'reported'])
        && request.resource.data.keys().hasAll(['fromUid', 'fromNickname', 'text', 'day', 'sentAt', 'reported'])
        && request.resource.data.fromUid == request.auth.uid
        && request.resource.data.day == math.floor(request.time.toMillis() / 86400000)
        && entryId == request.auth.uid + '_' + string(request.resource.data.day)
        && request.resource.data.fromNickname is string && request.resource.data.fromNickname.size() > 0 && request.resource.data.fromNickname.size() <= 24
        && request.resource.data.text is string && request.resource.data.text.size() > 0 && request.resource.data.text.size() <= 100
        && noPrivate(request.resource.data.text)
        && request.resource.data.sentAt is int
        && request.resource.data.reported == false;
      allow update: if false;
      allow delete: if request.auth != null && (request.auth.uid == ownerUid || request.auth.uid == resource.data.fromUid);
    }

    // Message in a Bottle (SocialNotes.js, 2026-11-20): a note for a random
    // stranger. The id is uid_day_n with n 1-3 (day checked against the
    // server clock), so 3 throws a day. rnd = a random 0-1 number the game
    // uses to pick one. Reports: like the Guestbook's.
    match /bottles/{bottleId} {
      allow read: if request.auth != null;
      allow create: if request.auth != null
        && request.resource.data.keys().hasOnly(['fromUid', 'fromNickname', 'text', 'day', 'n', 'rnd', 'sentAt', 'reported'])
        && request.resource.data.keys().hasAll(['fromUid', 'fromNickname', 'text', 'day', 'n', 'rnd', 'sentAt', 'reported'])
        && request.resource.data.fromUid == request.auth.uid
        && request.resource.data.day == math.floor(request.time.toMillis() / 86400000)
        && request.resource.data.n is int && request.resource.data.n >= 1 && request.resource.data.n <= 3
        && bottleId == request.auth.uid + '_' + string(request.resource.data.day) + '_' + string(request.resource.data.n)
        && request.resource.data.rnd is number && request.resource.data.rnd >= 0 && request.resource.data.rnd < 1
        && request.resource.data.fromNickname is string && request.resource.data.fromNickname.size() > 0 && request.resource.data.fromNickname.size() <= 24
        && request.resource.data.text is string && request.resource.data.text.size() > 0 && request.resource.data.text.size() <= 100
        && noPrivate(request.resource.data.text)
        && request.resource.data.sentAt is int
        && request.resource.data.reported == false;
      allow update: if false;
      allow delete: if request.auth != null && request.auth.uid == resource.data.fromUid;
    }
  }
}`

export function isConfigured() {
  // Off on the test site: those are the real game's accounts and saves.
  return !__TEST_SITE__ && !FIREBASE_CONFIG.apiKey.startsWith('REPLACE_WITH_')
}

let appPromise = null

// Firebase's SDK is only imported (and its ~lazy-loaded chunk fetched) once
// actually needed, not on every page load - most visitors never open the
// Cloud Save panel, so there's no reason to pay for this bundle up front.
export async function ensureApp() {
  // Tests only: an in-memory Firestore shared by two pages
  // (tests/fakeFirestore.js) - never set in the real game.
  if (typeof window !== 'undefined' && window.__fsForTests) return window.__fsForTests
  if (__TEST_SITE__) throw new Error('test-site')
  if (appPromise) return appPromise
  appPromise = (async () => {
    const [{ initializeApp }, authMod, fsMod] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
    ])
    const app = initializeApp(FIREBASE_CONFIG)
    startAppCheck(app)
    const auth = authMod.getAuth(app)
    const db = fsMod.getFirestore(app)
    return { app, auth, db, authMod, fsMod }
  })()
  return appPromise
}

// Popup-based, not signInWithRedirect - the redirect version (tried
// 2026-09-15) bounces the tab through 3 origins (this app -> Google ->
// gayz-aa69c.firebaseapp.com's auth handler -> back to this app), and
// Chrome's bounce-tracking mitigation can wipe the middle origin's storage
// mid-chain, silently breaking the handoff with no error at all - reported
// as "I can sign in but Friends/Global never notice." A popup keeps
// everything in one cross-origin window instead of a chained top-level
// redirect, so that failure class doesn't apply. Popup has its own known
// (smaller, visible-not-silent) risk - ad blockers/privacy extensions
// breaking the popup<->opener channel, surfaced as a real caught error
// code (auth/popup-closed-by-user, auth/network-request-failed) rather
// than a silent no-op - see _handleCloudSignIn's error toast in Game.js.

// Sign-in buttons (2026-10-23): Google and GitHub are Firebase's own (each
// one is switched on, with that site's keys, in Firebase Console ->
// Authentication -> Sign-in method). Discord and Steam aren't, so they go through our own /api/auth/<provider> window
// (api/_lib/oauth.js), which ends by handing back a Firebase sign-in token.
export const SIGN_IN_PROVIDERS = ['google', 'steam', 'github', 'discord']
const SERVER_PROVIDERS = ['discord', 'steam']

function firebaseProvider(authMod, provider) {
  if (provider === 'github') return new authMod.GithubAuthProvider()
  return new authMod.GoogleAuthProvider()
}

function profileOf(user) {
  return { name: user.displayName, email: user.email, picture: user.photoURL, accountCreatedAt: _parseCreationTime(user) }
}

function authError(code) {
  const err = new Error(code)
  err.code = code
  return err
}

// Which site this browser signed in with last ('google', 'steam'...), for
// the "Last used" tag on the Login buttons (ProfileUI._renderAuthCard).
export const LAST_SIGN_IN_KEY = 'gayz-last-sign-in'

export async function signIn(provider = 'google') {
  if (SERVER_PROVIDERS.includes(provider)) return signInViaServer(provider)
  const { auth, authMod } = await ensureApp()
  const result = await authMod.signInWithPopup(auth, firebaseProvider(authMod, provider))
  return { uid: result.user.uid, profile: profileOf(result.user) }
}

// The window has to open straight from the click (before any await) or
// browsers block it.
function serverToken(provider) {
  const popup = window.open(`/api/auth/${provider}`, 'gayz-auth', 'popup,width=520,height=720')
  if (!popup) return Promise.reject(authError('auth/popup-blocked'))
  return waitForAuthToken(popup)
}

async function signInViaServer(provider) {
  const { token, profile } = await serverToken(provider)
  const { auth, authMod } = await ensureApp()
  const result = await authMod.signInWithCustomToken(auth, token)
  // The site's name and picture (checked by the server, api/_lib/oauth.js
  // cleanProfile) go on the account once, the first time.
  if (profile && !result.user.displayName && (profile.displayName || profile.photoURL)) {
    try {
      await authMod.updateProfile(result.user, { displayName: profile.displayName || null, photoURL: profile.photoURL || null })
    } catch { /* the name is only cosmetic */ }
  }
  return { uid: result.user.uid, profile: profileOf(result.user) }
}

// Signs in once more to the account that is already signed in, so the game's
// server can see it's really them (DeleteAccount.js). Answers the sign-in
// token; picking another account fails with 'auth/user-mismatch'.
export async function signInAgain(uid) {
  if (typeof window !== 'undefined' && window.__signInAgainForTests) return window.__signInAgainForTests(uid)
  const viaServer = /^(discord|steam)\d+$/.exec(uid || '')?.[1]
  if (viaServer) {
    const { token } = await serverToken(viaServer)
    let who = null
    try { who = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).uid } catch { /* not a token */ }
    if (who !== uid) throw authError('auth/user-mismatch')
    const { auth, authMod } = await ensureApp()
    const result = await authMod.signInWithCustomToken(auth, token)
    return result.user.getIdToken()
  }
  const { auth, authMod } = await ensureApp()
  const user = auth.currentUser
  if (!user || user.uid !== uid) throw authError('auth/user-mismatch')
  const provider = firebaseProvider(authMod, user.providerData?.[0]?.providerId === 'github.com' ? 'github' : 'google')
  const result = await authMod.reauthenticateWithPopup(user, provider)
  return result.user.getIdToken(true)
}

// The sign-in page answers by postMessage and BroadcastChannel (see
// resultPage). Some sites cut the link to the window they ran in, which
// makes `popup.closed` read true early, so "closed" only counts once this
// window has the focus back and nothing arrived for a few seconds.
function waitForAuthToken(popup) {
  return new Promise((resolve, reject) => {
    let channel = null
    let closedTimer = 0
    const finish = (fn, value) => {
      window.removeEventListener('message', onMessage)
      window.removeEventListener('focus', onFocus)
      clearInterval(poll)
      clearTimeout(closedTimer)
      clearTimeout(giveUp)
      try { channel?.close() } catch { /* already closed */ }
      fn(value)
    }
    const onData = (d) => {
      if (!d || d.type !== 'gayz-auth') return
      if (d.token && typeof d.token === 'string') finish(resolve, { token: d.token, profile: d.profile && typeof d.profile === 'object' ? d.profile : null })
      else finish(reject, authError(d.error === 'cancelled' ? 'auth/popup-closed-by-user' : d.error === 'not-set-up' ? 'auth/operation-not-allowed' : 'auth/internal-error'))
    }
    const onMessage = (e) => { if (e.origin === location.origin) onData(e.data) }
    const onFocus = () => {
      if (!popup.closed || closedTimer) return
      closedTimer = setTimeout(() => finish(reject, authError('auth/popup-closed-by-user')), 3000)
    }
    window.addEventListener('message', onMessage)
    window.addEventListener('focus', onFocus)
    try {
      channel = new BroadcastChannel('gayz-auth')
      channel.onmessage = (e) => onData(e.data)
    } catch { /* old browser - postMessage still works */ }
    const poll = setInterval(() => { if (document.hasFocus()) onFocus() }, 1000)
    const giveUp = setTimeout(() => finish(reject, authError('auth/timeout')), 5 * 60 * 1000)
  })
}

// Google's own account-creation timestamp (Firebase exposes it as
// user.metadata.creationTime, an ISO-ish date string) - used for the
// Profile panel's "Created" line while signed in instead of the local,
// per-device careerStats.accountCreatedAt (see that field's own comment
// in Game.js), which only tracks "when this browser first opened the
// game" and can look like it "resets" across devices/cleared storage.
// This one comes straight from Google on every sign-in, so it can't.
function _parseCreationTime(user) {
  const raw = user.metadata && user.metadata.creationTime
  const ms = raw ? Date.parse(raw) : NaN
  return Number.isFinite(ms) ? ms : null
}

export async function signOut() {
  const { auth, authMod } = await ensureApp()
  await authMod.signOut(auth)
}

// Stay Signed In (General tab) - Firebase's own default (browserLocalPersistence)
// already survives a closed tab/browser, so "on" (the default here) needs no
// call at all; "off" switches to session-only persistence so signing out
// happens automatically the next time the browser closes. Applied before the
// next signIn() call, not retroactively to an already-active session -
// Firebase's own documented behavior for setPersistence.
export async function setAuthPersistence(staySignedIn) {
  const { auth, authMod } = await ensureApp()
  await authMod.setPersistence(auth, staySignedIn ? authMod.browserLocalPersistence : authMod.browserSessionPersistence)
}

// Fires immediately with the current user (or null) and again on every
// sign-in/sign-out/session-restore - Firebase persists auth state itself
// (IndexedDB), so unlike a raw OAuth access token this survives a page
// reload without needing our own "cached profile + silent re-auth" logic.
export async function onAuthChange(callback) {
  // Nobody is ever signed in on the test site.
  if (__TEST_SITE__) {
    callback(null)
    return () => {}
  }
  const { auth, authMod } = await ensureApp()
  return authMod.onAuthStateChanged(auth, (user) => {
    callback(user ? { uid: user.uid, profile: profileOf(user) } : null)
  })
}

// Returns { data, modifiedTime } or null if this account has never synced
// before. `data` is the same untrusted-JSON blob _exportSave()/
// _importSaveFile() already treat as untrusted (see CLAUDE.md's Import
// Save note) - a Firestore document the player's own account controls is
// no more trustworthy than a file they picked off disk.
export async function fetchCloudSave(uid) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'saves', uid))
  if (!snap.exists()) return null
  const doc = snap.data()
  return { data: doc.data, modifiedTime: doc.updatedAt }
}

// Compare-and-set upload (see CloudMerge.js for why): writes only if the
// cloud save is still exactly the version this device just read
// (expectedUpdatedAt, or no save at all when null) - if another device
// uploaded in between, nothing is written and this returns false so the
// caller can re-read, re-merge and try again, instead of overwriting that
// other device's upload. Returns the new updatedAt on success.
export async function pushCloudSaveIfUnchanged(uid, dataObj, expectedUpdatedAt) {
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'saves', uid)
  return fsMod.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const current = snap.exists() ? snap.data().updatedAt : null
    if (current !== expectedUpdatedAt) return false
    const updatedAt = Date.now()
    tx.set(ref, { data: dataObj, updatedAt })
    return updatedAt
  })
}

// Map Editor builds (CloudBuilds.js): saves/{uid}/builds/{key} = { v, at },
// and saves/{uid}/builds/_index = { keys: { key: { h, at } } } (h null =
// deleted). Values are untrusted, same as the main save.
const BUILD_INDEX_ID = '_index'

export async function fetchBuildIndex(uid) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'saves', uid, 'builds', BUILD_INDEX_ID))
  const keys = snap.exists() ? snap.data().keys : null
  return keys && typeof keys === 'object' ? keys : {}
}

export async function fetchBuildDocs(uid, keys) {
  const { db, fsMod } = await ensureApp()
  const out = {}
  await Promise.all(keys.map(async (key) => {
    const snap = await fsMod.getDoc(fsMod.doc(db, 'saves', uid, 'builds', key))
    const v = snap.exists() ? snap.data().v : null
    out[key] = typeof v === 'string' ? v : null
  }))
  return out
}

// Compare-and-set on the index entry: writes only if the cloud's hash for
// this key is still `expectedHash`. value null = delete. Returns the new
// `at`, or false if another device got there first.
export async function pushBuild(uid, key, value, expectedHash, hash) {
  const { db, fsMod } = await ensureApp()
  const idxRef = fsMod.doc(db, 'saves', uid, 'builds', BUILD_INDEX_ID)
  const ref = fsMod.doc(db, 'saves', uid, 'builds', key)
  return fsMod.runTransaction(db, async (tx) => {
    const snap = await tx.get(idxRef)
    const keys = (snap.exists() && snap.data().keys) || {}
    const current = keys[key] && typeof keys[key].h === 'string' ? keys[key].h : null
    if (current !== expectedHash) return false
    const at = Date.now()
    if (value === null) tx.delete(ref)
    else tx.set(ref, { v: value, at })
    const entry = { h: value === null ? null : hash, at }
    if (snap.exists()) tx.update(idxRef, new fsMod.FieldPath('keys', key), entry)
    else tx.set(idxRef, { keys: { [key]: entry } })
    return at
  })
}
// Friend presence heartbeat - a `{merge: true}` write touching only
// lastActiveAt/doNotDisturb, not the full pushLeaderboardEntry payload,
// since this fires periodically (every ~60s, see Game.js's heartbeat
// interval) while signed in and re-sending bestNight/bestKills/etc every
// tick would be both wasteful and require the caller to have all of that
// on hand just to update a timestamp. Only ever called for an account
// that has already pushed a real leaderboard entry once (see
// fetchLeaderboardEntryByPlayerId's own comment on this same
// "doc must already exist" precondition) - merge onto a nonexistent doc
// would still create one, just missing the required validated fields,
// which the security rule would then reject anyway.
export async function updateLastActive(uid, doNotDisturb, manualIdle) {
  const { db, fsMod } = await ensureApp()
  await fsMod.setDoc(fsMod.doc(db, 'leaderboard', uid), { lastActiveAt: Date.now(), doNotDisturb: !!doNotDisturb, manualIdle: !!manualIdle }, { merge: true })
}

// "Players online now" on the homepage (HomeExtras, 2026-11-07): how many
// signed-in players' presence heartbeat (above) is fresher than sinceMs.
// A COUNT aggregation, so it costs about one read however many there are.
// Guests send no heartbeat, so they aren't counted.
export async function fetchOnlineCount(sinceMs) {
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'leaderboard'), fsMod.where('lastActiveAt', '>=', Date.now() - sinceMs))
  const snap = await fsMod.getCountFromServer(q)
  return snap.data().count
}

// One direct doc read by uid (not a query) - used to check a single
// friend's live lastActiveAt/doNotDisturb when rendering "Your Friends"
// (see Game.js's _renderSavedFriends). A friend who has never synced
// (or whose account predates the presence heartbeat) simply has no
// lastActiveAt field - treated as offline, not an error.
export async function fetchPresence(uid) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'leaderboard', uid))
  if (!snap.exists()) return null
  const data = snap.data()
  return { lastActiveAt: data.lastActiveAt || null, doNotDisturb: !!data.doNotDisturb, manualIdle: !!data.manualIdle }
}

// Custom Player ID (Shop, ShopIdentity.js). isPlayerIdTaken checks both
// the claimed-ID list and the leaderboard (random IDs from before custom
// IDs existed are only on the leaderboard). claimPlayerId creates the
// playerIds/{id} doc in a transaction; the rules only allow creating it,
// so if someone else got there first it fails with 'taken'.
export async function isPlayerIdTaken(playerId, myUid) {
  const { db, fsMod } = await ensureApp()
  const claim = await fsMod.getDoc(fsMod.doc(db, 'playerIds', playerId))
  if (claim.exists() && claim.data().uid !== myUid) return true
  const entry = await fetchLeaderboardEntryByPlayerId(playerId)
  return !!(entry && entry.uid !== myUid)
}

export async function claimPlayerId(uid, playerId) {
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'playerIds', playerId)
  await fsMod.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    if (snap.exists()) {
      if (snap.data().uid === uid) return
      throw new Error('taken')
    }
    tx.set(ref, { uid, at: Date.now() })
  })
}

export async function releasePlayerId(uid, playerId) {
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'playerIds', playerId)
  const snap = await fsMod.getDoc(ref)
  if (snap.exists() && snap.data().uid === uid) await fsMod.deleteDoc(ref)
}

// Chat - Global and Clan channels both live in Firestore (Party channel
// is entirely separate - see api/multiplayer/sync.js, since a
// multiplayer session isn't Firebase-Auth-signed-in at all). Messages
// are create-only (no edit/delete from the client - see the security
// rules) and the client caps how much history it asks for; there's no
// server-side spam throttle beyond the length/shape checks the rules
// enforce - the mute-after-spamming behavior is client-side only, same
// trust model this game already accepts everywhere else (no custom
// backend to enforce it server-side - see CLAUDE.md's anti-cheat note).
const CHAT_HISTORY_LIMIT = 50

// My name style + frame ride on every chat message I send (`ns`, `fr`;
// NameChatStyles.js, 2026-11-25). Game sets where they come from; the
// chat rules check shape/length only, so these extra fields are allowed.
let chatLookSource = () => ({})
export function setChatLookSource(fn) {
  chatLookSource = typeof fn === 'function' ? fn : () => ({})
}
function chatLook() {
  try {
    const look = chatLookSource() || {}
    const out = {}
    if (typeof look.ns === 'string' && /^[A-Za-z]{1,20}$/.test(look.ns)) out.ns = look.ns
    if (typeof look.fr === 'string' && /^[A-Za-z]{1,20}$/.test(look.fr)) out.fr = look.fr
    return out
  } catch {
    return {}
  }
}

// The rules take one message a second per chat (chatPaced), so quick ones
// wait their turn here instead of being refused. The gap counts from when
// the last one was saved, a little over a second for slow connections.
const CHAT_GAP_MS = 1100
const chatTurns = {}

function postChat(room, uid, path, message) {
  const turn = (chatTurns[room] || Promise.resolve()).then(() => postChatNow(room, uid, path, message))
  chatTurns[room] = turn.catch(() => {}).then(() => new Promise((r) => setTimeout(r, CHAT_GAP_MS)))
  return turn
}

async function postChatNow(room, uid, path, message) {
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(fsMod.collection(db, ...path))
  const batch = fsMod.writeBatch(db)
  batch.set(ref, message)
  batch.set(fsMod.doc(db, 'chatClock', `${uid}_${room}`), { at: fsMod.serverTimestamp(), msg: ref.id })
  try {
    await batch.commit()
  } catch (err) {
    // Until the rules with chatClock are pasted, the clock is what gets
    // refused; the message alone is still fine. After that this is too.
    if (err?.code !== 'permission-denied') throw err
    await fsMod.setDoc(ref, message)
  }
}

export async function sendGlobalChatMessage(uid, nickname, text) {
  await postChat('global', uid, ['globalChat'], { uid, nickname, text, createdAt: Date.now(), ...chatLook() })
}

// callback fires with messages oldest-first (reversed from the
// newest-first query used to actually cap the read), and again on every
// future change - matches subscribeTopLeaderboard's shape.
export function subscribeGlobalChat(callback) {
  let unsub = () => {}
  let cancelled = false
  ensureApp().then(({ db, fsMod }) => {
    if (cancelled) return
    const q = fsMod.query(fsMod.collection(db, 'globalChat'), fsMod.orderBy('createdAt', 'desc'), fsMod.limit(CHAT_HISTORY_LIMIT))
    unsub = fsMod.onSnapshot(q, (snap) => callback(snap.docs.map((d) => d.data()).reverse()), () => {})
  })
  return () => {
    cancelled = true
    unsub()
  }
}

// Server (homepage "Global" panel) chat - a second, separate chat room
// from globalChat above, not the same conversation. globalChat only ever
// shows up in the in-game HUD (hidden on the homepage on purpose - see
// #chat-panel's own comment on why); this one is reachable from the
// Global button in the homepage sidebar instead, with its own message
// history. Same shape/limits as globalChat, just its own collection.
export async function sendServerChatMessage(uid, nickname, text) {
  await postChat('server', uid, ['serverChat'], { uid, nickname, text, createdAt: Date.now(), ...chatLook() })
}

export function subscribeServerChat(callback) {
  let unsub = () => {}
  let cancelled = false
  ensureApp().then(({ db, fsMod }) => {
    if (cancelled) return
    const q = fsMod.query(fsMod.collection(db, 'serverChat'), fsMod.orderBy('createdAt', 'desc'), fsMod.limit(CHAT_HISTORY_LIMIT))
    unsub = fsMod.onSnapshot(q, (snap) => callback(snap.docs.map((d) => d.data()).reverse()), () => {})
  })
  return () => {
    cancelled = true
    unsub()
  }
}

export async function sendClanChatMessage(clanId, uid, nickname, text) {
  await postChat('clan', uid, ['clans', clanId, 'messages'], { uid, nickname, text, createdAt: Date.now(), ...chatLook() })
}

export function subscribeClanChat(clanId, callback) {
  let unsub = () => {}
  let cancelled = false
  ensureApp().then(({ db, fsMod }) => {
    if (cancelled) return
    const q = fsMod.query(fsMod.collection(db, 'clans', clanId, 'messages'), fsMod.orderBy('createdAt', 'desc'), fsMod.limit(CHAT_HISTORY_LIMIT))
    unsub = fsMod.onSnapshot(q, (snap) => callback(snap.docs.map((d) => d.data()).reverse()), () => {})
  })
  return () => {
    cancelled = true
    unsub()
  }
}

// Community Builds - maps published the old way (before share codes,
// 2026-10-04). New ones can't be made any more; Community Maps still lists
// these under "Older builds" so nothing anyone published disappeared.

export async function fetchCommunityBuilds() {
  if (switchedOff('sharing', { quiet: true })) throw switchedOffError('sharing')
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'communityBuilds'), fsMod.orderBy('createdAt', 'desc'), fsMod.limit(50))
  const snap = await fsMod.getDocs(q)
  // Builds the Console hid (LiveConfig.js) stay out of the list.
  return snap.docs.filter((d) => !isHidden('build', d.id)).map((d) => ({ ...d.data(), buildId: d.id }))
}

// Shared maps (2026-10-04, see the sharedMaps rules above). The code is the
// doc id: 6 letters/digits, without the easily-mixed-up ones (0/O, 1/I).
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export function makeShareCode() {
  let code = ''
  for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]
  return code
}

// -> { ok, code } - another code if this one is taken (the rules never let
// a map be written over).
export async function shareMap(uid, nickname, name, base, data, blockCount) {
  if (switchedOff('sharing')) throw switchedOffError('sharing')
  const { db, fsMod } = await ensureApp()
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = makeShareCode()
    const ref = fsMod.doc(db, 'sharedMaps', code)
    if ((await fsMod.getDoc(ref)).exists()) continue
    await postCounted('map', uid, ref, { name, creatorUid: uid, creatorNickname: nickname, base, data, blockCount, createdAt: Date.now(), likes: 0, plays: 0 })
    return { ok: true, code }
  }
  return { ok: false, reason: 'error' }
}

// Deathmatch Custom arenas (2026-11-28, DeathmatchCustom.js): the host's
// Map Editor build, cut to the arena, so guests in their party can play
// it. One doc per player (their uid), overwritten each time - nothing
// piles up, and it's never listed anywhere.
export async function saveDmArena(uid, { data, hash }) {
  if (switchedOff('sharing')) throw switchedOffError('sharing')
  const { db, fsMod } = await ensureApp()
  await fsMod.setDoc(fsMod.doc(db, 'dmArenas', uid), { data, hash, updatedAt: Date.now() })
}

export async function fetchDmArena(uid) {
  if (switchedOff('sharing')) throw switchedOffError('sharing')
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'dmArenas', uid))
  return snap.exists() ? snap.data() : null
}

export async function fetchSharedMap(code) {
  if (switchedOff('sharing')) throw switchedOffError('sharing')
  const { db, fsMod } = await ensureApp()
  // A map the Console hid (LiveConfig.js) opens like a deleted one.
  if (isHidden('map', code)) return null
  const snap = await fsMod.getDoc(fsMod.doc(db, 'sharedMaps', code))
  return snap.exists() ? { ...snap.data(), code: snap.id } : null
}

// sort: 'new' | 'likes' | 'plays'. The list rows leave out the map data.
export async function fetchSharedMaps(sort) {
  if (switchedOff('sharing', { quiet: true })) throw switchedOffError('sharing')
  const { db, fsMod } = await ensureApp()
  const field = sort === 'likes' ? 'likes' : sort === 'plays' ? 'plays' : 'createdAt'
  const q = fsMod.query(fsMod.collection(db, 'sharedMaps'), fsMod.orderBy(field, 'desc'), fsMod.limit(30))
  const snap = await fsMod.getDocs(q)
  return snap.docs.filter((d) => !isHidden('map', d.id)).map((d) => {
    const row = { ...d.data(), code: d.id }
    delete row.data
    return row
  })
}

// Your own shared maps (creator gem rewards, CreatorRewards.js): the
// rows without the map data. One read per map, at most `max`.
export async function fetchMySharedMaps(uid, max = 20) {
  if (switchedOff('sharing', { quiet: true })) throw switchedOffError('sharing')
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'sharedMaps'), fsMod.where('creatorUid', '==', uid), fsMod.limit(max))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ code: d.id, plays: d.get('plays'), likes: d.get('likes') }))
}

export async function likeSharedMap(code, uid) {
  const { db, fsMod } = await ensureApp()
  const likeRef = fsMod.doc(db, 'sharedMaps', code, 'likes', uid)
  if ((await fsMod.getDoc(likeRef)).exists()) return false
  const batch = fsMod.writeBatch(db)
  batch.set(likeRef, { likedAt: Date.now() })
  batch.update(fsMod.doc(db, 'sharedMaps', code), { likes: fsMod.increment(1) })
  await batch.commit()
  return true
}

export async function countSharedMapPlay(code) {
  const { db, fsMod } = await ensureApp()
  await fsMod.updateDoc(fsMod.doc(db, 'sharedMaps', code), { plays: fsMod.increment(1) })
}

export async function deleteSharedMap(code) {
  const { db, fsMod } = await ensureApp()
  await fsMod.deleteDoc(fsMod.doc(db, 'sharedMaps', code))
}

export async function reportSharedMap(code, uid) {
  const { db, fsMod } = await ensureApp()
  await fsMod.setDoc(fsMod.doc(db, 'sharedMaps', code, 'reports', uid), { reportedAt: Date.now() })
}

// Ghost teams (2026-10-31, see the ghostTeams rules above).
export async function saveGhostTeam(uid, entry) {
  const { db, fsMod } = await ensureApp()
  await fsMod.setDoc(fsMod.doc(db, 'ghostTeams', uid), { ...entry, updatedAt: Date.now() })
}

// The most recently saved teams (mine left out).
export async function fetchGhostTeams(myUid, n = 30) {
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'ghostTeams'), fsMod.orderBy('updatedAt', 'desc'), fsMod.limit(n))
  const snap = await fsMod.getDocs(q)
  return snap.docs.filter((d) => d.id !== myUid).map((d) => ({ ...d.data(), uid: d.id }))
}

// Gauntlet teams (2026-11-11, see the gauntletTeams rules above).
export async function saveGauntletTeam(uid, entry) {
  const { db, fsMod } = await ensureApp()
  await fsMod.setDoc(fsMod.doc(db, 'gauntletTeams', `${uid}_${entry.round}`), { ...entry, updatedAt: Date.now() })
}

// The most recently saved Gauntlet teams, from every battle number (mine
// left out). One plain query, no special index needed.
export async function fetchGauntletTeams(myUid, n = 40) {
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'gauntletTeams'), fsMod.orderBy('updatedAt', 'desc'), fsMod.limit(n))
  const snap = await fsMod.getDocs(q)
  return snap.docs.filter((d) => !myUid || !d.id.startsWith(`${myUid}_`)).map((d) => ({ ...d.data(), uid: d.id.split('_')[0] }))
}

// Build Together rooms (2026-10-04, see the buildRooms rules above).
export async function createBuildRoom(uid, hostName, name, base, data) {
  if (switchedOff('sharing')) throw switchedOffError('sharing')
  const { db, fsMod } = await ensureApp()
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = makeShareCode()
    const ref = fsMod.doc(db, 'buildRooms', code)
    const created = await fsMod.runTransaction(db, async (tx) => {
      if ((await tx.get(ref)).exists()) return false
      tx.set(ref, { hostUid: uid, hostName, name, base, data, createdAt: Date.now() })
      return true
    })
    if (created) return { ok: true, code }
  }
  return { ok: false }
}

export async function fetchBuildRoom(code) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'buildRooms', code))
  return snap.exists() ? { ...snap.data(), code: snap.id } : null
}

export async function sendBuildRoomEdit(code, uid, name, ops) {
  const { db, fsMod } = await ensureApp()
  await fsMod.addDoc(fsMod.collection(db, 'buildRooms', code, 'edits'), { uid, name, ops, at: Date.now() })
}

// callback(edits) with every edit doc not seen yet, oldest first.
export function subscribeBuildRoomEdits(code, callback) {
  let unsub = () => {}
  let cancelled = false
  ensureApp().then(({ db, fsMod }) => {
    if (cancelled) return
    const q = fsMod.query(fsMod.collection(db, 'buildRooms', code, 'edits'), fsMod.orderBy('at', 'asc'))
    unsub = fsMod.onSnapshot(q, (snap) => {
      const added = snap.docChanges().filter((c) => c.type === 'added').map((c) => ({ ...c.doc.data(), id: c.doc.id }))
      if (added.length) callback(added)
    }, () => {})
  })
  return () => {
    cancelled = true
    unsub()
  }
}

export async function setBuildRoomPlayer(code, uid, data) {
  const { db, fsMod } = await ensureApp()
  await fsMod.setDoc(fsMod.doc(db, 'buildRooms', code, 'players', uid), data)
}

export async function removeBuildRoomPlayer(code, uid) {
  const { db, fsMod } = await ensureApp()
  await fsMod.deleteDoc(fsMod.doc(db, 'buildRooms', code, 'players', uid))
}

export function subscribeBuildRoomPlayers(code, callback) {
  let unsub = () => {}
  let cancelled = false
  ensureApp().then(({ db, fsMod }) => {
    if (cancelled) return
    unsub = fsMod.onSnapshot(fsMod.collection(db, 'buildRooms', code, 'players'), (snap) => {
      callback(snap.docs.map((d) => ({ ...d.data(), uid: d.id })))
    }, () => {})
  })
  return () => {
    cancelled = true
    unsub()
  }
}

// Player Market (2026-10-01, see the marketListings rules above). Active
// listings are read without an orderBy (that plus the status filter would
// need a composite index) and sorted newest-first by the caller.
export async function createMarketListing(uid, sellerName, skinId, price) {
  if (switchedOff('market')) throw switchedOffError('market')
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(fsMod.collection(db, 'marketListings'))
  await postCounted('sell', uid, ref, { sellerUid: uid, sellerName, skinId, price, createdAt: Date.now(), status: 'active', claimed: false })
  return ref.id
}

export async function fetchActiveMarketListings() {
  if (switchedOff('market', { quiet: true })) throw switchedOffError('market')
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'marketListings'), fsMod.where('status', '==', 'active'), fsMod.limit(300))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
}

// Transaction so two buyers can't both get the same listing - returns the
// listing as it was bought, or null if it was already gone.
export async function buyMarketListing(listingId, uid) {
  if (switchedOff('market')) throw switchedOffError('market')
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'marketListings', listingId)
  return fsMod.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists() || snap.data().status !== 'active' || snap.data().sellerUid === uid) return null
    tx.update(ref, { status: 'sold', buyerUid: uid, soldAt: Date.now() })
    return { ...snap.data(), id: listingId }
  })
}

export async function cancelMarketListing(listingId, uid) {
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'marketListings', listingId)
  return fsMod.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists() || snap.data().status !== 'active' || snap.data().sellerUid !== uid) return null
    tx.update(ref, { status: 'cancelled' })
    return { ...snap.data(), id: listingId }
  })
}

// The seller's sold-but-not-yet-paid listings (two equality filters - no
// composite index needed).
export async function fetchUnclaimedMarketSales(uid) {
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'marketListings'), fsMod.where('sellerUid', '==', uid), fsMod.where('status', '==', 'sold'), fsMod.where('claimed', '==', false))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
}

// Marks one sale as paid out; returns the listing only if this call is the
// one that flipped it (so a second device can't collect the same coins).
export async function claimMarketSale(listingId, uid) {
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'marketListings', listingId)
  return fsMod.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const d = snap.exists() ? snap.data() : null
    if (!d || d.status !== 'sold' || d.claimed !== false || d.sellerUid !== uid) return null
    tx.update(ref, { claimed: true })
    return { ...d, id: listingId }
  })
}

// Auction House (AuctionHouse.js, see the auctions / auctionHolds rules
// above). Each move is a transaction that returns what happened, or null
// if it couldn't (ended, outbid, not yours).
export async function createAuction(uid, sellerName, skinId, startPrice, endsAt) {
  if (switchedOff('market')) throw switchedOffError('market')
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(fsMod.collection(db, 'auctions'))
  await postCounted('sell', uid, ref, {
    sellerUid: uid, sellerName, skinId, startPrice, bid: 0, bidderUid: '', bidderName: '', bids: 0,
    createdAt: Date.now(), endsAt, status: 'open', sellerPaid: false,
  })
  return ref.id
}

// Open auctions still running: one range filter + orderBy on the same
// field (no composite index needed); cancelled ones are dropped here.
export async function fetchOpenAuctions() {
  if (switchedOff('market', { quiet: true })) throw switchedOffError('market')
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'auctions'), fsMod.where('endsAt', '>', Date.now()), fsMod.orderBy('endsAt'), fsMod.limit(200))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), id: d.id })).filter((a) => a.status === 'open')
}

export async function getAuction(id) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'auctions', id))
  return snap.exists() ? { ...snap.data(), id } : null
}

// Bid: the auction and my hold change together. Returns { auction (after),
// was (my coins already held here, not collected yet) } or null.
export async function placeAuctionBid(id, uid, name, amount, nextEndsAt) {
  if (switchedOff('market')) throw switchedOffError('market')
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'auctions', id)
  const holdRef = fsMod.doc(db, 'auctionHolds', `${id}_${uid}`)
  return fsMod.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const holdSnap = await tx.get(holdRef)
    const a = snap.exists() ? snap.data() : null
    if (!a || a.status !== 'open' || a.sellerUid === uid || a.bidderUid === uid) return null
    if (Date.now() >= a.endsAt || amount <= a.bid || amount < a.startPrice) return null
    const h = holdSnap.exists() ? holdSnap.data() : null
    const was = h && h.settled === false ? Number(h.amount) || 0 : 0
    const endsAt = Math.max(a.endsAt, nextEndsAt(a.endsAt))
    const after = { bid: amount, bidderUid: uid, bidderName: name, bids: (a.bids || 0) + 1, endsAt }
    tx.update(ref, after)
    tx.set(holdRef, { uid, auctionId: id, amount, settled: false, at: Date.now() })
    return { auction: { ...a, ...after, id }, was }
  })
}

export async function cancelAuction(id, uid) {
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'auctions', id)
  return fsMod.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const a = snap.exists() ? snap.data() : null
    if (!a || a.status !== 'open' || a.sellerUid !== uid || a.bids !== 0) return null
    tx.update(ref, { status: 'cancelled', sellerPaid: true })
    return { ...a, id }
  })
}

// My auctions that ended and haven't paid me yet (two equality filters).
export async function fetchMyUnpaidAuctions(uid) {
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'auctions'), fsMod.where('sellerUid', '==', uid), fsMod.where('sellerPaid', '==', false))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
}

// Returns the auction if this call flipped sellerPaid (only once).
export async function collectAuctionAsSeller(id, uid) {
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'auctions', id)
  return fsMod.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const a = snap.exists() ? snap.data() : null
    if (!a || a.status !== 'open' || a.sellerUid !== uid || a.sellerPaid !== false || Date.now() < a.endsAt) return null
    tx.update(ref, { sellerPaid: true })
    return { ...a, id }
  })
}

// My holds not collected yet (two equality filters).
export async function fetchMyAuctionHolds(uid) {
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'auctionHolds'), fsMod.where('uid', '==', uid), fsMod.where('settled', '==', false))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
}

// Collects one hold: { kind: 'won' | 'refund', amount, auction } if this
// call flipped it, null if it isn't ready (still on top and running) or
// was already collected.
export async function collectAuctionHold(auctionId, uid) {
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'auctions', auctionId)
  const holdRef = fsMod.doc(db, 'auctionHolds', `${auctionId}_${uid}`)
  return fsMod.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const holdSnap = await tx.get(holdRef)
    const a = snap.exists() ? snap.data() : null
    const h = holdSnap.exists() ? holdSnap.data() : null
    if (!a || !h || h.settled !== false) return null
    const over = Date.now() >= a.endsAt || a.status !== 'open'
    const top = a.bidderUid === uid
    if (top && !over) return null
    tx.update(holdRef, { settled: true })
    return { kind: top && a.status === 'open' ? 'won' : 'refund', amount: Number(h.amount) || 0, auction: { ...a, id: auctionId } }
  })
}

// Skin Trades (SkinTrade.js, see the skinTrades rules above). The doc id
// is the 5-digit code. Every step is a transaction that returns the trade
// as it was before the step, or null if it couldn't happen (gone, already
// taken, not yours).
export async function createSkinTrade(uid, fromName, give, want) {
  if (switchedOff('market')) throw switchedOffError('market')
  const { db, fsMod } = await ensureApp()
  for (let i = 0; i < 6; i++) {
    const code = String(10000 + Math.floor(Math.random() * 90000))
    const ref = fsMod.doc(db, 'skinTrades', code)
    const taken = async () => (await fsMod.getDoc(ref)).exists()
    if (await taken()) continue
    try {
      await postCounted('trade', uid, ref, { code, fromUid: uid, fromName, give, want, status: 'open', createdAt: Date.now(), acceptorUid: '', acceptorName: '', acceptedAt: 0, doneAt: 0, acceptorPaid: false })
    } catch (err) {
      // Somebody took this number in the same moment: the next one.
      if (err?.code !== 'permission-denied' || !(await taken())) throw err
      continue
    }
    return code
  }
  return null
}

export async function getSkinTrade(code) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'skinTrades', code))
  return snap.exists() ? snap.data() : null
}

async function skinTradeStep(code, check, change) {
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'skinTrades', code)
  return fsMod.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const d = snap.exists() ? snap.data() : null
    if (!d || !check(d)) return null
    tx.update(ref, change(d))
    return d
  })
}

export function acceptSkinTrade(code, uid, name) {
  if (switchedOff('market')) return Promise.reject(switchedOffError('market'))
  return skinTradeStep(code, (d) => d.status === 'open' && d.fromUid !== uid, () => ({ status: 'accepted', acceptorUid: uid, acceptorName: name, acceptedAt: Date.now() }))
}

export function unacceptSkinTrade(code, uid) {
  return skinTradeStep(code, (d) => d.status === 'accepted' && d.acceptorUid === uid, () => ({ status: 'open', acceptorUid: '', acceptorName: '', acceptedAt: 0 }))
}

export function confirmSkinTrade(code, uid) {
  return skinTradeStep(code, (d) => d.status === 'accepted' && d.fromUid === uid, () => ({ status: 'done', doneAt: Date.now() }))
}

export function cancelSkinTrade(code, uid) {
  return skinTradeStep(code, (d) => (d.status === 'open' || d.status === 'accepted') && d.fromUid === uid, () => ({ status: 'cancelled' }))
}

export function claimSkinTrade(code, uid) {
  return skinTradeStep(code, (d) => (d.status === 'done' || d.status === 'cancelled') && d.acceptorUid === uid && d.acceptorPaid === false, () => ({ acceptorPaid: true }))
}

// Offers I posted (any status - the caller keeps open/accepted ones).
export async function fetchMySkinTrades(uid) {
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'skinTrades'), fsMod.where('fromUid', '==', uid), fsMod.limit(100))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => d.data())
}

// Two equality filters each - no composite index needed.
function acceptedByQuery(db, fsMod, uid) {
  return fsMod.query(fsMod.collection(db, 'skinTrades'), fsMod.where('acceptorUid', '==', uid), fsMod.where('acceptorPaid', '==', false), fsMod.limit(50))
}
function awaitingQuery(db, fsMod, uid) {
  return fsMod.query(fsMod.collection(db, 'skinTrades'), fsMod.where('fromUid', '==', uid), fsMod.where('status', '==', 'accepted'), fsMod.limit(50))
}

export async function fetchTradesIAccepted(uid) {
  const { db, fsMod } = await ensureApp()
  return (await fsMod.getDocs(acceptedByQuery(db, fsMod, uid))).docs.map((d) => d.data())
}

export async function fetchTradesAwaitingMe(uid) {
  const { db, fsMod } = await ensureApp()
  return (await fsMod.getDocs(awaitingQuery(db, fsMod, uid))).docs.map((d) => d.data())
}

// callback(tradesIAccepted, tradesAwaitingMyConfirm) on every change.
export function subscribeMySkinTrades(uid, callback) {
  let unsubs = []
  let cancelled = false
  let accepted = null
  let awaiting = null
  const fire = () => {
    if (accepted && awaiting) callback(accepted, awaiting)
  }
  ensureApp().then(({ db, fsMod }) => {
    if (cancelled) return
    unsubs = [
      fsMod.onSnapshot(acceptedByQuery(db, fsMod, uid), (snap) => { accepted = snap.docs.map((d) => d.data()); fire() }, () => {}),
      fsMod.onSnapshot(awaitingQuery(db, fsMod, uid), (snap) => { awaiting = snap.docs.map((d) => d.data()); fire() }, () => {}),
    ]
  })
  return () => {
    cancelled = true
    for (const u of unsubs) u()
  }
}

// A trade line goes to both Global chats (in-game and homepage panel).
export async function postTradeChat(uid, nickname, text) {
  await Promise.all([sendGlobalChatMessage(uid, nickname, text), sendServerChatMessage(uid, nickname, text)])
}

// Friend Requests - one doc per pending request, ID'd by the SENDER's uid
// (mirrors polls/{pollId}/votes/{userId}'s "doc ID is the actor's own uid"
// pattern) so a given sender can only ever have one outstanding request to
// a given recipient at a time. Accepting/declining both just delete the
// doc (see FIRESTORE_SECURITY_RULES) - Game.js decides what accepting
// means locally (adding to settings.savedFriends). An accept ALSO writes
// a separate notifyFriendAccepted doc (below) so the original sender can
// find out even if they weren't online at the moment of acceptance.
export async function sendFriendRequest(toUid, fromUid, fromNickname) {
  const { db, fsMod } = await ensureApp()
  await postCounted('friend', fromUid, fsMod.doc(db, 'friendRequests', toUid, 'incoming', fromUid), { fromNickname, sentAt: Date.now() })
}

// Live subscription (not a one-off fetch) so the Friends nav dot can light
// up without the player having opened the panel - same onSnapshot shape as
// subscribeTopLeaderboard above.
export function subscribeIncomingFriendRequests(uid, callback) {
  let unsub = () => {}
  let cancelled = false
  ensureApp().then(({ db, fsMod }) => {
    if (cancelled) return
    const q = fsMod.collection(db, 'friendRequests', uid, 'incoming')
    unsub = fsMod.onSnapshot(q, (snap) => callback(snap.docs.map((d) => ({ fromUid: d.id, ...d.data() }))), () => {})
  })
  return () => {
    cancelled = true
    unsub()
  }
}

// Both accept and decline just clear the request from the recipient's
// inbox - the separate accepted-notification (below) is written
// independently, only on accept.
export async function respondToFriendRequest(myUid, fromUid) {
  const { db, fsMod } = await ensureApp()
  await fsMod.deleteDoc(fsMod.doc(db, 'friendRequests', myUid, 'incoming', fromUid))
}

// Notifies the ORIGINAL SENDER that their request was accepted - writes
// into their accepted subcollection (see FIRESTORE_SECURITY_RULES), same
// "write into the other person's space" trick incoming requests use.
// Called only on accept (see Game.js's _respondToFriendRequest), never
// decline.
export async function notifyFriendAccepted(originalSenderUid, myUid) {
  const { db, fsMod } = await ensureApp()
  await fsMod.setDoc(fsMod.doc(db, 'friendRequests', originalSenderUid, 'accepted', myUid), { acceptedAt: Date.now() })
}

// One-off fetch (not a live subscription like incoming requests) - checked
// alongside the other homepage nav dots, doesn't need to update itself
// mid-session.
export async function fetchAcceptedNotifications(uid) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDocs(fsMod.collection(db, 'friendRequests', uid, 'accepted'))
  return snap.docs.map((d) => ({ accepterUid: d.id, ...d.data() }))
}

// Clears one accepted-notification doc once the player has seen it (opened
// the Friends panel) - mirrors respondToFriendRequest's delete-to-clear.
export async function clearAcceptedNotification(uid, accepterUid) {
  const { db, fsMod } = await ensureApp()
  await fsMod.deleteDoc(fsMod.doc(db, 'friendRequests', uid, 'accepted', accepterUid))
}

// Global Kill Counter - a single doc, bumped via Firestore's atomic
// increment() (not a read-then-write) so concurrent players incrementing
// at the same moment can't clobber each other's contribution. Requires
// stats/global to already exist (see FIRESTORE_SECURITY_RULES' own
// comment on the one-time manual setup) - silently no-ops if it doesn't,
// since a missing global counter shouldn't ever block a real run from
// ending.
// The rules let one write add at most 500 (stats/global). A run with more
// kills used to send them all at once, so the whole run was refused and
// counted 0 (Firebase check, 2026-11-19). Now it goes in steps of 500,
// at most GLOBAL_KILL_STEPS of them.
export const GLOBAL_KILL_STEP = 500
const GLOBAL_KILL_STEPS = 40
export function globalKillSteps(amount) {
  const out = []
  let left = Math.floor(Number(amount) || 0)
  while (left > 0 && out.length < GLOBAL_KILL_STEPS) {
    const n = Math.min(left, GLOBAL_KILL_STEP)
    out.push(n)
    left -= n
  }
  return out
}

export async function incrementGlobalKills(amount) {
  const steps = globalKillSteps(amount)
  if (!steps.length) return
  const { db, fsMod } = await ensureApp()
  try {
    for (const n of steps) await fsMod.updateDoc(fsMod.doc(db, 'stats', 'global'), { totalKills: fsMod.increment(n) })
  } catch {
    // Doc doesn't exist yet, or a write was refused - either way, not
    // worth surfacing to the player over a flavor counter.
  }
}

export async function fetchGlobalKills() {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'stats', 'global'))
  return snap.exists() ? snap.data().totalKills : null
}

// The world's shared numbers are added by the game's server
// (api/_lib/worldAdd.js), which answers how much was counted. No number in
// the answer (a server from before this) = not counted, so it stays here.
async function worldAdd(body) {
  const { added } = await liveCall({ action: 'worldAdd', ...body })
  if (!(added > 0)) throw new Error('not-counted')
  return added
}

// World Goal (WorldGoal.js).
export function addWorldGoalCount(week, n) {
  return worldAdd({ kind: 'goal', week, n })
}

// Weekly Story (WeeklyStory.js): one vote = +1 on side 'a' or 'b'.
export async function addStoryVote(week, side) {
  if (side !== 'a' && side !== 'b') throw new Error('bad side')
  await worldAdd({ kind: 'story', week, side })
}

export async function fetchStoryVotes(week) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'storyVotes', week))
  return snap.exists() ? snap.data() : { a: 0, b: 0 }
}

// World Outbreak (WorldOutbreak.js): one country's kills, the same way.
export function addOutbreakKills(season, country, n) {
  return worldAdd({ kind: 'outbreak', season, country, n })
}

export async function fetchOutbreak(season) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'outbreak', season))
  return snap.exists() ? snap.data() : {}
}

export async function fetchWorldGoalCount(week) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'worldGoal', week))
  return snap.exists() ? snap.data().count : 0
}

// Anonymous usage telemetry - Foundation Update: coarse counters (how many
// times has Settings ever been opened, a mutator used, etc. - no per-user
// breakdown, no personal data, nothing tied to an account) to get real
// usage signal on which of the ~400 features this project has shipped are
// actually used, instead of guessing. Same atomic-increment doc pattern as
// incrementGlobalKills above, but deliberately does NOT require
// request.auth != null (see FIRESTORE_SECURITY_RULES) - unlike the kill
// counter, this needs to work for every visitor, including the majority
// who never sign in, since "opened Settings" happens before anyone would.
// TELEMETRY_FIELDS is the one place both this function and the security
// rule's hasOnly(...) list need to agree on - keep them in sync by hand
// if a new field is ever added.
export const TELEMETRY_FIELDS = ['settingsOpened', 'mutatorUsed', 'challengeStarted', 'shareUsed', 'crtEnabled']

export async function incrementTelemetry(field) {
  if (!TELEMETRY_FIELDS.includes(field)) return
  const { db, fsMod } = await ensureApp()
  try {
    await fsMod.updateDoc(fsMod.doc(db, 'stats', 'telemetry'), { [field]: fsMod.increment(1) })
  } catch {
    // Doc doesn't exist yet (see this project's own manual-setup step,
    // same as stats/global) or hit the per-write cap - either way, never
    // worth surfacing to the player over a background usage counter.
  }
}

// Community Poll - one vote doc per account (id = uid), `create`-only
// permission is what makes this one-vote-per-account (see
// FIRESTORE_SECURITY_RULES' own comment). Results are read via a COUNT
// aggregation query per option rather than downloading every vote.
export async function castPollVote(pollId, uid, option) {
  const { db, fsMod } = await ensureApp()
  await fsMod.setDoc(fsMod.doc(db, 'polls', pollId, 'votes', uid), { option, votedAt: Date.now() })
}

export async function fetchMyPollVote(pollId, uid) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'polls', pollId, 'votes', uid))
  return snap.exists() ? snap.data().option : null
}

export async function fetchPollResults(pollId, options) {
  const { db, fsMod } = await ensureApp()
  const counts = {}
  for (const option of options) {
    const q = fsMod.query(fsMod.collection(db, 'polls', pollId, 'votes'), fsMod.where('option', '==', option))
    const snap = await fsMod.getCountFromServer(q)
    counts[option] = snap.data().count
  }
  return counts
}

// --- Gallery (2026-10-13, see the gallery rules above) ---

// kind: 'character' | 'map'. No orderBy (the kind filter plus an order
// would need a composite index) - the caller sorts.
export async function fetchGalleryPosts(kind) {
  if (switchedOff('gallery', { quiet: true })) throw switchedOffError('gallery')
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'gallery'), fsMod.where('kind', '==', kind), fsMod.limit(80))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
}

// post: { kind, title, creatorUid, creatorNickname, image, mapCode? } -> id
export async function createGalleryPost(post) {
  if (switchedOff('gallery')) throw switchedOffError('gallery')
  const { db, fsMod } = await ensureApp()
  const data = { kind: post.kind, title: post.title, creatorUid: post.creatorUid, creatorNickname: post.creatorNickname, image: post.image, createdAt: Date.now(), likes: 0 }
  if (post.mapCode) data.mapCode = post.mapCode
  const ref = fsMod.doc(fsMod.collection(db, 'gallery'))
  await postCounted('gallery', post.creatorUid, ref, data)
  return ref.id
}

export async function deleteGalleryPost(id) {
  const { db, fsMod } = await ensureApp()
  await fsMod.deleteDoc(fsMod.doc(db, 'gallery', id))
}

export async function likeGalleryPost(id, uid) {
  const { db, fsMod } = await ensureApp()
  const likeRef = fsMod.doc(db, 'gallery', id, 'likes', uid)
  if ((await fsMod.getDoc(likeRef)).exists()) return false
  const batch = fsMod.writeBatch(db)
  batch.set(likeRef, { likedAt: Date.now() })
  batch.update(fsMod.doc(db, 'gallery', id), { likes: fsMod.increment(1) })
  await batch.commit()
  return true
}

export async function hasLikedGalleryPost(id, uid) {
  const { db, fsMod } = await ensureApp()
  return (await fsMod.getDoc(fsMod.doc(db, 'gallery', id, 'likes', uid))).exists()
}

export async function dislikeGalleryPost(id, uid) {
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'gallery', id, 'dislikes', uid)
  if ((await fsMod.getDoc(ref)).exists()) return false
  const batch = fsMod.writeBatch(db)
  batch.set(ref, { dislikedAt: Date.now() })
  batch.update(fsMod.doc(db, 'gallery', id), { dislikes: fsMod.increment(1) })
  await batch.commit()
  return true
}

export async function hasDislikedGalleryPost(id, uid) {
  const { db, fsMod } = await ensureApp()
  return (await fsMod.getDoc(fsMod.doc(db, 'gallery', id, 'dislikes', uid))).exists()
}

export async function fetchGalleryComments(id) {
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'gallery', id, 'comments'), fsMod.orderBy('createdAt', 'asc'), fsMod.limit(100))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
}

export async function addGalleryComment(id, comment) {
  if (switchedOff('gallery')) throw switchedOffError('gallery')
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(fsMod.collection(db, 'gallery', id, 'comments'))
  await postCounted('comment', comment.uid, ref, { uid: comment.uid, nickname: comment.nickname, text: comment.text, createdAt: Date.now() })
  return ref.id
}

export async function deleteGalleryComment(id, commentId) {
  const { db, fsMod } = await ensureApp()
  await fsMod.deleteDoc(fsMod.doc(db, 'gallery', id, 'comments', commentId))
}

// A report: { post }, { post, comment }, a guestbook line { book, entry }
// or { bottle }. Through the game's server (api/_lib/galleryReports.js),
// which checks the sign-in and counts it once per account - players can't
// touch the count themselves.
async function sendReport(what) {
  const { auth } = await ensureApp()
  const tok = await auth.currentUser?.getIdToken()
  const res = await fetch('/api/live', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'galleryReport', tok, ...what }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error || `http-${res.status}`), { code: data.error || '' })
  return data
}

export const reportGallery = (post, comment = '') => sendReport({ post, ...(comment ? { comment } : {}) })

// --- GayZ TV (GayzTV.js, 2026-11-19, see firestore-rules-2026-11-19-tv.txt) ---
// tvClips = small docs for the list; tvGifs/{id} = a GIF's bytes (read on
// tap); the daily cap is PostCounted.js 'tv'; tvBans/{uid} = { until (0 = forever), at, nick }, set by the
// owner, blocks posting until it ends.

export async function fetchTvClips() {
  if (switchedOff('gallery', { quiet: true })) throw switchedOffError('gallery')
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'tvClips'), fsMod.orderBy('createdAt', 'desc'), fsMod.limit(30))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
}

export async function fetchTvGif(id) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'tvGifs', id))
  return snap.exists() ? snap.data().gif : ''
}

// clip: { kind, title, creatorUid, creatorNickname, youtubeId? | thumb + gif }.
// Throws 'tv-daily-cap' or 'tv-banned' before writing.
export async function createTvClip(clip, cap) {
  if (switchedOff('gallery')) throw switchedOffError('gallery')
  const { db, fsMod } = await ensureApp()
  const uid = clip.creatorUid
  // A TV-ban: until 0 = forever, else a time it ends (tvAdmin.js).
  const ban = (await fsMod.getDoc(fsMod.doc(db, 'tvBans', uid))).data()
  if (ban && (!Number(ban.until) || Number(ban.until) > Date.now())) throw new Error('tv-banned')
  const now = Date.now()
  const ref = fsMod.doc(fsMod.collection(db, 'tvClips'))
  const data = { kind: clip.kind, title: clip.title, creatorUid: uid, creatorNickname: clip.creatorNickname, createdAt: now, reports: 0 }
  if (clip.kind === 'youtube') data.youtubeId = clip.youtubeId
  else data.thumb = clip.thumb
  const extra = clip.kind === 'gif' ? [[fsMod.doc(db, 'tvGifs', ref.id), { creatorUid: uid, gif: clip.gif }]] : []
  // The count the rules before 2026-12-25 want: tvDaily/{uid} = { day (UTC
  // days since 1970), count, at (the clip's own time) }.
  const uncounted = async () => {
    const dailyRef = fsMod.doc(db, 'tvDaily', uid)
    const old = (await fsMod.getDoc(dailyRef)).data()
    const day = Math.floor(now / 86400000)
    const count = old && old.day === day ? (Number(old.count) || 0) + 1 : 1
    if (count > cap) throw new Error('tv-daily-cap')
    data.createdAt = Math.max(now, (Number(old?.at) || 0) + 1)
    const batch = fsMod.writeBatch(db)
    batch.set(dailyRef, { day, count, at: data.createdAt })
    batch.set(ref, data)
    for (const [r, d] of extra) batch.set(r, d)
    await batch.commit()
  }
  await postCounted('tv', uid, ref, data, { extra, uncounted }).catch((err) => {
    throw err?.code === 'post-limit' ? new Error('tv-daily-cap') : err
  })
  return ref.id
}

export async function deleteTvClip(id, kind) {
  const { db, fsMod } = await ensureApp()
  const batch = fsMod.writeBatch(db)
  if (kind === 'gif') batch.delete(fsMod.doc(db, 'tvGifs', id))
  batch.delete(fsMod.doc(db, 'tvClips', id))
  await batch.commit()
}

export async function reportTvClip(id, uid) {
  const { db, fsMod } = await ensureApp()
  const ref = fsMod.doc(db, 'tvClips', id, 'reports', uid)
  if ((await fsMod.getDoc(ref)).exists()) return false
  const batch = fsMod.writeBatch(db)
  batch.set(ref, { reportedAt: Date.now() })
  batch.update(fsMod.doc(db, 'tvClips', id), { reports: fsMod.increment(1) })
  await batch.commit()
  return true
}

export async function hasReportedTvClip(id, uid) {
  const { db, fsMod } = await ensureApp()
  return (await fsMod.getDoc(fsMod.doc(db, 'tvClips', id, 'reports', uid))).exists()
}

// Photo Postcards (Postcards.js): card = { fromUid, fromNickname, postId,
// image, note, title }.
// The card's id is sender_post (the rules allow one per photo per friend).
export async function sendPostcard(toUid, card) {
  const { db, fsMod } = await ensureApp()
  const data = { fromUid: card.fromUid, fromNickname: card.fromNickname, postId: card.postId, image: card.image, note: card.note || '', title: card.title || '', sentAt: Date.now() }
  await postCounted('card', card.fromUid, fsMod.doc(db, 'postcards', toUid, 'inbox', `${card.fromUid}_${card.postId}`), data)
}

// My mailbox, newest first.
export async function fetchPostcards(uid, n = 30) {
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'postcards', uid, 'inbox'), fsMod.orderBy('sentAt', 'desc'), fsMod.limit(n))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
}

export async function deletePostcard(uid, id) {
  const { db, fsMod } = await ensureApp()
  await fsMod.deleteDoc(fsMod.doc(db, 'postcards', uid, 'inbox', id))
}

// Friend Mail (FriendMail.js): gifts and challenges in one inbox.
// mail = { kind, fromUid, fromNickname, day, coins, item, itemCount, stat,
// target, note }. The id is kind_sender_day (the rules allow one of each
// kind per friend per day; sending again the same day fails).
export async function sendFriendMail(toUid, mail) {
  const { db, fsMod } = await ensureApp()
  const data = {
    kind: mail.kind,
    fromUid: mail.fromUid,
    fromNickname: mail.fromNickname,
    day: mail.day,
    coins: mail.coins || 0,
    item: mail.item || '',
    itemCount: mail.itemCount || 0,
    stat: mail.stat || '',
    target: mail.target || 0,
    note: mail.note || '',
    sentAt: Date.now(),
  }
  const ref = fsMod.doc(db, 'friendMail', toUid, 'inbox', `${data.kind}_${data.fromUid}_${data.day}`)
  await postCounted('mail', data.fromUid, ref, data)
}

// My Friend Mail, newest first.
export async function fetchFriendMail(uid, n = 20) {
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'friendMail', uid, 'inbox'), fsMod.orderBy('sentAt', 'desc'), fsMod.limit(n))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
}

// My Camp (CampRaid.js): camp = { nickname, name, data, blockCount }.
export async function saveCamp(uid, camp) {
  const { db, fsMod } = await ensureApp()
  await fsMod.setDoc(fsMod.doc(db, 'camps', uid), {
    uid,
    nickname: camp.nickname,
    name: camp.name,
    data: camp.data,
    blockCount: camp.blockCount,
    updatedAt: Date.now(),
  })
}

// A friend's camp, or null if they haven't set one.
export async function fetchCamp(uid) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'camps', uid))
  return snap.exists() ? snap.data() : null
}

// Shared songs (CampJukebox.js): song = { nickname, name, bpm, inst, g }.
export async function saveSong(uid, song) {
  const { db, fsMod } = await ensureApp()
  await fsMod.setDoc(fsMod.doc(db, 'songs', uid), {
    uid,
    nickname: song.nickname,
    name: song.name,
    bpm: song.bpm,
    inst: song.inst,
    g: song.g,
    updatedAt: Date.now(),
  })
}

// A friend's shared song, or null.
export async function fetchSong(uid) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'songs', uid))
  return snap.exists() ? snap.data() : null
}

export async function deleteSong(uid) {
  const { db, fsMod } = await ensureApp()
  await fsMod.deleteDoc(fsMod.doc(db, 'songs', uid))
}

export async function deleteFriendMail(uid, id) {
  const { db, fsMod } = await ensureApp()
  await fsMod.deleteDoc(fsMod.doc(db, 'friendMail', uid, 'inbox', id))
}

// Profile Guestbook (SocialNotes.js). entry = { fromUid, fromNickname,
// text, day }. The id is writer_day (the rules allow one a day per
// guestbook; signing again the same day fails).
export async function signGuestbook(ownerUid, entry) {
  const { db, fsMod } = await ensureApp()
  const data = { fromUid: entry.fromUid, fromNickname: entry.fromNickname, text: entry.text, day: entry.day, sentAt: Date.now(), reported: false }
  await postCounted('sign', entry.fromUid, fsMod.doc(db, 'guestbook', ownerUid, 'entries', `${entry.fromUid}_${entry.day}`), data)
}

// Newest first. Hidden lines come back too - the game leaves them out.
export async function fetchGuestbook(ownerUid, n = 20) {
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'guestbook', ownerUid, 'entries'), fsMod.orderBy('sentAt', 'desc'), fsMod.limit(n))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
}

export const reportGuestbookEntry = (book, entry) => sendReport({ book, entry })

export async function deleteGuestbookEntry(ownerUid, id) {
  const { db, fsMod } = await ensureApp()
  await fsMod.deleteDoc(fsMod.doc(db, 'guestbook', ownerUid, 'entries', id))
}

// Message in a Bottle (SocialNotes.js). bottle = { fromUid, fromNickname,
// text, day, n, rnd }. The id is uid_day_n (n 1-3 a day).
export async function throwBottle(bottle) {
  const { db, fsMod } = await ensureApp()
  const data = { fromUid: bottle.fromUid, fromNickname: bottle.fromNickname, text: bottle.text, day: bottle.day, n: bottle.n, rnd: bottle.rnd, sentAt: Date.now(), reported: false }
  await fsMod.setDoc(fsMod.doc(db, 'bottles', `${bottle.fromUid}_${bottle.day}_${bottle.n}`), data)
}

// A few bottles from a random spot (rnd >= r), one small query.
export async function fetchBottles(r, n = 5) {
  const { db, fsMod } = await ensureApp()
  const q = fsMod.query(fsMod.collection(db, 'bottles'), fsMod.where('rnd', '>=', r), fsMod.orderBy('rnd'), fsMod.limit(n))
  const snap = await fsMod.getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }))
}

export const reportBottle = (bottle) => sendReport({ bottle })

// Clan HQ (ClanHq.js): clanHq/{clanId} = { name, data, blockCount,
// editedBy, editedByUid, updatedAt, banner, tr }. Saves merge, so a
// banner or trophy change keeps the build. null if nobody made one yet.
export async function fetchClanHq(clanId) {
  const { db, fsMod } = await ensureApp()
  const snap = await fsMod.getDoc(fsMod.doc(db, 'clanHq', clanId))
  return snap.exists() ? snap.data() : null
}

export async function saveClanHq(clanId, fields) {
  const { db, fsMod } = await ensureApp()
  await fsMod.setDoc(fsMod.doc(db, 'clanHq', clanId), fields, { merge: true })
}

export async function deleteClanHq(clanId) {
  const { db, fsMod } = await ensureApp()
  await fsMod.deleteDoc(fsMod.doc(db, 'clanHq', clanId))
}
