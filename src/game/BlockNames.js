// A block's name and what it does, in the language on now (2026-12-28).
// BlockTypes.js keeps the English ones; i18n/blocks-<lang>.js has the rest
// by block id. Slabs and stairs are made from the name of the block they're
// cut from, so only their pattern is translated.
import { BLOCK_BY_ID } from './BlockTypes.js'
import { blockWords } from './i18n.js'

// The first slabs and stairs were made by hand and don't say what they're
// cut from.
const HAND_MADE = {
  oakslab: 'oakplanks', spruceslab: 'spruceplanks', birchslab: 'birchplanks', darkoakslab: 'darkoakplanks', stoneslab: 'smoothstone', cobblestoneslab: 'cobblestone',
  brickslab: 'brick', stonebrickslab: 'stonebricks', sandstoneslab: 'sandstone', quartzslab: 'quartz', blackstoneslab: 'blackstone', prismarineslab: 'prismarine',
  oakstairs: 'oakplanks', stonestairs: 'stone', brickstairs: 'brick', cobblestonestairs: 'cobblestone',
}

export function blockName(bt) {
  if (!bt) return ''
  const words = blockWords()
  if (!words) return bt.name
  if (words.names[bt.id]) return words.names[bt.id]
  const from = BLOCK_BY_ID.get(HAND_MADE[bt.id] || bt.slabOf || bt.stairsOf || bt.doorBottom)
  if (!from || !words.names[from.id]) return bt.name
  if (bt.doorBottom) return words.names[from.id]
  return words.made(blockName(from), bt.shape)
}

export function blockDesc(bt) {
  if (!bt?.desc) return ''
  return blockWords()?.descs[bt.id] || bt.desc
}

// The block search finds a block by its name on screen or its English one.
export function blockMatches(bt, query) {
  return !query || blockName(bt).toLowerCase().includes(query) || bt.name.toLowerCase().includes(query)
}
