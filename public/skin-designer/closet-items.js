// Everything in the Closet (2026-12-24): what can be worn, the ready-made
// looks, the colours and the Fashion Show themes. Ids match the painters in
// closet-paint.js and the 3D pieces in src/game/DollClothes.js - never
// renumber one, saved skins hold them.
//
// Each item: [id, name, first colour, second colour, tags, pattern]. Tags are
// what the Fashion Show judges look for.
const list = (rows) => rows.map(([id, name, c, c2, tags = '', p = 0]) => ({ id, name, c, c2, p, tags: tags.split(' ').filter(Boolean) }))

export const ITEMS = {
  body: list([[1, 'Skin', '#ffccaa', '#ffccaa']]),
  eyes: list([
    [1, 'Sparkle', '#5599dd', '#99ddff'], [9, 'Doll', '#9966dd', '#ffaaee', 'sweet magic'], [2, 'Soft', '#66aa55', '#bbdd88', 'nature'], [3, 'Cat eyes', '#ddaa33', '#ffee88', 'animal cool'],
    [4, 'Sleepy', '#7788cc', '#bbccff', 'cozy'], [5, 'Happy', '#885544', '#cc9977', 'sweet'], [6, 'Wink', '#ee5599', '#ffaacc', 'party'], [7, 'Starry', '#4466cc', '#aa88ff', 'magic party'], [8, 'Heart eyes', '#ff88aa', '#ffccdd', 'sweet'], [10, 'Button', '#222233', '#222233', 'animal'],
  ]),
  mouth: list([
    [1, 'Smile', '#dd6677', '#dd6677'], [2, 'Big smile', '#ee5577', '#ee5577', 'sport party'], [3, 'Kitty', '#cc5566', '#cc5566', 'animal'], [4, 'Kiss', '#ee3366', '#ee3366', 'party'],
    [5, 'Smirk', '#bb4466', '#bb4466', 'cool spooky'], [6, 'Silly', '#cc5566', '#cc5566', 'sweet'], [7, 'Surprised', '#dd6677', '#dd6677'], [8, 'Glam lips', '#dd2255', '#dd2255', 'royal party'],
  ]),
  lashes: list([[1, 'Natural', '#331122', '#331122'], [2, 'Long', '#331122', '#331122'], [3, 'Doll', '#331122', '#331122', 'sweet'], [4, 'Glam', '#331122', '#331122', 'party royal']]),
  shadow: list([[1, 'Soft', '#ffaacc', '#ffaacc'], [2, 'Smoky', '#775588', '#775588', 'spooky cool'], [3, 'Glitter', '#cc99ff', '#cc99ff', 'party magic'], [4, 'Winged', '#331133', '#331133', 'cool'], [5, 'Rainbow', '#ffaacc', '#ffaacc', 'magic party']]),
  blush: list([[1, 'Rosy', '#ff7799', '#ff7799'], [2, 'Hearts', '#ff6699', '#ff6699', 'sweet'], [3, 'Freckles', '#ee8866', '#ee8866', 'nature'], [4, 'Sun-kissed', '#ff8866', '#ff8866', 'beach'], [5, 'Shy', '#ff6688', '#ff6688', 'sweet']]),
  gems: list([[1, 'Stars', '#ffdd55', '#ffdd55', 'party magic'], [2, 'Hearts', '#ff5588', '#ff5588', 'sweet'], [3, 'Gems', '#aaddff', '#aaddff', 'royal party'], [4, 'Butterflies', '#aa88ff', '#aa88ff', 'magic nature'], [5, 'Flowers', '#ff99cc', '#ff99cc', 'nature beach'], [6, 'Whiskers', '#554455', '#554455', 'animal'], [7, 'Pearls', '#ddeeff', '#ddeeff', 'beach royal'], [8, 'Moon', '#ffee99', '#ffee99', 'magic spooky']]),
  nails: list([[1, 'Polish', '#ff5599', '#ffffff'], [2, 'French tips', '#ffddee', '#ffffff', 'royal'], [3, 'Sparkle', '#bb77ff', '#ffffff', 'party'], [4, 'Rainbow', '#ff6688', '#ffffff', 'magic']]),
  hair: list([
    [1, 'Long', '#664433', '#ffaacc'], [2, 'Wavy', '#aa6633', '#ffdd99', 'beach'], [17, 'Mermaid', '#ff88bb', '#aa88ff', 'magic beach', 1], [14, 'Half up', '#885533', '#ff77aa', 'school sweet'], [4, 'High pony', '#553322', '#ff5599', 'sport party'], [13, 'Side pony', '#cc8844', '#77ccff', 'sweet sport'],
    [5, 'Pigtails', '#eecc77', '#ff77aa', 'school sweet'], [6, 'Space buns', '#dd77aa', '#ffffff', 'party cool'], [7, 'Ballet bun', '#442222', '#ffaacc', 'royal'], [8, 'Braids', '#bb5522', '#66bb77', 'nature school'], [9, 'Box braids', '#332222', '#cc88ff', 'cool party'], [10, 'Ringlets', '#eebb66', '#ffaacc', 'royal'],
    [11, 'Afro', '#332222', '#aa7744', 'cool party'], [12, 'Afro puffs', '#332222', '#ffcc33', 'sweet school'], [3, 'Bob', '#222233', '#ff77aa', 'school cool'], [15, 'Pixie', '#aa88dd', '#ffffff', 'magic cool'], [16, 'Spiky', '#553322', '#ffdd55', 'sport cool'],
  ]),
  bangs: list([[1, 'Straight', '#000000', '#000000'], [2, 'Side swept', '#000000', '#000000'], [3, 'Curtain', '#000000', '#000000'], [4, 'Wispy', '#000000', '#000000'], [5, 'Choppy', '#000000', '#000000'], [6, 'Swept back', '#000000', '#000000'], [7, 'Baby hairs', '#000000', '#000000']]),
  top: list([
    [1, 'T-shirt', '#ffffff', '#ff5588', 'school sport'], [3, 'Hoodie', '#ccbbff', '#ffffff', 'cozy cool'], [4, 'Sweater', '#ffeedd', '#ee7766', 'winter cozy'], [5, 'Blouse', '#ffffff', '#ff5577', 'school royal'], [9, 'Bow top', '#ffccdd', '#ff5599', 'sweet party'], [6, 'Ruffle top', '#ffee99', '#ffffff', 'beach'],
    [2, 'Tank top', '#77ddcc', '#ffffff', 'beach sport'], [10, 'Sparkle top', '#ff77cc', '#ffffff', 'party'], [11, 'Peplum', '#aaccff', '#ffffff', 'royal'], [7, 'Cheer top', '#ee3366', '#ffffff', 'sport'], [8, 'Jersey', '#3366cc', '#ffffff', 'sport cool'],
    [12, 'Pajama top', '#aabbff', '#ffffff', 'cozy sweet'], [13, 'Band tee', '#222233', '#ff5588', 'cool party'], [14, 'Track jacket', '#dd3355', '#ffffff', 'sport cool'],
  ]),
  coat: list([[1, 'Denim jacket', '#6699cc', '#ffcc77', 'cool school'], [2, 'Biker jacket', '#222233', '#ff5588', 'cool'], [3, 'Fluffy coat', '#ffbbcc', '#ffffff', 'winter cozy'], [4, 'Cardigan', '#ddbb99', '#885533', 'cozy school'], [5, 'Varsity', '#cc3355', '#ffffff', 'sport school'], [6, 'Blazer', '#445588', '#ffdd55', 'school royal']]),
  dress: list([
    [1, 'Ball gown', '#ffaacc', '#ffeeff', 'royal'], [2, 'Princess', '#99bbff', '#ffffff', 'royal magic'], [3, 'Fairy petals', '#99dd88', '#ffaadd', 'magic nature'], [4, 'Party dress', '#ff5599', '#ffddee', 'party'], [5, 'Mermaid gown', '#44ccbb', '#cc99ff', 'beach magic'],
    [6, 'Sundress', '#ffee88', '#ffffff', 'beach nature', 7], [8, 'Teacup', '#ffccdd', '#ffffff', 'sweet royal'], [7, 'Kimono', '#ee6688', '#ffee99', 'nature royal', 7], [9, 'Sweater dress', '#eeddcc', '#dd6677', 'winter cozy'],
  ]),
  bottom: list([
    [4, 'Pleated skirt', '#ee6688', '#ffffff', 'school sport', 5], [10, 'Skater skirt', '#9977ee', '#ffffff', 'party cool'], [5, 'Tutu', '#ffbbdd', '#ffffff', 'party magic'], [6, 'Ruffle skirt', '#ffaabb', '#ffffff', 'sweet party'], [7, 'Long skirt', '#aaddcc', '#ffffff', 'nature beach', 7],
    [1, 'Jeans', '#5577aa', '#ffbb66', 'cool school'], [8, 'Wide pants', '#ffffff', '#ff99bb', 'cool party'], [9, 'Overalls', '#6688bb', '#ffdd55', 'nature school'], [3, 'Shorts', '#77aadd', '#ffbb66', 'beach sport'], [2, 'Leggings', '#333344', '#ff5599', 'sport cozy'], [11, 'Cargo pants', '#889966', '#ddcc88', 'cool nature'],
    [12, 'Pajama pants', '#aabbff', '#ffffff', 'cozy sweet', 4], [13, 'Ripped jeans', '#445577', '#ffbb66', 'cool party'], [14, 'Track pants', '#dd3355', '#ffffff', 'sport cool'],
  ]),
  socks: list([[1, 'Ankle', '#ffffff', '#ff77aa', 'sport'], [5, 'Frilly', '#ffffff', '#ffddee', 'sweet school'], [2, 'Knee', '#ffffff', '#ff5588', 'school sport'], [3, 'Stripy', '#ff77aa', '#ffffff', 'sweet spooky'], [4, 'Tights', '#ffffff', '#ffaacc', 'royal winter'], [7, 'Star tights', '#333355', '#ffee99', 'magic spooky'], [6, 'Leg warmers', '#ff99cc', '#ffffff', 'winter sport']]),
  shoes: list([[1, 'Sneakers', '#ff77aa', '#ffffff', 'sport school'], [2, 'Mary Janes', '#dd3355', '#ffdd88', 'school sweet'], [8, 'Party heels', '#ff66aa', '#ffffff', 'party royal'], [5, 'Ballet', '#ffbbcc', '#ff99bb', 'royal magic'], [3, 'Boots', '#553333', '#ddbb77', 'cool nature'], [4, 'Fluffy boots', '#ddaa88', '#ffffff', 'winter cozy'], [7, 'Roller skates', '#ffffff', '#ff5599', 'sport party'], [6, 'Sandals', '#ffcc66', '#aa7744', 'beach'], [9, 'Rain boots', '#ffdd44', '#ffffff', 'nature'], [10, 'Chunky boots', '#222233', '#ff5588', 'cool spooky']]),
  hat: list([
    [1, 'Big bow', '#ff5588', '#ffffff', 'sweet'], [15, 'Two bows', '#ff77aa', '#ff77aa', 'sweet school'], [2, 'Headband', '#ff99bb', '#ffffff', 'school'], [16, 'Hair clips', '#ffdd55', '#ff77aa', 'school party'], [3, 'Tiara', '#ffdd77', '#ff66aa', 'royal'], [4, 'Crown', '#ffcc33', '#ee3366', 'royal'],
    [5, 'Flower crown', '#ff88aa', '#ffcc77', 'nature beach'], [14, 'Veil', '#ffffff', '#ffccdd', 'royal spooky'], [6, 'Beret', '#dd3344', '#dd3344', 'cool school'], [7, 'Sun hat', '#ffeebb', '#ff7788', 'beach'], [8, 'Pom beanie', '#77aadd', '#ffffff', 'winter cozy'], [9, 'Bucket hat', '#ffaacc', '#ffffff', 'cool beach'],
    [10, 'Cap', '#ee5588', '#ffffff', 'sport cool'], [12, 'Headphones', '#cc99ff', '#ffaadd', 'cool party'], [11, 'Witch hat', '#443366', '#aa66ee', 'spooky magic'], [13, 'Cowgirl hat', '#cc8855', '#ff77aa', 'cool nature'],
    [17, 'Sleep mask', '#aa88ee', '#ffffff', 'cozy sweet'], [18, 'Sweatband', '#ffffff', '#dd3355', 'sport'],
  ]),
  ears: list([[1, 'Kitty', '#443344', '#ff99bb', 'animal'], [2, 'Bunny', '#ffffff', '#ffaacc', 'animal sweet'], [3, 'Bear', '#aa7744', '#eeccaa', 'animal cozy'], [4, 'Fox', '#ee7733', '#553322', 'animal nature'], [5, 'Unicorn', '#ffdd77', '#ffffff', 'magic animal'], [7, 'Deer', '#aa7744', '#ffaabb', 'animal nature'], [8, 'Butterfly', '#553355', '#ffaa44', 'magic nature'], [6, 'Halo', '#ffdd55', '#ffdd55', 'magic'], [9, 'Tiny horns', '#cc2244', '#331122', 'spooky'], [10, 'Axolotl', '#ffaabb', '#ee5588', 'animal beach']]),
  glasses: list([[1, 'Round', '#443333', '#cceeff', 'school'], [2, 'Hearts', '#ff4488', '#ffaacc', 'party sweet'], [3, 'Stars', '#ffcc33', '#ffee99', 'party cool'], [4, 'Cat-eye', '#333344', '#ffccdd', 'cool'], [5, 'Shades', '#222222', '#333355', 'cool beach']]),
  neck: list([[1, 'Choker', '#332233', '#ff5588', 'cool spooky'], [2, 'Pearls', '#ffffff', '#ffddee', 'royal'], [3, 'Heart charm', '#ffdd77', '#ff5588', 'sweet'], [4, 'Scarf', '#ee5566', '#ffffff', 'winter cozy'], [5, 'Neck bow', '#ff6699', '#ffffff', 'school sweet'], [6, 'Lace collar', '#ffffff', '#ff6699', 'royal school'], [7, 'Flower lei', '#ff77aa', '#ffcc55', 'beach']]),
  wrist: list([[3, 'Bangles', '#ffcc55', '#ffffff', 'party cool'], [4, 'Beads', '#ff77aa', '#77ccff', 'sweet beach'], [6, 'Friend band', '#ff6699', '#ffdd55', 'school'], [1, 'Lace gloves', '#ffffff', '#ffaacc', 'royal spooky'], [2, 'Long gloves', '#ffffff', '#ffdd88', 'royal party'], [5, 'Fluffy cuffs', '#ffffff', '#ffaacc', 'winter animal']]),
  hand: list([[1, 'Handbag', '#ff77aa', '#ffdd88', 'party school'], [2, 'Magic wand', '#ffdd55', '#ff77bb', 'magic royal'], [3, 'Teddy', '#cc9966', '#ffddbb', 'cozy animal'], [4, 'Balloon', '#ff4477', '#ffffff', 'party'], [5, 'Bouquet', '#ff77aa', '#ffcc66', 'royal nature'], [6, 'Bubble tea', '#ddaa88', '#ff77aa', 'school cool'], [7, 'Lollipop', '#ff5599', '#ffffff', 'sweet'], [8, 'Star pet', '#ffdd55', '#ff99aa', 'magic']]),
  back: list([[1, 'Fairy wings', '#ffccee', '#99ddff', 'magic nature'], [2, 'Butterfly', '#ff9944', '#cc3366', 'nature magic'], [3, 'Angel wings', '#ffffff', '#ffddee', 'magic royal'], [4, 'Bat wings', '#442255', '#aa55cc', 'spooky'], [9, 'Dragon wings', '#55aa77', '#ffcc66', 'animal cool'], [5, 'Cape', '#aa2244', '#ffdd88', 'royal spooky'], [8, 'Giant bow', '#ff77aa', '#ffffff', 'sweet party'], [6, 'Heart bag', '#ff5588', '#ffccdd', 'school'], [7, 'Bunny bag', '#ffffff', '#ff99bb', 'animal school']]),
  tail: list([[1, 'Kitty', '#443344', '#ffffff', 'animal'], [2, 'Bunny', '#ffffff', '#ffffff', 'animal sweet'], [3, 'Fox', '#ee7733', '#ffffff', 'animal nature'], [4, 'Pony', '#ff99dd', '#99ccff', 'magic animal'], [5, 'Little imp', '#cc2244', '#cc2244', 'spooky'], [6, 'Dragon', '#55aa77', '#ffcc66', 'animal cool']]),
}

