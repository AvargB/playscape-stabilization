import { gameCatalog, getGameById, type GameRecord } from "../../data/games"
import {
    initialFriendships,
    socialPeople,
    type SocialFriendship,
    type SocialPerson,
} from "../../socialData"
import {
    MAX_REVIEW_TEXT_LENGTH,
    REVIEW_CATEGORIES,
    REVIEW_SCALE,
    type CreateReviewOptions,
    type ReviewBreakdown,
    type ReviewInsights,
    type ReviewCategory,
    type ReviewCategoryRatings,
    type ReviewCategoryStat,
    type ReviewDraft,
    type ReviewDraftResult,
    type ReviewRecord,
    type ReviewRecordResult,
} from "./types"

const isRecord = (value: unknown): value is Record<string, any> =>
    Boolean(value) && typeof value === "object" && !Array.isArray(value)

const isRating = (value: unknown): value is number =>
    Number.isInteger(value) &&
    (value as number) >= REVIEW_SCALE.min &&
    (value as number) <= REVIEW_SCALE.max

const isCategory = (value: string): value is ReviewCategory =>
    (REVIEW_CATEGORIES as readonly string[]).includes(value)

export function getReviewRelationship(
    person: SocialPerson,
    gameId: number,
    savedIds: number[] = [],
): "owns" | "wishlisted" | "none" {
    const saved = new Set(
        savedIds.filter((id): id is number => Number.isInteger(id)).map(Number),
    )
    if (person.owned.includes(gameId)) return "owns"
    if (person.wishlist.includes(gameId) || saved.has(gameId)) return "wishlisted"
    return "none"
}

/**
 * Reviews must be authored by someone with a real catalog relationship to the
 * game. Ownership and wishlist membership establish eligibility; they never
 * supply a rating or an opinion by themselves.
 */
export function isEligibleReviewAuthor(
    personId: string,
    gameId: number,
    people: SocialPerson[] = socialPeople,
    savedIds: number[] = [],
): boolean {
    const person = people.find((entry) => entry.id === personId)
    return Boolean(person && getReviewRelationship(person, gameId, savedIds) !== "none")
}

/** Validate an authored draft before it becomes a review record. */
export function normalizeReviewDraft(
    value: unknown,
    games: GameRecord[] = gameCatalog,
    savedIds: number[] = [],
): ReviewDraftResult {
    if (!isRecord(value)) {
        return { ok: false, errors: ["Review details are missing."] }
    }

    const errors: string[] = []
    const { gameId, personId, overall } = value

    if (!Number.isInteger(gameId) || !getGameById(gameId as number, games)) {
        errors.push("Choose a game from the catalog.")
    }
    if (typeof personId !== "string" || !socialPeople.some((person) => person.id === personId)) {
        errors.push("Choose a known player.")
    }
    if (!isRating(overall)) {
        errors.push(`Overall rating must be a whole number from ${REVIEW_SCALE.min} to ${REVIEW_SCALE.max}.`)
    }

    const categories: ReviewCategoryRatings = {}
    const rawCategories = value.categories
    if (rawCategories !== undefined && !isRecord(rawCategories)) {
        errors.push("Category ratings must be a set of named ratings.")
    } else if (isRecord(rawCategories)) {
        for (const [key, rating] of Object.entries(rawCategories)) {
            if (!isCategory(key)) {
                errors.push(`Unknown review category: ${key}.`)
            } else if (!isRating(rating)) {
                errors.push(`${key} rating must be a whole number from ${REVIEW_SCALE.min} to ${REVIEW_SCALE.max}.`)
            } else {
                categories[key] = rating
            }
        }
    }

    const text = typeof value.text === "string" ? value.text.trim() : ""
    if (!text) {
        errors.push("Write a short review before publishing.")
    }
    if (text.length > MAX_REVIEW_TEXT_LENGTH) {
        errors.push(`Review text must be ${MAX_REVIEW_TEXT_LENGTH} characters or fewer.`)
    }

    if (Number.isInteger(gameId) && typeof personId === "string") {
        if (!isEligibleReviewAuthor(personId, gameId as number, socialPeople, savedIds)) {
            errors.push("Only someone who owns or wishlists this game can review it.")
        }
    }

    if (errors.length) return { ok: false, errors }

    return {
        ok: true,
        draft: {
            gameId: gameId as number,
            personId: personId as string,
            overall: overall as number,
            categories,
            text,
        },
    }
}

