// The year recap after winter's last night (specs/farm/ledger.md rules 7.4 and 8.7). Pure.
import { LOG_ON, SEASONS, SKILL_LINES, SKILLS_ON, skillLevel, yearGoalsOf } from '../../engine/index.ts'
import type { FarmState, Tally, YearEnd } from '../../engine/index.ts'
import { logSumText } from './log-model.ts'
import { shownRecap } from './recap.ts'
import type { Recap } from './recap.ts'
import { capital, levelText, SKILL_NAMES, skillIcon } from './skills-model.ts'
import { goalRows, houseFrame, NO_GOALS_TEXT, openedTexts } from './year-model.ts'
import type { GoalRow } from './year-model.ts'

const NUMBER_LABELS: Readonly<Record<keyof Tally, string>> = {
  earned: 'Gold earned',
  tilled: 'Tiles tilled',
  planted: 'Seeds planted',
  watered: 'Crops watered',
  harvested: 'Crops harvested',
  cleared: 'Objects cleared',
  tended: 'Animals tended',
  collected: 'Products collected',
  fished: 'Fish landed',
  made: 'Goods made',
}

export interface YearRecap {
  /** "Year 1 is over". */ title: string
  goals: GoalRow[]
  /** In place of the goals on a farm with orders off, else null. */ goalsNote: string | null
  /** "4 stamps this year, 7 in all."; null without goals. */ stampsText: string | null
  /** "New house colour: Pond." */ opened: string[]
  /** Frame of the house as it is painted now; null without goals. */ house: string | null
  /** The sums of all players; one that is 0 is left out. */ numbers: { label: string; value: number }[]
  /** Null in solo, with one row or when the farm's setting is off. */ standings: { heading: string; recap: Recap } | null
  /** "The farm now: 34 of 83 products in the log"; null until the log is released. */ logText: string | null
  skills: { name: string; icon: string; levelText: string }[]
  /** "Start Spring 1". */ button: string
}

/** `state` is the farm of the new year; `end` belongs to the old one. */
export function yearRecap({ year, size, progress, tallies }: YearEnd, state: FarmState, coop: boolean): YearRecap {
  const goals = goalRows(yearGoalsOf(state.seed, year, size, state.settings), progress, state.settings)
  const off = goals.length === 0
  const earned = goals.filter((goal) => goal.done).length
  const standings = shownRecap(tallies, coop ? state.settings.recap : 'off', 'Took the year off')
  return {
    title: `Year ${year} is over`,
    goals,
    goalsNote: off ? NO_GOALS_TEXT : null,
    stampsText: off ? null : `${earned} ${earned === 1 ? 'stamp' : 'stamps'} this year, ${state.stamps} in all.`,
    opened: off ? [] : openedTexts(state.stamps - earned, state.stamps),
    house: off ? null : houseFrame(state.house),
    numbers: (Object.keys(NUMBER_LABELS) as (keyof Tally)[])
      .map((field) => ({ label: NUMBER_LABELS[field], value: tallies.reduce((sum, row) => sum + row[field], 0) }))
      .filter(({ value }) => value > 0),
    standings: standings === null ? null : { heading: "This year's standings", recap: standings },
    logText: LOG_ON ? `The farm now: ${logSumText(state)}` : null,
    skills: SKILLS_ON ? SKILL_LINES.map((line) => ({ name: SKILL_NAMES[line], icon: skillIcon(line), levelText: levelText(skillLevel(state.skills[line])) })) : [],
    button: `Start ${capital(SEASONS[0] ?? '')} 1`,
  }
}