// The Closet's shelves. `look` is the item its picture shows, `view` how the
// camera frames each slot's cards (see closet.js VIEWS).
export const SHELVES = [
  { key: 'looks', name: 'Looks', slots: [] },
  { key: 'body', name: 'Body', slots: [] },
  { key: 'hair', name: 'Hair', slots: ['hair', 'bangs'], pic: ['hair', 5] },
  { key: 'face', name: 'Face', slots: ['body', 'eyes', 'mouth'], pic: ['eyes', 1] },
  { key: 'makeup', name: 'Makeup', slots: ['shadow', 'lashes', 'blush', 'gems', 'nails'], pic: ['gems', 2] },
  { key: 'dresses', name: 'Dresses', slots: ['dress'], pic: ['dress', 1] },
  { key: 'tops', name: 'Tops', slots: ['top', 'coat'], pic: ['top', 9] },
  { key: 'bottoms', name: 'Bottoms', slots: ['bottom'], pic: ['bottom', 4] },
  { key: 'shoes', name: 'Shoes', slots: ['shoes', 'socks'], pic: ['shoes', 1] },
  { key: 'hats', name: 'Hats', slots: ['hat', 'ears'], pic: ['hat', 1] },
  { key: 'extras', name: 'Extras', slots: ['glasses', 'neck', 'wrist', 'hand'], pic: ['hand', 1] },
  { key: 'wings', name: 'Wings', slots: ['back', 'tail'], pic: ['back', 2] },
  { key: 'mine', name: 'Mine', slots: [] },
]
export const SLOT_NAMES = {
  body: 'Skin', eyes: 'Eyes', mouth: 'Mouth', lashes: 'Lashes', shadow: 'Eye shadow', blush: 'Blush', gems: 'Face stickers', nails: 'Nails', hair: 'Hair', bangs: 'Bangs', top: 'Tops', coat: 'Jackets',
  dress: 'Dresses', bottom: 'Skirts and pants', socks: 'Socks', shoes: 'Shoes', hat: 'Hats and bows', ears: 'Ears', glasses: 'Glasses', neck: 'Necklaces', wrist: 'Gloves and bracelets', hand: 'To hold', back: 'Wings and bags', tail: 'Tails',
}
// Always worn (tapping the picked one again doesn't take it off).
export const KEEP_ON = new Set(['body', 'eyes', 'mouth', 'bangs'])
// Slots whose cloth can have a pattern.
export const CAN_PATTERN = new Set(['top', 'bottom', 'dress', 'coat'])
export const HAIR_PATTERNS = ['One color', 'Fade', 'Streaks', 'Half and half', 'Dipped tips', 'Rainbow']
// Slots (or 'slot:id') where the second colour does nothing.
export const ONE_COLOR = new Set(['body', 'mouth', 'lashes', 'shadow', 'blush', 'gems', 'bangs', 'nails:1', 'nails:3', 'nails:4', 'socks:4', 'eyes:10', 'eyes:5', 'ears:6', 'hat:6', 'tail:2', 'tail:5'])