/** Create a locally authored review with an explicit reviewer-supplied overall. */
export function createReviewRecord(
    id: string,
    draft: ReviewDraft,
    options: CreateReviewOptions = {},
): ReviewRecordResult {
    const result = normalizeReviewDraft(
        draft,
        options.games ?? gameCatalog,
        options.savedIds ?? [],
    )
    if (result.ok === false) return { ok: false, errors: result.errors }

    if (typeof id !== "string" || !id.trim()) {
        return { ok: false, errors: ["A review needs a stable ID."] }
    }

    const now = options.now ?? new Date().toISOString()
    return {
        ok: true,
        review: {
            id,
            ...result.draft,
            categories: { ...result.draft.categories },
            createdAt: now,
            ...(options.revisionOf ? { revisionOf: options.revisionOf } : {}),
            ...(options.revisionOf ? { updatedAt: now } : {}),
            source: "local",
        },
    }
}

/** Validate a persisted record without changing its values. */
export function normalizeReviewRecord(
    value: unknown,
    games: GameRecord[] = gameCatalog,
    savedIds: number[] = [],
): ReviewRecord | null {
    if (!isRecord(value)) return null
    if (typeof value.id !== "string" || !value.id.trim()) return null
    if (value.source !== "prototype" && value.source !== "local") return null
    if (typeof value.createdAt !== "string" || !value.createdAt) return null
    if (value.updatedAt !== undefined && typeof value.updatedAt !== "string") return null
    if (value.revisionOf !== undefined && typeof value.revisionOf !== "string") return null

    const draft = normalizeReviewDraft(value, games, savedIds)
    if (draft.ok === false) return null

    return {
        ...draft.draft,
        id: value.id,
        createdAt: value.createdAt,
        ...(value.updatedAt ? { updatedAt: value.updatedAt } : {}),
        ...(value.revisionOf ? { revisionOf: value.revisionOf } : {}),
        source: value.source,
    }
}

/**
 * Explicit prototype reviews from the canonical friends. Each author owns or
 * wishlists the game in `socialData.ts`, and no score is inferred from that
 * relationship. These form the friend-first review list.
 */
const friendPrototypeReviews: ReviewRecord[] = [
    {
        id: "sample-alex-stardew",
        gameId: 413150,
        personId: "alex",
        overall: 9,
        categories: {
            Story: 8,
            Gameplay: 9,
            Visuals: 8,
            Audio: 8,
            Replayability: 10,
            Performance: 9,
        },
        text: "Some nights we farm, some nights we fish for hours. Both count as a good evening.",
        createdAt: "2026-02-05T21:10:00.000Z",
        source: "prototype",
    },
    {
        id: "sample-jamie-stardew",
        gameId: 413150,
        personId: "jamie",
        overall: 8,
        categories: {
            Story: 8,
            Gameplay: 7,
            Visuals: 9,
            Audio: 8,
            Replayability: 8,
            Performance: 9,
        },
        text: "I like the quiet farm routine. I always end up turning a quick visit into a whole evening with a friend.",
        createdAt: "2026-02-08T15:40:00.000Z",
        source: "prototype",
    },
    {
        id: "sample-jamie-short-hike",
        gameId: 1055540,
        personId: "jamie",
        overall: 8,
        categories: {
            Story: 7,
            Gameplay: 8,
            Visuals: 9,
            Audio: 8,
            Replayability: 7,
        },
        text: "I meant to climb the mountain and got distracted talking to everyone. No regrets.",
        createdAt: "2026-01-19T11:30:00.000Z",
        source: "prototype",
    },
    {
        id: "sample-morgan-spiritfarer",
        gameId: 972660,
        personId: "morgan",
        overall: 9,
        categories: {
            Story: 10,
            Gameplay: 8,
            Visuals: 9,
            Audio: 9,
            Replayability: 7,
            Performance: 9,
        },
        text: "I got attached to everyone on the boat. I loved building it up, but take your time with the story.",
        createdAt: "2026-01-28T16:45:00.000Z",
        source: "prototype",
    },
    {
        id: "sample-morgan-firewatch",
        gameId: 383870,
        personId: "morgan",
        overall: 9,
        categories: {
            Story: 9,
            Gameplay: 7,
            Visuals: 8,
            Audio: 9,
            Replayability: 6,
            Performance: 9,
        },
        text: "The walks and radio conversations got me. I’d love to play it for the first time again.",
        createdAt: "2026-02-12T09:05:00.000Z",
        source: "prototype",
    },
]

