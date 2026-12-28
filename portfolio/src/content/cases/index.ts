import { buffi } from './buffi'
import { jumpFinance } from './jump-finance'
import type { CaseStudy } from './types'

const cases: CaseStudy[] = [buffi, jumpFinance]

export const getCase = (slug?: string) => cases.find((c) => c.slug === slug)
