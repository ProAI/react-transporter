import DataSet from '../src/network/DataSet';

const post = (values) => ({ entities: { Post: { 1: values } } });

describe('DataSet', () => {
  it('returns entities with typename and id', () => {
    const data = new DataSet(post({ title: 'Hello' }));

    expect(data.get('Post', '1')).toEqual({
      __typename: 'Post',
      id: '1',
      title: 'Hello',
    });
    expect(data.get('Post', '2')).toBeNull();
    expect(data.get('User', '1')).toBeNull();
  });

  it('merges fields of an entity and keeps the others', () => {
    const data = new DataSet(post({ title: 'Hello', likes: 0 }));

    data.add(post({ likes: 1 }));

    expect(data.get('Post', '1')).toMatchObject({ title: 'Hello', likes: 1 });
  });

  it('merges object values and replaces arrays', () => {
    const data = new DataSet(post({ meta: { a: 1, b: 2 }, tags: ['a', 'b'] }));

    data.add(post({ meta: { b: 3 }, tags: ['c'] }));

    expect(data.get('Post', '1')).toMatchObject({
      meta: { a: 1, b: 3 },
      tags: ['c'],
    });
  });

  it('deletes an entity that is set to null', () => {
    const data = new DataSet(post({ title: 'Hello' }));

    data.add({ entities: { Post: { 1: null } } });

    expect(data.get('Post', '1')).toBeNull();
  });

  it('merge() returns a new data set and leaves the original alone', () => {
    const data = new DataSet(post({ title: 'Hello' }));

    const merged = data.merge(post({ title: 'Updated' }));

    expect(merged).not.toBe(data);
    expect(merged.get('Post', '1').title).toBe('Updated');
    expect(data.get('Post', '1').title).toBe('Hello');
  });

  it('intersects only with fields that it already has', () => {
    const data = new DataSet({
      roots: { post: { __ref: ['Post', '1'] } },
      entities: { Post: { 1: { title: 'Hello' } } },
    });

    expect(data.intersectWith(post({ title: 'Updated' }))).toBe(true);
    expect(data.intersectWith(post({ likes: 1 }))).toBe(false);
    expect(
      data.intersectWith({ entities: { Post: { 2: { title: 'x' } } } }),
    ).toBe(false);
    expect(data.intersectWith({ roots: { post: null } })).toBe(true);
    expect(data.intersectWith({ roots: { user: null } })).toBe(false);
  });

  it('adds an entity again after it has been deleted', () => {
    const data = new DataSet(post({ title: 'Hello', likes: 1 }));

    data.add(post(null));
    data.add(post({ title: 'Again' }));

    // The values from before are gone.
    expect(data.get('Post', '1')).toEqual({
      __typename: 'Post',
      id: '1',
      title: 'Again',
    });
  });

  it('intersects with new values of a deleted entity', () => {
    const data = new DataSet(post(null));

    expect(data.intersectWith(post({ title: 'Again' }))).toBe(true);
    expect(data.intersectWith(post(null))).toBe(false);
  });

  it('throws if an entity that it has is deleted', () => {
    const data = new DataSet(post({ title: 'Hello' }));

    expect(() => data.intersectWith(post(null))).toThrow('still in use');
  });
});