type CommunityReviewSeed = {
    gameId: number
    personId: "jamie" | "alex" | "morgan" | "casey" | "riley" | "sam" | "devon"
    overall: number
    /** Story, Gameplay, Visuals, Audio, Replayability, Performance. */
    scores: [number, number, number, number, number, number]
    text: string
}

/**
 * Curated community content. Every author is a canonical friend, and each
 * reviews genres that match their declared interests. Every author owns or
 * wishlists the game, and the scores are deliberately varied so category
 * patterns stay honest.
 */
const communityReviewSeeds: CommunityReviewSeed[] = [
    { gameId: 1055540, personId: "morgan", overall: 9, scores: [9, 8, 10, 9, 7, 9], text: "I went up to see the view and somehow spent the whole time chatting with people. No regrets." },
    { gameId: 972660, personId: "jamie", overall: 8, scores: [9, 7, 9, 8, 7, 8], text: "This one made me tear up. I loved the quiet time with everyone on the boat, though I wanted a little more to do between stops." },
    { gameId: 383870, personId: "jamie", overall: 8, scores: [9, 7, 8, 8, 6, 8], text: "The radio conversations had me hooked. I cared more about the next call than the walking around." },
    { gameId: 1145360, personId: "riley", overall: 8, scores: [6, 10, 8, 9, 9, 8], text: "Every run gave me a new build to try. The combat is why I keep coming back." },
    { gameId: 323190, personId: "casey", overall: 8, scores: [8, 9, 8, 7, 8, 8], text: "I liked building the city, but every decision felt heavy. Sometimes a little too heavy." },
    { gameId: 1172620, personId: "alex", overall: 8, scores: [6, 9, 8, 8, 9, 7], text: "This is way more fun with a crew. The pirate chaos is what I’m here for; I don’t need a big story." },
    { gameId: 1172620, personId: "devon", overall: 7, scores: [6, 8, 7, 8, 8, 7], text: "With a full crew, this is a blast. Solo? Not as much for me." },
    { gameId: 1030300, personId: "riley", overall: 8, scores: [7, 9, 10, 9, 7, 8], text: "Moving around feels so good, and the new areas are gorgeous." },
    { gameId: 504230, personId: "riley", overall: 9, scores: [8, 10, 8, 9, 8, 9], text: "This one’s tough, but it never feels cheap. The audio cues helped me nail those jumps." },
    { gameId: 261550, personId: "casey", overall: 7, scores: [6, 9, 7, 6, 9, 7], text: "Our group kept planning what to do next. The systems are great, but the presentation is a bit plain." },
    { gameId: 646570, personId: "casey", overall: 9, scores: [6, 10, 7, 7, 10, 8], text: "I said one more run and suddenly it was twenty. The deck-building loop is way too easy to get hooked on." },
    { gameId: 105600, personId: "alex", overall: 8, scores: [6, 9, 7, 7, 10, 8], text: "There’s always another thing to build. Every time I think I’m done, I find a new project." },
    { gameId: 105600, personId: "sam", overall: 8, scores: [6, 8, 8, 7, 9, 8], text: "There’s always another little project to start. I just wish the world felt a bit more alive." },
    { gameId: 219760, personId: "morgan", overall: 8, scores: [10, 7, 8, 8, 7, 8], text: "I came for the quests and ended up spending way more time with the companions than I planned." },
    { gameId: 219760, personId: "casey", overall: 8, scores: [9, 8, 7, 7, 8, 8], text: "The party dynamics carry this one. I was still thinking about the companions after the credits." },
    { gameId: 1200, personId: "morgan", overall: 9, scores: [10, 8, 10, 9, 7, 8], text: "The Eastern Front matches get intense fast. One game had me coordinating with strangers for a whole hour." },
    { gameId: 1200, personId: "devon", overall: 8, scores: [9, 8, 9, 8, 7, 8], text: "It’s loud, the learning curve is steep, and squad play is when it finally clicks for me." },
    { gameId: 747200, personId: "sam", overall: 7, scores: [7, 7, 10, 8, 7, 8], text: "I logged on to do one thing and spent ages building my base on this planet instead. Happens every time." },
    { gameId: 600480, personId: "sam", overall: 8, scores: [7, 7, 9, 9, 7, 8], text: "I didn’t think I’d care about arranging exhibits, but I do. Watching the fish and guests settle in is oddly satisfying." },
    { gameId: 1092790, personId: "morgan", overall: 9, scores: [10, 8, 9, 8, 7, 9], text: "The card table seems simple at first. Then the story gets weird, and I kept clicking to see what happened next." },
    { gameId: 1092790, personId: "jamie", overall: 8, scores: [9, 7, 9, 8, 7, 8], text: "Creepy, clever, and full of secrets. I liked that the puzzles fit the mood instead of stopping it." },
    { gameId: 650700, personId: "morgan", overall: 7, scores: [9, 6, 7, 7, 6, 8], text: "Dream logic everywhere. The game barely explains itself, but I liked wandering the donjons anyway." },
    { gameId: 1091500, personId: "morgan", overall: 8, scores: [9, 7, 9, 8, 7, 7], text: "The city and its characters stuck with me. Performance got rough at times, but it didn’t ruin the story." },
    { gameId: 1091500, personId: "devon", overall: 7, scores: [8, 7, 8, 8, 6, 6], text: "The atmosphere and side stories are great. The technical issues were hard for me to ignore." },
    { gameId: 864050, personId: "jamie", overall: 9, scores: [7, 8, 10, 8, 7, 9], text: "The new arrangements give these tracks a fresh feel. I put them on whenever I need to focus." },
    { gameId: 864050, personId: "sam", overall: 7, scores: [6, 7, 9, 7, 7, 8], text: "I like putting this on in the background. It’s mostly the music, and that’s enough for me." },
    { gameId: 1605220, personId: "alex", overall: 8, scores: [6, 7, 7, 7, 9, 9], text: "Arrakis finally feels like a place I have to plan my way through. The different factions keep matches from feeling the same." },
    { gameId: 1605220, personId: "sam", overall: 7, scores: [5, 7, 7, 7, 8, 9], text: "The RTS layer has real depth. I just wish diplomacy were easier to follow, but I keep playing." },
    { gameId: 275850, personId: "riley", overall: 6, scores: [6, 8, 8, 7, 7, 6], text: "There’s a whole universe to explore, but the survival loop got repetitive before I found my stride." },
    { gameId: 257510, personId: "sam", overall: 7, scores: [6, 7, 7, 6, 9, 7], text: "I liked that the puzzles raise the big questions without needing long cutscenes to explain them." },
    { gameId: 1057090, personId: "morgan", overall: 8, scores: [8, 7, 9, 9, 7, 8], text: "Every area looks like a painting, and I kept taking side paths to see what I’d find." },
    { gameId: 1057090, personId: "riley", overall: 8, scores: [7, 9, 9, 8, 7, 8], text: "It’s beautiful, but it still makes you work for it. That challenge kept me coming back." },
    { gameId: 200710, personId: "riley", overall: 7, scores: [6, 8, 6, 7, 8, 7], text: "Easy to jump into when I want some hack-and-slash. The visuals feel dated, but the loop still works for me." },
    { gameId: 1129580, personId: "riley", overall: 6, scores: [5, 7, 6, 6, 7, 7], text: "The grind is real, but getting the village through winter felt great." },
    { gameId: 322330, personId: "alex", overall: 8, scores: [6, 9, 7, 8, 9, 8], text: "Much easier to survive with a friend. This is the kind of game I want to start again with someone." },
    { gameId: 488790, personId: "morgan", overall: 7, scores: [9, 7, 8, 8, 6, 8], text: "The satire got me, and the turn-based combat surprised me. The jokes land better once you know the town." },
    { gameId: 381210, personId: "riley", overall: 8, scores: [5, 10, 7, 8, 9, 9], text: "Every match turns into a little horror story. Learning the killer’s patterns is half the fun." },
    { gameId: 39210, personId: "alex", overall: 8, scores: [8, 7, 9, 9, 7, 7], text: "The world is huge and the music is gorgeous. You definitely have to be in the mood for a slower pace." },
    { gameId: 39210, personId: "devon", overall: 8, scores: [8, 7, 8, 9, 8, 7], text: "Great for a quiet night with friends. I was more into the story than the combat." },
    { gameId: 1086940, personId: "morgan", overall: 9, scores: [10, 8, 9, 9, 8, 8], text: "The choices and companions made this feel personal. I’d replay it just to see how different goodbyes go." },
    { gameId: 1086940, personId: "casey", overall: 9, scores: [9, 9, 8, 8, 9, 8], text: "The systems and writing gave us a lot to talk about. We ended up debating every act after we finished." },
]

