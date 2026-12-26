// Movement numbers (specs/gravity/game.md). Metres, seconds, radians.
export const TICK_RATE = 120
export const DT = 1 / TICK_RATE

export const RADIUS = 0.4
export const STAND_HEIGHT = 1.8
export const LOW_HEIGHT = 0.9
/** Smallest ground normal y; steeper surfaces are walls. */
export const WALKABLE_Y = 0.7
/** How far below the feet ground still counts as touched, so the player follows slopes down. */
export const GROUND_SNAP = 0.3
/** Leaving speed (away from the ground plane) above which the player takes off instead of sticking. */
export const TAKEOFF_SPEED = 8
/** Rising speed above which a crest always launches. */
export const TAKEOFF_RISE = 2.5

export const GRAVITY = 22
export const MAX_SPEED = 55
export const AIR_DRAG = 0.0012

export const WALK_SPEED = 7
export const SPRINT_SPEED = 10
export const CROUCH_SPEED = 3.5
export const GROUND_ACCEL = 65
export const GROUND_STOP = 32
/** Loss per second while running faster than the run speed. */
export const OVERSPEED_LOSS = 9
/** Run speed change per unit of slope in the run direction. */
export const SLOPE_RUN = 0.7

export const JUMP_SPEED = 8.2
export const JUMP_BUFFER = 0.13
export const COYOTE = 0.12
export const HOP_WINDOW = 0.1
export const HOP_GAIN = 1.6
export const HOP_MIN_SPEED = 8
export const SPEED_SOFT_CAP = 26

export const SLIDE_MIN_ENTRY = 5
export const SLIDE_MIN_SPEED = 2.5
export const SLIDE_PUSH = 3.5
export const SLIDE_PUSH_LIMIT = 15
export const SLIDE_PUSH_COOLDOWN = 1.5
export const SLIDE_FRICTION = 2.4
export const SLIDE_DRAG = 0.0035
export const SLIDE_STEER = 15
/** Slope (horizontal part of the normal) that starts a slide from rest. */
export const SLIDE_SLOPE = 0.14

export const AIR_ACCEL = 30
export const AIR_CONTROL_SPEED = 7
export const AIR_STRAFE_SPEED = 3
export const AIR_BRAKE = 0.4
export const AIR_TURN = 16

/** The extra jump after a pad: adds this much rise, and gives at least the second number, so it also saves a fall. */
export const PAD_JUMP_ADD = 3
export const PAD_JUMP_MIN = 10

/** Most one tap turns the flight path, radians, in the first moments after leaving a surface. */
export const TAP_TURN = 0.52
/** Taps work in full this long after leaving a surface, then fade to nothing. */
export const TAP_FULL_TIME = 0.8
export const TAP_FADE_TIME = 0.7
/** Shortest time between two taps, so a free-spinning wheel is no better than a notched one. */
export const TAP_INTERVAL = 0.04
/** Share of the speed lost per radian turned by tapping. */
export const TAP_LOSS = 0.04

export const WALL_REACH = 0.35
export const WALL_JUMP_REACH = 0.7
export const WALL_MAX_NORMAL_Y = 0.25
export const WALL_MIN_SPEED = 5
export const WALL_END_SPEED = 4
export const WALL_TIME = 2.6
export const WALL_RUN_SPEED = 14
export const WALL_ACCEL = 14
export const WALL_FRICTION = 0.8
export const WALL_SINK = 0.75
export const WALL_STICK = 1.5
export const WALL_REENTRY = 0.9
export const WALL_COYOTE = 0.15
export const WALL_JUMP_OUT = 7.5
export const WALL_JUMP_UP = 10
export const WALL_JUMP_STEER = 4
export const WALL_BOUNCE_RETURN = 0.8
/** Each further bounce off the same wall gets this share of the last one's lift. */
export const WALL_REPEAT = 0.45

export const ROPE_RANGE = 48
export const ROPE_MIN = 5
export const ROPE_REEL = 7
export const ROPE_REEL_TO = 0.35
export const ROPE_STIFFNESS = 80
export const ROPE_DAMPING = 18
export const ROPE_MAX_PULL = 140
export const ROPE_ATTACH_PULL = 4
export const ROPE_COOLDOWN = 0.35
export const ROPE_BLOCKED_TIME = 0.2
export const ROPE_SWING_ACCEL = 10
export const ROPE_SWING_SPEED = 26
export const ROPE_HOP = 5
/** Aim cone (cosine) in which an anchor is picked without exact aim. */
export const ROPE_ASSIST = Math.cos(0.1)

export const DIVE_GRAVITY = 1.6
export const DIVE_ANGLE = 0.75
export const DIVE_TURN = 2.6
export const DIVE_RECOVER_TIME = 0.4
export const DIVE_RECOVER_TURN = 3.2
export const DIVE_LANDING_KEEP = 0.4

export const SUPER_MIN_SPEED = 12
export const SUPER_COOLDOWN = 2.5
export const SUPER_SPEND = 0.45
export const SUPER_SPEND_BACK = 0.7
export const SUPER_SPEND_FORWARD = 0.25
/** Speed left behind a super jump that is not turned into height (the cost of the move). */
export const SUPER_GAIN = 0.95
