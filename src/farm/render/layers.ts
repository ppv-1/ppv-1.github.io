// Draw order of the renderer, bottom to top (ui.md rule 5.4).
export const LAYERS = ['terrain', 'water', 'plots', 'crops', 'highlight', 'sorted', 'effects', 'night', 'labels'] as const
export type LayerName = (typeof LAYERS)[number]