const communityPrototypeReviews: ReviewRecord[] = communityReviewSeeds.map((seed, index) => ({
    id: `sample-${seed.personId}-${seed.gameId}`,
    gameId: seed.gameId,
    personId: seed.personId,
    overall: seed.overall,
    categories: Object.fromEntries(
        REVIEW_CATEGORIES.map((category, categoryIndex) => [category, seed.scores[categoryIndex]]),
    ) as ReviewCategoryRatings,
    text: seed.text,
    createdAt: new Date(Date.UTC(2026, 2, 1, index)).toISOString(),
    source: "prototype",
}))

export const prototypeReviews: ReviewRecord[] = [
    ...friendPrototypeReviews,
    ...communityPrototypeReviews,
]

/** One review per person and game; a resubmission is handled as a revision. */
export const reviewKey = (gameId: number, personId: string) => `${gameId}:${personId}`

export const findReviewForPersonGame = (
    reviews: ReviewRecord[],
    gameId: number,
    personId: string
): ReviewRecord | undefined =>
    reviews.find((review) => review.gameId === gameId && review.personId === personId)

/** Direct friends come from the existing friendship graph, not from all people. */
export const getDirectFriendIds = (
    friendships: SocialFriendship[] = initialFriendships,
): string[] => [
    ...new Set(
        friendships
            .filter((friendship) => friendship.members.includes("you"))
            .flatMap((friendship) => friendship.members)
            .filter((id) => id !== "you"),
    ),
]

