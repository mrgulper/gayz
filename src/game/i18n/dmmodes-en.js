// Deathmatch modes (DeathmatchModes.js, 2026-11-28): Gun Game, One in the
// Chamber, Kill Confirmed.
export default {
  dmModePick: "Mode (Kill Confirmed is for Team Deathmatch):",
  dmModeClassic: "Classic",
  dmModeGunGame: "Gun Game",
  dmModeOitc: "One in the Chamber",
  dmModeKillConfirmed: "Kill Confirmed",
  dmGunLocked: "This mode picks your gun for you.",
  ggStart: "Gun Game! Every kill gives you the next gun - {max} guns. The first kill with the last one wins. A knife kill sends your victim back a gun.",
  ggHud: "Gun {n}/{max}: {gun}",
  ggNextGun: "Next gun: {gun}",
  ggLastGun: "Last gun! One more kill wins.",
  ggDemoted: "Knifed! Back to gun {n}.",
  ggBoardGun: "gun {n}",
  oitcStart: "One in the Chamber! One bullet, and every hit kills. Missed? Use your knife. A kill gives you a bullet back. {n} lives - the last one standing wins.",
  oitcHud: "Bullets {b} · Lives {l} · {a} left",
  oitcOut: "You're out! Watching the rest.",
  oitcBulletBack: "+1 bullet",
  kcStart: "Kill Confirmed, {size}v{size}! You are on {team}. Kills drop tags: grab enemy tags to score, grab your team's to deny them. Most tags in {n} minutes wins.",
  kcConfirmed: "Kill confirmed! +1 for your team",
  kcDenied: "Kill denied!",
}
