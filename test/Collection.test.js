import Collection from '../src/Collection';
import Link from '../src/Link';
import ValueCaster from '../src/network/ValueCaster';

const user = { __typename: 'User', id: '1', name: 'x' };
const answer = { __typename: 'Answer', position: 1, author: user };

// The types of Collection.all() (see StoredEntity) rely on this.
describe('Collection.all()', () => {
  test('returns links for entities with an id', () => {
    const [link] = new Collection([user]).all();

    expect(link).toBeInstanceOf(Link);
    expect(link.equals(new Link(user))).toBe(true);
  });

  test('returns objects with stored values for entities without an id', () => {
    const [item] = new Collection([answer]).all();

    expect(item).toEqual({ ...answer, author: new Link(user) });
  });

  test('returns the same for stored data', () => {
    const items = [user, answer];
    const stored = ValueCaster.toNative(new Collection(items));

    expect(ValueCaster.fromNative(stored).all()).toEqual(
      new Collection(items).all(),
    );
  });
});