export const SKINS = ['#ffeedd', '#ffddcc', '#ffccaa', '#eebb99', '#dd9966', '#bb7744', '#885533', '#553322', '#ffbbdd', '#ccbbff', '#aaddff', '#aaeebb']
export const HAIR_COLORS = ['#111122', '#332222', '#664433', '#885533', '#bb6633', '#cc4422', '#ddaa55', '#ffdd99', '#ffffee', '#bbbbcc', '#ffaacc', '#ff5599', '#ee3344', '#ff8844', '#77cc88', '#55ccdd', '#5577ee', '#aa77ee']
export const COLORS = [
  '#ffffff', '#ffeedd', '#ffddee', '#ffaacc', '#ff77aa', '#ff3377', '#dd1144', '#881133', '#ffccaa', '#ff9966', '#ff7733', '#ffcc33', '#ffee99', '#ccee88', '#77cc66', '#338855',
  '#aaeedd', '#55ccbb', '#99ddff', '#55aaee', '#3366cc', '#223377', '#ccbbff', '#9977ee', '#6633aa', '#ddbb99', '#aa7744', '#664433', '#bbbbcc', '#666677', '#222233', '#111111',
]

// ---------- Ready-made looks ----------
const w = (id, c, c2, p = 0) => ({ id, c, c2: c2 || c, p })
export const LOOKS = [
  { name: 'Princess', tags: ['royal', 'magic'], slots: { hair: w(10, '#eebb66', '#ffaacc'), bangs: w(3), eyes: w(1, '#5599dd', '#99ddff'), mouth: w(8, '#ee5577'), lashes: w(3, '#331122'), shadow: w(1, '#ffaacc'), blush: w(1, '#ff7799'), nails: w(2, '#ffddee', '#ffffff'), dress: w(1, '#ffaacc', '#ffffff'), shoes: w(5, '#ffbbcc', '#ff99bb'), hat: w(3, '#ffdd77', '#ff66aa'), neck: w(2, '#ffffff', '#ffddee'), wrist: w(2, '#ffffff', '#ffdd88') } },
  { name: 'Forest Fairy', tags: ['magic', 'nature'], slots: { hair: w(17, '#ee8855', '#ffcc77', 1), bangs: w(3), eyes: w(9, '#55aa66', '#ccee88'), mouth: w(1, '#dd6677'), lashes: w(2, '#331122'), shadow: w(3, '#99dd88'), blush: w(3, '#ee8866'), gems: w(5, '#ff99cc'), dress: w(3, '#99dd88', '#ffaadd'), shoes: w(5, '#aadd99', '#66bb77'), hat: w(5, '#ff88aa', '#ffcc77'), back: w(1, '#ccffdd', '#ffaadd'), hand: w(2, '#ffdd55', '#77cc66') } },
  { name: 'Mermaid', tags: ['beach', 'magic'], slots: { hair: w(17, '#55ccdd', '#aa88ff', 1), bangs: w(2), eyes: w(7, '#3388bb', '#66eedd'), mouth: w(4, '#ff6699'), lashes: w(4, '#331122'), shadow: w(3, '#77ddee'), gems: w(7, '#aaddff'), nails: w(3, '#66ddcc', '#ffffff'), dress: w(5, '#44ccbb', '#cc99ff'), shoes: w(5, '#aaeedd', '#55ccbb'), neck: w(2, '#ffffff', '#99ddff'), hat: w(16, '#ffdd88', '#ff99cc') } },
  { name: 'Pop Star', tags: ['party', 'cool'], slots: { hair: w(4, '#ff77bb', '#ffffff'), bangs: w(1), eyes: w(6, '#aa55dd', '#ffaaee'), mouth: w(8, '#ff3388'), lashes: w(4, '#331122'), shadow: w(3, '#cc99ff'), gems: w(1, '#ffdd55'), nails: w(3, '#bb77ff', '#ffffff'), top: w(10, '#ff77cc', '#ffffff'), bottom: w(5, '#bb88ff', '#ffbbee'), coat: w(2, '#222233', '#ff5588'), shoes: w(8, '#ff66aa', '#ffffff'), socks: w(3, '#ff77aa', '#222233'), wrist: w(3, '#ffcc55', '#ffffff') } },
  { name: 'Ballerina', tags: ['royal', 'party'], slots: { hair: w(7, '#442222', '#ffaacc'), bangs: w(6), eyes: w(2, '#885544', '#ddaa77'), mouth: w(1, '#dd6677'), lashes: w(2, '#331122'), blush: w(1, '#ff7799'), top: w(9, '#ffccdd', '#ff99bb'), bottom: w(5, '#ffbbdd', '#ffffff'), socks: w(4, '#ffeeee', '#ffffff'), shoes: w(5, '#ffaabb', '#ff88aa'), hat: w(3, '#ddddee', '#ffaacc') } },
  { name: 'Kitty', tags: ['animal', 'cool'], slots: { hair: w(3, '#222233', '#ff77aa'), bangs: w(1), eyes: w(3, '#ddaa33', '#ffee88'), mouth: w(3, '#cc5566'), lashes: w(2, '#331122'), blush: w(2, '#ff6699'), gems: w(6, '#554455'), top: w(3, '#ffbbcc', '#ffffff'), bottom: w(4, '#333344', '#ff77aa', 5), socks: w(3, '#222233', '#ff99bb'), shoes: w(1, '#222233', '#ff77aa'), ears: w(1, '#222233', '#ff99bb'), tail: w(1, '#222233', '#ff99bb'), neck: w(1, '#ff5588', '#ffdd55') } },
  { name: 'Snow Day', tags: ['winter', 'cozy'], slots: { hair: w(8, '#bb5522', '#66aadd'), bangs: w(4), eyes: w(1, '#55aa88', '#aaeecc'), mouth: w(2, '#ee5577'), blush: w(4, '#ff7766'), top: w(4, '#ffeedd', '#ee7766'), bottom: w(2, '#445577', '#ffffff'), coat: w(3, '#ffbbcc', '#ffffff'), shoes: w(4, '#ddaa88', '#ffffff'), hat: w(8, '#ff7799', '#ffffff'), neck: w(4, '#77aadd', '#ffffff'), hand: w(6, '#885544', '#ff7799') } },
  { name: 'School Star', tags: ['school', 'sweet'], slots: { hair: w(14, '#885533', '#ee4466'), bangs: w(1), eyes: w(1, '#885544', '#ddaa77'), mouth: w(1, '#dd6677'), lashes: w(1, '#331122'), blush: w(3, '#ee8866'), top: w(5, '#ffffff', '#ee4466'), bottom: w(4, '#ee4466', '#ffffff', 5), coat: w(6, '#334477', '#ffdd55'), socks: w(2, '#ffffff', '#ee4466'), shoes: w(2, '#553333', '#ffdd88'), glasses: w(1, '#443333', '#cceeff'), back: w(6, '#ff5588', '#ffccdd') } },
  { name: 'Unicorn', tags: ['magic', 'animal'], slots: { hair: w(2, '#ffaadd', '#99ccff', 5), bangs: w(2), eyes: w(9, '#aa77ee', '#ffbbee'), mouth: w(1, '#ff77aa'), lashes: w(3, '#331122'), shadow: w(5, '#ffaacc'), gems: w(1, '#ffdd77'), nails: w(4, '#ff6688', '#ffffff'), dress: w(4, '#ffffff', '#ffccee', 3), shoes: w(8, '#ffdd88', '#ff99cc'), ears: w(5, '#ffdd77', '#ffffff'), tail: w(4, '#ffaadd', '#99ccff'), wrist: w(4, '#ff99cc', '#99ddff') } },
  { name: 'Little Witch', tags: ['spooky', 'magic'], slots: { hair: w(1, '#553388', '#ff88dd', 1), bangs: w(5), eyes: w(1, '#77cc44', '#ddff88'), mouth: w(5, '#884488'), lashes: w(2, '#331122'), shadow: w(2, '#775588'), gems: w(8, '#ffee99'), nails: w(1, '#443366', '#ffffff'), dress: w(8, '#443366', '#bb88ee'), socks: w(3, '#443366', '#cc99ff'), shoes: w(3, '#332244', '#ffcc55'), hat: w(11, '#443366', '#aa66ee'), hand: w(2, '#ffdd55', '#aa66ee'), neck: w(1, '#332233', '#cc99ff') } },
  { name: 'Beach Day', tags: ['beach', 'nature'], slots: { hair: w(2, '#cc8844', '#ffdd99', 1), bangs: w(3), eyes: w(2, '#3399aa', '#99eedd'), mouth: w(2, '#ff6677'), lashes: w(1, '#331122'), blush: w(4, '#ff8866'), nails: w(1, '#ff7766', '#ffffff'), dress: w(6, '#ffee88', '#ffffff', 7), shoes: w(6, '#ffcc66', '#aa7744'), hat: w(7, '#ffeebb', '#ff7788'), neck: w(7, '#ff77aa', '#ffcc55'), wrist: w(4, '#ff7766', '#55ccbb') } },
  { name: 'Skater', tags: ['sport', 'cool'], slots: { hair: w(6, '#55ccdd', '#ff77aa'), bangs: w(4), eyes: w(1, '#dd7733', '#ffcc77'), mouth: w(6, '#cc5566'), blush: w(1, '#ff8877'), top: w(8, '#ffcc33', '#ee4466'), bottom: w(3, '#5577aa', '#ffbb66'), socks: w(2, '#ffffff', '#ee4466'), shoes: w(7, '#ffffff', '#ff5599'), hat: w(12, '#cc99ff', '#ffaadd'), wrist: w(6, '#ff6699', '#ffdd55') } },
  { name: 'Zombie Hunter', tags: ['cool', 'spooky'], slots: { hair: w(4, '#882233', '#222233'), bangs: w(2), eyes: w(3, '#66aa55', '#ccee88'), mouth: w(5, '#bb4466'), lashes: w(1, '#331122'), shadow: w(4, '#331133'), top: w(2, '#333344', '#77cc66'), bottom: w(11, '#667755', '#ddcc88'), coat: w(2, '#443322', '#77cc66'), shoes: w(3, '#332222', '#aa8855'), wrist: w(3, '#99aa88', '#ddddcc'), neck: w(1, '#222222', '#77cc66') } },
  { name: 'Movie Night', tags: ['cozy', 'sweet'], slots: { hair: w(12, '#332222', '#ffcc33'), bangs: w(7), eyes: w(1, '#664433', '#bb8866'), mouth: w(1, '#dd6677'), lashes: w(2, '#331122'), blush: w(1, '#ff8877'), top: w(3, '#ffdd77', '#ffffff'), bottom: w(8, '#ffeecc', '#ff99bb', 13), shoes: w(4, '#ffffff', '#ffccaa'), hand: w(3, '#cc9966', '#ffddbb') } },
  { name: 'Teacup Rose', tags: ['sweet', 'royal'], slots: { hair: w(5, '#ffdd99', '#ff77aa'), bangs: w(1), eyes: w(9, '#ee6699', '#ffbbdd'), mouth: w(4, '#ee3366'), lashes: w(3, '#331122'), blush: w(5, '#ff6688'), nails: w(1, '#ff77aa', '#ffffff'), dress: w(8, '#ffaabb', '#ffffff', 3), socks: w(5, '#ffffff', '#ffddee'), shoes: w(2, '#ee4477', '#ffffff'), hat: w(1, '#ff6699', '#ffffff'), hand: w(5, '#ff77aa', '#ffffff') } },
  { name: 'Sleepover', tags: ['cozy', 'sweet'], slots: { hair: w(8, '#885533', '#aa88ee'), bangs: w(4), eyes: w(4, '#7788cc', '#bbccff'), mouth: w(1, '#dd6677'), lashes: w(1, '#331122'), blush: w(5, '#ff6688'), top: w(12, '#aabbff', '#ffffff'), bottom: w(12, '#aabbff', '#ffffff', 4), shoes: w(4, '#ffccdd', '#ffffff'), hat: w(17, '#aa88ee', '#ffffff'), hand: w(3, '#cc9966', '#ffddbb') } },
  { name: 'Rock Star', tags: ['cool', 'party'], slots: { hair: w(16, '#222233', '#ff5588', 4), bangs: w(5), eyes: w(1, '#55aabb', '#aaeeff'), mouth: w(5, '#bb4466'), lashes: w(2, '#331122'), shadow: w(2, '#553366'), nails: w(1, '#222233', '#ffffff'), top: w(13, '#222233', '#ff5588'), bottom: w(13, '#445577', '#ffbb66'), shoes: w(10, '#222233', '#ff5588'), neck: w(1, '#222233', '#dddddd'), wrist: w(3, '#ccccdd', '#ffffff') } },
  { name: 'Track Star', tags: ['sport', 'cool'], slots: { hair: w(4, '#553322', '#dd3355'), bangs: w(6), eyes: w(1, '#66aa55', '#bbdd88'), mouth: w(2, '#ee5577'), blush: w(4, '#ff8866'), top: w(14, '#dd3355', '#ffffff'), bottom: w(14, '#dd3355', '#ffffff'), socks: w(1, '#ffffff', '#dd3355'), shoes: w(1, '#ffffff', '#dd3355'), hat: w(18, '#ffffff', '#dd3355') } },
  { name: 'Game Day', tags: ['sport', 'cool'], slots: { hair: w(16, '#553322', '#ffdd55'), bangs: w(5), eyes: w(1, '#4477bb', '#99ccee'), mouth: w(2, '#cc6655'), top: w(1, '#ffffff', '#3366cc'), coat: w(5, '#3366cc', '#ffcc33'), bottom: w(1, '#445577', '#ffbb66'), socks: w(1, '#ffffff', '#3366cc'), shoes: w(1, '#ee4444', '#ffffff'), hat: w(10, '#3366cc', '#ffcc33') } },
]

