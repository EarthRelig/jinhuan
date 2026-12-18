// Direction of the artwork itself (independent of where it is drawn).
// Front-facing sprites need no flip. Keep the original files unchanged so the
// role picker and art gallery can show the art as drawn.
const rightFacingOpponents=new Set([
  'enemy-street','enemy-keeper','dealer',
  'keeper-0','keeper-16','keeper-32','keeper-47',
])

export function mirrorPixelOpponent(sprite){
  return rightFacingOpponents.has(sprite)
}
