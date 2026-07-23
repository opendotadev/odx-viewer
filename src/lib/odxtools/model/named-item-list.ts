/**
 * An ordered list of named items with O(1) short-name lookup.
 * Mirrors Python's NamedItemList.
 */
export class NamedItemList<T extends { shortName: string }> implements Iterable<T> {
  private readonly items: readonly T[];
  private readonly byName: ReadonlyMap<string, T>;

  constructor(items: Iterable<T>) {
    const list = [...items];
    const map = new Map<string, T>();
    for (const item of list) {
      map.set(item.shortName, item);
    }
    this.items = list;
    this.byName = map;
  }

  get size(): number {
    return this.items.length;
  }

  get(index: number): T {
    return this.items[index];
  }

  findByShortName(name: string): T | undefined {
    return this.byName.get(name);
  }

  toList(): readonly T[] {
    return this.items;
  }

  [Symbol.iterator](): Iterator<T> {
    return this.items[Symbol.iterator]();
  }
}
