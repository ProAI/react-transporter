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

  test('returns dates as strings', () => {
    const [item] = new Collection([{ ...answer, at: new Date(0) }]).all();

    expect(item.at).toBe('1970-01-01T00:00:00.000Z');
  });

  test('returns the same for stored data', () => {
    const items = [user, { ...answer, at: new Date(0) }];
    const stored = ValueCaster.toNative(new Collection(items));

    expect(ValueCaster.fromNative(stored).all()).toEqual(
      new Collection(items).all(),
    );
  });
});

describe('removing items', () => {
  const otherUser = { __typename: 'User', id: '2', name: 'y' };
  const otherAnswer = { ...answer, position: 2 };

  // Collections of an updater hold stored values.
  const create = (items) =>
    ValueCaster.fromNative(ValueCaster.toNative(new Collection(items)));

  const expectItems = (collection, items) => {
    expect(collection.all()).toEqual(new Collection(items).all());
  };

  test('compares entities with an id by typename and id', () => {
    expectItems(create([user, otherUser]).detach({ ...user, name: 'z' }), [
      otherUser,
    ]);
    expectItems(create([user]).detach({ ...user, __typename: 'Post' }), [user]);
  });

  test('compares entities without an id by their values', () => {
    const { position, author, __typename } = answer;
    const sameAnswer = { author, position, __typename };

    expectItems(create([answer, otherAnswer]).detach(sameAnswer), [
      otherAnswer,
    ]);
    expectItems(create([answer]).detach({ ...answer, author: otherUser }), [
      answer,
    ]);
  });

  test('works with lists of scalars and mixed lists', () => {
    expectItems(create(['a', 'b']).detach('a'), ['b']);
    expectItems(create([user, null, answer]).detach([user, answer]), [null]);
  });

  test('syncPrepend and syncAppend move items without an id', () => {
    expectItems(create([answer, otherAnswer]).syncPrepend(otherAnswer), [
      otherAnswer,
      answer,
    ]);
    expectItems(create([answer, otherAnswer]).syncAppend(answer), [
      otherAnswer,
      answer,
    ]);
  });
});
