import { describe, expect, it } from 'bun:test'
import {
    daysSinceReviewed,
    folderPrefixes,
    isRecentlyReviewed,
    isInExcludedFolder,
    isReviewCandidate,
    isReviewDone,
    parseFolderLines,
    pickReviewNode,
    readReviewSettings,
    reviewDate,
    type ReviewNote,
    type ReviewRules
} from './note-review'

const now = new Date(2026, 11, 4, 15, 0)

describe('daysSinceReviewed', () => {
    it('counts whole days from the latest date', () => {
        expect(daysSinceReviewed('2026-12-04', now)).toBe(0)
        expect(daysSinceReviewed('2026-11-28', now)).toBe(6)
        expect(daysSinceReviewed('2026-11-27', now)).toBe(7)
        expect(daysSinceReviewed(['2026-10-01', '2026-12-01'], now)).toBe(3)
        expect(daysSinceReviewed('2026-12-03T10:00', now)).toBe(1)
    })

    it('is null without a date', () => {
        expect(daysSinceReviewed(undefined, now)).toBeNull()
        expect(daysSinceReviewed('yesterday', now)).toBeNull()
    })
})

describe('isReviewCandidate', () => {
    const rules: ReviewRules = {
        intervalDays: 7,
        archiveFolder: 'Archive',
        includedFolders: ['Knowledge', 'Fleeting', 'Journal', 'Inbox'],
        excludedFolders: [
            'Journal/Archive',
            'English/Tutor/Transcript',
            'Work/Wistron/KnowledgeBase/Tasks'
        ]
    }
    const n = (path: string, extra: Partial<ReviewNote> = {}): ReviewNote => ({ path, ...extra })
    const notes = [
        n('Knowledge/a.md'),
        n('Knowledge/recent.md', { reviewed: '2026-11-30' }),
        n('Knowledge/old.md', { reviewed: '2026-11-27' }),
        n('Journal/Archive/x.md'),
        n('English/Tutor/Transcript/t.md'),
        n('English/Tutor/Report/r.md'),
        n('Archive/k.md'),
        n('Work/Wistron/KnowledgeBase/Tasks/t.md'),
        n('Work/Wistron/KnowledgeBase/k.md'),
        n('Notes/Archive/kept.md'),
        n('Journal/2026-12-01.md', { reviewed: '2026-12-02' }),
        n('Inbox/i.md')
    ]
    const pick = (r: ReviewRules, list = notes): string[] =>
        list.filter((x) => isReviewCandidate(x, r, now)).map((x) => x.path)

    it('keeps included folders, drops excluded ones and recent reviews', () => {
        expect(pick(rules)).toEqual(['Knowledge/a.md', 'Knowledge/old.md', 'Inbox/i.md'])
    })

    it('takes the whole vault without included folders, still minus the archive', () => {
        expect(pick({ ...rules, includedFolders: [], excludedFolders: [] })).toHaveLength(9)
        expect(
            pick({ ...rules, includedFolders: [], excludedFolders: ['English/Tutor/Transcript'] })
        ).toHaveLength(8)
    })

    it('knows which notes sit in an excluded folder', () => {
        expect(isInExcludedFolder('Work/Wistron/KnowledgeBase/Tasks/t.md', rules)).toBe(true)
        expect(isInExcludedFolder('Work/Wistron/KnowledgeBase/k.md', rules)).toBe(false)
        expect(isInExcludedFolder('Knowledge/a.md', rules)).toBe(false)
        // The archive folder is not an excluded folder: notes there can still be marked
        expect(isInExcludedFolder('Archive/k.md', rules)).toBe(false)
        expect(isInExcludedFolder('a.md', { ...rules, excludedFolders: [' ', ''] })).toBe(false)
    })

    it('brings reviewed notes back with interval 0', () => {
        expect(pick({ ...rules, intervalDays: 0 })).toHaveLength(5)
    })

    it('excludes whichever folder is the archive', () => {
        expect(
            pick({ ...rules, includedFolders: [], archiveFolder: 'Old' }, [
                n('Archive/k.md'),
                n('Old/o.md')
            ])
        ).toEqual(['Archive/k.md'])
    })

    it('leaves done notes out whatever their review date', () => {
        expect(
            pick(rules, [
                n('Knowledge/d.md', { done: 'done' }),
                n('Knowledge/D.md', { done: ' Done ' }),
                n('Knowledge/x.md', { done: 'maybe' })
            ])
        ).toEqual(['Knowledge/x.md'])
    })
})

