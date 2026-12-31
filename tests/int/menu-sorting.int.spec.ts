import { describe, expect, it, vi } from 'vitest'
import { Menus } from '@/src/collections/Menus'

const beforeChange = Menus.hooks!.beforeChange![0]

describe('cans menu recipe ordering', () => {
  it('keeps equal recipes stable, preserves item fields, and puts products and empty slots last', async () => {
    const items = [
      { id: 'product', product: { relationTo: 'products', value: 'snack' } },
      { id: 'older', product: { relationTo: 'beers', value: 'old' }, new: true },
      { id: 'empty', product: null },
      { id: 'newer', product: { relationTo: 'beers', value: { id: 'new' } } },
      { id: 'same-recipe', product: { relationTo: 'beers', value: 'tie' } },
      { id: 'missing-beer', product: { relationTo: 'beers', value: 'missing' } },
      { id: 'blank-reference', product: { relationTo: 'beers', value: '' } },
    ]
    const originalOrder = [...items]
    const data = { type: 'cans', url: 'l-cans', items }
    const req = {
      payload: {
        find: vi.fn(async () => ({
          docs: [
            { id: 'old', recipe: 10 },
            { id: 'new', recipe: 20 },
            { id: 'tie', recipe: 20 },
          ],
        })),
      },
    }

    await beforeChange({ data, req } as unknown as Parameters<typeof beforeChange>[0])

    expect(data.items.map((item) => item.id)).toEqual([
      'newer',
      'same-recipe',
      'older',
      'missing-beer',
      'product',
      'empty',
      'blank-reference',
    ])
    expect(data.items[2]).toBe(items[1])
    expect(data.items[2].new).toBe(true)
    expect(items).toEqual(originalOrder)
  })

  it.each(['draft', 'other'])('leaves manual %s ordering untouched', async (type) => {
    const items = [
      { product: { relationTo: 'beers', value: 'old' } },
      { product: { relationTo: 'beers', value: 'new' } },
    ]
    const data = { type, url: 'menu-url', items }
    const req = { payload: { find: vi.fn() } }

    await beforeChange({ data, req } as unknown as Parameters<typeof beforeChange>[0])

    expect(data.items).toBe(items)
    expect(req.payload.find).not.toHaveBeenCalled()
  })
})
