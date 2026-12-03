import type { BrandId } from './brands'
import type { Rich, TableCell } from './types'

/** Table answers (TableCell): a green tick, a yellow dash (partly) or a grey cross with a few words at most, or a short
 * fact and one line. */
export const yes = (title?: Rich, sub?: Rich): TableCell => ({ title, sub, mark: 'yes' })
export const partly = (title?: Rich, sub?: Rich): TableCell => ({ title, sub, mark: 'partly' })
export const no = (title?: Rich, sub?: Rich): TableCell => ({ title, sub, mark: 'no' })
export const say = (title: Rich, sub?: Rich): TableCell => ({ title, sub })
/** An app to consider, by name with its icon (alternatives tables). */
export const app = (id: BrandId, title: Rich, sub?: Rich): TableCell => ({ app: id, title, sub })
/** Where an app runs: one pill per platform. */
export const runsOn = (...pills: string[]): TableCell => ({ pills })