describe('small helpers', () => {
    it('isReviewDone only accepts the string done', () => {
        expect(isReviewDone('done')).toBe(true)
        expect(isReviewDone(true)).toBe(false)
        expect(isReviewDone(undefined)).toBe(false)
    })

    it('isRecentlyReviewed is inside the interval only', () => {
        const rules = {
            intervalDays: 7,
            archiveFolder: 'A',
            includedFolders: [],
            excludedFolders: []
        }
        expect(isRecentlyReviewed({ path: 'a', reviewed: '2026-11-28' }, rules, now)).toBe(true)
        expect(isRecentlyReviewed({ path: 'a', reviewed: '2026-11-27' }, rules, now)).toBe(false)
        expect(isRecentlyReviewed({ path: 'a' }, rules, now)).toBe(false)
    })

    it('folderPrefixes trims slashes and drops blanks', () => {
        expect(folderPrefixes([' Knowledge ', '/Inbox/', '', 'Work/Wistron/'])).toEqual([
            'Knowledge/',
            'Inbox/',
            'Work/Wistron/'
        ])
    })

    it('parseFolderLines splits one folder per line', () => {
        expect(parseFolderLines(' Knowledge \n\nInbox/a\n')).toEqual(['Knowledge', 'Inbox/a'])
    })

    it('reviewDate is the local day', () => {
        expect(reviewDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    })
})

describe('pickReviewNode', () => {
    const nodes = [
        { id: 'a.md' },
        { id: 'b.md' },
        { id: 'c.md', frontier: true },
        { id: 'd.md', external: true },
        { id: 'e.md' }
    ]

    it('picks among candidates on the graph only', () => {
        const picked = new Set<string>()
        for (const r of [0, 0.5, 0.99]) {
            picked.add(
                pickReviewNode(
                    nodes,
                    (p) => p !== 'b.md',
                    null,
                    () => r
                )!.id
            )
        }
        expect([...picked].sort()).toEqual(['a.md', 'e.md'])
    })

    it('skips the note just handled', () => {
        expect(
            pickReviewNode(
                nodes,
                (p) => p === 'a.md' || p === 'e.md',
                'a.md',
                () => 0
            )?.id
        ).toBe('e.md')
    })

    it('is null when nothing is left', () => {
        expect(pickReviewNode(nodes, () => false)).toBeNull()
        expect(pickReviewNode([{ id: 'a.md' }], () => true, 'a.md')).toBeNull()
    })
})

describe('readReviewSettings', () => {
    it('reads saved settings and drops malformed values', () => {
        expect(
            readReviewSettings({
                reviewedPropertyName: ' seen ',
                reviewDonePropertyName: '',
                reviewIntervalDays: 3,
                reviewArchiveFolder: 42,
                reviewIncludedFolders: ['A', ' ', 'B/'],
                reviewExcludedFolders: ['x', 1]
            })
        ).toEqual({
            reviewedPropertyName: 'seen',
            reviewIntervalDays: 3,
            reviewIncludedFolders: ['A', 'B/']
        })
    })

    it('maps the old Note Review data.json keys', () => {
        expect(
            readReviewSettings(
                {
                    reviewedProperty: 'reviewed',
                    doneProperty: 'review',
                    intervalDays: 7,
                    archiveFolder: 'Archive',
                    includedFolders: [],
                    excludedFolders: ['Journal/Archive']
                },
                true
            )
        ).toEqual({
            reviewedPropertyName: 'reviewed',
            reviewDonePropertyName: 'review',
            reviewIntervalDays: 7,
            reviewArchiveFolder: 'Archive',
            reviewIncludedFolders: [],
            reviewExcludedFolders: ['Journal/Archive']
        })
    })

    it('ignores what is not an object, and negative or fractional days', () => {
        expect(readReviewSettings(null)).toEqual({})
        expect(readReviewSettings({ reviewIntervalDays: -1 })).toEqual({})
        expect(readReviewSettings({ reviewIntervalDays: 1.5 })).toEqual({})
    })
})