export const isDirectFriend = (
    personId: string,
    friendships: SocialFriendship[] = initialFriendships,
): boolean => getDirectFriendIds(friendships).includes(personId)

/**
 * Friend reviews are a separate, independently accessible view. The full list
 * remains the community set; no review is duplicated into another model.
 */
export function partitionReviews(
    reviews: ReviewRecord[],
    friendships: SocialFriendship[] = initialFriendships,
): { friendReviews: ReviewRecord[]; communityReviews: ReviewRecord[] } {
    return {
        friendReviews: reviews.filter((review) => isDirectFriend(review.personId, friendships)),
        communityReviews: reviews,
    }
}

const roundedAverage = (scores: number[]): number | null =>
    scores.length
        ? Number((scores.reduce((total, score) => total + score, 0) / scores.length).toFixed(1))
        : null

export function buildReviewBreakdown(
    reviews: ReviewRecord[],
    gameId?: number,
): ReviewBreakdown {
    const selected = gameId === undefined ? reviews : reviews.filter((review) => review.gameId === gameId)
    const overallScores = selected
        .map((review) => review.overall)
        .filter(isRating)

    return {
        gameId: gameId ?? null,
        reviewCount: selected.length,
        overallAverage: roundedAverage(overallScores),
        categories: REVIEW_CATEGORIES.map((category) => {
            const scores = selected.flatMap((review) => {
                const score = review.categories[category]
                return isRating(score) ? [score] : []
            })
            const stat: ReviewCategoryStat = {
                category,
                count: scores.length,
                average: roundedAverage(scores),
            }
            return stat
        }),
    }
}

/**
 * Insights are derived only from stored reviews. Ties are reported together
 * rather than arbitrarily choosing one category.
 */
export function buildReviewInsights(
    reviews: ReviewRecord[],
    gameId?: number,
): ReviewInsights {
    const selected =
        gameId === undefined
            ? reviews
            : reviews.filter((review) => review.gameId === gameId)
    const breakdown = buildReviewBreakdown(selected)
    const rated = breakdown.categories.filter(
        (stat): stat is ReviewCategoryStat & { average: number } => stat.average !== null,
    )

    let strongest: ReviewCategoryStat[] = []
    let weakest: ReviewCategoryStat[] = []
    if (rated.length) {
        const highest = Math.max(...rated.map((stat) => stat.average))
        const lowest = Math.min(...rated.map((stat) => stat.average))
        strongest = rated.filter((stat) => stat.average === highest)
        weakest = rated.filter((stat) => stat.average === lowest)
    }

    const scores = selected.map((review) => review.overall).filter(isRating)
    const overallSpread = scores.length
        ? Math.max(...scores) - Math.min(...scores)
        : null
    let agreement = "No reviewer-supplied overall scores yet."
    if (scores.length === 1) {
        agreement = "Only one review, so there is no agreement to compare."
    } else if (overallSpread !== null && overallSpread <= 1) {
        agreement = "Reviewers broadly agree on the overall score."
    } else if (overallSpread !== null && overallSpread <= 3) {
        agreement = "Reviewers mostly agree, with some variation."
    } else if (overallSpread !== null) {
        agreement = "Overall opinions differ widely."
    }

    return {
        reviewCount: selected.length,
        prototypeCount: selected.filter((review) => review.source === "prototype").length,
        localCount: selected.filter((review) => review.source === "local").length,
        strongest,
        weakest,
        overallSpread,
        agreement,
    }
}

