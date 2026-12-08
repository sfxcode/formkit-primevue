import { createNode } from '@formkit/core'
import { defaultConfig } from '@formkit/vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, reactive } from 'vue'
import { primeRepeaterDefinition } from '../../src/definitions/repeater'

function createRepeaterNode(context: Record<string, any> = {}, props: Record<string, any> = {}) {
  let createdHook: (() => void) | undefined

  const node: any = {
    name: 'items',
    props,
    context,
    on: (event: string, callback: () => void) => {
      if (event === 'created')
        createdHook = callback
    },
  }

  const repeaterFeature = (primeRepeaterDefinition as any).features?.[0]
  repeaterFeature(node)
  createdHook?.()

  return node
}

describe('primeRepeaterDefinition', () => {
  it('enables drag handlers when drag handle is displayed', () => {
    const node = createRepeaterNode({ draggable: true, displayDragHandle: true }, { id: 'attack-list' })

    expect(node.context.draggable).toBe(true)
    expect(node.context.renderDragHandle).toBe(true)
    expect(node.context.dragHandleIconClass).toBe('pi pi-bars')
    expect(node.context.internalListId).toContain('formkit-items')
    expect(typeof node.context.dragNodeStart).toBe('function')
    expect(typeof node.context.dropNode).toBe('function')
  })

  it('reorders items via drag and drop', () => {
    const node = createRepeaterNode({ displayDragHandle: true })
    const parentNode: any = {
      _value: ['Sword', 'Dagger', 'Spear'],
      value: ['Sword', 'Dagger', 'Spear'],
      input: vi.fn((nextValue: string[]) => {
        parentNode.value = nextValue
        parentNode._value = nextValue
      }),
    }

    const dragEvent: any = {
      dataTransfer: {
        effectAllowed: '',
        setData: vi.fn(),
      },
    }
    node.context.dragNodeStart(parentNode, 2)(dragEvent)

    const getData = vi.fn(() => '2')
    const dropEvent: any = {
      preventDefault: vi.fn(),
      dataTransfer: {
        getData,
      },
    }
    node.context.dropNode(parentNode, 0)(dropEvent)

    expect(parentNode.input).toHaveBeenCalledTimes(1)
    expect(parentNode.value).toEqual(['Spear', 'Sword', 'Dagger'])
    expect(getData).toHaveBeenCalledWith('text/plain')
  })

  it('applies and clears drop-target highlight class during drag over', () => {
    const node = createRepeaterNode({ displayDragHandle: true, listItemClass: 'custom-item' })

    expect(node.context.getListItemClass(1)).toBe('formkit-item custom-item')

    node.context.dragNodeStart({}, 0)()
    node.context.dragNodeOver(1)({
      preventDefault: vi.fn(),
    })
    expect(node.context.getListItemClass(1)).toContain('formkit-repeater-drop-target')

    node.context.dragNodeLeave(1)()
    expect(node.context.getListItemClass(1)).toBe('formkit-item custom-item')
  })

  it('does not reorder when source and target indexes are the same', () => {
    const node = createRepeaterNode({ displayDragHandle: true })
    const parentNode: any = {
      _value: ['Axe', 'Bow'],
      value: ['Axe', 'Bow'],
      input: vi.fn(),
    }

    node.context.dragNodeStart(parentNode, 1)()
    node.context.dragNodeOver(1)({
      preventDefault: vi.fn(),
    })
    node.context.dropNode(parentNode, 1)({
      preventDefault: vi.fn(),
    })

    expect(parentNode.input).not.toHaveBeenCalled()
    expect(node.context.getListItemClass(1)).toBe('formkit-item')
  })

  it('re-renders the drop-target class when the context is reactive', () => {
    const node = createRepeaterNode(reactive({ displayDragHandle: true }))
    const itemClass = computed(() => node.context.getListItemClass(1))

    expect(itemClass.value).toBe('formkit-item')

    node.context.dragNodeStart({}, 0)()
    node.context.dragNodeOver(1)({
      preventDefault: vi.fn(),
    })
    expect(itemClass.value).toContain('formkit-repeater-drop-target')

    node.context.dragNodeEnd()
    node.context.dragNodeOver(1)({
      preventDefault: vi.fn(),
    })
    node.context.dragNodeLeave(1)()
    expect(itemClass.value).toBe('formkit-item')
  })

  describe('items never share an object', () => {
    function createParent(value: any[]) {
      const parentNode: any = {
        _value: value,
        value,
        input: vi.fn((nextValue: any[]) => {
          parentNode.value = nextValue
          parentNode._value = nextValue
        }),
      }
      return parentNode
    }

    it('cloneNode inserts a copy of the item', () => {
      const node = createRepeaterNode()
      const parentNode = createParent([
        {
          name: 'Sword',
          tags: ['sharp'],
        },
        { name: 'Dagger', tags: [] },
      ])

      node.context.cloneNode(parentNode, 0)()

      const [original, clone] = parentNode.value
      expect(parentNode.value).toHaveLength(3)
      expect(clone).toEqual(original)
      expect(clone).not.toBe(original)
      expect(clone.tags).not.toBe(original.tags)

      clone.name = 'CLONE'
      clone.tags.push('edited')
      expect(original).toEqual({
        name: 'Sword',
        tags: ['sharp'],
      })
    })

    it('addNode inserts a copy of newItem, a new one on every call', () => {
      const newItem = { name: '', damage: '' }
      const node = createRepeaterNode({ newItem })
      const parentNode = createParent([
        { name: 'Sword', damage: '2D6' },
      ])

      node.context.addNode(parentNode, 0)()
      node.context.addNode(parentNode, 0)()

      const [, first, second] = parentNode.value
      expect(first).toEqual(newItem)
      expect(first).not.toBe(newItem)
      expect(second).not.toBe(first)

      first.damage = 'POLLUTED'
      expect(newItem).toEqual({ name: '', damage: '' })
      expect(second.damage).toBe('')
    })

    it('insertNode inserts a deep copy of newItem', () => {
      const newItem = {
        item: '',
        stats: { quantity: 1 },
      }
      const node = createRepeaterNode({ newItem })
      const parentNode = createParent([])

      node.context.insertNode(parentNode)()
      node.context.insertNode(parentNode)()

      const [first, second] = parentNode.value
      first.stats.quantity = 99
      expect(newItem.stats.quantity).toBe(1)
      expect(second.stats.quantity).toBe(1)
    })
  })

  it('reads newItem on every insert, so a change after mount reaches new rows', () => {
    const context = reactive<Record<string, any>>({
      newItem: { name: 'old' },
    })
    const node = createRepeaterNode(context)
    const parentNode: any = {
      _value: [],
      value: [],
      input: vi.fn((nextValue: any[]) => {
        parentNode.value = nextValue
        parentNode._value = nextValue
      }),
    }

    node.context.insertNode(parentNode)()
    context.newItem = { name: 'new' }
    node.context.insertNode(parentNode)()
    node.context.addNode(parentNode, 0)()

    expect(parentNode.value).toEqual([
      { name: 'new' },
      { name: 'new' },
      { name: 'old' },
    ])
  })

  it('does not copy class instances in new and cloned rows', () => {
    class Money {
      constructor(public amount: number) {}
    }
    const price = new Money(5)
    const node = createRepeaterNode({
      newItem: { price },
    })
    const parentNode: any = {
      _value: [],
      value: [],
      input: vi.fn((nextValue: any[]) => {
        parentNode.value = nextValue
        parentNode._value = nextValue
      }),
    }

    node.context.insertNode(parentNode)()
    node.context.cloneNode(parentNode, 0)()

    expect(parentNode.value[0].price).toBe(price)
    expect(parentNode.value[1].price).toBe(price)
  })

  describe('element ids', () => {
    it('are derived from the node id, so a server render and its hydration agree', () => {
      const first = createRepeaterNode({}, { id: 'attack-list' })
      const second = createRepeaterNode({}, { id: 'attack-list' })

      expect(first.context.internalListId).toBe('formkit-items-attack-list')
      expect(first.context.internalListId).toBe(second.context.internalListId)
      expect(first.context.getListItemId(2)).toBe('formkit-item-2-attack-list')
      expect(first.context.getListItemId(2)).toBe(second.context.getListItemId(2))
    })

    it('differ between repeaters with different node ids', () => {
      const first = createRepeaterNode({}, { id: 'a' })
      const second = createRepeaterNode({}, { id: 'b' })

      expect(first.context.internalListId).not.toBe(second.context.internalListId)
    })

    it('fall back to the node name when there is no node id', () => {
      const node = createRepeaterNode()

      expect(node.context.internalListId).toBe('formkit-items-items')
    })
  })

  describe('min and max items', () => {
    it('default to no minimum and no maximum', () => {
      const node = createRepeaterNode()

      expect(node.context.minItems).toBe(0)
      expect(node.context.maxItems).toBe(Number.POSITIVE_INFINITY)
      expect(node.context.repeaterValidation).toEqual([
        ['+length', 0, Number.POSITIVE_INFINITY],
      ])
    })

    it('build a length rule from minItems and maxItems', () => {
      const node = createRepeaterNode({ minItems: 1, maxItems: 4 })

      expect(node.context.repeaterValidation).toEqual([
        ['+length', 1, 4],
      ])
    })

    it('keep a minItems of 0 and a maxItems of 0 instead of falling back to the defaults', () => {
      const node = createRepeaterNode({ minItems: 0, maxItems: 0 })

      expect(node.context.repeaterValidation).toEqual([
        ['+length', 0, 0],
      ])
    })

    it('fail an empty list below minItems, which FormKit would otherwise skip as empty', async () => {
      const { repeaterValidation } = createRepeaterNode({ minItems: 1, maxItems: 2 }).context
      const hasBlockingError = async (value: object[], validation: unknown) => {
        // a list takes its value from its children, so each row is a real group node
        const list = createNode({
          type: 'list',
          props: { type: 'list', validation },
          plugins: defaultConfig().plugins,
          children: value.map(row => createNode({
            type: 'group',
            props: { type: 'group' },
            value: row,
          })),
        })
        await list.settled
        // validation runs a tick after the node settles
        await new Promise(resolve => setTimeout(resolve, 50))
        return list.ledger.value('blocking') > 0
      }

      expect(await hasBlockingError([], repeaterValidation)).toBe(true)
      expect(await hasBlockingError([
        { a: 1 },
      ], repeaterValidation)).toBe(false)
      expect(await hasBlockingError([
        { a: 1 },
        { a: 2 },
      ], repeaterValidation)).toBe(false)
      expect(await hasBlockingError([
        { a: 1 },
        { a: 2 },
        { a: 3 },
      ], repeaterValidation)).toBe(true)
      // control: without the `+` the empty list passes
      expect(await hasBlockingError([], [
        ['length', 1, 2],
      ])).toBe(false)
    })

    it('are bound to the list node as its validation', () => {
      const schema = JSON.stringify((primeRepeaterDefinition as any).schema())

      expect(schema).toContain('"validation":"$repeaterValidation"')
    })
  })

  describe('accessible button names', () => {
    function findButtons(node: any, found: any[] = []): any[] {
      if (Array.isArray(node)) {
        node.forEach(entry => findButtons(entry, found))
      }
      else if (node && typeof node === 'object') {
        if (node.$cmp === 'Button')
          found.push(node)
        Object.values(node).forEach(value => findButtons(value, found))
      }
      return found
    }

    it('has an English default for each row button', () => {
      const node = createRepeaterNode()

      expect(node.context.moveUpLabel).toBe('Move item up')
      expect(node.context.moveDownLabel).toBe('Move item down')
      expect(node.context.deleteLabel).toBe('Delete item')
      expect(node.context.cloneLabel).toBe('Clone item')
      expect(node.context.addLabel).toBe('Add item below')
    })

    it('keeps the labels that are set', () => {
      const node = createRepeaterNode({
        moveUpLabel: 'Hoch',
        moveDownLabel: 'Runter',
        deleteLabel: 'Löschen',
        cloneLabel: 'Duplizieren',
        addLabel: 'Einfügen',
      })

      expect(node.context.moveUpLabel).toBe('Hoch')
      expect(node.context.moveDownLabel).toBe('Runter')
      expect(node.context.deleteLabel).toBe('Löschen')
      expect(node.context.cloneLabel).toBe('Duplizieren')
      expect(node.context.addLabel).toBe('Einfügen')
    })

    it('accepts the label props', () => {
      const props = (primeRepeaterDefinition as any).props as string[]

      expect(props).toEqual(expect.arrayContaining([
        'moveUpLabel',
        'moveDownLabel',
        'deleteLabel',
        'cloneLabel',
        'addLabel',
      ]))
    })

    it('gives each action button its label and the number of its row as name and tooltip', () => {
      const buttons = findButtons((primeRepeaterDefinition as any).schema()).filter(button => button.props.icon?.startsWith('pi pi-') && !button.props.label)

      expect(buttons.map(button => button.props['aria-label'])).toEqual([
        '$moveUpLabel + " " + ($index + 1)',
        '$deleteLabel + " " + ($index + 1)',
        '$cloneLabel + " " + ($index + 1)',
        '$addLabel + " " + ($index + 1)',
        '$moveDownLabel + " " + ($index + 1)',
      ])
      for (const button of buttons)
        expect(button.props.title).toBe(button.props['aria-label'])
    })
  })

  describe('undo of a delete', () => {
    function createParent(value: any[]) {
      const parentNode: any = {
        _value: value,
        value,
        input: vi.fn((nextValue: any[]) => {
          parentNode.value = nextValue
          parentNode._value = nextValue
        }),
      }
      return parentNode
    }

    function findNodes(node: any, matches: (entry: any) => boolean, found: any[] = []): any[] {
      if (Array.isArray(node)) {
        node.forEach(entry => findNodes(entry, matches, found))
      }
      else if (node && typeof node === 'object') {
        if (matches(node))
          found.push(node)
        Object.values(node).forEach(value => findNodes(value, matches, found))
      }
      return found
    }

    afterEach(() => {
      vi.useRealTimers()
    })

    it('is off by default and has English texts and a timeout of 8 seconds', () => {
      const node = createRepeaterNode()

      expect(node.context.undoDelete).toBe(false)
      expect(node.context.undoLabel).toBe('Undo')
      expect(node.context.deletedLabel).toBe('Item deleted')
      expect(node.context.undoTimeout).toBe(8000)
      expect(node.context.removedItem).toBeUndefined()
    })

    it('accepts its props', () => {
      const props = (primeRepeaterDefinition as any).props as string[]

      expect(props).toEqual(expect.arrayContaining([
        'undoDelete',
        'undoLabel',
        'deletedLabel',
        'undoTimeout',
      ]))
    })

    it('does not keep a deleted row when it is off', () => {
      const node = createRepeaterNode()
      const parentNode = createParent([
        { name: 'a' },
        { name: 'b' },
      ])

      node.context.removeNode(parentNode, 0)()

      expect(parentNode.value).toEqual([
        { name: 'b' },
      ])
      expect(node.context.removedItem).toBeUndefined()
    })

    it('keeps the deleted row and puts it back at its place', () => {
      const node = createRepeaterNode({ undoDelete: true })
      const parentNode = createParent([
        { name: 'a' },
        { name: 'b' },
        { name: 'c' },
      ])

      node.context.removeNode(parentNode, 1)()
      expect(parentNode.value).toEqual([
        { name: 'a' },
        { name: 'c' },
      ])
      expect(node.context.removedItem).toEqual({
        index: 1,
        item: { name: 'b' },
      })

      node.context.undoRemoveNode(parentNode)()
      expect(parentNode.value).toEqual([
        { name: 'a' },
        { name: 'b' },
        { name: 'c' },
      ])
      expect(node.context.removedItem).toBeUndefined()
    })

    it('puts back a copy that shares nothing with the deleted row', () => {
      const node = createRepeaterNode({ undoDelete: true })
      const original = {
        name: 'b',
        tags: ['x'],
      }
      const parentNode = createParent([
        { name: 'a' },
        original,
      ])

      node.context.removeNode(parentNode, 1)()
      node.context.undoRemoveNode(parentNode)()

      expect(parentNode.value[1]).toEqual(original)
      expect(parentNode.value[1]).not.toBe(original)
      expect(parentNode.value[1].tags).not.toBe(original.tags)
    })

    it('puts the row at the end when the list became shorter than its place', () => {
      const node = createRepeaterNode({ undoDelete: true })
      const parentNode = createParent([
        { name: 'a' },
        { name: 'b' },
        { name: 'c' },
      ])

      node.context.removeNode(parentNode, 2)()
      expect(node.context.removedItem).toEqual({
        index: 2,
        item: { name: 'c' },
      })
      // other rows are deleted without the undo being used, so the list has only one row, the place 2 does not exist
      parentNode.value = [
        { name: 'a' },
      ]
      parentNode._value = parentNode.value
      node.context.undoRemoveNode(parentNode)()

      expect(parentNode.value).toEqual([
        { name: 'a' },
        { name: 'c' },
      ])
    })

    it('does nothing when there is nothing to put back', () => {
      const node = createRepeaterNode({ undoDelete: true })
      const parentNode = createParent([
        { name: 'a' },
      ])

      node.context.undoRemoveNode(parentNode)()

      expect(parentNode.input).not.toHaveBeenCalled()
      expect(parentNode.value).toEqual([
        { name: 'a' },
      ])
    })

    it('does not put the row back above maxItems', () => {
      const node = createRepeaterNode({ undoDelete: true, maxItems: 2 })
      const parentNode = createParent([
        { name: 'a' },
        { name: 'b' },
      ])

      node.context.removeNode(parentNode, 0)()
      parentNode.value = [
        { name: 'b' },
        { name: 'new' },
      ]
      parentNode._value = parentNode.value
      parentNode.input.mockClear()
      node.context.undoRemoveNode(parentNode)()

      expect(parentNode.input).not.toHaveBeenCalled()
      expect(parentNode.value).toEqual([
        { name: 'b' },
        { name: 'new' },
      ])
      expect(node.context.removedItem).toBeUndefined()
    })

    it('forgets the row when the timeout is over', () => {
      vi.useFakeTimers()
      const node = createRepeaterNode({ undoDelete: true })
      const parentNode = createParent([
        { name: 'a' },
        { name: 'b' },
      ])

      node.context.removeNode(parentNode, 0)()
      vi.advanceTimersByTime(7999)
      expect(node.context.removedItem).toBeDefined()
      vi.advanceTimersByTime(1)
      expect(node.context.removedItem).toBeUndefined()

      parentNode.input.mockClear()
      node.context.undoRemoveNode(parentNode)()
      expect(parentNode.input).not.toHaveBeenCalled()
    })

    it('uses the timeout that is set', () => {
      vi.useFakeTimers()
      const node = createRepeaterNode({ undoDelete: true, undoTimeout: 1000 })
      const parentNode = createParent([
        { name: 'a' },
        { name: 'b' },
      ])

      node.context.removeNode(parentNode, 0)()
      vi.advanceTimersByTime(1000)

      expect(node.context.removedItem).toBeUndefined()
    })

    it('keeps the row until another one is deleted when the timeout is 0', () => {
      vi.useFakeTimers()
      const node = createRepeaterNode({ undoDelete: true, undoTimeout: 0 })
      const parentNode = createParent([
        { name: 'a' },
        { name: 'b' },
        { name: 'c' },
      ])

      node.context.removeNode(parentNode, 0)()
      vi.advanceTimersByTime(60 * 60 * 1000)
      expect(node.context.removedItem).toEqual({
        index: 0,
        item: { name: 'a' },
      })

      node.context.removeNode(parentNode, 0)()
      expect(node.context.removedItem).toEqual({
        index: 0,
        item: { name: 'b' },
      })
    })

    it('offers the row of the latest delete and starts its timeout again', () => {
      vi.useFakeTimers()
      const node = createRepeaterNode({ undoDelete: true })
      const parentNode = createParent([
        { name: 'a' },
        { name: 'b' },
        { name: 'c' },
      ])

      node.context.removeNode(parentNode, 0)()
      vi.advanceTimersByTime(5000)
      node.context.removeNode(parentNode, 0)()
      expect(node.context.removedItem).toEqual({
        index: 0,
        item: { name: 'b' },
      })

      // 10 seconds after the first delete, 5 after the second
      vi.advanceTimersByTime(5000)
      expect(node.context.removedItem).toEqual({
        index: 0,
        item: { name: 'b' },
      })
      vi.advanceTimersByTime(3000)
      expect(node.context.removedItem).toBeUndefined()
    })

    it('re-renders when the context is reactive', () => {
      const node = createRepeaterNode(reactive({ undoDelete: true }))
      const parentNode = createParent([
        { name: 'a' },
        { name: 'b' },
      ])
      const offered = computed(() => node.context.removedItem !== undefined)

      expect(offered.value).toBe(false)
      node.context.removeNode(parentNode, 0)()
      expect(offered.value).toBe(true)
      node.context.undoRemoveNode(parentNode)()
      expect(offered.value).toBe(false)
    })

    it('has an undo bar in the schema that shows when a row was deleted', () => {
      const schema = (primeRepeaterDefinition as any).schema()
      const [bar] = findNodes(schema, entry => entry.attrs?.class === 'formkit-repeater-undo')
      const [button] = findNodes(bar, entry => entry.$cmp === 'Button')
      const [region] = findNodes(schema, entry => entry.attrs?.role === 'status')

      expect(bar.if).toBe('$removedItem')
      expect(bar.children[0].children).toEqual(['$deletedLabel'])
      expect(button.props).toMatchObject({ onClick: '$undoRemoveNode($node)', label: '$undoLabel' })
      // the region exists as long as the undo is enabled, so it is announced when the bar appears
      expect(region.if).toBe('$undoDelete')
      expect(region.attrs['aria-live']).toBe('polite')
      expect(region.children).toContain(bar)
    })
  })
})
