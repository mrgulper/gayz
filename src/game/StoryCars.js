// A parked car for the story's towns (blocks): four long, two wide, black
// glass on top - the shape you can get in and drive (Cars.js).
// put(x, y, z, id): the town's own (y: 1 = standing on the street).
export function parkCar(put, x, z, color, alongX = true) {
  for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) {
    const [cx, cz] = alongX ? [x + i, z + k] : [x + k, z + i]
    put(cx, 1, cz, `${color}concrete`)
    if (i === 1 || i === 2) put(cx, 2, cz, 'blackstainedglass')
  }
}