/** Data-integrity check for prototype review content. */
export function validatePrototypeReviews(
    reviews: ReviewRecord[] = prototypeReviews,
    games: GameRecord[] = gameCatalog,
    people: SocialPerson[] = socialPeople,
): string[] {
    const issues: string[] = []
    const ids = new Set<string>()

    for (const review of reviews) {
        if (ids.has(review.id)) issues.push(`Duplicate review ID: ${review.id}`)
        ids.add(review.id)

        if (!getGameById(review.gameId, games)) {
            issues.push(`Review ${review.id} references missing game ${review.gameId}`)
        }
        if (!people.some((person) => person.id === review.personId)) {
            issues.push(`Review ${review.id} references missing person ${review.personId}`)
        }
        if (!isRating(review.overall)) {
            issues.push(`Review ${review.id} has an invalid overall score`)
        }
        if (!review.text.trim()) {
            issues.push(`Review ${review.id} has no review text`)
        }
        if (review.source !== "prototype") {
            issues.push(`Review ${review.id} is not marked as explicit prototype content`)
        }
        if (!isEligibleReviewAuthor(review.personId, review.gameId, people)) {
            issues.push(`Review ${review.id} author does not own or wishlist the game`)
        }
        for (const category of REVIEW_CATEGORIES) {
            const score = review.categories[category]
            if (score !== undefined && !isRating(score)) {
                issues.push(`Review ${review.id} has an invalid ${category} score`)
            }
        }
    }

    return issues
}

const reviewTime = (review: ReviewRecord) =>
    Date.parse(review.updatedAt ?? review.createdAt) || 0

export const getGameReviews = (reviews: ReviewRecord[], gameId: number): ReviewRecord[] =>
    reviews
        .filter((review) => review.gameId === gameId)
        .sort((a, b) => reviewTime(b) - reviewTime(a))

export const getPersonReviews = (reviews: ReviewRecord[], personId: string): ReviewRecord[] =>
    reviews
        .filter((review) => review.personId === personId)
        .sort((a, b) => reviewTime(b) - reviewTime(a))

/** Direct-friend reviews for one game, kept separate from community summaries. */
export const getFriendGameReviews = (
    reviews: ReviewRecord[],
    gameId: number,
    friendships: SocialFriendship[] = initialFriendships,
): ReviewRecord[] =>
    getGameReviews(reviews, gameId).filter((review) => isDirectFriend(review.personId, friendships))

/**
 * Review-aware discovery uses actual reviews only. Games without authored
 * reviews are never ranked by ownership, wishlist status, or category means.
 */
export function filterGamesByReviews(
    games: GameRecord[],
    reviews: ReviewRecord[],
    filter: "all" | "friend-reviewed" | "community-reviewed" | "high-rated",
    minimumOverall = 8,
): GameRecord[] {
    if (filter === "all") return games

    return games.filter((game) => {
        if (filter === "friend-reviewed") {
            return getFriendGameReviews(reviews, game.id).length > 0
        }
        if (filter === "community-reviewed") {
            return getGameReviews(reviews, game.id).length > 0
        }
        const breakdown = buildReviewBreakdown(getGameReviews(reviews, game.id), game.id)
        return breakdown.overallAverage !== null && breakdown.overallAverage >= minimumOverall
    })
}

/** Drop records whose game no longer resolves in the canonical catalog. */
export const resolveReviews = (
    reviews: ReviewRecord[],
    games: GameRecord[] = gameCatalog
): ReviewRecord[] => reviews.filter((review) => Boolean(getGameById(review.gameId, games)))