// ---------- Fashion Show ----------
export const THEMES = [
  { id: 'royal', name: 'Royal Ball', want: ['royal'], colors: ['#ffaacc', '#ffcc33', '#ffffff'], tip: 'Big gowns, crowns and pearls.' },
  { id: 'beach', name: 'Beach Party', want: ['beach'], colors: ['#ffee88', '#55ccbb', '#ff7766'], tip: 'Sun hats, sandals and flowers.' },
  { id: 'magic', name: 'Magic Forest', want: ['magic', 'nature'], colors: ['#99dd88', '#ccbbff', '#ffaadd'], tip: 'Fairy wings, petals and wands.' },
  { id: 'spooky', name: 'Zombie Prom', want: ['spooky', 'royal'], colors: ['#443366', '#111122', '#881133'], tip: 'Fancy, but make it creepy.' },
  { id: 'winter', name: 'Snow Day', want: ['winter', 'cozy'], colors: ['#ffffff', '#99ddff', '#77aadd'], tip: 'Fluffy coats, scarves and warm boots.' },
  { id: 'pop', name: 'Pop Concert', want: ['party', 'cool'], colors: ['#ff77cc', '#9977ee', '#ffffff'], tip: 'Sparkles, glam makeup, big hair.' },
  { id: 'animal', name: 'Animal Parade', want: ['animal'], colors: ['#ee7733', '#ffffff', '#443344'], tip: 'Ears, tails and whiskers.' },
  { id: 'school', name: 'First Day of School', want: ['school'], colors: ['#ffffff', '#3366cc', '#ee4466'], tip: 'Pleated skirts, blazers and bags.' },
  { id: 'sweet', name: 'Sweet Shop', want: ['sweet'], colors: ['#ffaacc', '#aaeedd', '#ffffff'], tip: 'Bows, hearts and candy colors.' },
  { id: 'sport', name: 'Sports Day', want: ['sport'], colors: ['#ee3366', '#3366cc', '#ffffff'], tip: 'Jerseys, sneakers and ponytails.' },
  { id: 'cozy', name: 'Sleepover', want: ['cozy', 'sweet'], colors: ['#ccbbff', '#ffeedd', '#ffaacc'], tip: 'Hoodies, fluffy boots and a teddy.' },
  { id: 'garden', name: 'Garden Tea', want: ['nature', 'sweet'], colors: ['#99dd88', '#ffaacc', '#ffee99'], tip: 'Flowers on everything.' },
]
