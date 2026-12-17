// Example fixtures. Shown only when the per-brand demo switch is on.
import type { Item } from './types'

export const formats = [
    'AI Pet Comedy',
    'Talking Objects',
    'Impossible ASMR',
    'Fruit Drama',
    'Animal Stories',
]
export const platforms = ['YouTube', 'TikTok', 'Instagram']
/** Fixed date of the example data set. It is never refreshed. */
export const demoAsOf = '12 Dec 2026'
export const demoSource = 'Example data · fixed fixture, ' + demoAsOf
function example(
    image: number,
    title: string,
    format: number,
    platform: number,
    duration: string,
    views?: string,
    time?: string,
): Item {
    return {
        image,
        title,
        format: formats[format],
        platform: platforms[platform],
        duration,
        views,
        time,
    }
}
export const recent = [
    example(0, 'Oyen Makes Roti Canai', 0, 0, '0:12', '482K'),
    example(1, 'The Banana Fights Back', 1, 1, '0:28', '315K'),
    example(2, 'Slicing a Glass Watermelon', 2, 2, '0:18', '246K'),
    example(3, 'Golden Retriever on Duty', 0, 0, '0:15', '192K'),
]
export const upcoming = [
    example(4, 'The Purrfect Baker', 0, 1, '0:14', undefined, 'Today, 2:00 PM'),
    example(5, 'Battery at 1%', 1, 2, '0:32', undefined, 'Today, 6:30 PM'),
    example(
        6,
        'Liquid Gold Pancakes',
        2,
        0,
        '0:20',
        undefined,
        'Tomorrow, 9:00 AM',
    ),
    example(
        7,
        'Otter in the Rain',
        4,
        1,
        '0:45',
        undefined,
        'Tomorrow, 4:00 PM',
    ),
]
