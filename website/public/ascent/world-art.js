// Lab-only sprite kit. Card art has its own content-hash manifest.
export const worldArt=name=>new URL(`./world/${name}.webp`,import.meta.url).href
export const arenaArt=['arena-night','arena-canal','arena-stars','arena-finale']
export const combatArt=['combat-night','combat-canal','combat-stars','combat-finale']
