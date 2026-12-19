// Draw order of the renderer, bottom to top (ui.md rule 5.4, amended by almanac.md rule 9.8: weather sits over the
// sorted layer and the highlights over the weather).
export const LAYERS = ['terrain', 'water', 'plots', 'crops', 'sorted', 'weather', 'highlight', 'effects', 'night', 'labels'] as const
export type LayerName = (typeof LAYERS)[number]
